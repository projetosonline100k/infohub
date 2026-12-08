# Sistema de WhatsApp do Infopro Hub — guia para replicar

> Guia de implementação escrito a partir do código real (dez/2026). Serve para outro desenvolvedor (ou outro Claude) montar um
> sistema parecido do zero, num projeto diferente, sem acesso a este repositório. Nenhuma chave, senha, telefone ou dado pessoal
> aparece aqui: onde precisar, há marcadores como `<CHAVE_WAHA>`, `<SEGREDO_WEBHOOK>`, `<PROJETO>`.

---

## 0. Em linguagem simples (para o dono do negócio)

- O WhatsApp de cada número roda num **servidor nosso** (uma VPS), dentro de um programa chamado **WAHA**, que funciona como um
  "WhatsApp Web sem tela". Ele é conectado ao celular uma única vez, lendo um QR code (ou um código de pareamento).
- Toda mensagem que chega ou sai desse número é **copiada para o banco de dados** do Hub (Supabase). Áudios são **transcritos**
  automaticamente (Whisper).
- A tela de conversas do Hub **lê do banco** e atualiza ao vivo. Quando alguém responde pela tela, a mensagem **não vai direto**
  para o WhatsApp: ela entra numa **fila** no banco, e um robô no servidor a envia e anota se deu certo.
- Se o sistema não tem certeza de que uma mensagem saiu, ele **nunca reenvia sozinho**: avisa "confira a conversa antes de mandar
  de novo". Mensagem duplicada para cliente é pior do que uma falha visível.
- Em cima disso há **automações**: fluxos de mensagens (estilo ManyChat) que começam sozinhos quando um lead faz algo (respondeu o
  quiz, foi ao checkout e não comprou, comprou, ganhou uma tag), e um **agente de IA** que conversa com o lead e, por padrão,
  pede aprovação antes de enviar.
- É uma integração **não oficial** (não é a API oficial da Meta). Funciona com número comum, mas há risco de bloqueio se abusar;
  por isso existem limites de envio e cuidados "anti-ban".

---

## 1. Arquitetura

```
 Celular (WhatsApp)  ◄──── pareado como "aparelho conectado" ────►  WAHA (Docker, motor GOWS)  :3000 (1 container por número)
                                                                     │  webhook POST message.any / poll.vote
                                                                     ▼
                                                    Receptor (Python, 1 por número)  :3101
                                                    - grava em whatsapp_mensagens
                                                    - baixa mídia (áudio) antes que o WAHA apague
                                                    - fila de transcrição (Whisper)
                                                    - serve /midia /foto /contato /baixar (só com ?k=segredo)
                                                                     │
                                                                     ▼
                                              Supabase Postgres (RLS)  ◄────── Navegador (React)
                                              whatsapp_mensagens (realtime)       - lê conversas (RPC + realtime)
                                              whatsapp_saida (fila de envio)      - escreve SÓ via funções SECURITY DEFINER
                                              whatsapp_fotos / whatsapp_midia_web - nunca fala com o WAHA, nunca vê a chave
                                                                     ▲
                                                                     │ polling a cada 1 s (thread)
                                              Ouvinte/worker no servidor (Python)
                                              - whatsapp_web.passada: envia fila, fotos, acks, mídia
                                              - fluxo_whatsapp.passada: fluxos e gatilhos
                                              - agente_x1.passada: agente de IA
                                                                     │ HTTP + X-Api-Key
                                                                     ▼
                                                                   WAHA
```

### 1.1 Onde roda

- **Começou no Mac** (out/2026): Docker via Colima, receptor como LaunchAgent (`KeepAlive`), WAHA com `--restart unless-stopped`,
  imagem ARM `devlikeapro/waha:gows-arm-<versão>`.
- **Hoje roda numa VPS Linux** (Ubuntu 24.04, desde 27/10/2026): imagem `devlikeapro/waha:gows-<versão>` com `--network host`,
  portas presas em `127.0.0.1`, e cada peça como serviço `systemd` (`waha`, `waha-<conta>`, `whatsapp-receptor`,
  `whatsapp-receptor-<conta>`, e o worker dentro do serviço `infopro-ouvinte`).
- A sessão (login do WhatsApp) é uma **pasta** montada em `/app/.sessions`. Copiar essa pasta para outra máquina **leva o login
  junto** (a migração Mac→VPS ligou em `WORKING` sem refazer QR).
- O app desktop (Tauri) no Mac acessa o WAHA/receptor por **túnel SSH** que traz as portas da VPS para o `localhost` — por isso o
  código do desktop não precisou mudar.

### 1.2 Configuração do container WAHA (variáveis que importam)

```bash
docker run -d --name waha --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -v "$PASTA/sessoes:/app/.sessions" \
  -e WHATSAPP_DEFAULT_ENGINE=GOWS \
  -e WAHA_API_KEY=<CHAVE_WAHA> \
  -e WAHA_DASHBOARD_USERNAME=<usuario> -e WAHA_DASHBOARD_PASSWORD=<senha> \
  -e WHATSAPP_SWAGGER_USERNAME=<usuario> -e WHATSAPP_SWAGGER_PASSWORD=<senha> \
  -e WHATSAPP_HOOK_URL="http://host.docker.internal:3101/webhook?k=<SEGREDO_WEBHOOK>" \
  -e WHATSAPP_HOOK_EVENTS=message.any \
  -e WAHA_BASE_URL=http://localhost:3000 \
  -e WHATSAPP_FILES_LIFETIME=600 \
  -e WHATSAPP_RESTART_ALL_SESSIONS=True \
  -e WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC=true \
  -e WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT=365 \
  -e WAHA_GOWS_DEVICE_HISTORY_SYNC_SUPPORT_GROUP_HISTORY=true \
  devlikeapro/waha:gows-<versão>
```

Observações:
- `WHATSAPP_FILES_LIFETIME=600`: o WAHA apaga a mídia baixada após 10 min. `REQUIRE_FULL_SYNC`: histórico completo (ver armadilhas).
- Só `message.any` é pedido no webhook (inclui as mensagens que **o próprio número** envia, pelo celular ou pela API). O receptor
  também trata `poll.vote` (voto em enquete) quando chega.
- **O webhook não traz `message.ack`** nessa configuração: a confirmação de entrega/leitura é obtida consultando o WAHA (seção 3.4).
- Painel e Swagger do WAHA ficam com usuário e senha, e a porta só escuta em `127.0.0.1`.

