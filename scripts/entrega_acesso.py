#!/usr/bin/env python3
"""Entrega de acesso pelo WhatsApp (28/11/2026, Davi: "o Hub avisa o Instalingo da compra, o Instalingo verifica se o acesso já foi criado,
retorna para o Hub o acesso e manda para o usuário").

Roda no servidor, dentro do ouvinte (`passada`). A cada poucos segundos:
  1. compra nova de um produto com a entrega ligada vira uma linha em `entregas_acesso` (uma por comprador) e encerra os fluxos de antes da compra;
  2. para cada entrega na vez: chama o sistema do produto (contrato em docs/INSTALINGO_ACESSO.md), recebe o link (conta nova: link para a pessoa criar a própria senha) e manda no WhatsApp da compra.
Pela aba Suporte (WhatsApp → Suporte) o dono manda à mão (`manual`), mesmo com o automático desligado.
Produto com `link_fixo` (o sistema dele já cria o acesso na compra): não chama ninguém; espera `espera_seg` depois da compra e manda as boas-vindas com esse link.
Falha antes do envio: tenta de novo sozinho. Dúvida se a mensagem saiu: NÃO reenvia, marca "falhou" para o Davi conferir. O link não é guardado na entrega.
Qualquer hora do dia.

Linha de comando:
  configurar --produto ID [--url URL]   cria a configuração (gera a chave) ou troca a URL
  configurar --produto ID --link URL [--espera SEG]   link fixo para todos, enviado SEG segundos depois da compra
  chave --produto ID                    copia a chave para a área de transferência (não imprime)
  ping --produto ID                     testa a ligação com o sistema do produto
  teste --produto ID --email E --telefone T [--nome N]   uma entrega de teste, mesmo com a entrega desligada
  ligar --produto ID | desligar --produto ID
  status
"""
import argparse
import json
import secrets
import ssl
import subprocess
import sys
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "scripts"))
from migration_db import connect  # noqa: E402
import agente_x1 as x1  # noqa: E402
from fluxo_whatsapp import preencher_variaveis  # noqa: E402

# espera antes de cada nova tentativa, em segundos (o webhook da Kiwify no sistema do produto pode chegar depois do nosso)
ESPERAS = [30, 60, 120, 300, 900, 1800, 3600, 3600, 7200, 21600]

MENSAGEM_NOVA = """🎉 {nome}, sua compra do Instalingo foi confirmada!

Crie sua senha e entre por aqui:
{link}

Seu login é: {email}

Qualquer dificuldade, é só responder aqui."""

MENSAGEM_ENTRAR = """🎉 {nome}, sua compra do Instalingo foi confirmada!

Entre por aqui:
{link}

Seu login é: {email}
Se não lembrar a senha, toque em "Esqueci minha senha".

Qualquer dificuldade, é só responder aqui."""


MENSAGEM_BOAS_VINDAS = """🎉 {nome}, sua compra do Instalingo foi confirmada! Que bom ter você com a gente.

Seu primeiro acesso é por aqui:
{link}

É bem rápido:
1️⃣ Digite o e-mail da compra: {email}
2️⃣ Crie sua senha (mínimo de 8 caracteres, com letras e números)
3️⃣ Toque em "Criar minha senha"

Qualquer dificuldade, é só responder aqui. 💙"""


class Repetir(Exception):
    """Nada foi enviado: pode tentar de novo."""


class Desistir(Exception):
    """Não adianta (ou não é seguro) tentar sozinho."""


def texto_da_entrega(modelo, nome, email, link):
    nome = (nome or "").strip()
    if nome in (nome.lower(), nome.upper()):   # a plataforma de venda às vezes manda tudo minúsculo ou maiúsculo
        nome = nome.title()
    t = preencher_variaveis(modelo, {"nome": nome, "email": email})
    return t.replace("{link}", link)


def ler_resposta(status, corpo):
    """(status HTTP, corpo) do sistema do produto → (situacao, link). "criada" = conta nova, o link é o de criar a senha. Qualquer outra coisa vira nova tentativa."""
    corpo = corpo if isinstance(corpo, dict) else {}
    if status == 409:
        raise Repetir("O sistema do produto ainda não achou a compra")
    if status == 401:
        raise Repetir("O sistema do produto recusou a chave")
    if status != 200 or corpo.get("ok") is not True:
        raise Repetir(f"O sistema do produto respondeu com erro ({status})")
    situacao, link = corpo.get("situacao"), corpo.get("link")
    if situacao not in ("criada", "entrar") or not isinstance(link, str) or not link.startswith("https://") or any(c.isspace() for c in link) or len(link) > 600:
        raise Repetir("O sistema do produto respondeu num formato que não reconheço")
    return situacao, link


