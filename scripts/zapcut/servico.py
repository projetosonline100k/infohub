"""Serviço do ZapCut (servidor): recebe as mensagens do número do ZapCut, edita e devolve.

Isolado do resto do Hub: WAHA próprio, porta própria, pasta própria e só as tabelas zapcut_*.

    python3 servico.py                      roda o serviço
    python3 servico.py --estado             situação do número, contas e fila
    python3 servico.py --conectar 55DDNUM   pede o código para ligar o número do ZapCut (digitado no celular dele)
    python3 servico.py --editar video.mp4 destaque ["pedido"]   edita um arquivo local com o Claude do servidor (teste)

Config em ~/.infopro-hub/zapcut/config.json (waha_url, waha_api_key, sessao, porta, segredo_webhook, link, casa).
"""
import json
import os
import queue
import secrets
import shutil
import sys
import tempfile
import threading
import time
import traceback
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(AQUI.parent))
import cerebro  # noqa: E402
import conversa  # noqa: E402
import editar  # noqa: E402

PASTA = Path.home() / ".infopro-hub" / "zapcut"
VIDEOS = PASTA / "videos"
GUARDA_HORAS = 48
_arquivos = {}          # token → caminho (só enquanto o WhatsApp busca o vídeo)
_entrada = queue.Queue()
_local = threading.local()
_travas = {}


def log(*p):
    print(f"[{datetime.now():%d/%m %H:%M:%S}]", *p, flush=True)


def config():
    return json.loads((PASTA / "config.json").read_text())


# ---------------------------------------------------------------- banco
def _fechar():
    try:
        _local.c.close()
    except Exception:  # noqa: BLE001
        pass
    _local.c = None


def db(sql, args=()):
    """Uma conexão por thread, reaproveitada. Parada há um tempo, é testada antes: comando nunca é repetido às cegas."""
    from migration_db import connect
    if getattr(_local, "c", None) is not None and time.time() - _local.uso > 30:
        try:
            _local.c.cursor().execute("SELECT 1")
            _local.c.commit()
        except Exception:  # noqa: BLE001
            _fechar()
    if getattr(_local, "c", None) is None:
        _local.c = connect()
    try:
        q = _local.c.cursor()
        q.execute(sql, args)
        linhas = q.fetchall() if q.description else []
        _local.c.commit()
    except Exception:
        _fechar()
        raise
    _local.uso = time.time()
    return linhas


COLUNAS_CONTA = "id, telefone, chat_id, nome, token, cerebro, chave_segredo, chave_erro, modelo, bloqueada, pausada, preferencias"


def _conta(linha):
    return dict(zip([c.strip() for c in COLUNAS_CONTA.split(",")], linha))


def conta_por_id(id_):
    r = db(f"SELECT {COLUNAS_CONTA} FROM public.zapcut_contas WHERE id = %s", (id_,))
    return _conta(r[0]) if r else None


def ligado(conta):
    return (conta["cerebro"] == "casa" or conta["chave_segredo"] is not None) and not conta["chave_erro"]


def quem(conta):
    chave = None
    if conta["cerebro"] == "chave" and conta["chave_segredo"]:
        r = db("SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = %s", (conta["chave_segredo"],))
        chave = r[0][0] if r else None
    return {"cerebro": conta["cerebro"], "chave": chave, "modelo": conta["modelo"]}


def link_de(conta):
    return f"{config()['link']}#c={conta['token']}"


