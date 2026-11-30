"""WhatsApp pela web (30/11/2026): envia o que o dono escreveu no navegador, busca as fotos de perfil que a tela pediu e
grava a confirmação de entrega/leitura que o WhatsApp informa.

A web não fala com o WAHA: grava em whatsapp_saida / whatsapp_fotos (só pelas funções do banco) e este código, no servidor
(thread do jarvis-ouvinte), faz o resto. Mensagem que não dá para saber se saiu NUNCA é reenviada sozinha.
"""
import base64
import contextlib
import functools
import http.server
import json
import os
import re
import secrets
import shutil
import socket
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import agente_x1 as x1
from migration_db import connect

FOTO_MAX = 200_000
LINK_DO_HUB = "https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/"
PRONTAS = Path.home() / ".infopro-hub" / "whatsapp-prontas"   # arquivos postos direto no servidor
_CON = {"c": None}
_ULT_FOTOS = [0.0]


def id_no_whatsapp(id_msg):
    """O id guardado no 2º número em diante leva a conta na frente ("instalingo:true_…"); o WhatsApp não conhece o prefixo.
    Voto de enquete não é mensagem citável."""
    limpo = re.sub(r"^[a-z0-9]+:(?=(true|false|voto)_)", "", id_msg or "")
    return limpo if re.match(r"^(true|false)_", limpo) else None


def contas_daqui():
    """Os números que esta máquina alcança: os que têm configuração em ~/.infopro-hub."""
    base = Path.home() / ".infopro-hub"
    contas = ["principal"] if (base / "whatsapp/config.json").is_file() else []
    return contas + [p.parent.name.split("-", 1)[1] for p in base.glob("whatsapp-*/config.json")]


def _enviar(conta, chat_id, texto, responder_a):
    cfg = x1.waha_config(conta)
    corpo = {"session": cfg.get("sessao", "default"), "chatId": chat_id, "text": texto}
    if responder_a:
        corpo["reply_to"] = responder_a
    x1.waha_post(cfg, "/api/sendText", corpo)


@contextlib.contextmanager
def _link_do_arquivo(arquivo):
    """O endereço que o WhatsApp usa para buscar o arquivo. O guardado no Hub já vem com um temporário; o do servidor é
    servido numa porta só desta máquina, com nome difícil de adivinhar, aberta apenas durante o envio."""
    if arquivo.get("origem") == "link":
        if not str(arquivo.get("url", "")).startswith(LINK_DO_HUB):
            raise ValueError("endereço de fora do Hub")
        yield arquivo["url"]
        return
    origem = PRONTAS / Path(arquivo.get("ficheiro", "")).name   # sem subir de pasta
    if not origem.is_file():
        raise FileNotFoundError("arquivo não está no servidor")
    pasta = tempfile.mkdtemp()
    nome = secrets.token_hex(16) + origem.suffix
    try:
        os.symlink(origem, os.path.join(pasta, nome))

        class Calado(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def list_directory(self, caminho):
                self.send_error(404)

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Calado, directory=pasta))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{srv.server_port}/{nome}"
        finally:
            srv.shutdown()
            srv.server_close()
    finally:
        shutil.rmtree(pasta, ignore_errors=True)


def rota_do_arquivo(tipo):
    if tipo.startswith("video/"):
        return "/api/sendVideo"
    return "/api/sendImage" if tipo in ("image/jpeg", "image/png", "image/webp") else "/api/sendFile"