### 1.3 Vários números ("contas")

Cada número = **um container WAHA + um receptor + uma pasta de config**:

| Conta | Pasta de config | WAHA | Receptor |
|---|---|---|---|
| `principal` | `~/.infopro-hub/whatsapp/` | 3000 | 3101 |
| `pessoal` | `~/.infopro-hub/whatsapp-pessoal/` | 3002 | 3102 |
| `<conta>` (ex.: número de um projeto) | `~/.infopro-hub/whatsapp-<conta>/` | 3004… | 3104… |

`config.json` de cada pasta (permissão `600`, fora do git):

```json
{ "waha_url": "http://localhost:3000", "waha_api_key": "<CHAVE_WAHA>", "sessao": "default",
  "segredo_webhook": "<SEGREDO_WEBHOOK>", "porta": 3101, "conta": "principal",
  "transcrever": true, "baixar": ["audio"] }
```

- O mesmo script do receptor roda para todas as contas; a variável `WHATSAPP_PASTA` diz qual pasta usar.
- Cada mensagem gravada leva a coluna `conta`. Cada projeto (tabela `clientes`) tem `whatsapp_conta` dizendo **qual número ele usa**
  (null = principal). Fluxos e agente leem essa coluna.
- **Prefixo de id por conta**: o id de mensagem do WhatsApp pode se repetir entre números (o mesmo grupo nos dois). Então, fora da
  conta `principal`, o id guardado é `"<conta>:<id_original>"`. Antes de falar com o WAHA (citar, editar, baixar mídia) o prefixo é
  removido (`^[a-z0-9]+:(?=(true|false|voto)_)`).
- O worker descobre "quais contas esta máquina alcança" listando as pastas `whatsapp*/config.json` e só pega da fila pedidos dessas
  contas (`conta = ANY(...)`).
- Só **um Whisper** por máquina: o receptor principal transcreve os áudios de todas as contas (`transcrever: false` nos outros).

### 1.4 Login (QR / código)

- Endpoints WAHA usados: `GET /api/sessions/{s}` (status: `WORKING`, `SCAN_QR_CODE`, `STARTING`, `FAILED`, `STOPPED`),
  `POST /api/sessions/{s}/start|restart`, `GET /api/{s}/auth/qr` (imagem base64).
- O app desktop tem uma tela "Conectar WhatsApp": se `FAILED/STOPPED` religa a sessão; se `SCAN_QR_CODE` mostra o QR.
- Para conectar **à distância**, o pareamento por código (`/api/{s}/auth/request-code`) funcionou; mandar print de QR não funcionou.
- Logo após parear, a sessão pode travar em `STARTING` com "Keepalive timed out": **reiniciar a sessão** (sem logout) resolveu.

---

## 2. Recebimento (receptor)

Script único em Python (stdlib `http.server` + driver Postgres), **só lê**: nada nele envia mensagem.

### 2.1 Webhook

```
POST /webhook?k=<SEGREDO_WEBHOOK>
  - segredo errado → 403
  - responde 200 ANTES de processar (o WAHA não fica esperando)
  - event in ("message", "message.any") e payload.id → guardar(payload)
  - event == "poll.vote" → guardar_voto(payload)
```

### 2.2 `guardar(payload)` — regras importantes

1. **Conversa (`chat_id`) vem do próprio id da mensagem**: o formato é `true|false_<chat>_<msgid>[_<autor>]`. Nas mensagens enviadas
   pelo próprio número, o campo `to` às vezes vinha com o número do dono e a resposta caía na conversa errada. Usar o pedaço 2 do id
   e só cair em `to`/`from` se não der.
2. **LID → telefone**: o WhatsApp passou a mandar ids `...@lid` em vez do telefone. Converter com `GET /api/{s}/lids/{lid}` (campo
   `pn`) e guardar em cache; se falhar, grava o lid e tenta de novo na próxima. Sem isso a mesma pessoa vira duas conversas.
3. Ignora `status@broadcast`. Grupo = `@g.us`. Mensagem própria: `autor_id = 'eu'`.
4. Nome da conversa: grupos via `GET /api/{s}/groups/{id}` (`subject`, ou `Name` no GOWS); contatos via
   `GET /api/contacts?contactId=...` (`name`/`pushname`). Cache em memória.
5. Tipo: pelo mimetype da mídia (`audio/*` → `audio`, `image/*`, `video/*`), senão pelo tipo bruto (`chat`, `ptt`, `document`, `sticker`).
6. `INSERT ... ON CONFLICT (id) DO NOTHING` — o webhook pode repetir; o id é a chave.
7. `ack` só é gravado para mensagens próprias e se vier inteiro.
8. **Mídia**: o WAHA apaga o arquivo em ~10 min (`WHATSAPP_FILES_LIFETIME`). Por isso baixa **na hora** — mas, por padrão, **só
   áudio** (para transcrever). Fotos/vídeos/documentos ficam no celular e são baixados **no clique** (seção 3.5). Configurável
   com `"baixar": [...]`. Limite de 64 MB por arquivo.
9. Áudio antigo do histórico vem sem arquivo → fica sem transcrição (status null).

### 2.3 Votos de enquete viram texto

Um voto (`poll.vote`) é gravado como **mensagem de texto da pessoa** com o nome da opção escolhida (id `voto_<enquete>_<ts>`,
timestamp em ms convertido para s). É assim que o motor de fluxos "lê o botão" que o lead tocou. Voto do próprio número só vale
na conversa consigo mesmo (teste do fluxo).

### 2.4 Transcrição de áudio

- Thread separada; acorda por `Event` quando um áudio é baixado ou a cada 60 s.
- Fila = `transcricao_status IN ('pendente','transcrevendo') AND midia_arquivo IS NOT NULL ORDER BY enviada_em DESC`.
- Mac: `mlx-whisper` (large-v3-turbo). Linux: `faster-whisper` large-v3-turbo, CPU, `int8`, `vad_filter=True`
  (atenção: precisou fixar `av==15.1.0`).
- **Idioma fixo `pt`**: áudio curto fazia o Whisper "adivinhar" outro idioma.
- Um áudio por vez, com **trava de arquivo** compartilhada com outros trabalhos pesados da máquina; o modelo é **descarregado da
  memória** quando a fila esvazia.
- Se o banco cair, a thread **não morre**: espera e tenta de novo (antes, a queda matava a thread e os áudios ficavam
  "transcrevendo…" para sempre).