# ---------------------------------------------------------------- WhatsApp
def waha(caminho, corpo=None, tempo=60):
    c = config()
    req = urllib.request.Request(c["waha_url"] + caminho, data=None if corpo is None else json.dumps(corpo).encode(),
                                 headers={"X-Api-Key": c["waha_api_key"], "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=tempo) as r:
        return json.loads(r.read() or b"{}")


def dizer(conta, texto):
    guardar_mensagem(f"zc-{uuid.uuid4()}", conta, True, texto)     # antes de enviar: o eco na conversa consigo mesmo já é reconhecido
    waha("/api/sendText", {"session": config().get("sessao", "default"), "chatId": conta["chat_id"], "text": texto})


def mandar_video(conta, arquivo, legenda):
    token = secrets.token_hex(24)
    guardar_mensagem(f"zc-{uuid.uuid4()}", conta, True, legenda)
    _arquivos[token] = Path(arquivo)
    try:
        waha("/api/sendVideo", {"session": config().get("sessao", "default"), "chatId": conta["chat_id"], "caption": legenda,
                                "file": {"mimetype": "video/mp4", "filename": "zapcut.mp4",
                                         "url": f"http://127.0.0.1:{config()['porta']}/arquivo/{token}/zapcut.mp4"}}, tempo=600)
    finally:
        _arquivos.pop(token, None)


def guardar_mensagem(id_, conta, de_mim, texto):
    return bool(db("INSERT INTO public.zapcut_mensagens (id, conta_id, de_mim, texto) VALUES (%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING RETURNING id",
                   (id_, conta["id"], de_mim, (texto or "")[:4000])))


def telefone_do_chat(chat_id):
    if chat_id.endswith("@lid"):
        try:
            sessao = config().get("sessao", "default")
            chat = waha(f"/api/{sessao}/lids/{urllib.parse.quote(chat_id)}").get("pn") or chat_id
        except Exception:  # noqa: BLE001
            chat = chat_id
        return chat.split("@")[0]
    return chat_id.split("@")[0]


def mesmo_numero(a, b):
    """Número brasileiro com ou sem o nono dígito."""
    n = lambda t: (t[:4] + t[-8:]) if t.startswith("55") else t
    return n(a) == n(b)


def conta_do_chat(chat_id, nome):
    telefone = telefone_do_chat(chat_id)
    r = db(f"SELECT {COLUNAS_CONTA} FROM public.zapcut_contas WHERE telefone = %s", (telefone,))
    if r:
        conta = _conta(r[0])
        if conta["chat_id"] != chat_id:
            db("UPDATE public.zapcut_contas SET chat_id = %s WHERE id = %s", (chat_id, conta["id"]))
            conta["chat_id"] = chat_id
        return conta, False
    casa = any(mesmo_numero(telefone, d) for d in config().get("casa", []))
    r = db(f"""INSERT INTO public.zapcut_contas (telefone, chat_id, nome, cerebro) VALUES (%s,%s,%s,%s)
               ON CONFLICT (telefone) DO UPDATE SET chat_id = excluded.chat_id RETURNING {COLUNAS_CONTA}""",
           (telefone, chat_id, (nome or "")[:80] or None, "casa" if casa else "chave"))
    return _conta(r[0]), True


# ---------------------------------------------------------------- vídeo que chega
def baixar(url, destino):
    c = config()
    # o endereço vem do nosso WAHA; só o caminho é usado, para a chave nunca ir a outro lugar
    caminho = urllib.parse.urlsplit(url)
    alvo = c["waha_url"] + caminho.path + (f"?{caminho.query}" if caminho.query else "")
    total = 0
    with urllib.request.urlopen(urllib.request.Request(alvo, headers={"X-Api-Key": c["waha_api_key"]}), timeout=300) as r, open(destino, "wb") as f:
        while bloco := r.read(1 << 20):
            total += len(bloco)
            if total > conversa.MAX_BYTES:
                return total
            f.write(bloco)
    return total


def receber_video(conta, media, texto=""):
    if not media.get("url"):
        dizer(conta, "O vídeo não chegou inteiro aqui. Pode mandar de novo?")
        return
    hoje = db("SELECT count(*) FROM public.zapcut_videos WHERE conta_id = %s AND criado_em > now() - interval '24 hours'", (conta["id"],))[0][0]
    if hoje >= conversa.POR_DIA:
        dizer(conta, conversa.recusa_de_video(0, 0, hoje))
        return
    if shutil.disk_usage(PASTA).free < 5 * 1024**3:
        log("disco quase cheio: vídeo recusado")
        dizer(conta, "Estou sem espaço para receber vídeos agora. Tente mais tarde.")
        return
    vid = str(uuid.uuid4())
    pasta = VIDEOS / vid
    pasta.mkdir(parents=True)
    try:
        tamanho = baixar(media["url"], pasta / "bruto")
        recusa = conversa.recusa_de_video(tamanho, 0, hoje)
        segundos = 0
        if not recusa:
            segundos, tem_audio = editar.info(pasta / "bruto")
            recusa = conversa.recusa_de_video(tamanho, segundos, hoje) or (None if tem_audio else "Esse vídeo está sem som. Eu edito vídeos com fala.")
    except ValueError:
        recusa = "Não consegui abrir esse arquivo como vídeo."
    except Exception as e:  # noqa: BLE001
        log("download falhou:", type(e).__name__)
        recusa = "Não consegui baixar o vídeo. Pode mandar de novo?"
    if recusa:
        shutil.rmtree(pasta, ignore_errors=True)
        dizer(conta, recusa)
        return
    # um vídeo esperando resposta por vez: o novo substitui o anterior
    db("UPDATE public.zapcut_videos SET estado = 'cancelado', atualizado_em = now() WHERE conta_id = %s AND estado IN ('aguardando_estilo', 'aguardando_claude') AND estilo IS NULL",
       (conta["id"],))
    estado = "aguardando_estilo" if ligado(conta) else "aguardando_claude"
    db("INSERT INTO public.zapcut_videos (id, conta_id, estado, duracao) VALUES (%s,%s,%s,%s)", (vid, conta["id"], estado, round(segundos, 1)))
    if not ligado(conta):
        dizer(conta, conversa.msg_conectar(link_de(conta), conta["chave_erro"]))
        return
    # escolha na legenda do próprio vídeo, ou o estilo padrão que o administrador deixou para a pessoa
    escolha = conversa.estilo_na_chegada(texto, (conta["preferencias"] or {}).get("estilo"))
    if not escolha:
        dizer(conta, conversa.msg_estilos())
        if conversa.quer_sem_fundo(texto):
            receber_texto(conta, texto)
        return
    antes = posicao_na_fila()
    na_fila(vid, escolha[0], escolha[1])
    dizer(conta, aviso_de_fila(antes))


# ---------------------------------------------------------------- texto que chega
def ultimo_video(conta):
    r = db("""SELECT id, estado, estilo, pedido, versao FROM public.zapcut_videos
               WHERE conta_id = %s AND estado NOT IN ('cancelado', 'expirado') ORDER BY atualizado_em DESC LIMIT 1""", (conta["id"],))
    return dict(zip(("id", "estado", "estilo", "pedido", "versao"), r[0])) if r else None


def na_fila(video_id, estilo, pedido, nova_versao=False):
    db("""UPDATE public.zapcut_videos SET estado = 'na_fila', estilo = %s, pedido = %s, versao = versao + %s, mensagem = NULL, atualizado_em = now()
           WHERE id = %s""", (estilo, pedido, 1 if nova_versao else 0, video_id))


def posicao_na_fila():
    return db("SELECT count(*) FROM public.zapcut_videos WHERE estado IN ('na_fila', 'editando')")[0][0]


def aviso_de_fila(antes):
    return "Fechado! Editando agora, já te mando ✂️" if antes == 0 else f"Fechado! Tem {antes} na frente; te mando assim que ficar pronto ✂️"


def receber_texto(conta, texto):
    video = ultimo_video(conta)
    if conversa.quer_link(texto):
        dizer(conta, f"O seu painel (link só seu):\n{link_de(conta)}")
        return
    if not ligado(conta):
        dizer(conta, conversa.msg_conectar(link_de(conta), conta["chave_erro"]))
        return
    if video and conversa.quer_cancelar(texto) and video["estado"] in ("aguardando_estilo", "na_fila"):
        db("UPDATE public.zapcut_videos SET estado = 'cancelado', atualizado_em = now() WHERE id = %s AND estado = %s", (video["id"], video["estado"]))
        dizer(conta, "Cancelado. Quando quiser, é só mandar outro vídeo.")
        return
    if video and video["estado"] == "aguardando_estilo" and conversa.quer_sem_fundo(texto):
        # a edição 1.1 ainda está sendo montada: o vídeo fica guardado esperando
        db("UPDATE public.zapcut_videos SET pedido = '1.1', atualizado_em = now() WHERE id = %s", (video["id"],))
        dizer(conta, "Anotado: *1.1*, sem fundo. Essa edição ainda está sendo montada; guardei o seu vídeo e te mando quando ficar pronta.")
        return
    if video and video["estado"] == "aguardando_estilo":
        escolha = conversa.estilo_escolhido(texto)
        if escolha:
            antes = posicao_na_fila()
            na_fila(video["id"], escolha[0], escolha[1])
            dizer(conta, aviso_de_fila(antes))
            return
    if video and video["estado"] == "erro" and conversa.quer_de_novo(texto) and (VIDEOS / str(video["id"]) / "bruto").exists():
        antes = posicao_na_fila()
        na_fila(video["id"], video["estilo"], video["pedido"])
        dizer(conta, aviso_de_fila(antes))
        return
    conversar(conta, video)


SITUACOES = {"aguardando_estilo": "há um vídeo esperando a pessoa escolher o estilo (1 a 4)", "na_fila": "o vídeo está na fila para editar",
             "editando": "o vídeo está sendo editado agora", "enviando": "o vídeo está sendo enviado", "erro": "a última edição falhou; a pessoa pode responder 'de novo'",
             "pronto": "o último vídeo já foi entregue e pode ser refeito"}


def conversar(conta, video):
    historico = db("SELECT de_mim, texto FROM public.zapcut_mensagens WHERE conta_id = %s ORDER BY criada_em DESC LIMIT 16", (conta["id"],))[::-1]
    situacao = SITUACOES.get(video["estado"], "sem vídeo no momento") if video else "a pessoa ainda não mandou vídeo"
    if video and video["estilo"]:
        situacao += f"; estilo atual: {video['estilo']}; instruções atuais: {video['pedido'] or 'nenhuma'}"
    try:
        r = cerebro.conversar(quem(conta), historico, situacao)
    except cerebro.ChaveRecusada as e:
        db("UPDATE public.zapcut_contas SET chave_erro = %s WHERE id = %s", (str(e), conta["id"]))
        dizer(conta, conversa.msg_conectar(link_de(conta), str(e)))
        return
    except cerebro.ClaudeIndisponivel as e:
        log("conversa:", e)
        dizer(conta, "O seu Claude não respondeu agora. Tente de novo em um minuto.")
        return
    if r["refazer"] and video and video["estado"] == "pronto":
        if not (VIDEOS / str(video["id"]) / "bruto").exists():
            dizer(conta, "Esse vídeo já foi apagado daqui (guardo por 2 dias). Me manda de novo que eu faço.")
            return
        na_fila(video["id"], r["estilo"] or video["estilo"], r["pedido"], nova_versao=True)
    elif r["refazer"] and video and video["estado"] in ("aguardando_estilo", "na_fila"):
        if r["estilo"] or video["estilo"]:
            na_fila(video["id"], r["estilo"] or video["estilo"], r["pedido"])
    elif r["refazer"]:
        r["resposta"] = "Assim que este terminar, me diga de novo o ajuste que eu refaço." if video else "Me manda o vídeo que eu faço assim."
    if r["resposta"]:
        dizer(conta, r["resposta"])


def chat_da_mensagem(p):
    partes = str(p.get("id") or "").split("_")
    if len(partes) >= 3 and "@" in partes[1]:
        return partes[1]
    return (p.get("to") if p.get("fromMe") else p.get("from")) or ""


def conta_existente(chat_id):
    r = db(f"SELECT {COLUNAS_CONTA} FROM public.zapcut_contas WHERE telefone = %s", (telefone_do_chat(chat_id),))
    return _conta(r[0]) if r else None


def sessao_aberta(conta):
    """No número pessoal a conversa se fecha sozinha: vale 2 horas desde a última troca, ou enquanto há vídeo saindo."""
    if not conta or conta["pausada"]:
        return False
    return db("""SELECT EXISTS (SELECT 1 FROM public.zapcut_mensagens WHERE conta_id = %s AND criada_em > now() - interval '2 hours')
                     OR EXISTS (SELECT 1 FROM public.zapcut_videos WHERE conta_id = %s AND estado IN ('na_fila', 'editando', 'enviando'))""",
              (conta["id"], conta["id"]))[0][0]


def eco(conta, texto):
    """Na conversa consigo mesmo, o que o próprio ZapCut mandou volta como mensagem do dono."""
    return bool(db("""SELECT 1 FROM public.zapcut_mensagens WHERE conta_id = %s AND de_mim AND btrim(texto) = %s
                       AND criada_em > now() - interval '30 minutes' LIMIT 1""", (conta["id"], texto)))


def filtrar_pessoal(p, c):
    """O número é o pessoal do dono: devolve (chat, é a conversa dele consigo) só quando pode ser para o ZapCut.
    Nada de quem não chamou é guardado, baixado ou respondido."""
    de_mim, chat = bool(p.get("fromMe")), chat_da_mensagem(p)
    if not chat.endswith(("@c.us", "@lid")) or time.time() - float(p.get("timestamp") or time.time()) > 600:
        return None
    if de_mim and p.get("source") == "api":
        return None             # foi enviado por programa (o próprio ZapCut)
    consigo = de_mim and mesmo_numero(telefone_do_chat(chat), c["meu_numero"])
    if de_mim and not consigo:
        conta = conta_existente(chat) if p.get("source") == "app" else None
        if conta:               # o dono respondeu à mão: o ZapCut sai da conversa
            db("UPDATE public.zapcut_contas SET pausada = true WHERE id = %s", (conta["id"],))
        return None
    return chat, consigo


def tratar(evento):
    p = evento.get("payload") or {}
    if evento.get("event") not in ("message", "message.any") or not p.get("id"):
        return
    c = config()
    pessoal = bool(c.get("numero_pessoal"))
    bruto = p.get("_data") or {}
    nome = p.get("notifyName") or bruto.get("pushName") or (bruto.get("Info") or {}).get("PushName")
    ativando = False
    if pessoal:
        passou = filtrar_pessoal(p, c)
        if not passou:
            return
        chat, consigo = passou
        escrito = (p.get("body") or "").strip()
        conta = conta_existente(chat)
        if consigo and conta and ((escrito and eco(conta, escrito)) or escrito.startswith("Prontinho ✂️")):
            return
        ativando = conversa.quer_ativar(escrito)
        if not ativando and not sessao_aberta(conta):
            return
        conta, nova = conta_do_chat(chat, None if consigo else nome)
        if ativando:
            db("UPDATE public.zapcut_contas SET pausada = false WHERE id = %s", (conta["id"],))
    else:
        chat = p.get("from") or ""
        if p.get("fromMe") or not chat.endswith(("@c.us", "@lid")):
            return      # só conversa direta; grupo, canal e status ficam de fora
        if time.time() - float(p.get("timestamp") or time.time()) > 6 * 3600:
            return      # histórico antigo que o WhatsApp reenvia ao conectar
        conta, nova = conta_do_chat(chat, nome)
    if conta["bloqueada"]:
        return
    texto, media = (p.get("body") or "").strip(), p.get("media") or {}
    mime = (media.get("mimetype") or "").lower()
    video = p.get("hasMedia") and (mime.startswith("video/") or str(media.get("filename") or "").lower().endswith((".mp4", ".mov", ".m4v", ".webm")))
    if not guardar_mensagem(str(p["id"]), conta, False, texto or ("[vídeo]" if video else "[arquivo]")):
        return      # aviso repetido
    with _travas.setdefault(conta["id"], threading.Lock()):
        if pessoal and conversa.quer_sair(texto):
            db("UPDATE public.zapcut_contas SET pausada = true WHERE id = %s", (conta["id"],))
            db("""UPDATE public.zapcut_videos SET estado = 'cancelado', atualizado_em = now()
                   WHERE conta_id = %s AND estado IN ('aguardando_estilo', 'aguardando_claude', 'na_fila')""", (conta["id"],))
            dizer(conta, "Saí desta conversa. Para voltar, é só escrever *zapcut*.")
            return
        if nova or ativando:
            dizer(conta, conversa.msg_boas_vindas(conta["nome"], link_de(conta), ligado(conta), pessoal))
            if not video:
                return
        if video:
            receber_video(conta, media, texto)
        elif p.get("hasMedia"):
            dizer(conta, "Por enquanto eu entendo vídeo e texto 🙂")
        elif texto:
            receber_texto(conta, texto)


# ---------------------------------------------------------------- edição
def editar_arquivo(pasta, bruto, estilo, pedido, quem_, prefs=None):
    """Do bruto ao final.mp4. A transcrição fica guardada: refazer é rápido."""
    pasta = Path(pasta)
    duracao, tem_audio = editar.info(bruto)
    wav, falas = pasta / "audio.wav", pasta / "palavras.json"
    editar.extrair_audio(bruto, wav)
    if falas.exists():
        palavras = json.loads(falas.read_text())
    else:
        palavras = editar.transcrever(wav)
        falas.write_text(json.dumps(palavras, ensure_ascii=False))
    if not palavras:
        raise ValueError("não encontrei fala no vídeo")
    prefs = prefs or {}
    fixas = prefs.get("instrucoes")
    if fixas:
        pedido = f"{pedido}\nInstruções que valem para todos os vídeos desta pessoa: {fixas}".strip()
    plano = cerebro.planejar(quem_, palavras, pedido)
    palavras = [dict(w, p=plano["correcoes"].get(i, w["p"])) for i, w in enumerate(palavras)]
    segs = editar.trechos(palavras, editar.silencios(wav), duracao, plano["cortadas"])
    tamanho = editar.saida_para(*editar.tamanho_na_tela(bruto, pasta))
    ass = editar.legendas_ass(palavras, segs, estilo, *tamanho, cortadas=plano["cortadas"], destaques=plano["destaques"], prefs=prefs)
    final, total = editar.renderizar(bruto, pasta, segs, ass, tamanho, tem_audio, prefs=prefs)
    return final, total, plano


def editar_proximo():
    r = db("""UPDATE public.zapcut_videos SET estado = 'editando', atualizado_em = now()
               WHERE id = (SELECT id FROM public.zapcut_videos WHERE estado = 'na_fila' ORDER BY atualizado_em LIMIT 1 FOR UPDATE SKIP LOCKED)
              RETURNING id, conta_id, estilo, pedido, versao, duracao""")
    if not r:
        return False
    vid, conta_id, estilo, pedido, versao, duracao = r[0]
    conta, pasta = conta_por_id(conta_id), VIDEOS / str(vid)
    try:
        log("editando", str(vid)[:8], estilo, f"v{versao}")
        if not (pasta / "bruto").exists():
            raise ValueError("o arquivo desse vídeo já foi apagado; mande de novo")
        final, total, plano = editar_arquivo(pasta, pasta / "bruto", estilo, pedido, quem(conta), conta["preferencias"])
        db("UPDATE public.zapcut_videos SET estado = 'enviando', duracao_final = %s, plano = %s::jsonb, atualizado_em = now() WHERE id = %s",
           (total, json.dumps(plano, ensure_ascii=False), vid))
        legenda = f"Prontinho ✂️ {_mmss(duracao)} → {_mmss(total)}. {plano['resumo']}".strip() + "\n\nSe quiser mudar algo, é só me dizer."
        mandar_video(conta, final, legenda)
        db("UPDATE public.zapcut_videos SET estado = 'pronto', mensagem = %s, atualizado_em = now() WHERE id = %s", (plano["resumo"], vid))
        log("entregue", str(vid)[:8])
    except cerebro.ChaveRecusada as e:
        db("UPDATE public.zapcut_contas SET chave_erro = %s WHERE id = %s", (str(e), conta_id))
        db("UPDATE public.zapcut_videos SET estado = 'aguardando_claude', mensagem = %s, atualizado_em = now() WHERE id = %s", (str(e), vid))
        dizer(conta, conversa.msg_conectar(link_de(conta), str(e)))
    except Exception as e:  # noqa: BLE001
        log("edição falhou:", str(vid)[:8], traceback.format_exc()[-800:])
        motivo = str(e) if isinstance(e, (ValueError, cerebro.ClaudeIndisponivel)) else "tive um problema ao montar o vídeo"
        db("UPDATE public.zapcut_videos SET estado = 'erro', mensagem = %s, atualizado_em = now() WHERE id = %s", (motivo[:300], vid))
        dizer(conta, f"Não deu desta vez: {motivo}.\nResponda *de novo* para eu tentar outra vez.")
    return True


def _mmss(s):
    s = int(round(float(s or 0)))
    return f"{s // 60}:{s % 60:02d}"


def retomar_quem_conectou():
    """Quem ligou o Claude no painel com vídeo esperando: segue daqui."""
    r = db("""SELECT v.id, v.conta_id, v.estilo, v.pedido FROM public.zapcut_videos v JOIN public.zapcut_contas c ON c.id = v.conta_id
               WHERE v.estado = 'aguardando_claude' AND NOT c.bloqueada AND c.chave_erro IS NULL AND (c.cerebro = 'casa' OR c.chave_segredo IS NOT NULL)""")
    for vid, conta_id, estilo, pedido in r:
        conta = conta_por_id(conta_id)
        estilo = estilo or (conta["preferencias"] or {}).get("estilo")
        if estilo:
            na_fila(vid, estilo, pedido)
            dizer(conta, "Claude conectado ✅ Voltando para o seu vídeo.")
        else:
            db("UPDATE public.zapcut_videos SET estado = 'aguardando_estilo', atualizado_em = now() WHERE id = %s", (vid,))
            dizer(conta, "Claude conectado ✅\n\n" + conversa.msg_estilos())


def bater():
    """O sinal de vida que o modo adm mostra: WhatsApp e disco."""
    try:
        situacao = waha(f"/api/sessions/{config().get('sessao', 'default')}", tempo=15).get("status")
    except Exception:  # noqa: BLE001
        situacao = "SEM_RESPOSTA"
    valor = json.dumps({"quando": datetime.now().astimezone().isoformat(), "whatsapp": situacao,
                        "disco_livre_gb": round(shutil.disk_usage(PASTA).free / 1024**3, 1)})
    db("INSERT INTO public.zapcut_config (chave, valor) VALUES ('batimento', %s) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor", (valor,))


def laco_batimento():
    while True:
        try:
            bater()
        except Exception as e:  # noqa: BLE001
            log("batimento:", type(e).__name__)
        time.sleep(60)


def limpar():
    r = db(f"""SELECT id, estado FROM public.zapcut_videos
                WHERE atualizado_em < now() - interval '{GUARDA_HORAS} hours' AND estado NOT IN ('na_fila', 'editando', 'enviando')""")
    for vid, estado in r:
        pasta = VIDEOS / str(vid)
        if pasta.exists():
            shutil.rmtree(pasta, ignore_errors=True)
        if estado.startswith("aguardando"):
            db("UPDATE public.zapcut_videos SET estado = 'expirado' WHERE id = %s", (vid,))


def laco_editor():
    ultima_limpeza = 0
    while True:
        try:
            retomar_quem_conectou()
            if time.time() - ultima_limpeza > 3600:
                ultima_limpeza = time.time()
                limpar()
            if not editar_proximo():
                time.sleep(8)
        except Exception:  # noqa: BLE001
            log("laço do editor:", traceback.format_exc()[-600:])
            time.sleep(30)


def laco_entrada():
    with ThreadPoolExecutor(max_workers=4) as turma:
        while True:
            turma.submit(_tratar_com_log, _entrada.get())


def _tratar_com_log(evento):
    try:
        tratar(evento)
    except Exception:  # noqa: BLE001
        log("mensagem falhou:", traceback.format_exc()[-600:])


# ---------------------------------------------------------------- servidor
class Web(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        u = urllib.parse.urlsplit(self.path)
        chave = urllib.parse.parse_qs(u.query).get("k", [""])[0]
        if u.path != "/webhook" or not secrets.compare_digest(chave, config()["segredo_webhook"]):
            return self.send_error(404)
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n < 5_000_000:
            return self.send_error(413)
        try:
            _entrada.put(json.loads(self.rfile.read(n)))
        except ValueError:
            return self.send_error(400)
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        partes = self.path.split("/")
        arquivo = _arquivos.get(partes[2]) if len(partes) == 4 and partes[1] == "arquivo" else None
        if not arquivo or self.client_address[0] not in ("127.0.0.1", "::1"):
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Length", str(arquivo.stat().st_size))
        self.end_headers()
        with open(arquivo, "rb") as f:
            shutil.copyfileobj(f, self.wfile)


def rodar():
    VIDEOS.mkdir(parents=True, exist_ok=True)
    db("UPDATE public.zapcut_videos SET estado = 'na_fila' WHERE estado = 'editando'")
    # caiu no meio do envio: não dá para saber se saiu, então não manda sozinho de novo
    db("UPDATE public.zapcut_videos SET estado = 'erro', mensagem = 'o serviço reiniciou durante o envio' WHERE estado = 'enviando'")
    threading.Thread(target=laco_entrada, daemon=True).start()
    threading.Thread(target=laco_editor, daemon=True).start()
    threading.Thread(target=laco_batimento, daemon=True).start()
    porta = config()["porta"]
    log("ZapCut ouvindo na porta", porta)
    ThreadingHTTPServer(("127.0.0.1", porta), Web).serve_forever()


def estado():
    try:
        s = waha(f"/api/sessions/{config().get('sessao', 'default')}")
        print("WhatsApp:", s.get("status"), "·", (s.get("me") or {}).get("id", "sem número ligado"))
    except Exception as e:  # noqa: BLE001
        print("WhatsApp: sem resposta", type(e).__name__)
    print("contas:", db("SELECT count(*) FROM public.zapcut_contas")[0][0])
    print("vídeos:", dict(db("SELECT estado, count(*) FROM public.zapcut_videos GROUP BY 1")))


def conectar(numero):
    sessao = config().get("sessao", "default")
    for caminho, corpo in (("/api/sessions", {"name": sessao, "start": True}), (f"/api/sessions/{sessao}/start", {})):
        try:
            waha(caminho, corpo)
            break
        except Exception:  # noqa: BLE001  (já existe: a segunda forma só a liga)
            pass
    if waha(f"/api/sessions/{sessao}").get("status") in ("FAILED", "STOPPED"):    # o código anterior venceu
        waha(f"/api/sessions/{sessao}/restart", {})
        time.sleep(3)
    for _ in range(30):
        situacao = waha(f"/api/sessions/{sessao}").get("status")
        if situacao == "SCAN_QR_CODE":
            break
        if situacao == "WORKING":
            raise SystemExit("o número já está ligado")
        time.sleep(2)
    r = waha(f"/api/{sessao}/auth/request-code", {"phoneNumber": numero})
    db("INSERT INTO public.zapcut_config (chave, valor) VALUES ('numero', %s) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor", (numero,))
    print("No celular desse número: WhatsApp > Aparelhos conectados > Conectar aparelho > Conectar com número de telefone")
    print("Código:", r.get("code"))


if __name__ == "__main__":
    if "--estado" in sys.argv:
        estado()
    elif "--conectar" in sys.argv:
        conectar("".join(ch for ch in sys.argv[sys.argv.index("--conectar") + 1] if ch.isdigit()))
    elif "--editar" in sys.argv:
        i = sys.argv.index("--editar")
        arquivo, estilo = Path(sys.argv[i + 1]).resolve(), sys.argv[i + 2]
        pasta = Path(tempfile.mkdtemp(prefix="zapcut-"))
        final, total, plano = editar_arquivo(pasta, arquivo, estilo, sys.argv[i + 3] if len(sys.argv) > i + 3 else "",
                                             {"cerebro": "casa", "chave": None, "modelo": "claude-sonnet-5-5"})
        print(json.dumps({"final": str(final), "segundos": total, "plano": plano}, ensure_ascii=False, indent=1))
    else:
        rodar()
