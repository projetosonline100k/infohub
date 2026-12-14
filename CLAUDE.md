# Infopro Hub

Sistema interno de gestão de "Projetos Milionários" (especialistas/infoprodutores): clientes, produtos, conteúdo, atividades da equipe, documentos e produtividade pessoal. Web (Vercel: https://infopro-hub.vercel.app) + desktop (Tauri, com a orbe flutuante "Atlas", que até 15/10/2026 se chamava Jarvis; os nomes técnicos `jarvis_*`, `/jarvis` e `jarvis-ouvinte` continuam). Idioma do código, do banco e da UI: português.

## Stack

- React 18 + Vite + TypeScript + Tailwind + shadcn/ui. Projeto nasceu no Lovable.
- Supabase (projeto `ucjyobemrxqfcoopkcgb`): Postgres com RLS, Auth, Storage, Edge Functions (Deno).
- Desktop: Tauri v2 em `src-tauri/` + wrappers em `src/lib/desktop/*`, sempre atrás de `isDesktop()` (`src/lib/platform.ts`). Detalhes em `docs/DESKTOP.md`.
- Editores: TipTap (documentos/notas, extensões em `src/lib/tiptap*.ts`), Excalidraw (lousa), mapa mental próprio.
- Arquivos de vídeo grandes vão para Backblaze B2 (edge function `backblaze-upload-url`).

## Comandos

- `npm run dev` — web. `npm run tauri dev` — desktop.
- `npm run build`, `npm run lint`.
- Testes JS: `node --test tests/*.test.mjs` (o glob é necessário; `node --test tests/` falha).
- Testes SQL de RLS: `python3 scripts/run-sql-tests.py` (roda `supabase/tests/*.sql` em savepoint com rollback).

## Mapa do app

Rotas públicas (`src/App.tsx`): `/login`, `/redefinir-senha`, `/formulario/:slug` (pesquisa pública), `/compartilhado/:token` (documento compartilhado), `/jarvis` (janela desktop da orbe Atlas).
Rotas internas (sidebar, `src/components/layout/AppSidebar.tsx`):

| Menu | Rota | Página | O que é |
|---|---|---|---|
| Dash geral | `/` | `DashGeral.tsx` | faturamento + produtividade agregados |
| Projetos Milionários | `/clientes`, `/clientes/:id` | `Clientes.tsx`, `ClienteDetalhe.tsx` | cada cliente/especialista e tudo dele |
| Atividades | `/atividades` | `Atividades.tsx` | kanban, lista, lousa, por cliente |
| Notas | `/notas` | `Notas.tsx` | notas pessoais com pastas |
| Produtividade | `/produtividade` | `Produtividade.tsx` | performance (rotinas/metas), sono, relatórios de foco |
| Agenda | `/agenda` | `Agenda.tsx` | eventos, alarmes, sync com Google Calendar (`docs/GOOGLE_CALENDAR.md`) |
| Many Hub (ex-Automações) | `/automacoes` | `Automacoes.tsx` | automações e fluxos de conversa do Instagram, pessoas e chat (só admin/equipe com a área) |
| Administração | `/admin` | `Admin.tsx` | só para o e-mail admin (`src/lib/admin.ts`) |

Componentes por domínio em `src/components/<dominio>/`; lógica pura em `src/lib/<dominio>/`; hooks de dados em `src/hooks/` (o Assistant/Jarvis usa `useAssistant*`, produtividade usa `usePerformance*`, `useSleep*`, `useDailyPlan`, `useStartDay*`, `useEndOfDay*`).

## Modelo de dados (schema `public`)

Quase toda tabela tem `user_id` (dono) e muitas têm `cliente_id`. Soft delete via `deleted_at` em `atividades`, `documentos`, `pastas_atividade`.

**Clientes e negócio**
- `clientes` — o especialista: `nome_especialista`, `nicho`, `meta_atual`, `arquivado`, `planilha_referencias_url`.
- `produtos_cliente` (status: `Ativo` | `Planejado` | `Pausado`), `produto_financeiro` (mensal), `produto_financeiro_diario` (receita, custos, reembolsos, vendas por dia).
- Vendas automáticas: `produto_vendas_webhook` (chave secreta do link por produto, sem acesso pelo app) e `vendas_plataforma_eventos` (venda/reembolso da Kiwify/Hotmart; o trigger soma em `produto_financeiro_diario`). Quadro no Financeiro do produto (`VendasAutomaticas.tsx`).
- `funil_vendas` + `funil_categorias` — funil visual do produto (nós com `parent_id`, posição x/y).
- `equipe_cliente` — membros da equipe por cliente: `nome_pessoa`, `email`, `papel` (ex.: Joker, Expert, Head, Copy, Coprodutor), `clientes_permitidos`, `permissoes`.

**Atividades**
- `atividades` — `titulo`, `status` (= `status_key` de uma coluna: `backlog`, `em_progresso`, `revisao`, `finalizado` ou colunas customizadas), `prioridade` (`media`/`alta`), `data_vencimento`, `responsavel_nome`, `pasta_id`, timer (`timer_iniciado_em`, `timer_decorrido_segundos`), `concluida_em` (trigger `set_atividade_concluida_em`), `alarme_em`.
- `colunas_atividade` — colunas do kanban por cliente; `eh_conclusao` marca a coluna que conclui.
- `pastas_atividade` (`origem`: `atividades` | `documentos`), `subtarefas_atividade`.
- Atividades → aba **Kanban** (`KanbanGeral.tsx`): todos os projetos marcados num quadro A fazer / Em andamento / Em revisão / Concluídas (7 dias). Arrastar grava `atividades.etapa` (30/11; null = calculada por `etapaDaTarefa` em `src/lib/atividades/semana.ts`), sem trocar a coluna do projeto (que pode ser o dia da semana); o gatilho `zz_atividade_limpa_etapa` zera a escolha se concluir, se um agente mudar `situacao` ou se for para uma coluna de etapa.

**Conteúdo**
- Escritório → **Roteiros** (`conteudo:vertical`, 02/12/2026): grade de documentos (`RoteirosGrade.tsx`, cada um é um `videos_vertical`) e lateral **Pronto**; jogar um documento lá pergunta: vídeo do Instalivros (`clone_roteiros`), vídeo dark (perfis do Lauro) ou enviar para o Davi (muda para `gravacao`) — as opções 1 e 3 só no Instalivros. Para onde foi fica em `videos_vertical.destinos` (lógica em `src/lib/conteudo/destinos.ts`). Abaixo na lateral: **Vídeos** (`conteudo:videos`, painel do Danilo), **Calendário** (`conteudo:cronograma`) e **Dark** (`conteudo:dark`, painel do Lauro). Lista/Quadro antigos seguem nos botões da própria tela.
- `videos_vertical` (status: `ideia` → `roteiro` → … → `postado`; `roteiro`, arquivos bruto/editado, `ideia_origem_id`), `videos_youtube`, `tags_video`/`videos_vertical_tags`.
- Roteiro do Instalivros que vai para Gravação vira tarefa do Junior (`ADAPTAR:<id>`, gatilho `instalivros_adaptar_para_davi`) e ele escreve a versão do Davi com `scripts/empresa/adaptacao.py`: card `aprovacao` (documento com "Roteiro do Instalivros:" + "Roteiro adaptado para você:"; o ajuste só troca a 2ª parte) com `origem_plataforma = 'instalivros'` e `ideia_origem_id` = original; descartado = `descartado`. Teste: `scripts/teste-adaptacao-instalivros.py`.
- `ideias_conteudo`, `videos_referencia` (com `transcricao`, `visualizacoes`), `perfis_parecidos`, `termos_virais`.
- `nucleo_influencia` + `categorias_nucleo` — posicionamento do especialista.
- `agentes_ia` + `conhecimentos_agente` — agente de IA por cliente (edge `chat`, PDFs via `process-pdf`).

**CRM por projeto** (18/11/2026): `crm_etapas` (Novo seguidor → Novo → Abordado → Respondeu → Proposta → Vendido → Pós-venda; chaves padrão usadas pelos gatilhos), `crm_pessoas` (pessoa única por projeto, achada por telefone/e-mail/@; marcas `recebeu_dm_em`, `respondeu_em`, `clicou_botao_em`, `clicou_link_em`, `fluxo_concluido_em`) e `crm_eventos` (linha do tempo). Entram sozinhos por triggers (`crm_registrar`/`crm_marcar_ig`) do quiz, das compras, do Instagram (contatos, mensagens, disparos, fluxos); só avançam de etapa, nunca voltam. Tela: Escritório → CRM (`src/components/crm/`), com a conversa do Instagram na ficha (resposta privada ao comentário quando não há janela de 24 h, na edge `instagram-automacoes/enviar`). A Meta não entrega lista de seguidores: "Novo seguidor" é manual.

**Embaixadores** (19/11/2026, afiliados por projeto): `embaixadores` (código fixo `aff_<código>`, comissão, convite de uso único → conta própria) e `embaixador_links` (links que o admin libera). O embaixador entra em `/embaixador` (convite: `/embaixador/convite/<token>`) e só lê por funções `embaixador_*` (painel, leads sem contato, vendas, esteira, links); nunca toca nas tabelas. Venda creditada pelas mesmas regras dos afiliados do quiz (marca no checkout; senão, último lead com o e-mail). Admin: Escritório → Embaixadores (`src/components/embaixador/`). **Parceiro** (30/11/2026, `20261130170000`): três poderes ligados só pelo dono e desligados por padrão (`pode_ver_contatos`, `pode_editar_quiz`, `pode_whatsapp`). O quiz dele é uma cópia (`quizzes.embaixador_id`; trigger marca `aff_<código>` em visitas e leads), salva só por `embaixador_quiz_salvar`, que recusa link novo e mudança de pagamento/WhatsApp/cupom/visual (o quiz público roda no domínio do Hub). No WhatsApp (`embaixador_wa_*`, só texto, envio pela fila `whatsapp_saida`) ele só vê telefone cuja PRIMEIRA chegada no projeto foi pelo link dele, e só dali em diante. Nunca dar a embaixador acesso direto a tabela. Etapas 2 e 3 pendentes: conteúdo em blocos (como docs) e vídeo aulas; envio/agendamento de vídeo.

**Regras automáticas do Tráfego** (14/12/2026, `20261214120000`): `trafego_regras` (por projeto/conta; hoje só tipo `escalar`: N dias seguidos com gasto, venda e lucro pelas vendas do Hub → +X% na verba de quem a tem, CBO ou ABO, opcional `teto_verba`; só conta dias depois da última mudança de verba). pg_cron `trafego-regras` 03:00 UTC (00:00 Brasília) → `facebook-ads/regras` (chave `x-dalila-chave`; `{"simular": true}` não muda nada), que puxa a Meta antes. Lógica em `supabase/functions/_shared/regrasTrafego.ts`, com cópia de `atribuicao.ts` (`scripts/copiar-atribuicao-edge.sh`); teste `tests/regrasTrafego.test.mjs`. Cada mudança vai para `ads_acoes` com `detalhe.regra`.

**Painel da expert** (13/12/2026, `20261213170000` + `20261213171000`): a expert do projeto (ex.: Mariah no Instalingo) entra em `/painel` com login próprio (convite de uso único `/painel/convite/<token>`, criado com `scripts/painel-expert.py convidar|listar|desligar|ligar|novo-convite`). Vê Resultados, Criativos e Páginas (mesmas contas da aba Tráfego, só leitura, via `expert_dados`: sem e-mail/telefone de comprador, só o primeiro nome) e mexe no quadro de Atividades do projeto (`expert_atividades`, `expert_atividade_salvar`, `expert_atividade_apagar`). Telas em `src/pages/Expert.tsx` e `src/components/expert/`; teste `supabase/tests/painel_expert.sql`. Nunca dar à expert acesso direto a tabela.

**Tráfego** (20/11/2026): aba Escritório → Tráfego (`conteudo:trafego`, `src/components/trafego/`, lógica pura em `src/lib/trafego/atribuicao.ts`, teste `tests/trafegoHub.test.mjs`). Gasto da Meta (`ads_*`, conta ligada em `ads_contas.cliente_id`, só o dono vê: RLS por `user_id`) + vendas/leads/visitas do quiz casados com campanha → conjunto → anúncio por UTM, **por ID** (`nome|id`, formato UTMify) **ou por NOME** (`utm_content` = anúncio, `utm_term`/`utm_medium` = conjunto; formato da campanha Instalivros). Nome repetido = "ambíguo" (não soma), venda sem UTM = "sem origem"; reembolso desconta e herda a UTM da venda original. Painel, funil por anúncio, gerador de UTM e liga/pausa/verba (via `chamarFacebook("acao")`, mesmas regras do `DashKdu`; criar campanha continua só no DashKdu). **Resultados estilo UTMify** (20/11/2026, aba padrão, funciona sem a Meta; lógica em `src/lib/trafego/painel.ts`, teste `tests/trafegoHub2.test.mjs`): cards com variação contra o período anterior (faturamento bruto/líquido, lucro líquido, margem, ROI, ROAS, CPA, ticket, aprovação, reembolso, pendentes, abandono, conversão e custo por visita/lead/checkout), custos do projeto em `trafego_custos` (taxa %, imposto %, outros/dia; migração `20261120180000`, `scripts/apply-trafego-custos-migration.py`), quebras por pagamento/plano/dia da semana/hora (Brasília)/UTM/dia (gráfico recharts), vendas ao vivo (realtime + 30 s, só nome do comprador) e ranking de criativos (`RankingCriativos.tsx`). Compra = junta pendente+cancelada+venda da mesma transação; pendente há mais de 24 h conta como não aprovada. Sem gasto da Meta: lucro/ROAS/CPA = "—".

**Pesquisas**: `pesquisas` (formulário público com banner/mensagens), `perguntas_pesquisa`, `respostas_pesquisa` (agrupadas por `respondente_id`).

**Documentos**: `documentos` (conteúdo TipTap, `fixado`), `documento_pastas`, `compartilhamentos` (token) + `compartilhamento_acessos` (e-mails liberados). Ver `docs/COMPARTILHAMENTO.md`.

**Produtividade pessoal**
- `daily_plans` + `daily_plan_activities` (início do dia: prioridade principal, tempo de foco), `daily_productivity_reports` (fim do dia: scores, tempos de foco/distração, top apps).
- `focus_activity_events` (app/janela ativa monitorada pelo desktop, `classification`), `focus_learned_rules`, `focus_sessions`.
- `performance_pillars` → `performance_habits` → `performance_habit_logs`; `performance_goals`.
- `sleep_logs`, `sleep_goals`.
- `jarvis_configuracoes`, `jarvis_mensagens` (mensagens/nudges da orbe Atlas).

**Integrações**: `google_calendar_connections` (tokens criptografados), `google_calendar_oauth_states`; `instagram_conexoes` (token, sem acesso pelo app), `instagram_automacoes`, `instagram_automacao_disparos`, `instagram_metricas_diarias` (histórico diário de cada conta; painel do cronograma), `instagram_posts` (posts dos últimos 35 dias com visualizações/curtidas/salvamentos; liga ao carrossel ou ao card do cronograma, que vira `postado`; "Top posts do mês"). `instagram_mensagens` + `instagram_contatos` (conversa de cada pessoa no Many Hub, escritas só pela edge). `instagram_fluxos` + `instagram_fluxo_execucoes` (fluxos de mensagem em blocos, aba Fluxos de `/automacoes`; motor em `instagram-automacoes/fluxos.ts`, lógica em `_shared/fluxo.ts`; `docs/INSTAGRAM_AUTOMACOES.md`). `youtube_conexoes` (canal por projeto, tokens criptografados, sem acesso pelo app).

**ZapCut** (02/12/2026, produto à parte): edição de vídeo pelo WhatsApp com o Claude de cada cliente. Página isolada `/zapcut`, tabelas `zapcut_*` (sem acesso pelo app), serviço próprio em `scripts/zapcut/`. Quem usa o ZapCut nunca vira usuário do Hub. Detalhes em `docs/ZAPCUT.md`.

## Permissões (RLS)

Acesso por dono + equipe. Funções: `team_allowed`, `team_access`, `team_row_allowed`, `team_row_client`, `team_stamp_owner` (carimba o dono em inserts de membros), `validate_team_member`. Membro da equipe vê os clientes de `clientes_permitidos`. Cuidado conhecido: em `INSERT ... RETURNING` a policy de SELECT roda antes da linha ficar visível para `team_allowed` (STABLE) — por isso a migração `20260911010000` checa o dono direto na linha. Toda mudança de policy deve ganhar teste em `supabase/tests/`.

## Edge functions (`supabase/functions/`)

`admin-users`, `chat` (usa `LOVABLE_API_KEY`), `process-pdf`, `backblaze-upload-url` (segredos `B2_*`), `instagram-metricas` (seguidores/alcance/visualizações por dia e números de cada post, pg_cron às 03:10), `google-calendar`, `instagram-automacoes` (webhook da Meta, segredos `META_APP_SECRET`/`META_VERIFY_TOKEN`), `vendas-webhook` (Kiwify/Hotmart, `?chave=` do produto), `youtube` (canal do projeto + Shorts da Dalila, `docs/YOUTUBE.md`), `lauro-publicar` (pg_cron a cada minuto: publica no Instagram conectado ao perfil dark o vídeo que o Davi aprovou e programou; o Mac prepara o vídeo com `scripts/lauro/publicar.py`; migração `20261113160000`). Checar quais estão no ar: `node scripts/check-edge-functions.mjs`.

## Consultar dados reais (somente leitura)

Para perguntas sobre o estado do negócio ("quais atividades atrasadas?", "como está o cliente X?"), use:

```
python3 scripts/consulta.py --tabelas
python3 scripts/consulta.py --colunas atividades
python3 scripts/consulta.py "select ... "
```

- A transação é `READ ONLY` (escritas falham no Postgres), com timeout de 20s e limite de 500 linhas.
- Conexão via `scripts/migration_db.py`, que lê `.env.migration.local` (git-ignored; usuário admin do banco — nunca imprimir nem copiar essas credenciais).
- Depende de `pg8000`/`certifi` em `/private/tmp/infopro-db-check`. Se sumir: `pip3 install --target /private/tmp/infopro-db-check pg8000 certifi`.
- Filtre `deleted_at is null` e, quando fizer sentido, `clientes.arquivado = false`.
- Escritas no banco só com pedido explícito do usuário, via migração em `supabase/migrations/` ou um script `scripts/apply-*.py` revisado.

## Automações do Instagram (palavra-chave → DM)

Quando o usuário pedir para criar, editar, pausar ou apagar uma automação ("cria a palavra QUERO mandando o link X"), use `python3 scripts/instagram-automacoes.py` (`listar`, `criar`, `editar`, `pausar`, `ativar`, `apagar`, `disparos`, `posts`, `status`). Gatilhos: `--gatilhos comentario,dm,story` (padrão: comentário). A mesma coisa dá para fazer na tela `/automacoes`. Pedido no chat = autorização para essas escritas. Antes de criar, confira `listar` para não duplicar palavra. Setup e limites da Meta: `docs/INSTAGRAM_AUTOMACOES.md`.

## Convenções

- Nomes em português (tabelas, colunas, componentes, hooks), exceto módulos de produtividade (`daily_plans`, `performance_*`, `sleep_*`) que estão em inglês.
- Migrações novas em `supabase/migrations/` com timestamp; aplicadas via `scripts/apply-*.py` e registradas em `supabase_migrations.schema_migrations`. Depois de mudar schema: `scripts/reload-postgrest-schema.py`.
- Histórico da migração de Supabase (set/2026): `MIGRATION_STATUS.md`.

## Fila de desenvolvimento (agentes não editam código; o Atlas faz, e o agente espera o resultado)

Desde 12/11/2026 nenhum agente (Gabriela, Roy, Danilo, Junior, Pedro, Dalila, modo vivo…) mexe em código: quem edita é o Atlas (`scripts/ponte.py`, o único que roda com `programa=True`, no Mac onde está o repositório). Desde 18/11/2026 o agente não larga o pedido na fila: usa `python3 scripts/fila.py fazer --origem "<nome>" --titulo "..." <<'FIM' … FIM`, que abre o pedido com prioridade alta, espera o Atlas terminar (até ~9 min por chamada; `fila.py esperar <id>` continua a espera) e devolve o relatório, para o agente responder "feito/não deu" na mesma conversa. A ponte confere a fila a cada 5 s (era 60 s). `listar` mostra os pedidos (evita duplicar); `pedir` só abre sem esperar. O Davi acompanha pelo sino no canto superior direito do app. Todo prompt de agente recebe a regra (`fila.REGRA`) e o `claude -p` sobe com um hook que bloqueia Edit/Write em código do repositório e `git commit/push`, migração e deploy (`scripts/guarda_codigo.py`; só `docs/` e pastas fora do repo ficam livres). Qualquer novo lugar que chame `claude -p` para um agente deve usar `ouvinte.rodar_claude` (ou `fila.com_regra` + `fila.args_guarda`). Por que não programar direto: os chats dos agentes rodam no servidor (VPS), onde o código é só uma cópia apagada a cada 5 min pelo rsync; editar de lá não chegaria ao Vercel.

## Modo treino (Atlas aprende e repete tarefas no Mac)

Na Conversa do Atlas (⌘J), botão **Modo treino**: o Davi dá um nome, faz a tarefa uma vez e clica em **Parar treino**. O gravador (`scripts/mac/gravar.swift` → `~/.infopro-hub/bin/gravar`, compilado por `scripts/mac/instalar-controle.sh`) observa cliques, teclas, rolagem e troca de app, com o elemento sob o mouse e um print antes/depois; senha não é gravada. `scripts/treino.py` (atendido pelo ouvinte do Mac, mensagens `🖥️ /treino …`) pede ao Claude o passo a passo (`~/.infopro-hub/treinos/<nome>/playbook.md`); `/treino repetir <nome> [recado]` refaz a tarefa com o `controle` e o Chrome, vendo a tela a cada passo e parando antes do que envia, publica, paga ou apaga. Tudo fica só no Mac. Comandos: `/treino iniciar|parar|repetir|listar|apagar`.

## Ponte de voz (Claude de voz → Claude Code)

O Claude de voz grava pedidos em `ponte_pedidos` (só service role; sem acesso pelo app). O serviço `scripts/ponte.py` (LaunchAgent `com.infoprohub.ponte`, `scripts/instalar-ponte.sh`, log `~/.infopro-hub/ponte/ponte.log`) pega um por vez a cada minuto, roda o Claude Code num worktree (`ponte/<id>`), junta no main e grava `resultado`. `requer_aprovacao` sem `aprovado` vira `aguardando_aprovacao`; aprovar: `python3 scripts/ponte.py aprovar <id>` (ou `aprovado = true`). `python3 scripts/ponte.py listar` mostra a fila. Não armar Monitor para essa fila (disputaria os pedidos).