### 2.5 Rotas GET do receptor (todas exigem `?k=<SEGREDO_WEBHOOK>`)

| Rota | O que faz |
|---|---|
| `/midia/<arquivo>` | serve o arquivo guardado, com suporte a `Range` (player de áudio/vídeo); nome sanitizado (sem subir pasta) |
| `/foto/<chat_id>` | foto de perfil (`/api/contacts/profile-picture`), cache em disco 3 dias; "sem foto" lembrado por 1 dia |
| `/contato/<id>` | nome e telefone real de quem foi marcado com @ (resolve lid) |
| `/baixar/<id_msg>` | baixa no clique a mídia de uma mensagem (`GET /api/{s}/chats/{chat}/messages/{id}?downloadMedia=true`) |
| `/abrir/<id_msg>` | idem para documento, com o nome original |

Essas rotas são usadas pelo **app desktop** (que alcança o localhost). O navegador usa o caminho pela fila (seção 3).

### 2.6 Histórico antigo

O receptor só vê o que chega depois de conectar. Há um script avulso que puxa o histórico pelo WAHA
(`GET /api/{s}/chats/{chat}/messages?limit=...`) e grava com o mesmo `ON CONFLICT DO NOTHING`, e outro que tenta rebaixar mídias
recentes que ficaram sem arquivo (o WhatsApp só reenvia mídia recente).

---

## 3. Envio pela web (fila no banco + worker)

### 3.1 Princípio

- O navegador **nunca** fala com o WAHA e **nunca** vê a chave. Ele chama funções `SECURITY DEFINER` que validam e inserem em
  `whatsapp_saida`. A tabela tem só `SELECT` liberado (para a tela acompanhar).
- O **id do pedido é gerado no navegador** (`crypto.randomUUID()`, o mesmo id da bolha provisória). Se o mesmo id chegar de novo,
  a função retorna sem inserir: clique duplo ou retry não duplicam.
- O worker roda no servidor, numa thread com laço de **1 segundo**, na mesma conexão de banco reaproveitada.

### 3.2 Funções do banco (o que validam)

`whatsapp_web_enviar(p_id, p_conta, p_chat, p_texto, p_responder_a)`:
1. Usuário logado **e** (já existe mensagem dele nessa conta+conversa **ou** o chat é `55\d{10,11}@c.us` de um lead/comprador/contato
   de landing page de um projeto dele que usa esse número — `whatsapp_web_contato_do_projeto`).
2. Texto de 1 a 4000 caracteres (trim).
3. Mensagem citada tem de ser da mesma conversa.
4. Id repetido → `RETURN` (idempotente).
5. **Limite: 20 pedidos por minuto por usuário.**
6. Limpa pedidos com mais de 7 dias e insere com `estado = 'pendente'`.

Outras: `whatsapp_web_editar` (só texto próprio, até **15 min** — limite do WhatsApp), `whatsapp_web_enviar_pronta` (arquivo
salvo; valida que a URL assinada é do bucket certo e do caminho certo), `whatsapp_web_cancelar` (a tela desistiu: só cancela o que
**ainda está pendente** e devolve o estado final), `whatsapp_web_fotos`, `whatsapp_web_midia`, `whatsapp_web_abrir`.

### 3.3 Loop do worker (pseudocódigo fiel ao código)

```python
def enviar_fila(q, commit, contas, limite=5):
    # 1) pedido velho NÃO sai atrasado
    UPDATE whatsapp_saida SET estado='falhou', erro='O servidor não pegou a mensagem a tempo'
     WHERE estado='pendente' AND criada_em < now() - interval '3 minutes'
    # 2) envio interrompido no meio NÃO é repetido: vira falha "não dá para saber"
    UPDATE whatsapp_saida SET estado='falhou', erro='Não dá para saber se saiu. Confira a conversa antes de mandar de novo'
     WHERE estado='enviando' AND atualizada_em < now() - interval '3 minutes'
    commit()
    for _ in range(limite):
        # 3) pega UM, marcando 'enviando' ANTES de mandar (commit já) — se o processo cair, ele não é repetido
        r = UPDATE whatsapp_saida SET estado='enviando', atualizada_em=now()
             WHERE id = (SELECT id FROM whatsapp_saida WHERE estado='pendente' AND conta = ANY(contas)
                         ORDER BY criada_em LIMIT 1 FOR UPDATE SKIP LOCKED)
             RETURNING id, conta, chat_id, texto, responder_a, user_id, editar_id, arquivo
        commit()
        if not r: return
        # 4) conversa nova: descobre o id certo no WhatsApp (nono dígito) — None = número sem WhatsApp
        if not existe_mensagem(user_id, conta, chat_id):
            certo = GET /api/contacts/check-exists?phone=<digitos>&session=<s>   # numberExists, chatId/pn
            if not certo: marcar falhou ("Esse número não tem WhatsApp"); continue
            UPDATE whatsapp_saida SET chat_id = certo   # a tela passa a usar este id
        try:
            if editar_id:  PUT /api/{s}/chats/{chat}/messages/{id_sem_prefixo} {"text": texto}
                           e SÓ ENTÃO atualiza whatsapp_mensagens.texto/editada_em
            elif arquivo:  sendImage | sendVideo | sendFile com {"file": {"mimetype","filename","url"}, "caption"}
            else:          POST /api/sendText {"session","chatId","text","reply_to"?}
            estado = 'enviado'
        except Exception as e:
            estado, erro = 'falhou', motivo_da_falha(e)   # nunca re-tenta
        UPDATE whatsapp_saida SET estado, erro
        commit()
```

`motivo_da_falha`: HTTP de erro → "O WhatsApp recusou o envio (código)"; conexão recusada → "O WhatsApp do servidor está
desligado"; **timeout → "Não dá para saber se saiu. Confira a conversa antes de mandar de novo"**.

A mensagem enviada **volta pelo webhook** (`message.any`, `fromMe`) e aparece na conversa como as outras; a tela tira a bolha
provisória quando a real chega.

### 3.4 Confirmação de entrega/leitura (ack)

- Coluna `whatsapp_mensagens.ack`: `-1` erro, `1` enviada, `2` entregue, `3` lida, `4` áudio ouvido, `NULL` = não sabemos.
- **Regra da tela: nunca pintar de azul sem `ack >= 3`.** Sem informação e com mais de 10 min, não desenha risquinho nenhum
  (um risco só pareceria "não chegou").