def chamar_sistema(url, chave, corpo):
    try:
        import certifi
        ctx = ssl.create_default_context(cafile=certifi.where())
    except Exception:  # noqa: BLE001
        ctx = None
    req = urllib.request.Request(url, data=json.dumps(corpo).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "x-hub-chave": chave, "User-Agent": "infopro-hub"})
    try:
        with urllib.request.urlopen(req, timeout=30, context=ctx) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {}
    except (OSError, ValueError) as e:
        raise Repetir(f"Não consegui falar com o sistema do produto ({type(e).__name__})") from e


def _resolver_numero(conta, telefone):
    chat = x1.telefone_chat(telefone)
    if not chat:
        return None
    return x1.resolver_chat(conta, chat.split("@")[0])


def _enviar(conta, chat_id, texto, comportamento, log):
    return x1.enviar_partes(conta, chat_id, [texto], log, comportamento)


# Compra que ainda não tem entrega: recebida depois de ligar, sem reembolso, e de quem não tinha comprado antes (renovação não manda de novo).
_NOVAS = """
INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, nome, telefone, proxima_em)
SELECT DISTINCT ON (v.produto_id, lower(btrim(v.comprador_email)))
       v.produto_id, p.cliente_id, p.user_id, v.transacao_id, lower(btrim(v.comprador_email)), v.comprador_nome, v.comprador_telefone,
       v.recebido_em + make_interval(secs => cf.espera_seg)
  FROM public.entrega_acesso_config cf
  JOIN public.vendas_plataforma_eventos v ON v.produto_id = cf.produto_id
  JOIN public.produtos_cliente p ON p.id = v.produto_id
 WHERE cf.ativo AND v.tipo = 'venda' AND v.recebido_em >= cf.ativada_em AND btrim(coalesce(v.comprador_email, '')) <> ''
   AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = v.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = v.transacao_id)
   AND NOT EXISTS (SELECT 1 FROM public.entregas_acesso e WHERE e.produto_id = v.produto_id AND NOT e.teste
                      AND (e.transacao_id = v.transacao_id OR (e.email = lower(btrim(v.comprador_email)) AND e.estado <> 'cancelado')))
   AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos a WHERE a.produto_id = v.produto_id AND a.tipo = 'venda' AND a.recebido_em < cf.ativada_em
                      AND lower(btrim(a.comprador_email)) = lower(btrim(v.comprador_email))
                      AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = a.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = a.transacao_id))
 ORDER BY v.produto_id, lower(btrim(v.comprador_email)), v.recebido_em
ON CONFLICT DO NOTHING
RETURNING cliente_id, email, telefone"""

_MESMA_PESSOA = "(lower(btrim(r.email)) = %s OR public.fone_chave(r.whatsapp) = public.fone_chave(%s))"


def encerrar_conversas_de_venda(q, cliente_id, email, telefone):
    """Quem acabou de comprar não recebe mais recuperação: para os fluxos em andamento (menos os de "comprou") e pausa o agente do X1."""
    q.execute(f"""UPDATE public.whatsapp_fluxo_execucoes x SET estado = 'parado', motivo = 'Comprou: o fluxo parou sozinho', proximo_em = NULL, trava_ate = NULL, atualizado_em = now()
                    FROM public.whatsapp_fluxos f, public.quiz_respostas r
                   WHERE f.id = x.fluxo_id AND r.id = x.resposta_id AND x.cliente_id = %s AND f.gatilho <> 'comprou'
                     AND x.estado IN ('iniciar', 'rodando', 'aguardando_resposta', 'aguardando_tempo', 'pausado') AND {_MESMA_PESSOA}""",
              (cliente_id, email, telefone))
    q.execute(f"""UPDATE public.x1_agente_conversas a SET estado = 'pausado', motivo = 'Comprou', atualizado_em = now()
                    FROM public.quiz_respostas r
                   WHERE r.id = a.resposta_id AND r.cliente_id = %s AND a.estado IN ('abordar', 'conversando', 'aprovacao') AND {_MESMA_PESSOA}""",
              (cliente_id, email, telefone))


def _marcar(c, q, id_, **campos):
    sets = ", ".join(f"{k} = %s" for k in campos)
    q.execute(f"UPDATE public.entregas_acesso SET {sets}, atualizado_em = now() WHERE id = %s", (*campos.values(), id_))
    c.commit()