def _enviar_arquivo(conta, chat_id, legenda, arquivo):
    cfg = x1.waha_config(conta)
    tipo = arquivo.get("tipo") or "application/octet-stream"
    with _link_do_arquivo(arquivo) as url:
        corpo = {"session": cfg.get("sessao", "default"), "chatId": chat_id, "file": {"mimetype": tipo, "filename": arquivo.get("nome") or "arquivo", "url": url}}
        if legenda:
            corpo["caption"] = legenda
        req = urllib.request.Request(cfg.get("waha_url", "http://localhost:3000") + rota_do_arquivo(tipo), data=json.dumps(corpo).encode(), method="POST",
                                     headers={"X-Api-Key": cfg["waha_api_key"], "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=160) as r:   # menos que os 3 min em que o envio é dado como interrompido
            r.read()


def _editar(conta, chat_id, mensagem_id, texto):
    cfg = x1.waha_config(conta)
    url = (f"{cfg.get('waha_url', 'http://localhost:3000')}/api/{cfg.get('sessao', 'default')}/chats/{urllib.parse.quote(chat_id, safe='')}"
           f"/messages/{urllib.parse.quote(mensagem_id, safe='')}")
    req = urllib.request.Request(url, data=json.dumps({"text": texto}).encode(), method="PUT", headers={"X-Api-Key": cfg["waha_api_key"], "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        r.read()


def _resolver(conta, chat_id):
    """O id certo de um número com quem nunca se conversou (o nono dígito muda em alguns DDDs). None = não tem WhatsApp."""
    return x1.resolver_chat(conta, chat_id.split("@")[0])


def _foto(conta, chat_id):
    """Pede ao receptor do número (ele já baixa e guarda). Devolve os bytes, ou None se não há foto visível."""
    cfg = x1.waha_config(conta)
    url = f"http://localhost:{cfg.get('porta', 3101)}/foto/{urllib.parse.quote(chat_id, safe='')}?k={cfg.get('segredo_webhook', '')}"
    try:
        with urllib.request.urlopen(url, timeout=45) as r:
            return r.read(FOTO_MAX + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def motivo_da_falha(e):
    if isinstance(e, urllib.error.HTTPError):
        return f"O WhatsApp recusou o envio ({e.code})"
    if isinstance(e, urllib.error.URLError) and isinstance(e.reason, ConnectionRefusedError):
        return "O WhatsApp do servidor está desligado"
    if isinstance(e, (TimeoutError, socket.timeout)) or (isinstance(e, urllib.error.URLError) and isinstance(e.reason, (TimeoutError, socket.timeout))):
        return "Não dá para saber se saiu. Confira a conversa antes de mandar de novo"
    return "Erro no envio. Confira a conversa antes de mandar de novo"


def enviar_fila(q, commit, contas, enviar=_enviar, resolver=_resolver, editar=_editar, enviar_arquivo=_enviar_arquivo, log=print, limite=5):
    # pedido velho não sai atrasado; envio interrompido no meio não é repetido
    q.execute("""UPDATE public.whatsapp_saida SET estado = 'falhou', erro = 'O servidor não pegou a mensagem a tempo', atualizada_em = now()
                  WHERE estado = 'pendente' AND criada_em < now() - interval '3 minutes'""")
    q.execute("""UPDATE public.whatsapp_saida SET estado = 'falhou', erro = 'Não dá para saber se saiu. Confira a conversa antes de mandar de novo', atualizada_em = now()
                  WHERE estado = 'enviando' AND atualizada_em < now() - interval '3 minutes'""")
    commit()
    for _ in range(limite):
        q.execute("""UPDATE public.whatsapp_saida SET estado = 'enviando', atualizada_em = now()
                      WHERE id = (SELECT id FROM public.whatsapp_saida WHERE estado = 'pendente' AND conta = ANY(%s) ORDER BY criada_em LIMIT 1 FOR UPDATE SKIP LOCKED)
                  RETURNING id, conta, chat_id, texto, responder_a, user_id, editar_id, arquivo""", (contas,))
        r = q.fetchone()
        commit()   # marca antes de mandar: se cair no meio, não repete
        if not r:
            return
        id_, conta, chat_id, texto, responder_a, user_id, editar_id, arquivo = r
        q.execute("SELECT 1 FROM public.whatsapp_mensagens WHERE user_id = %s AND conta = %s AND chat_id = %s LIMIT 1", (user_id, conta, chat_id))
        conhecida = bool(q.fetchone())
        commit()
        if not conhecida:   # conversa nova (lead chamado pelo Hub): descobre o id certo antes de mandar
            try:
                certo, erro = resolver(conta, chat_id), "Esse número não tem WhatsApp"
            except Exception as e:  # noqa: BLE001
                certo, erro = None, "O WhatsApp não respondeu. A mensagem não foi enviada"
                log("whatsapp web: não conferi o número —", str(id_)[:8], type(e).__name__)
            if not certo:
                q.execute("UPDATE public.whatsapp_saida SET estado = 'falhou', erro = %s, atualizada_em = now() WHERE id = %s", (erro, id_))
                commit()
                continue
            chat_id = certo
            q.execute("UPDATE public.whatsapp_saida SET chat_id = %s WHERE id = %s", (chat_id, id_))   # a tela passa para este id
            commit()
        try:
            if editar_id:   # o texto guardado só muda depois de o WhatsApp aceitar
                if not id_no_whatsapp(editar_id):
                    raise ValueError("essa mensagem não pode ser editada")
                editar(conta, chat_id, id_no_whatsapp(editar_id), texto)
                q.execute("UPDATE public.whatsapp_mensagens SET texto = %s, editada_em = now() WHERE id = %s AND user_id = %s AND conta = %s AND de_mim",
                          (texto, editar_id, user_id, conta))
            elif arquivo:
                enviar_arquivo(conta, chat_id, texto, json.loads(arquivo) if isinstance(arquivo, str) else arquivo)
            else:
                enviar(conta, chat_id, texto, id_no_whatsapp(responder_a))
            estado, erro = "enviado", None
        except Exception as e:  # noqa: BLE001
            estado, erro = "falhou", motivo_da_falha(e)
            log("whatsapp web: envio falhou —", str(id_)[:8], type(e).__name__)
        q.execute("UPDATE public.whatsapp_saida SET estado = %s, erro = %s, atualizada_em = now() WHERE id = %s", (estado, erro, id_))
        commit()


def buscar_fotos(q, commit, contas, foto=_foto, log=print, limite=4):
    q.execute("""SELECT user_id, conta, chat_id FROM public.whatsapp_fotos
                  WHERE (buscada_em IS NULL OR pedida_em > buscada_em) AND conta = ANY(%s) ORDER BY pedida_em LIMIT %s""", (contas, limite))
    pedidos = q.fetchall()
    commit()
    for user_id, conta, chat_id in pedidos:
        try:
            dados = foto(conta, chat_id)
        except Exception as e:  # noqa: BLE001
            log("whatsapp web: foto falhou —", type(e).__name__)
            dados = None
        texto = base64.b64encode(dados).decode() if dados and len(dados) <= FOTO_MAX else None
        # falha passageira não apaga a foto que já havia
        q.execute("""UPDATE public.whatsapp_fotos SET foto = coalesce(%s, foto), buscada_em = greatest(now(), pedida_em)
                      WHERE user_id = %s AND conta = %s AND chat_id = %s""", (texto, user_id, conta, chat_id))
        commit()


# ---------------------------------------------------------------- entregue / lida

_ACK_VISTO = {}   # (conta, conversa) → quando foi conferida
_ULT_ACKS = [0.0]


def _ler_mensagens(conta, chat_id):
    cfg = x1.waha_config(conta)
    url = f"{cfg.get('waha_url', 'http://localhost:3000')}/api/{cfg.get('sessao', 'default')}/chats/{urllib.parse.quote(chat_id, safe='')}/messages?limit=40&downloadMedia=false"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"X-Api-Key": cfg["waha_api_key"]}), timeout=20) as r:
        return json.loads(r.read() or b"[]")


def intervalo_de_conferencia(idade_s):
    """Mensagem recente é conferida logo; a antiga ainda sem leitura, de vez em quando."""
    return 15 if idade_s < 3600 else 180 if idade_s < 86_400 else 900


def escolher_para_conferir(candidatas, visto, t, limite):
    """Quem conferir nesta rodada. `candidatas`: (dono, conta, conversa, idade em s). As da última hora vão na frente (são as
    que a tela está mostrando); sobra sempre um lugar para as antigas, para elas não ficarem esquecidas. 30/11: com ~200
    conversas na fila, as antigas passavam na frente e o risco de mensagem recém-enviada demorava minutos."""
    da_vez = [x for x in candidatas if t - visto.get((x[1], x[2]), 0) >= intervalo_de_conferencia(float(x[3]))]
    da_vez.sort(key=lambda x: visto.get((x[1], x[2]), 0))   # quem espera há mais tempo primeiro (as nunca vistas, das mais novas para as antigas)
    novas = [x for x in da_vez if float(x[3]) < 3600]
    antigas = [x for x in da_vez if float(x[3]) >= 3600]
    das_novas = novas[:limite - 1 if antigas else limite]
    das_antigas = antigas[:limite - len(das_novas)]
    return das_novas + das_antigas


def acks_das_mensagens(mensagens):
    """{código da mensagem: estado} só das minhas. O código é o 3º pedaço do id ("true_<chat>_<código>"), que não muda com @lid."""
    acks = {}
    for m in mensagens or []:
        partes = str(m.get("id") or "").split("_")
        if m.get("fromMe") and len(partes) >= 3 and isinstance(m.get("ack"), int) and -1 <= m["ack"] <= 4:
            acks[partes[2]] = m["ack"]
    return acks


def atualizar_acks(q, commit, contas, ler=_ler_mensagens, visto=_ACK_VISTO, agora=time.time, log=print, limite=6):
    """Conversas particulares com mensagem minha dos últimos 3 dias ainda não lida. Grupo fica de fora: lido por um não é lido por todos."""
    q.execute("""SELECT user_id, conta, chat_id, extract(epoch FROM now() - max(enviada_em)) FROM public.whatsapp_mensagens
                  WHERE de_mim AND NOT eh_grupo AND coalesce(ack, 0) < 3 AND enviada_em > now() - interval '3 days' AND conta = ANY(%s)
                  GROUP BY 1, 2, 3 ORDER BY max(enviada_em) DESC LIMIT 400""", (contas,))
    candidatas = q.fetchall()
    commit()
    t = agora()
    for user_id, conta, chat_id, _ in escolher_para_conferir(candidatas, visto, t, limite):
        visto[(conta, chat_id)] = t
        try:
            acks = acks_das_mensagens(ler(conta, chat_id))
        except Exception as e:  # noqa: BLE001
            log("whatsapp web: não li as confirmações —", conta, type(e).__name__)
            continue
        if not acks:
            continue
        q.execute("""UPDATE public.whatsapp_mensagens m SET ack = v.ack FROM unnest(%s::text[], %s::int[]) AS v(codigo, ack)
                      WHERE m.user_id = %s AND m.conta = %s AND m.chat_id = %s AND m.de_mim AND split_part(m.id, '_', 3) = v.codigo
                        AND (m.ack IS NULL OR m.ack < v.ack)""", (list(acks), list(acks.values()), user_id, conta, chat_id))
        commit()


def passada(log=print):
    """Roda a cada segundo, na mesma conexão (abrir uma por vez pesa no banco)."""
    try:
        c = _CON["c"] or connect()
        _CON["c"] = c
        q = c.cursor()
        contas = contas_daqui()
        enviar_fila(q, c.commit, contas, log=log)
        if time.time() - _ULT_FOTOS[0] >= 2:
            _ULT_FOTOS[0] = time.time()
            buscar_fotos(q, c.commit, contas, log=log)
        if time.time() - _ULT_ACKS[0] >= 5:
            _ULT_ACKS[0] = time.time()
            atualizar_acks(q, c.commit, contas, log=log)
    except Exception:
        velha, _CON["c"] = _CON["c"], None
        try:
            if velha:
                velha.close()
        except Exception:  # noqa: BLE001
            pass
        raise