- Como o webhook não manda ack, o worker (a cada 5 s, até 6 conversas por rodada) consulta
  `GET /api/{s}/chats/{chat}/messages?limit=40&downloadMedia=false` das conversas **particulares** com mensagem própria dos últimos
  3 dias ainda sem leitura (grupo fica de fora: lido por um não é lido por todos).
- Frequência por idade: < 1 h a cada 15 s; < 1 dia a cada 3 min; depois a cada 15 min. As recentes vão na frente, mas **sempre
  sobra uma vaga para as antigas** (antes, com ~200 conversas na fila, a mensagem recém-enviada demorava minutos).
- O casamento é pelo 3º pedaço do id (`true_<chat>_<código>`), que não muda quando o chat vira `@lid`. Só atualiza se o novo ack
  for maior.

### 3.5 Mídia pela web

Fluxo de **pedido** (o arquivo está no servidor/WAHA, não no Storage):
1. Tela chama `whatsapp_web_midia(id_msg)` (só dono; limite 120/min; erro pode ser repedido após 10 s) → linha `pendente` em
   `whatsapp_midia_web`.
2. Thread de mídia **separada** (subir vídeo não pode segurar o envio de texto): usa o arquivo já baixado ou busca no WAHA
   (`downloadMedia=true`); limite 50 MB.
3. Gera caminho aleatório `<user_id>/<hex40>.<ext>`, **grava o caminho na fila antes**, e sobe no bucket privado `whatsapp-midia`
   usando **só a chave pública (anon)**: a policy de Storage só aceita INSERT anônimo num nome que esteja anotado na fila como
   `pendente` (`whatsapp_midia_vaga(name, 'pendente')`). O servidor não precisa da service key para isso.
4. Marca `pronta`; a tela gera URL assinada (1 h) e mostra/baixa.
5. Limpeza horária: o que subiu há mais de 7 dias é marcado `apagar` e removido (a policy de DELETE anônimo só vale para `apagar`).

Fotos de perfil: `whatsapp_web_fotos(conta, chats[])` (até 60 por chamada) devolve as que existem e enfileira as que faltam ou têm
mais de 3 dias; o worker pede ao receptor (`/foto/`) e grava JPEG em base64 (até 200 KB) em `whatsapp_fotos`. Falha passageira
**não apaga** a foto anterior. No navegador, pedidos que chegam juntos em 150 ms vão num lote só.

### 3.6 Mensagens prontas (canned replies)

- Tabela `whatsapp_prontas` (por dono e por número): título, texto e/ou arquivo (até 50 MB) no bucket **privado**
  `whatsapp-prontas`, na pasta `<user_id>/`. Um trigger impede apontar arquivo fora da própria pasta.
- Variáveis `{nome}` e `{saudacao}` são preenchidas **na tela** e o texto aparece no campo antes de enviar; sem nome, o envio fica
  travado até preencher.
- No envio, o navegador gera **URL assinada de 15 min** e passa para `whatsapp_web_enviar_pronta`, que confere o prefixo exato
  da URL. O worker manda a **URL** ao WAHA (não base64): o WAHA tem limite de ~50 MB no corpo e arquivos > ~37 MB estouram em base64.
- `servidor:<nome>` = arquivo colocado direto no disco do servidor (só admin cria). O worker o serve numa porta efêmera em
  `127.0.0.1` com nome aleatório, **aberta só durante o envio**.

### 3.7 App desktop (atalho)

No app Tauri, texto em conversa existente, áudio gravado, arquivo arrastado, reações, encaminhar, apagar e troca de perfil vão
**direto ao WAHA** por comandos Rust (`/api/sendText`, `sendVoice` com `convert: true`, `sendImage`, `sendVideo`, `sendFile`,
`PUT /api/{s}/profile/name|status|picture`). O corpo vai por arquivo temporário e a chave por config do curl (nenhum dos dois na
linha de comando). Conversa nova e mensagens prontas sempre passam pela fila. Para replicar só na web, ignore este caminho.

---

## 4. Tela de conversas (React)

Componente principal: lista + conversa + painel lateral, com `ContaWhatsapp` em contexto (qual número está aberto).

- **Lista**: RPC `whatsapp_conversas(p_limite, p_conta)` (`DISTINCT ON (chat_id)` = última mensagem de cada conversa + contagem),
  ordenada por `ultima_em`. Risquinhos da lista: busca separada dos acks das próprias mensagens dos últimos 3 dias.
- **Ao vivo**: `supabase.channel(<nome único com random>).on('postgres_changes', {table: 'whatsapp_mensagens'})`. Cada tela tem
  canal **com nome único** (com nome igual, fechar uma guia derrubava o canal das outras) e as novidades entram numa **fila**
  (duas mensagens no mesmo instante não se perdem). Filtra por `conta` no cliente. RLS garante que só chegam as do dono.
- **Não lidas**: guardadas em `localStorage` (última vez que abriu cada conversa); o contador conta as mensagens recebidas depois
  disso e depois da última resposta própria.
- **Bolha provisória**: ao enviar aparece com relógio; vira ✓ quando a fila diz `enviado`; a real chega pelo realtime.
  A tela espera até 60 s (190 s para arquivo); se desistir, chama `whatsapp_web_cancelar` — só cancela se ainda estava pendente,
  para nunca existir "mensagem que falhou" saindo depois.
- **Editar** (até 15 min, só texto próprio), **responder citando**, copiar, encaminhar/reagir/apagar (desktop).
- **Áudio**: mostra a transcrição; mídia por clique (desktop pelo receptor, web pela fila).
- **Arquivar e pastas**: tabelas `whatsapp_organizacao` (arquivada, pasta por conversa) e `whatsapp_pastas`, por número; só
  afetam o Hub, não o celular.
- **Ficha do contato**: clicar no rosto abre a lateral com a origem do lead (quiz, respostas, UTM, compra), ligando pelo
  **telefone normalizado** (`fone_br`: DDD + 8 últimos dígitos, ignora +55 e o nono dígito) nos projetos que usam aquele número.
- **Abrir conversa a partir do lead**: telefone do lead no painel do quiz → `whatsapp_web_abrir(cliente, telefone)` devolve a
  conversa existente ou uma "nova" (`55<digitos>@c.us`) se for lead/comprador do projeto.
- **Aviso global** de mensagem nova em qualquer tela do Hub (só particular, só de outra pessoa, recente, e não para os números
  pessoais do dono).