def passada(log=print, c=None, chamar=chamar_sistema, resolver=_resolver_numero, enviar=_enviar, limite=3):
    propria = c is None
    c = c or connect()
    try:
        q = c.cursor()
        q.execute(_NOVAS)
        for cliente_id, email, telefone in q.fetchall():
            encerrar_conversas_de_venda(q, cliente_id, email, telefone)
            log("entrega de acesso: compra nova na fila")
        q.execute("""UPDATE public.entregas_acesso e SET estado = 'cancelado', erro = 'Compra reembolsada', atualizado_em = now()
                      WHERE NOT e.teste AND e.estado IN ('pendente', 'falhou', 'enviado')
                        AND EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = e.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = e.transacao_id)""")
        q.execute("""UPDATE public.entregas_acesso SET estado = 'falhou', erro = 'O envio foi interrompido no meio. Confira a conversa antes de tentar de novo.', atualizado_em = now()
                      WHERE estado = 'enviando' AND atualizado_em < now() - interval '10 minutes'""")
        c.commit()
        for _ in range(limite):
            if not _uma(c, q, log, chamar, resolver, enviar):
                break
    finally:
        if propria:
            c.close()


def _uma(c, q, log, chamar, resolver, enviar):
    q.execute("""UPDATE public.entregas_acesso SET estado = 'enviando', tentativas = tentativas + 1, atualizado_em = now()
                  WHERE id = (SELECT e.id FROM public.entregas_acesso e JOIN public.entrega_acesso_config cf ON cf.produto_id = e.produto_id
                               WHERE e.estado = 'pendente' AND e.proxima_em <= now() AND (cf.url IS NOT NULL OR cf.link_fixo IS NOT NULL) AND (cf.ativo OR e.teste OR e.manual)
                               ORDER BY e.proxima_em LIMIT 1 FOR UPDATE OF e SKIP LOCKED)
              RETURNING id, produto_id, cliente_id, transacao_id, email, nome, telefone, tentativas""")
    r = q.fetchone()
    c.commit()
    if not r:
        return False
    id_, produto_id, cliente_id, transacao, email, nome, telefone, tentativas = r
    curto = str(id_)[:8]
    tentou_enviar = False
    try:
        q.execute("SELECT url, chave, mensagem_nova, mensagem_entrar, link_fixo FROM public.entrega_acesso_config WHERE produto_id = %s", (produto_id,))
        url, chave, msg_nova, msg_entrar, link_fixo = q.fetchone()
        q.execute("SELECT whatsapp_conta FROM public.clientes WHERE id = %s", (cliente_id,))
        conta = (q.fetchone() or [None])[0] or "principal"
        q.execute("SELECT config FROM public.agentes_whatsapp WHERE cliente_id = %s", (cliente_id,))
        comportamento = ((q.fetchone() or [{}])[0] or {}).get("comportamento")
        c.commit()
        if not (telefone or "").strip():
            raise Desistir("A compra veio sem telefone")
        if link_fixo:
            situacao, link = "criada", link_fixo
        else:
            situacao, link = ler_resposta(*chamar(url, chave, {"email": email, "nome": nome or "", "pedido_id": transacao}))
        try:
            chat_id = resolver(conta, telefone)
        except Exception as e:  # noqa: BLE001
            raise Repetir(f"O WhatsApp não respondeu ({type(e).__name__})") from e
        if not chat_id:
            raise Desistir("O telefone da compra não tem WhatsApp")
        texto = texto_da_entrega(msg_nova if situacao == "criada" else msg_entrar, nome, email, link)
        tentou_enviar = True
        if not enviar(conta, chat_id, texto, comportamento, log):
            raise Desistir("A mensagem não saiu. Confira a conversa antes de tentar de novo.")
        _marcar(c, q, id_, estado="enviado", situacao=situacao, enviado_em=datetime.now(timezone.utc), erro=None)
        log("entrega de acesso:", curto, "enviada")
    except Repetir as e:
        if tentativas > len(ESPERAS):
            _marcar(c, q, id_, estado="falhou", erro=str(e)[:300])
            log("entrega de acesso:", curto, "falhou —", str(e))
        else:
            _marcar(c, q, id_, estado="pendente", erro=str(e)[:300], proxima_em=datetime.now(timezone.utc) + timedelta(seconds=ESPERAS[tentativas - 1]))
            log("entrega de acesso:", curto, "vai tentar de novo —", str(e))
    except Desistir as e:
        _marcar(c, q, id_, estado="falhou", erro=str(e)[:300])
        log("entrega de acesso:", curto, "falhou —", str(e))
    except Exception as e:  # noqa: BLE001
        c.rollback()
        # o texto do erro não vai para o banco nem para o log: pode trazer o link
        motivo = "Erro no envio. Confira a conversa antes de tentar de novo." if tentou_enviar else f"Erro interno ({type(e).__name__})"
        _marcar(c, q, id_, estado="falhou", erro=motivo)
        log("entrega de acesso:", curto, "falhou —", motivo)
    return True


