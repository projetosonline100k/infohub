# ZapCut (produto à parte)

A pessoa manda um vídeo falado no WhatsApp do ZapCut, escolhe o estilo (Destaque, Limpo, Impacto, Só cortes) e recebe editado. Depois pede ajustes conversando. Usa o Claude **dela** (chave da API da Anthropic; login/assinatura do claude.ai não é permitido para produtos de terceiros).

## Peças
- Página própria: `/zapcut` (`zapcut.html`, `src/zapcut/`, build separado `vite.zapcut.config.ts`). Um domínio que comece com `zapcut.` cai nela (`vercel.json`).
- Banco (`20261202180000_zapcut.sql`): `zapcut_contas`, `zapcut_videos`, `zapcut_mensagens`, `zapcut_config`. Sem policy: a página só usa as funções `zapcut_*` com o segredo do link; a chave da pessoa fica no Vault. Quem usa não vira usuário do Hub.
- Servidor: `scripts/zapcut/` — `servico.py` (WhatsApp e fila), `conversa.py` (regras), `cerebro.py` (Claude sem ferramenta nenhuma, saída em JSON conferida), `editar.py` (transcrição, cortes, legendas, ffmpeg). WAHA próprio `waha-zapcut` (3005), serviço `infopro-zapcut` (3105).

## Número pessoal (como está desde 02/12/2026)
O número ligado é o do dono do Hub, por enquanto (depois: API oficial). Com `numero_pessoal`, o ZapCut só entra numa conversa quando a mensagem inteira é "zapcut" ou "oi, zapcut"; fecha sozinho depois de 2 h paradas, com "sair" ou quando o dono responde à mão. O que não é para ele não é guardado nem respondido. Na conversa do dono consigo mesmo vale a mesma regra.

## Modo adm (Hub → Administração → ZapCut, `/admin/zapcut`)
Só o administrador (funções `zapcut_admin_*`, migração `20261202200000_zapcut_admin.sql`, tela `src/pages/AdminZapCut.tsx`). Mostra o sinal do serviço, números, pessoas, vídeos e conversa; bloqueia, cancela e refaz (arquivo dura 2 dias). Por pessoa (`zapcut_contas.preferencias`, aplicadas em `editar.py`): estilo padrão (não pergunta), velocidade, música clássica livre (`~/.infopro-hub/zapcut/musicas`) e volume, cor do vídeo, cor/tamanho/posição da legenda e instruções fixas para o Claude.

## Ligar
1. No servidor: `bash /opt/infopro-hub/scripts/zapcut/instalar.sh [55DDNUMERO-do-dono] [--pessoal]`
2. `/opt/infopro-venv/bin/python /opt/infopro-hub/scripts/zapcut/servico.py --conectar 55DDNUMERO` e digitar o código no celular **do número do ZapCut** (chip dedicado).
3. `... servico.py --estado` mostra o número, as contas e a fila. Log: `/root/.infopro-hub/servicos-zapcut.log`.

Mudou o código: `systemctl restart infopro-zapcut`.

## Limites
Vídeo de até 5 min / 400 MB, 10 por conta a cada 24 h, um editado por vez; arquivos apagados após 48 h; recusa vídeo com menos de 5 GB livres. WhatsApp pelo WAHA (não oficial): há risco de bloqueio do número; para vender em escala, migrar para a API oficial.

## Testes
`python3 editar.py --teste`, `cerebro.py --teste`, `conversa.py --teste` (em `scripts/zapcut/`), `supabase/tests/zapcut.sql`, `python3 servico.py --editar video.mp4 destaque` (usa o Claude local).