- **Etiquetas/alertas** na lista: "esperando sua resposta há X", "parece insatisfeito", detecção de quem é da equipe (autor que
  fala em 3+ grupos de clientes nas últimas 3 semanas).
- **Camada de embaixador**: para o dono, marca quais contatos são de qual afiliado (`whatsapp_contatos_de_embaixador`).
- **Configurações do número**: perfil (nome/recado/foto), QR, som de notificação e os interruptores das mensagens automáticas
  (lista o texto de cada fluxo na ordem e avisa o que acontece ao ligar).

Tags de lead: tabela `quiz_lead_tags` (por lead, minúsculas, até 40 caracteres). Usadas pelos fluxos (bloco Tag, condição, gatilho)
e a tag reservada **`nao-receber`** tira a pessoa de qualquer disparo automático (e bloqueia envio do afiliado).

---

## 5. Automações

### 5.1 Fluxos de mensagem (`whatsapp_fluxos` + `whatsapp_fluxo_execucoes`)

- O desenho é um **grafo JSON** `{nos:[{id,tipo,x,y,dados}], ligacoes:[{de,saida,para}]}` (mesmo editor do fluxo do Instagram).
  Tipos de bloco: `inicio`, `mensagem` (texto + botões de resposta e/ou links + mídia opcional), `midia`, `esperar` (minutos),
  `condicao`, `tag` (pôr/tirar), `fim`.
- Uma **execução** = a caminhada de UM lead por um fluxo. Estados: `iniciar → rodando → aguardando_resposta | aguardando_tempo →
  fim | parado | pausado | erro`. O app só **cria** execuções em `iniciar` (policy confere: fluxo ativo do mesmo projeto, lead do
  mesmo projeto) e só pode mudar para `pausado`, `parado`, `rodando`. O resto é do robô.
- **Botões**: número comum não tem botão. 2 a 12 respostas com título ≤ 100 caracteres viram **enquete** do WhatsApp
  (`/api/sendPoll`); senão viram lista "1) … 2) … Responda com o número". A resposta casa por número, título exato ou título como
  palavra; o que não casar vai para a saída `outro`.
- **Debounce de 8 s** (espera o lead terminar de digitar); voto em enquete responde rápido ("digitando…" curto).
- Variáveis: `{nome}`, `{nome_completo}`, `{perfil}`, `{email}`, `{whatsapp}`; o que não existe some sem deixar vírgula sobrando.
  `{cupom_do_dia}`: se não houver cupom cadastrado para o dia, o fluxo **para com erro** em vez de prometer desconto sem cupom.
- Condições: "respondeu?", "texto contém palavra", e do negócio: **comprou** (venda sem reembolso com e-mail ou telefone do lead),
  **foi ao checkout**, **tem tag**, **perfil do quiz**.
- Mídia: `sendImage` (foto), `sendVoice` com `convert: true` (áudio vira mensagem de voz, sem legenda — o texto vai depois),
  `sendVideo` com `convert: true`, `sendFile` (PDF/GIF). Arquivos ficam num bucket **público** (`fluxo-midias`), pasta do dono.
- **Gatilhos** (`gatilho`): `manual` (botão "Iniciar fluxo" no chat do lead), `virou_lead`, `lead_sem_compra`,
  `checkout_sem_compra`, `comprou` (cada um com espera em minutos e quiz opcional), `tag`.
  - Só leads criados **depois** de o fluxo ser ligado (`ativado_em`, setado por trigger ao ligar ou trocar o gatilho) — não dispara
    em cima da base antiga. Exceção: gatilho `tag` vale para a base inteira (a tela avisa antes de ligar).
  - Cada lead entra **uma vez** por gatilho (índice único parcial `(fluxo_id, resposta_id) WHERE origem='gatilho'`) e **não entra**
    se já houver outro fluxo andando para ele.
  - **No máximo 10 leads por rodada** por fluxo; os gatilhos são olhados a cada 20 s.
  - Fluxo de "ainda não comprou": se a pessoa comprar no meio, ele **para sozinho**.
  - Se uma versão do quiz tem fluxo próprio com o mesmo gatilho, o fluxo geral não pega aquele lead.
- **Quem chamou pelo botão de dúvida** da oferta (mensagem pré-escrita reconhecida pelas 6 primeiras palavras, últimas 48 h): ganha
  uma tag, os fluxos automáticos param e o agente de IA é pausado para esse contato.
- Concorrência: trava por linha (`UPDATE ... SET trava_ate = now() + 6 min WHERE ... AND (trava_ate IS NULL OR trava_ate < now())
  RETURNING`). Cada lead anda na sua **thread** (um envio leva ~25 s com "digitando…" e mídia): 4 vagas para respostas, 2 para
  inícios/esperas. No boot, `reenfileirar()` solta as travas. Proteção contra laço: no máximo 40 blocos seguidos.
- Ao começar: confere o número (`check-exists`), **pausa o agente de IA** desse lead (os dois não falam juntos), soma `disparos`.
- Fluxo já começado **continua no número em que começou** (se o projeto trocar de número, as respostas chegam na conversa antiga).
- **Envia 24 h por dia** (decisão do negócio: lead que chega de madrugada recebe na hora). O agente de IA, ao contrário, só
  escreve das 7h às 23h (Brasília).
- Se o dono escrever na conversa, o fluxo **não para** (desde 19/11); parar só pelo botão. Teste no próprio número: o que o dono
  escreve ali conta como resposta do lead, exceto o que for igual ao que o robô acabou de mandar.
- Taxa de leitura dos fluxos: a cada ~5 min confere no WAHA quais mensagens dos fluxos foram lidas (`lida: false` só após 2 h).
- Tudo que o robô envia também é registrado em `quiz_abordagens` (histórico do lead).

### 5.2 Agente de IA (X1)

- **Inteligência por projeto** em `agentes_whatsapp.config` (JSON: produto, ofertas, objetivo, tom, etapas, pode/não pode,
  objeções, perfis do quiz, quando chamar humano, e `comportamento` de digitação). É montada numa conversa com o Claude
  (`agente_whatsapp_pedidos`, tipo `construir`) e testada em modo `simular` (o dono faz o papel do lead). A IA nunca inventa preço,
  prazo, garantia ou link.
- **Conversa automática** (`x1_agente_conversas`): clicar "Abordar" cria a linha em `abordar`; o robô escreve a abertura, depois lê
  o que o lead manda (de `whatsapp_mensagens`, a partir de um `cursor_em`) e responde.
