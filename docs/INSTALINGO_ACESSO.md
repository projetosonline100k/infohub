# Entrega de acesso do Instalingo (instruções para o Claude do PC do Instalingo)

> **Não é mais preciso (28/11/2026):** o Instalingo já cria o acesso sozinho na compra. O Hub usa o link fixo `/primeiro-acesso` (`scripts/entrega_acesso.py configurar --link ... --espera 120`), sem chamar o Instalingo. O contrato abaixo fica só como referência.

> Cole este arquivo inteiro no Claude Code aberto no projeto do Instalingo (o PC que tem a versão atual).

## O pedido

Quando alguém compra, o **Infopro Hub** (outro sistema) é avisado pela Kiwify, chama o **Instalingo**, o Instalingo
prepara o acesso e devolve um link, e o Hub manda esse link no WhatsApp do comprador. **O Instalingo não envia nada.**
Falta construir só o lado do Instalingo, descrito abaixo.

Antes de começar: faça `git pull`, leia o código atual (o webhook `kiwify-webhook`, a função `access_for` e as telas de
conta) e confira se algo abaixo mudou. Se já existir envio ou criação de conta na compra, **pare e avise** antes de duplicar.

## 1. Edge function `hub-acesso` (verify_jwt desligado)

`POST https://<projeto>.supabase.co/functions/v1/hub-acesso`

- Cabeçalho `x-hub-chave`: comparar em tempo constante com o segredo `HUB_ACESSO_CHAVE`. Sem segredo configurado ou chave errada: `401`.
- Corpo: `{ "email": "...", "nome": "...", "pedido_id": "..." }`. Teste de ligação: `{ "ping": true }` → `200 {"ok":true,"ping":true}` (não cria nada).
- E-mail sempre em minúsculas e sem espaços.

**Conferir a compra no próprio banco** (não confiar só no pedido do Hub): usar `public.access_for(email)` com a service role.
Só segue se `has_access = true`. Também aceitar os e-mails do segredo opcional `HUB_ACESSO_EMAILS_TESTE` (separados por vírgula), para teste.
Sem acesso: `409 {"ok":false,"erro":"compra_nao_encontrada"}` (o Hub tenta de novo depois, porque o webhook da Kiwify daqui pode chegar atrasado).

**Respostas de sucesso** (`200`):

| Caso | Resposta |
|---|---|
| Não tinha conta: criar (e-mail confirmado, `name` no metadata, senha aleatória que ninguém conhece, `app_metadata.criada_pelo_hub = true`) e gerar link de criar senha | `{"ok":true,"situacao":"criada","email":"...","link":"https://<app>/ativar?c=<token>"}` |
| Conta criada por esta função e **ainda sem senha própria** (chamada repetida) | igual ao de cima, com link novo |
| Qualquer outra conta: já existia antes, ou a pessoa já criou a senha | `{"ok":true,"situacao":"entrar","email":"...","link":"https://<app>/"}` |

**Regra de segurança:** link que define senha **só** para conta que esta função criou e cuja senha a pessoa ainda não criou.
Nunca para conta que já existia (senão uma compra com o e-mail de outro permitiria trocar a senha dele).

Precisa funcionar com chamadas repetidas e simultâneas para o mesmo e-mail (nunca criar duas contas).
Erro interno: `500` (o Hub tenta de novo). Não gravar o token nem o link em log.

## 2. Link próprio para a pessoa criar a senha (não usar o link de recuperação do Supabase)

A prévia de link do WhatsApp abre a URL, e um link de uso único comum pode ser gasto antes de a pessoa clicar.

- Tabela nova (migração) `access_activations`: `token_hash` (SHA-256 do token; o token puro nunca é salvo), `user_id`, `expires_at` (7 dias), `used_at`, `created_at`. RLS ligada e **sem** policy (só service role).
- Token: 32 bytes aleatórios em base64url.
- Página `/ativar?c=<token>`: pede a nova senha (mesma regra de senha do cadastro). **Abrir a página (GET) não gasta o token.** Depois de salvar, a pessoa já entra no app.
- Edge function pública `ativar-acesso` (verify_jwt desligado): `POST {token, senha}` valida hash, validade e não uso; define a senha pela API admin; marca como usado **todos** os links daquele usuário (de forma atômica, para dois cliques não passarem). Devolve o e-mail para o app entrar sozinho.
- Link vencido ou usado: mensagem clara com os botões "Entrar" e "Esqueci minha senha". Conferir que o "Esqueci minha senha" envia o e-mail de verdade (é a saída de quem deixou o link vencer).

## 3. Conferir e responder (importante)

1. As vendas do produto **“Insta lingo”** na Kiwify estão chegando na tabela `payments` daqui? (o Hub recebeu 9 vendas dele em 30 dias; confira se o webhook da Kiwify do Instalingo inclui esse produto). Se não estiverem, `hub-acesso` vai responder sempre 409: avise.
2. O cadastro não pede confirmação de e-mail: quem souber o e-mail de um comprador sem conta pode se cadastrar antes e ficar com o acesso. **Não ligue a confirmação sem o Davi aprovar** (depende de o envio de e-mail estar configurado); só diga o que seria preciso.

## 4. Segredo e publicação

- O Davi tem a chave `HUB_ACESSO_CHAVE` (gerada pelo Hub). Peça para **ele** cadastrar o segredo no painel do Supabase do Instalingo. Não peça que cole a chave no chat e não grave a chave no código nem no git.
- Para o teste, ele cadastra também `HUB_ACESSO_EMAILS_TESTE` com um e-mail dele que **não tenha conta**.
- Publique as duas funções, a migração e o site. Teste: sem chave → 401; `ping` → 200; e-mail sem compra → 409; e-mail de teste → `criada` com o link; abrir o link duas vezes sem salvar continua valendo; salvar a senha → entra; link usado → recusa; chamar de novo → `entrar`; conta antiga continua com a senha dela.

## O que devolver para o Davi

A URL completa da função `hub-acesso`, o resultado de cada teste e as respostas do item 3.