# ---------------------------------------------------------------- linha de comando

def main():
    p = argparse.ArgumentParser()
    p.add_argument("comando", choices=["configurar", "chave", "ping", "teste", "ligar", "desligar", "status"])
    p.add_argument("--produto")
    p.add_argument("--url")
    p.add_argument("--link")
    p.add_argument("--espera", type=int)
    p.add_argument("--email")
    p.add_argument("--telefone")
    p.add_argument("--nome", default="")
    a = p.parse_args()
    c = connect()
    q = c.cursor()
    if a.comando == "status":
        q.execute("""SELECT cf.produto_id, p.nome_produto, cf.ativo, coalesce('link fixo ' || cf.link_fixo || ' (' || cf.espera_seg || 's depois da compra)', cf.url) FROM public.entrega_acesso_config cf JOIN public.produtos_cliente p ON p.id = cf.produto_id""")
        for r in q.fetchall():
            print("produto:", r[1], r[0], "| ligada" if r[2] else "| desligada", "|", r[3] or "(falta a URL ou o link)")
        q.execute("SELECT estado, teste, count(*) FROM public.entregas_acesso GROUP BY 1, 2 ORDER BY 1")
        for r in q.fetchall():
            print(" ", r[0], "(teste)" if r[1] else "", r[2])
        return
    if not a.produto:
        p.error("falta --produto")
    if a.comando == "configurar":
        q.execute("""INSERT INTO public.entrega_acesso_config (produto_id, url, chave, mensagem_nova, mensagem_entrar) VALUES (%s, %s, %s, %s, %s)
                     ON CONFLICT (produto_id) DO UPDATE SET url = COALESCE(EXCLUDED.url, public.entrega_acesso_config.url)""",
                  (a.produto, a.url, secrets.token_urlsafe(32), MENSAGEM_NOVA, MENSAGEM_ENTRAR))
        if a.link:
            # só troca a mensagem se ainda for a padrão (não apaga texto personalizado)
            q.execute("""UPDATE public.entrega_acesso_config SET link_fixo = %s, mensagem_nova = CASE WHEN mensagem_nova = %s THEN %s ELSE mensagem_nova END
                          WHERE produto_id = %s""", (a.link, MENSAGEM_NOVA, MENSAGEM_BOAS_VINDAS, a.produto))
        if a.espera is not None:
            q.execute("UPDATE public.entrega_acesso_config SET espera_seg = %s WHERE produto_id = %s", (a.espera, a.produto))
        c.commit()
        print("configurado (a entrega segue como estava)")
        return
    q.execute("SELECT url, chave, link_fixo FROM public.entrega_acesso_config WHERE produto_id = %s", (a.produto,))
    r = q.fetchone()
    if not r:
        p.error("produto sem configuração: rode `configurar` antes")
    url, chave, link_fixo = r
    if a.comando == "chave":
        subprocess.run(["pbcopy"], input=chave.encode(), check=True)
        print("chave copiada para a área de transferência")
    elif a.comando == "ping":
        if not url:
            p.error("falta a URL")
        status, corpo = chamar_sistema(url, chave, {"ping": True})
        print("ok" if status == 200 and corpo.get("ping") else f"falhou ({status})")
    elif a.comando == "teste":
        if not (a.email and a.telefone):
            p.error("teste pede --email e --telefone")
        q.execute("""INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, nome, telefone, teste)
                     SELECT id, cliente_id, user_id, %s, %s, %s, %s, true FROM public.produtos_cliente WHERE id = %s""",
                  (f"teste-{uuid.uuid4()}", a.email.strip().lower(), a.nome, a.telefone, a.produto))
        c.commit()
        print("entrega de teste na fila; o servidor envia em alguns segundos")
    else:
        if a.comando == "ligar" and not (url or link_fixo):
            p.error("falta a URL ou o link fixo")
        q.execute("UPDATE public.entrega_acesso_config SET ativo = %s WHERE produto_id = %s", (a.comando == "ligar", a.produto))
        c.commit()
        print("ligada" if a.comando == "ligar" else "desligada")


if __name__ == "__main__":
    main()