- **Aprovação humana** (padrão ligado, `exigir_aprovacao`): em vez de enviar, grava uma proposta em `x1_agente_propostas`; o dono
  edita/aprova/descarta. Se o lead escrever de novo antes da aprovação, a proposta vira `substituida` e é refeita.
- Para sozinho quando: a IA responde `[CHAMAR_HUMANO]`; o dono escreve por conta própria (texto que não bate com o que o robô
  mandou → "você assumiu"); lead `convertido`; > **80 mensagens** no lead; > **14 mensagens/hora** na conversa; erro do WhatsApp.
  Chave geral por projeto: `agentes_whatsapp.automatico`.
- Debounce de **12 s**; se o lead escrever **enquanto** a IA gerava a resposta, descarta e refaz (até 3 vezes) com o histórico novo;
  durante o envio em partes, se chegar mensagem nova, interrompe o resto.
- Raciocínio da IA fica em `x1_agente_raciocinio` (o lead nunca vê; separado por um marcador `[[RACIOCINIO]]`).
- Retomar após pausa move o cursor para "agora" (trigger), para o que ficou sem resposta não virar rajada.

### 5.3 Envio "humano" (anti-ban) — usado por fluxos e agente

```python
COMPORTAMENTO_PADRAO = {"separar": True, "pausa": True, "pausa_min_s": 1.5, "pausa_max_s": 7, "ms_por_letra": 40}
for parte in partes:                      # resposta dividida em várias mensagens curtas
    if parar(): break                     # lead escreveu algo novo
    POST /api/startTyping                 # "digitando…" (falha é ignorada)
    sleep(clamp(1.2 + len(parte) * ms_por_letra/1000, pausa_min_s, pausa_max_s))
    if repetida(parte, ultimas_enviadas_no_chat): continue   # guarda final contra duplicata
    POST /api/sendText
    POST /api/stopTyping
```

### 5.4 Limites e precauções encontrados no código

| Onde | Limite |
|---|---|
| Fila da web (`whatsapp_web_*`) | 20 pedidos/min por usuário; pedido não pego em 3 min falha; nunca reenvia |
| Mídia pela web | 120 pedidos/min; 50 MB |
| Afiliado (embaixador) | 10/min, 200/dia, **30 pessoas novas/dia**; respeita `nao-receber`; trava por advisory lock |
| Gatilhos de fluxo | 10 leads por rodada por fluxo; uma entrada por lead; não em cima da base antiga |
| Agente de IA | 80 mensagens por lead, 14/hora por conversa, só 7h–23h, debounce 12 s |
| Todos | "digitando…" proporcional ao texto; checagem de repetidas; conferência `check-exists` antes do 1º contato |

Não há um módulo de "disparo em massa" para listas arbitrárias: o envio em volume acontece só pelos gatilhos dos fluxos (com os
limites acima). O próprio doc do produto à parte (ZapCut) registra: WAHA é não oficial, há risco de bloqueio; para escala, migrar
para a API oficial.

---

## 6. Segurança e permissões

- **Segredos fora do app**: chave do WAHA, segredo do webhook e senha do painel ficam só em `config.json` (600) no servidor. O
  navegador não tem nenhum deles. O webhook e as rotas do receptor exigem `?k=<segredo>`. As portas do WAHA e do receptor só
  escutam em `127.0.0.1`; o desktop chega por túnel SSH. (Um segredo de webhook já precisou ser trocado porque apareceu num print.)
- **Quem grava as mensagens** é o receptor, com conexão de administrador do Postgres. Para `authenticated`:
  `REVOKE ALL` e depois só `SELECT, DELETE` em `whatsapp_mensagens`, com policy `user_id = auth.uid()`.
- **Filas** (`whatsapp_saida`, `whatsapp_fotos`, `whatsapp_midia_web`): RLS ligada, sem INSERT/UPDATE para o app; escrever só pelas
  funções `SECURITY DEFINER` com `SET search_path = public`, `REVOKE ... FROM PUBLIC, anon` e `GRANT EXECUTE ... TO authenticated`.
  Funções auxiliares sensíveis (`whatsapp_web_contato_do_projeto`, `embaixador_contatos_base`) não têm EXECUTE para ninguém do app:
  só são chamadas por dentro de outras funções.
- **Conversa nova só com quem é do negócio**: lead do quiz, comprador ou contato de landing page de um projeto do próprio dono,
  pelo número daquele projeto. Os números pessoais do dono não abrem conversa nova pela web.
- **Afiliados (embaixadores)** nunca tocam nas tabelas: só funções `embaixador_wa_*`. Ele vê **apenas** telefones cuja **primeira
  chegada no projeto** foi pelo link dele (`utm_content = aff_<código>`), e só as mensagens **a partir daquela chegada** (2 min de
  folga); quem já era comprador ou já conversava antes fica de fora. Envio só texto, pela mesma fila (`whatsapp_saida.embaixador_id`),
  com limites próprios.
- **Equipe**: fluxos, execuções, tags e agente usam as funções de time (`team_row_allowed`, `team_stamp_owner`) com GRANTs por
  coluna (ex.: o app pode mudar `estado/motivo` de uma execução, mas não `no_atual`, `cursor_em` etc.). As mensagens em si são
  só do dono do número.
- **Storage**: `whatsapp-prontas` e `whatsapp-midia` privados, pasta = `auth.uid()`; o servidor sobe mídia com a chave pública
  **apenas** em caminhos anotados na fila (policy com função `whatsapp_midia_vaga`). `fluxo-midias` é público de propósito
  (o WhatsApp precisa abrir a URL).

---

## 7. Modelo de dados

| Tabela | Colunas-chave | Para quê |
|---|---|---|
| `whatsapp_mensagens` | `id text PK` (id do WhatsApp, prefixado por conta), `user_id`, `conta`, `chat_id`, `chat_nome`, `eh_grupo`, `autor_id`, `autor_nome`, `de_mim`, `tipo` (texto/audio/imagem/video/documento/figurinha), `texto`, `midia_tipo`, `midia_arquivo`, `transcricao`, `transcricao_status`, `responde_a`, `ack`, `editada_em`, `enviada_em`, `recebida_em` | todas as mensagens de todos os números; realtime ligado |
| `whatsapp_saida` | `id uuid PK` (vem do navegador), `user_id`, `conta`, `chat_id`, `texto`, `responder_a`, `editar_id`, `arquivo jsonb`, `embaixador_id`, `estado` (pendente/enviando/enviado/falhou), `erro`, `criada_em`, `atualizada_em` | fila de envio (texto, edição, arquivo) |
| `whatsapp_fotos` | PK `(user_id, conta, chat_id)`, `foto` (base64), `pedida_em`, `buscada_em` | fotos de perfil pedidas pela web |
| `whatsapp_midia_web` | `mensagem_id PK`, `user_id`, `conta`, `estado` (pendente/pronta/erro/apagar), `caminho`, `erro` | mídia sob demanda para o navegador |
| `whatsapp_prontas` | `user_id`, `conta`, `titulo`, `texto`, `arquivo_path/nome/tipo/tamanho` | mensagens prontas e arquivos de sempre |
| `whatsapp_pastas`, `whatsapp_organizacao` | `(user_id, conta, chat_id)`, `arquivada`, `pasta_id` | arquivar e organizar conversas no Hub |
| `whatsapp_fluxos` | `cliente_id`, `nome`, `ativo`, `grafo jsonb`, `gatilho`, `gatilho_espera_min`, `gatilho_quiz_id`, `gatilho_tag`, `ativado_em`, `disparos` | definição dos fluxos |
| `whatsapp_fluxo_execucoes` | `fluxo_id`, `resposta_id` (lead), `chat_id`, `conta`, `no_atual`, `estado`, `proximo_em`, `cursor_em`, `enviados_recentes text[]`, `historico jsonb`, `motivo`, `trava_ate`, `origem` | um lead andando num fluxo |
| `quiz_lead_tags` | `resposta_id`, `tag`, `origem`, UNIQUE `(resposta_id, tag)` | tags de lead |
| `agentes_whatsapp` | `cliente_id PK`, `config jsonb`, `automatico`, `exigir_aprovacao` | inteligência e interruptores do agente |
| `agente_whatsapp_pedidos` | `tipo` (construir/simular), `mensagem`, `historico`, `status`, `resposta`, `config` | conversa para montar/testar a inteligência |
| `x1_agente_conversas` | `resposta_id UNIQUE`, `chat_id`, `conta`, `estado`, `enviadas`, `recebidas`, `cursor_em`, `enviados_recentes`, `trava_ate` | agente conversando com um lead |
| `x1_agente_propostas`, `x1_agente_raciocinio` | mensagens propostas, status, raciocínio | aprovação humana e painel de explicação |
| `clientes.whatsapp_conta` | text | qual número cada projeto usa |
| `whatsapp_painel` | `cards`, `historico`, `respondidos` (jsonb) | painel de respostas sugeridas a mentorados (rotina do Claude que lê o banco) |

Funções: `whatsapp_conversas`, `whatsapp_web_enviar`, `whatsapp_web_editar`, `whatsapp_web_enviar_pronta`, `whatsapp_web_cancelar`,
`whatsapp_web_fotos`, `whatsapp_web_midia`, `whatsapp_web_abrir`, `whatsapp_web_contato_do_projeto`, `whatsapp_midia_vaga`,
`fone_br`, `embaixador_wa_conversas|mensagens|enviar`, `whatsapp_contatos_de_embaixador`.

---

## 8. Como replicar em outro projeto

### 8.1 Versão mínima (1 número, 1 dono)

**Passo 1 — WAHA.** Num servidor Linux com Docker, suba o container da seção 1.2 (porta em `127.0.0.1`, volume de sessão,
`WAHA_API_KEY`, `WHATSAPP_HOOK_URL` apontando para o receptor com `?k=<segredo>`, `WHATSAPP_HOOK_EVENTS=message.any`,
`REQUIRE_FULL_SYNC` **antes** de escanear). Escaneie o QR pelo painel do WAHA (via túnel SSH) ou por uma tela sua usando
`/api/{s}/auth/qr`. Confirme `GET /api/sessions/default` → `WORKING`.

**Passo 2 — Tabela de mensagens.**

```sql
CREATE TABLE public.whatsapp_mensagens (
  id text PRIMARY KEY,
  user_id uuid NOT NULL,
  conta text NOT NULL DEFAULT 'principal',
  chat_id text NOT NULL,
  chat_nome text,
  eh_grupo boolean NOT NULL DEFAULT false,
  autor_id text, autor_nome text,
  de_mim boolean NOT NULL DEFAULT false,
  tipo text NOT NULL DEFAULT 'texto',
  texto text, midia_tipo text, midia_arquivo text,
  transcricao text,
  transcricao_status text CHECK (transcricao_status IN ('pendente','transcrevendo','pronta','erro')),
  responde_a text,
  ack smallint,
  editada_em timestamptz,
  enviada_em timestamptz NOT NULL,
  recebida_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.whatsapp_mensagens (user_id, conta, chat_id, enviada_em DESC);
ALTER TABLE public.whatsapp_mensagens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_mensagens FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_mensagens TO authenticated;
CREATE POLICY dono_le ON public.whatsapp_mensagens FOR SELECT TO authenticated USING (user_id = auth.uid());
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_mensagens;

CREATE FUNCTION public.whatsapp_conversas(p_conta text DEFAULT 'principal')
RETURNS TABLE (chat_id text, chat_nome text, eh_grupo boolean, ultima_em timestamptz, ultima_de_mim boolean,
               ultima_tipo text, ultima_texto text, total bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT DISTINCT ON (m.chat_id) m.chat_id, m.chat_nome, m.eh_grupo, m.enviada_em, m.de_mim, m.tipo,
         coalesce(m.texto, m.transcricao), count(*) OVER (PARTITION BY m.chat_id)
    FROM whatsapp_mensagens m
   WHERE m.user_id = auth.uid() AND m.conta = p_conta
   ORDER BY m.chat_id, m.enviada_em DESC
$$;
GRANT EXECUTE ON FUNCTION public.whatsapp_conversas(text) TO authenticated;
```

**Passo 3 — Receptor.** Servidor HTTP pequeno (qualquer linguagem) com `POST /webhook?k=`: valida o segredo, responde 200, e
faz o `guardar()` da seção 2.2 com `INSERT ... ON CONFLICT (id) DO NOTHING`. Grave com uma conexão de serviço (fora do alcance do
app) e o `user_id` do dono. Rode como serviço com reinício automático.

**Passo 4 — Fila de saída + função.**

```sql
CREATE TABLE public.whatsapp_saida (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL, conta text NOT NULL, chat_id text NOT NULL,
  texto text NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  responder_a text,
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente','enviando','enviado','falhou')),
  erro text,
  criada_em timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.whatsapp_saida (criada_em) WHERE estado IN ('pendente','enviando');
ALTER TABLE public.whatsapp_saida ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_saida FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_saida TO authenticated;
CREATE POLICY dono_le ON public.whatsapp_saida FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE FUNCTION public.whatsapp_web_enviar(p_id uuid, p_conta text, p_chat text, p_texto text, p_responder_a text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_texto, ''), E' \t\r\n');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM whatsapp_mensagens m
       WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat) THEN
    RAISE EXCEPTION 'Só o dono do número responde por aqui';
  END IF;
  IF t = '' OR length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter de 1 a 4000 letras'; END IF;
  IF EXISTS (SELECT 1 FROM whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;          -- idempotente
  IF (SELECT count(*) FROM whatsapp_saida s WHERE s.user_id = auth.uid()
        AND s.criada_em > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  INSERT INTO whatsapp_saida (id, user_id, conta, chat_id, texto, responder_a)
  VALUES (p_id, auth.uid(), p_conta, p_chat, t, p_responder_a);
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_web_enviar(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_enviar(uuid, text, text, text, text) TO authenticated;
-- + whatsapp_web_cancelar(p_id): UPDATE ... SET estado='falhou' WHERE id=p_id AND user_id=auth.uid() AND estado='pendente'; RETURN estado
```

**Passo 5 — Worker.** Processo no mesmo servidor do WAHA, laço de 1 s, implementando o `enviar_fila` da seção 3.3 (as duas
limpezas de 3 min, `FOR UPDATE SKIP LOCKED`, marcar `enviando` com commit **antes** do POST, nunca re-tentar, timeout = "não dá
para saber"). Reaproveite **uma** conexão de banco por thread.

**Passo 6 — Tela.** Lista via `rpc('whatsapp_conversas')`, conversa via `from('whatsapp_mensagens').select().eq(chat_id)`,
realtime com canal de nome único, envio = `rpc('whatsapp_web_enviar', {p_id: uuid})` + polling de `whatsapp_saida` a cada 1 s
até `enviado`/`falhou` (60 s) e `whatsapp_web_cancelar` ao desistir. Bolha provisória com relógio.

### 8.2 Extras, em ordem de valor

1. **Transcrição de áudio** (seção 2.4): baixar o áudio no webhook (antes dos 10 min), fila por `transcricao_status`, Whisper com
   idioma fixo.
2. **Acks reais** (seção 3.4) — se o seu WAHA mandar `message.ack` no webhook, prefira isso ao polling.
3. **Conversa nova com lead**: `fone_br` + checagem "é lead/cliente meu" na função + `check-exists` no worker.
4. **Mídia sob demanda** e **fotos de perfil** (seção 3.5), **prontas** (3.6), **editar** (via fila, só muda o texto guardado
   depois que o WhatsApp aceitar).
5. **Multi-número** (seção 1.3): coluna `conta`, um WAHA + receptor por número, prefixo de id, `clientes.whatsapp_conta`.
6. **Fluxos** (5.1) e **gatilhos de negócio**; depois **agente de IA** com aprovação humana (5.2).
7. **Acesso restrito para terceiros** (afiliados) só por funções que recortam por origem do lead (seção 6).

### 8.3 Armadilhas aprendidas (com a data em que apareceram)

- **Nunca reenviar automaticamente** (30/11). Marque `enviando` antes de chamar o WAHA; se o processo cair ou der timeout, vira
  falha com "confira a conversa". Pedido que ficou 3 min sem ser pego também falha (não sai atrasado).
- **Histórico completo só no pareamento** (`WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC=true` + limite de dias). Mudar depois só vale
  desconectando e escaneando o QR de novo.
- **LID vs telefone** (13–24/10): converta `@lid` → `pn` antes de gravar, senão a mesma pessoa vira duas conversas e o nome some.
  O código da mensagem (3º pedaço do id) não muda com lid — use-o para casar acks.
- **Chat da mensagem própria**: derive do id (`true_<chat>_...`), não do `to` (13/10: respostas caíam na conversa do próprio dono).
- **Ids repetidos entre números**: prefixe com a conta (20/10) e retire o prefixo ao falar com o WAHA.
- **Nono dígito** (BR): `check-exists` devolve o id certo; mandar para o id errado dá erro 500. Para comparar telefones use
  DDD + 8 últimos dígitos.
- **Mídia some do WAHA em ~10 min**: baixe no webhook o que precisa (áudio) e o resto sob demanda; o WhatsApp só reenvia mídia
  recente.
- **Arquivo grande**: mande URL ao WAHA, não base64 (limite ~50 MB de corpo; > ~37 MB estoura).
- **Conexões de banco**: serviços com conexão parada encheram o pooler de sessão (15 vagas) e o receptor **perdeu mensagens**
  ("max clients reached", 19/10). Use o pooler de **transação** para conexões longas e reaproveite uma por thread; teste com
  `SELECT 1` se ficou parada > 30 s.
- **Thread que morre com o banco fora** (19/10): todo laço de worker precisa de `try/except` + espera + nova tentativa.
- **Realtime**: canal com nome único por tela e fila de novidades (26/10).
- **Áudio curto em outro idioma**: fixe `language="pt"`.
- **Azul só com ack ≥ 3** (30/11): "os dois azuizinhos precisam ser verdadeiros".
- **Certificados**: no Mac o Python não achava a CA (usar `certifi`); na VPS o arquivo não existia e nenhuma foto baixava (30/11) —
  usar certifi se existir, senão o padrão do sistema.
- **Sessão em `STARTING` após parear** ("Keepalive timed out"): reiniciar a sessão, sem logout.
- **Código novo no worker** só vale depois de reiniciar o serviço que roda o laço (no nosso caso, o ouvinte na VPS).
- **Horário**: decisão de negócio. Fluxos enviam 24 h (27/11); agente de IA respeita 7h–23h.

---

## 9. Pontos não confirmados neste guia

- A versão exata da imagem WAHA usada na VPS (o script do Mac fixa `gows-arm-2026.9.2`; a VPS usa a equivalente `gows-2026.9.2`,
  segundo as notas de migração).
- O nome exato da rota de pareamento por código (`/api/{s}/auth/request-code`) vem de nota operacional, não do código.
- Se o WAHA envia `message.ack` com outra configuração de `WHATSAPP_HOOK_EVENTS` — aqui não foi usado; o código consulta o ack por
  polling.
