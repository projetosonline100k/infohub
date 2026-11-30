"""Fluxos de mensagem no WhatsApp (15/11/2026, Davi: "criar fluxos de mensagens também no WhatsApp, tipo o Many Hub").
Roda no Mac, dentro do ouvinte "só código" (o WAHA do WhatsApp do projeto está aqui). A cada poucos segundos (`passada`) cuida das execuções
(whatsapp_fluxo_execucoes = a caminhada de UM lead por um fluxo):
  iniciar             → confere o número no WhatsApp, pausa o agente automático desse lead e começa pelo primeiro bloco;
  mensagem            → manda o texto (opções viram "1) …"; links vão como "Título: url"); com opções, espera a resposta;
  esperar             → guarda a hora de retomar;
  condicao            → "respondeu?" ou "a última resposta contém a palavra"; segue por Sim/Não;
  aguardando_resposta → a resposta do lead (número, título ou texto) escolhe a saída; "Outra resposta" cobre o resto;
  fim                 → acaba.
Quem chama pelo botão de dúvida da oferta sai da automação (só aquele contato; `parar_para_quem_chamou`, 28/11).
Para quando o Davi pausa ou para pela tela (escrever na conversa não para, desde 19/11). Manda a qualquer hora, de madrugada também (27/11/2026, Davi: "se pessoas chegarem de madrugada, tem que disparar, não existe tempo ocioso").
O desenho do fluxo é o mesmo do Many Hub (src/components/automacoes/FluxoEditor.tsx, lógica em supabase/functions/_shared/fluxo.ts)."""
import json
import re
import sys
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "scripts"))
from migration_db import connect  # noqa: E402
import agente_x1 as x1  # noqa: E402

DEBOUNCE_S = 8        # espera o lead terminar de digitar
MAX_PASSOS = 40       # blocos por rodada (proteção contra laço)
ATIVAS = ("iniciar", "rodando", "aguardando_resposta", "aguardando_tempo")


# ---------------------------------------------------------------- lógica pura (testável sem banco nem WhatsApp)

def normalizar(t):
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in unicodedata.normalize("NFD", (t or "").lower()) if not unicodedata.combining(c))).strip()


_EU = {}   # conta → (quando conferiu, número do próprio WhatsApp)


def numero_proprio(conta):
    """O chat id do próprio número da conta (ex.: 5511…@c.us) ou None. Serve ao teste do Davi: ele dispara o fluxo para o próprio número e responde de lá."""
    ts, v = _EU.get(conta, (0, None))
    if time.time() - ts < 300:
        return v
    v = None
    try:
        cfg = x1.waha_config(conta)
        req = urllib.request.Request(f"{cfg.get('waha_url', 'http://localhost:3000')}/api/sessions/{cfg.get('sessao', 'default')}", headers={"X-Api-Key": cfg["waha_api_key"]})
        with urllib.request.urlopen(req, timeout=10) as r:
            v = ((json.loads(r.read() or b"{}").get("me") or {}).get("id")) or None
    except Exception:  # noqa: BLE001
        v = _EU.get(conta, (0, None))[1]
    _EU[conta] = (time.time(), v)
    return v


def numeros_proprios():
    """Os números das contas conectadas (para o teste no próprio número)."""
    contas = ["principal"]
    for cfgp in (Path.home() / ".infopro-hub").glob("whatsapp-*/config.json"):
        try:
            contas.append(json.loads(cfgp.read_text()).get("conta") or cfgp.parent.name.split("-", 1)[1])
        except Exception:  # noqa: BLE001
            pass
    return [n for n in {numero_proprio(c) for c in contas} if n]


def e_texto_do_robo(texto, recentes):
    """Conversa consigo mesmo: o que sai do número é o robô OU o Davi respondendo. Só é do robô se for igual a algo que o robô mandou."""
    n = x1.normalizar(texto)
    return any(n == e or (len(n) >= 15 and (e.startswith(n) or n in e)) for e in recentes if e)


def respostas_do_no(no):
    return [b for b in (no.get("dados", {}).get("botoes") or []) if b.get("tipo") == "resposta"]


def links_do_no(no):
    return [b for b in (no.get("dados", {}).get("botoes") or []) if b.get("tipo") == "link"]


def aguarda_resposta(no):
    return no.get("tipo") == "mensagem" and bool(respostas_do_no(no))


def no_por_id(g, id_):
    return next((n for n in g.get("nos", []) if n.get("id") == id_), None)


def destino(g, de, saida):
    lig = next((l for l in g.get("ligacoes", []) if l.get("de") == de and l.get("saida") == saida), None)
    return no_por_id(g, lig["para"]) if lig else None


def primeiro_no(g):
    return destino(g, "inicio", "proximo")


def preencher_variaveis(t, lead):
    """{nome}, {nome_completo}, {perfil}, {email}, {whatsapp}: o que não existe some sem deixar vírgula ou espaço sobrando (mesma regra de preencherVariaveis em fluxo.ts)."""
    lead = lead or {}
    completo = (lead.get("nome") or "").strip()
    valores = {"nome": completo.split(" ")[0] if completo else "", "nome_completo": completo, "perfil": (lead.get("perfil") or "").strip(),
               "email": (lead.get("email") or "").strip(), "whatsapp": (lead.get("whatsapp") or "").strip(), "usuario": ""}
    t = re.sub(r"\{(nome|nome_completo|usuario|perfil|email|whatsapp)\}", lambda m: valores.get(m.group(1), ""), t or "")
    t = re.sub(r"[ \t]+([,.!?;:])", r"\1", t)
    t = re.sub(r"(^|\n)[ \t]*[,;:][ \t]*", r"\1", t)
    return re.sub(r"[ \t]{2,}", " ", t).strip()


def usa_enquete(no):
    """Duas ou mais respostas viram uma ENQUETE do WhatsApp (a pessoa toca para votar; é o mais parecido com botão que um número comum permite).
    Uma resposta só (a enquete exige 2+), mais de 12 ou título com mais de 100 caracteres: cai na lista numerada."""
    r = respostas_do_no(no)
    return 2 <= len(r) <= 12 and all(0 < len((b.get("titulo") or "").strip()) <= 100 for b in r)


BRASILIA = timezone(timedelta(hours=-3))   # o Brasil não tem mais horário de verão (o servidor roda em UTC)


def cupom_do_dia(texto, dados, quando=None):
    """{cupom_do_dia} e {cupom_valido_ate} (29/11/2026, Davi: "todo dia a gente cria um cupomzinho novo"). Os cupons são criados na Kiwify com
    antecedência, um por dia: PREFIXO + ddmm do dia do envio, valendo até 23h59 do dia SEGUINTE (ninguém fica com menos de 24 h).
    O bloco guarda a série em dados.cupom_diario = {"prefixo", "primeiro", "ultimo"} (datas AAAA-MM-DD dos dias de envio que têm cupom).
    Fora da série, NÃO manda: melhor o fluxo parar com erro do que enviar um link sem desconto prometendo desconto."""
    if "{cupom_do_dia}" not in texto and "{cupom_valido_ate}" not in texto:
        return texto
    serie = dados.get("cupom_diario") or {}
    hoje = (quando or datetime.now(timezone.utc)).astimezone(BRASILIA).date()
    if not serie.get("prefixo") or not (str(serie.get("primeiro", "")) <= hoje.isoformat() <= str(serie.get("ultimo", ""))):
        raise ValueError(f"Sem cupom do dia para {hoje:%d/%m}: crie os próximos cupons na Kiwify e atualize a série do fluxo")
    return (texto.replace("{cupom_do_dia}", f"{serie['prefixo']}{hoje:%d%m}")
                 .replace("{cupom_valido_ate}", f"{hoje + timedelta(days=1):%d/%m} às 23h59"))


def texto_da_mensagem(no, lead):
    """O texto como vai pelo WhatsApp: variáveis trocadas; as opções viram lista numerada e os links vão por extenso."""
    t = preencher_variaveis(cupom_do_dia(no.get("dados", {}).get("texto") or "", no.get("dados", {})), lead)
    r, l = respostas_do_no(no), links_do_no(no)
    if r and not usa_enquete(no):
        t += "\n\n" + "\n".join(f"{i + 1}) {b.get('titulo', '').strip()}" for i, b in enumerate(r)) + "\n\nResponda com o número."
    if l:
        t += "\n\n" + "\n".join(f"{b.get('titulo', '').strip()}: {b.get('url', '')}" for b in l)
    return t


def saida_da_resposta(no, texto):
    """Qual saída a resposta do lead escolhe: o número da lista, o título (inteiro ou como palavra) ou 'outro'."""
    r = respostas_do_no(no)
    bruto = (texto or "").strip()
    m = re.match(r"^\s*(\d{1,2})\s*[\).:-]?\s*$", bruto)
    if m and 1 <= int(m.group(1)) <= len(r):
        return r[int(m.group(1)) - 1]["id"]
    t = normalizar(bruto)
    for b in r:
        nt = normalizar(b.get("titulo", ""))
        if nt and (nt == t or f" {nt} " in f" {t} "):
            return b["id"]
    return "outro"


def avaliar_condicao(no, respondeu, ultimo_texto):
    d = no.get("dados", {})
    if d.get("condicao") == "texto_contem":
        chave = normalizar(d.get("palavra", ""))
        return bool(chave) and f" {chave} " in f" {normalizar(ultimo_texto)} "
    return bool(respondeu)


def condicao_do_banco(q, ex, no):
    """Condições que olham o negócio (16/11, Davi: "se a pessoa comprou ou não comprou… conferir de verdade"): compra, ida ao checkout, tag, perfil do quiz.
    None = a condição não é do banco (resposta e texto vêm do chat)."""
    d = no.get("dados", {}); tipo = d.get("condicao")
    if tipo == "comprou":
        cond = _COMPRA
    elif tipo == "checkout":
        cond = "EXISTS (SELECT 1 FROM public.quiz_eventos ev WHERE ev.sessao = r.sessao AND ev.tipo = 'cta')"
    elif tipo == "tem_tag":
        cond = "EXISTS (SELECT 1 FROM public.quiz_lead_tags t WHERE t.resposta_id = r.id AND t.tag = lower(btrim(%s)))"
    elif tipo == "perfil":
        cond = "lower(btrim(coalesce(r.perfil, ''))) = lower(btrim(%s))"
    else:
        return None
    params = [d.get("tag_nome") or ""] if tipo == "tem_tag" else [d.get("palavra") or ""] if tipo == "perfil" else []
    q.execute(f"SELECT {cond} FROM public.quiz_respostas r JOIN public.whatsapp_fluxos f ON f.id = %s WHERE r.id = %s", (*params, ex["fluxo_id"], ex["resposta_id"]))
    r = q.fetchone()
    return bool(r and r[0])


# ---------------------------------------------------------------- banco e WhatsApp

def _atualizar(q, id_, **campos):
    sets = ", ".join(f"{k} = %s" + ("::jsonb" if k == "historico" else "") for k in campos)
    q.execute(f"UPDATE public.whatsapp_fluxo_execucoes SET {sets}, trava_ate = NULL, atualizado_em = now() WHERE id = %s",
              (*[json.dumps(v, ensure_ascii=False) if k == "historico" else v for k, v in campos.items()], id_))


# ---------------------------------------------------------------- gatilhos de negócio (15/11: "virou lead e não comprou → X; comprou → Y")
# 28/11 (versões de R$ 97 e R$ 67 com checkouts diferentes): se há fluxo ligado, com o mesmo gatilho, escolhendo exatamente a versão do lead, o geral (ou o do quiz principal) não pega esse lead.
# Lead elegível = do projeto do fluxo (e do quiz escolhido), com WhatsApp, criado DEPOIS de o fluxo ser ligado, ainda sem execução deste fluxo por gatilho e sem outro fluxo andando.
# "Comprou" = venda (sem reembolso) com o e-mail ou o telefone do lead (28/11), de data igual ou posterior ao dia em que ele virou lead; as vendas são as dos produtos do projeto.
_COMPRA = """EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente p ON p.id = v.produto_id
                   WHERE p.cliente_id = f.cliente_id AND v.tipo = 'venda'
                     AND (lower(btrim(v.comprador_email)) = lower(btrim(r.email)) OR public.fone_chave(v.comprador_telefone) = public.fone_chave(r.whatsapp))
                     AND v.data >= (r.criada_em AT TIME ZONE 'America/Sao_Paulo')::date
                     AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = v.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = v.transacao_id))"""
_CONDICAO = {
    "virou_lead": "r.criada_em + make_interval(mins => f.gatilho_espera_min) <= now()",
    "lead_sem_compra": f"r.criada_em + make_interval(mins => f.gatilho_espera_min) <= now() AND NOT {_COMPRA}",
    "checkout_sem_compra": f"""EXISTS (SELECT 1 FROM public.quiz_eventos ev WHERE ev.sessao = r.sessao AND ev.tipo = 'cta'
                                      AND ev.criado_em + make_interval(mins => f.gatilho_espera_min) <= now()) AND NOT {_COMPRA}""",
    "comprou": f"""{_COMPRA} AND (SELECT max(v.recebido_em) FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente p ON p.id = v.produto_id
                                   WHERE p.cliente_id = f.cliente_id AND v.tipo = 'venda' AND lower(btrim(v.comprador_email)) = lower(btrim(r.email))) + make_interval(mins => f.gatilho_espera_min) <= now()""",
}


# ---------------------------------------------------------------- quem chamou pelo botão da oferta (28/11, Davi: "mesmo conversando comigo, a automação ainda manda desconto;
# quem vem por aquele botão, cancele a automação só para esse contato"). Reconhece pela frase que o botão já deixa escrita (começo dela: a pessoa pode completar).
TAG_CHAMOU = "chamou-no-whatsapp"
_ULT_CHAMOU = [0.0]


def padrao_do_botao(mensagem):
    """A frase do botão → padrão ILIKE das 6 primeiras palavras. Frase curta demais não serve (pegaria qualquer "oi")."""
    palavras = re.findall(r"\w+", mensagem or "")[:6]
    if len(palavras) < 4:
        return None
    return "%".join(["", *palavras, ""])


def parar_para_quem_chamou(c, q, log=print):
    """Mensagem recebida (últimas 48 h) com a frase do botão: o lead ganha a tag, os fluxos automáticos (de qualquer hora) e os iniciados à mão antes dela param e o agente do X1 é pausado.
    Pode rodar quantas vezes for (também desfaz um envio que estava no meio e regravou o estado). Fluxo iniciado à mão DEPOIS da mensagem segue; "comprou" também."""
    q.execute("""SELECT DISTINCT cliente_id, estrutura_publicada->'oferta'->'whatsapp'->>'mensagem' FROM public.quizzes
                  WHERE estrutura_publicada->'oferta'->'whatsapp'->>'mensagem' IS NOT NULL""")
    for cliente_id, frase in q.fetchall():
        padrao = padrao_do_botao(frase)
        if not padrao:
            continue
        q.execute("""WITH chamou AS (
                       SELECT public.fone_chave(split_part(m.chat_id, '@', 1)) AS fone, max(m.recebida_em) AS quando
                         FROM public.whatsapp_mensagens m
                        WHERE m.recebida_em > now() - interval '48 hours' AND NOT m.de_mim AND NOT m.eh_grupo AND m.chat_id LIKE %s AND m.texto ILIKE %s
                        GROUP BY 1)
                     SELECT r.id, chamou.quando FROM chamou JOIN public.quiz_respostas r ON r.cliente_id = %s AND public.fone_chave(r.whatsapp) = chamou.fone""",
                  ("%@c.us", padrao, cliente_id))
        for resposta_id, quando in q.fetchall():
            q.execute("""INSERT INTO public.quiz_lead_tags (cliente_id, user_id, resposta_id, tag, origem)
                         SELECT cliente_id, user_id, id, %s, 'fluxo' FROM public.quiz_respostas WHERE id = %s ON CONFLICT DO NOTHING""", (TAG_CHAMOU, resposta_id))
            q.execute("""UPDATE public.whatsapp_fluxo_execucoes x SET estado = 'parado', motivo = 'Chamou pelo botão de dúvida: a automação parou', proximo_em = NULL, trava_ate = NULL, atualizado_em = now()
                           FROM public.whatsapp_fluxos f
                          WHERE f.id = x.fluxo_id AND x.resposta_id = %s AND (x.origem = 'gatilho' OR x.criado_em <= %s) AND f.gatilho <> 'comprou'
                            AND x.estado IN ('iniciar', 'rodando', 'aguardando_resposta', 'aguardando_tempo', 'pausado')""", (resposta_id, quando))
            parados = q.rowcount
            q.execute("""UPDATE public.x1_agente_conversas SET estado = 'pausado', motivo = 'Chamou pelo botão de dúvida', trava_ate = NULL, atualizado_em = now()
                          WHERE resposta_id = %s AND criado_em <= %s AND estado IN ('abordar', 'conversando', 'aprovacao')""", (resposta_id, quando))
            parados += q.rowcount
            q.execute("UPDATE public.quiz_respostas SET status = 'em_contato' WHERE id = %s AND status = 'novo'", (resposta_id,))
            if parados:
                log("fluxo WhatsApp:", str(resposta_id)[:8], "chamou pelo botão de dúvida → automação parada")
        c.commit()


def disparar_gatilhos(c, q, log=print):
    """Começa, para cada fluxo ativo com gatilho de negócio, a execução dos leads que cumpriram o acontecimento. No máximo 10 por rodada."""
    q.execute("SELECT id, nome, gatilho FROM public.whatsapp_fluxos WHERE ativo AND gatilho <> 'manual' AND ativado_em IS NOT NULL")
    for fid, nome, gatilho in q.fetchall():
        if gatilho == "tag":   # vale para a base inteira: quem tem a tag (mesmo antes de o fluxo ligar) entra
            cond = "EXISTS (SELECT 1 FROM public.quiz_lead_tags t WHERE t.resposta_id = r.id AND t.tag = lower(btrim(f.gatilho_tag)))"
            so_novos = ""
        else:
            cond = _CONDICAO.get(gatilho)
            so_novos = "AND r.criada_em >= f.ativado_em"
        if not cond:
            continue
        q.execute(f"""INSERT INTO public.whatsapp_fluxo_execucoes (fluxo_id, cliente_id, user_id, resposta_id, estado, origem)
                       SELECT f.id, f.cliente_id, f.user_id, r.id, 'iniciar', 'gatilho'
                         FROM public.whatsapp_fluxos f JOIN public.quiz_respostas r ON r.cliente_id = f.cliente_id
                        WHERE f.id = %s AND (f.gatilho_quiz_id IS NULL OR r.quiz_id = f.gatilho_quiz_id OR r.quiz_id IN (SELECT id FROM public.quizzes WHERE variante_de = f.gatilho_quiz_id))
                          {so_novos} AND r.whatsapp IS NOT NULL AND btrim(r.whatsapp) <> ''
                          AND (coalesce(f.gatilho_quiz_id = r.quiz_id, false) OR NOT EXISTS (SELECT 1 FROM public.whatsapp_fluxos esp   -- a versão do quiz tem fluxo só dela
                                 WHERE esp.cliente_id = f.cliente_id AND esp.id <> f.id AND esp.ativo AND esp.gatilho = f.gatilho AND esp.gatilho_quiz_id = r.quiz_id
                                   AND coalesce(esp.gatilho_tag, '') = coalesce(f.gatilho_tag, '')))
                          AND NOT EXISTS (SELECT 1 FROM public.quiz_lead_tags nr WHERE nr.resposta_id = r.id AND nr.tag = 'nao-receber')
                          AND (f.gatilho = 'comprou' OR NOT EXISTS (SELECT 1 FROM public.quiz_lead_tags cz JOIN public.quiz_respostas r2 ON r2.id = cz.resposta_id   -- o contato (telefone) chamou pelo botão
                                 WHERE cz.tag = '{TAG_CHAMOU}' AND r2.cliente_id = r.cliente_id AND (r2.id = r.id OR public.fone_chave(r2.whatsapp) = public.fone_chave(r.whatsapp))))
                          AND NOT EXISTS (SELECT 1 FROM public.whatsapp_fluxo_execucoes x WHERE x.resposta_id = r.id AND (x.fluxo_id = f.id OR x.estado IN ('iniciar', 'rodando', 'aguardando_resposta', 'aguardando_tempo')))
                          AND {cond}
                        ORDER BY r.criada_em LIMIT 10 ON CONFLICT DO NOTHING RETURNING resposta_id""", (fid,))
        novos = q.fetchall()
        c.commit()
        if novos:
            log(f"fluxo WhatsApp: gatilho “{gatilho}” de “{nome}” começou para {len(novos)} lead(s)")


_ULT_LIDAS = [0.0]
_ULT_GATILHOS = [0.0]


def _mensagens_do_chat(conta, chat_id):
    cfg = x1.waha_config(conta)
    url = f"{cfg.get('waha_url', 'http://localhost:3000')}/api/{cfg.get('sessao', 'default')}/chats/{urllib.parse.quote(chat_id, safe='')}/messages?limit=60&downloadMedia=false"
    req = urllib.request.Request(url, headers={"X-Api-Key": cfg["waha_api_key"]})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read() or b"[]")


def marcar_lidas(historico, mensagens, agora_ts):
    """Marca em cada entrada "mensagem" do histórico se a pessoa viu (✓✓ azul = READ/PLAYED no WAHA). Devolve (historico novo, mudou).
    `lida: true` quando alguma mensagem nossa enviada naquele trecho (ou depois) foi lida; `lida: false` só depois de 2 h sem leitura (aí entra na conta da taxa)."""
    lidas = sorted(m["timestamp"] for m in mensagens if m.get("fromMe") and str(m.get("ackName", "")).upper() in ("READ", "PLAYED") and m.get("timestamp"))
    ultima_lida = lidas[-1] if lidas else None
    mudou = False
    for h in historico:
        if h.get("tipo") != "mensagem" or h.get("lida") is True or not h.get("em"):
            continue
        t = datetime.fromisoformat(h["em"]).timestamp()
        if ultima_lida is not None and ultima_lida >= t - 5:   # leitura é cumulativa: se uma mensagem nossa mais nova foi lida, as anteriores também
            h["lida"] = True; mudou = True
        elif agora_ts - t > 7200 and h.get("lida") is None:
            h["lida"] = False; mudou = True
    return historico, mudou


def atualizar_lidas(c, q, log=print):
    """A cada ~5 min confere no WhatsApp quais mensagens dos fluxos já foram lidas (execuções dos últimos 10 dias)."""
    import time
    if time.time() - _ULT_LIDAS[0] < 300:
        return
    _ULT_LIDAS[0] = time.time()
    q.execute("""SELECT id, chat_id, conta, historico FROM public.whatsapp_fluxo_execucoes
                  WHERE chat_id IS NOT NULL AND criado_em > now() - interval '10 days' AND historico @> '[{"tipo":"mensagem"}]'::jsonb
                    AND EXISTS (SELECT 1 FROM jsonb_array_elements(historico) h WHERE h->>'tipo' = 'mensagem' AND h->'lida' IS DISTINCT FROM 'true'::jsonb AND coalesce(h->>'lida', '') <> 'false')
                  ORDER BY atualizado_em DESC LIMIT 40""")
    for id_, chat, conta, hist in q.fetchall():
        try:
            novo, mudou = marcar_lidas(list(hist or []), _mensagens_do_chat(conta, chat), time.time())
            if mudou:
                q.execute("UPDATE public.whatsapp_fluxo_execucoes SET historico = %s::jsonb WHERE id = %s", (json.dumps(novo, ensure_ascii=False), id_))
                c.commit()
        except Exception as e:  # noqa: BLE001
            c.rollback()
            log("fluxo WhatsApp: não consegui ver as leituras de", str(id_)[:8], repr(e)[:120])


_EM_ANDAMENTO = {}
_TRAVA_THREADS = threading.Lock()


def _tratar_seguro(c, q, id_, log, enviar=None):
    try:
        _tratar(c, q, id_, log, enviar)
    except Exception as e:  # noqa: BLE001
        c.rollback()
        log("fluxo WhatsApp: erro", str(id_)[:8], repr(e)[:200])
        _atualizar(q, id_, estado="erro", motivo=f"Erro: {e}"[:300])
        c.commit()


def _tratar_em_thread(id_, log):
    c2 = None
    try:
        c2 = connect()
        _tratar_seguro(c2, c2.cursor(), id_, log)
    except Exception as e:  # noqa: BLE001
        log("fluxo WhatsApp: erro na thread", str(id_)[:8], repr(e)[:160])
    finally:
        try:
            if c2:
                c2.close()
        finally:
            with _TRAVA_THREADS:
                _EM_ANDAMENTO.pop(id_, None)


def passada(log=print, enviar=None):
    """O ouvinte chama a cada 5 s; aqui dentro olha 1 vez por segundo (a resposta do lead à enquete precisa de resposta rápida). Em teste (`enviar`), uma vez só."""
    if enviar:
        return _passada_uma(log, enviar)
    for i in range(5):
        _passada_uma(log, None)
        if i < 4:
            time.sleep(1)


def _passada_uma(log=print, enviar=None):
    """Trata as execuções que têm algo a fazer. `enviar(conta, chat_id, texto, comportamento)` existe para teste."""
    c = connect()
    try:
        q = c.cursor()
        try:   # antes dos gatilhos e das respostas: quem chamou pelo botão não pode receber mais nada automático
            if enviar or time.time() - _ULT_CHAMOU[0] >= 3 or time.time() - _ULT_GATILHOS[0] >= 20:
                parar_para_quem_chamou(c, q, log)
                _ULT_CHAMOU[0] = time.time()
        except Exception as e:  # noqa: BLE001
            c.rollback()
            log("fluxo WhatsApp: erro ao conferir o botão de dúvida —", repr(e)[:200])
        try:
            if time.time() - _ULT_GATILHOS[0] >= 20:   # a passada roda a cada 1 s; os gatilhos de negócio só precisam olhar de vez em quando
                _ULT_GATILHOS[0] = time.time()
                disparar_gatilhos(c, q, log)
        except Exception as e:  # noqa: BLE001
            c.rollback()
            log("fluxo WhatsApp: erro nos gatilhos —", repr(e)[:200])
        try:
            atualizar_lidas(c, q, log)
        except Exception as e:  # noqa: BLE001
            c.rollback()
            log("fluxo WhatsApp: erro nas leituras —", repr(e)[:200])
        q.execute("""SELECT id, estado FROM public.whatsapp_fluxo_execucoes
                      WHERE (estado IN ('iniciar', 'rodando', 'aguardando_tempo')
                             OR (estado = 'aguardando_resposta' AND (cursor_em IS NULL OR EXISTS (   -- só olha quem tem resposta nova (a passada roda a cada 1 s)
                                   SELECT 1 FROM public.whatsapp_mensagens m WHERE m.chat_id = whatsapp_fluxo_execucoes.chat_id AND m.conta = whatsapp_fluxo_execucoes.conta
                                      AND (NOT m.de_mim OR m.chat_id = ANY(%s)) AND COALESCE(m.enviada_em, m.recebida_em) > whatsapp_fluxo_execucoes.cursor_em))))
                        AND (trava_ate IS NULL OR trava_ate < now()) AND (proximo_em IS NULL OR proximo_em <= now())
                      ORDER BY (estado = 'aguardando_resposta') DESC, atualizado_em LIMIT 12""", (numeros_proprios(),))
        linhas = q.fetchall()
        c.commit()
        if enviar:   # teste: um de cada vez, na mesma conexão
            for id_, _est in linhas[:5]:
                _tratar_seguro(c, q, id_, log, enviar)
            return
        # Cada lead anda na sua própria thread: um envio demora ~25 s (pausa de "digitando", foto, vídeo) e não pode segurar a resposta de quem acabou de votar.
        # Respostas têm 4 vagas só delas; inícios/esperas, 2.
        for id_, est in linhas:
            tipo = "resp" if est == "aguardando_resposta" else "ini"
            with _TRAVA_THREADS:
                if id_ in _EM_ANDAMENTO or sum(1 for t in _EM_ANDAMENTO.values() if t == tipo) >= (4 if tipo == "resp" else 2):
                    continue
                _EM_ANDAMENTO[id_] = tipo
            threading.Thread(target=_tratar_em_thread, args=(id_, log), daemon=True).start()
    finally:
        c.close()


def rota_da_midia(tipo, mimetype=""):
    """Qual rota do WAHA leva cada tipo de mídia (mesma escolha do app, src-tauri/src/whatsapp.rs): foto → sendImage, áudio → sendVoice (mensagem de voz, convertida),
    vídeo → sendVideo (convertido), GIF e documentos → sendFile. Devolve (rota, converter, aceita_legenda)."""
    if tipo == "imagem" and mimetype not in ("image/gif", "image/svg+xml"):
        return "/api/sendImage", False, True
    if tipo == "audio":
        return "/api/sendVoice", True, False
    if tipo == "video":
        return "/api/sendVideo", True, True
    return "/api/sendFile", False, True


def _enviar_midia_padrao(conta, chat_id, no, comportamento, log, lead=None):
    import base64, mimetypes, ssl, urllib.request
    d = no.get("dados", {})
    url = d.get("midia_url") or ""
    if not url.startswith("https://"):
        raise ValueError("A mídia não tem arquivo")
    mime = d.get("midia_mimetype") or mimetypes.guess_type(url.split("?")[0])[0] or "application/octet-stream"
    try:
        import certifi
        ctx = ssl.create_default_context(cafile=certifi.where())
    except Exception:  # noqa: BLE001
        ctx = None
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "infopro-hub"}), timeout=60, context=ctx) as r:
        dados = base64.b64encode(r.read()).decode()
    rota, converter, aceita_legenda = rota_da_midia(d.get("midia_tipo", "arquivo"), mime)
    legenda = preencher_variaveis(d.get("texto") or "", lead)
    cfg = x1.waha_config(conta)
    corpo = {"session": cfg.get("sessao", "default"), "chatId": chat_id, "file": {"mimetype": mime, "data": dados, "filename": d.get("midia_nome") or "arquivo"}}
    if converter:
        corpo["convert"] = True
    if legenda and aceita_legenda:
        corpo["caption"] = legenda
    x1.waha_post(cfg, rota, corpo)
    if legenda and not aceita_legenda:   # áudio não leva legenda: o texto vai logo depois
        x1.waha_post(cfg, "/api/sendText", {"session": cfg.get("sessao", "default"), "chatId": chat_id, "text": legenda})


def _enviar_padrao(conta, chat_id, texto, comportamento, log):
    return x1.enviar_partes(conta, chat_id, [texto], log, comportamento, recentes=None)


def _enviar_enquete(conta, chat_id, no, log):
    cfg = x1.waha_config(conta)
    opcoes = [(b.get("titulo") or "").strip() for b in respostas_do_no(no)]
    x1.waha_post(cfg, "/api/sendPoll", {"session": cfg.get("sessao", "default"), "chatId": chat_id,
                                        "poll": {"name": "Toque para escolher 👇", "options": opcoes, "multipleAnswers": False}})


def _tratar(c, q, id_, log, enviar):
    q.execute("""UPDATE public.whatsapp_fluxo_execucoes SET trava_ate = now() + interval '6 minutes'
                  WHERE id = %s AND estado IN ('iniciar', 'rodando', 'aguardando_resposta', 'aguardando_tempo') AND (trava_ate IS NULL OR trava_ate < now())
              RETURNING fluxo_id, cliente_id, resposta_id, chat_id, conta, no_atual, estado, cursor_em, enviados_recentes, historico, criado_em""", (id_,))
    r = q.fetchone()
    if not r:
        return
    ex = dict(zip(["fluxo_id", "cliente_id", "resposta_id", "chat_id", "conta", "no_atual", "estado", "cursor_em", "enviados_recentes", "historico", "criado_em"], r))
    c.commit()
    q.execute("SELECT nome, grafo, ativo FROM public.whatsapp_fluxos WHERE id = %s", (ex["fluxo_id"],))
    f = q.fetchone()
    if not f:
        _atualizar(q, id_, estado="erro", motivo="O fluxo foi apagado"); c.commit(); return
    nome_fluxo, grafo = f[0], f[1]
    q.execute("SELECT gatilho FROM public.whatsapp_fluxos WHERE id = %s", (ex["fluxo_id"],))
    gatilho = (q.fetchone() or ["manual"])[0]
    if gatilho in ("lead_sem_compra", "checkout_sem_compra"):
        # fluxo de "ainda não comprou": se a pessoa comprar no meio, ele para (ninguém quer cobrar quem já pagou)
        q.execute(f"SELECT {_COMPRA} FROM public.quiz_respostas r JOIN public.whatsapp_fluxos f ON f.id = %s WHERE r.id = %s", (ex["fluxo_id"], ex["resposta_id"]))
        if (q.fetchone() or [False])[0]:
            _atualizar(q, id_, estado="parado", motivo="Comprou: o fluxo parou sozinho"); c.commit(); return
    lead = x1._contexto_lead(q, ex["resposta_id"])
    if not lead:
        _atualizar(q, id_, estado="parado", motivo="O lead não existe mais"); c.commit(); return
    q.execute("SELECT email FROM public.quiz_respostas WHERE id = %s", (ex["resposta_id"],))
    lead = {**lead, "email": (q.fetchone() or [""])[0] or ""}   # só para as variáveis das mensagens (o agente de IA não recebe o e-mail)
    q.execute("SELECT config FROM public.agentes_whatsapp WHERE cliente_id = %s", (ex["cliente_id"],))
    comportamento = ((q.fetchone() or [{}])[0] or {}).get("comportamento")
    q.execute("SELECT whatsapp_conta FROM public.clientes WHERE id = %s", (ex["cliente_id"],))
    conta_do_projeto = (q.fetchone() or [None])[0]
    # Fluxo já começado continua no número em que começou (29/11: o Instalingo trocou de número; as respostas chegam na conversa antiga).
    if ex["estado"] != "iniciar" and ex["conta"]:
        conta = ex["conta"]
    else:
        conta = conta_do_projeto or ex["conta"] or "principal"
    historico = list(ex["historico"] or [])
    agora = lambda: datetime.now(timezone.utc)  # noqa: E731
    recentes = list(ex["enviados_recentes"] or [])
    enviados_agora = []

    def anotar(no_id, tipo):
        historico.append({"no": no_id, "tipo": tipo, "em": agora().isoformat(timespec="seconds")})

    # 1) começando: confere o número e pausa o agente automático desse lead (os dois não falam juntos)
    if ex["estado"] == "iniciar":
        bruto = x1.telefone_chat(lead["whatsapp"])
        if not bruto:
            _atualizar(q, id_, estado="erro", motivo="Esse lead não tem um WhatsApp válido"); c.commit(); return
        chat_id = ex["chat_id"] or x1.resolver_chat(conta, bruto.split("@")[0])
        if not chat_id:
            _atualizar(q, id_, estado="erro", motivo="Esse número não tem WhatsApp"); c.commit(); return
        q.execute("""UPDATE public.x1_agente_conversas SET estado = 'pausado', motivo = %s, atualizado_em = now()
                      WHERE resposta_id = %s AND estado IN ('abordar', 'conversando', 'aprovacao')""", (f'Fluxo "{nome_fluxo}" em andamento', ex["resposta_id"]))
        q.execute("UPDATE public.whatsapp_fluxos SET disparos = disparos + 1 WHERE id = %s", (ex["fluxo_id"],))
        q.execute("UPDATE public.quiz_respostas SET status = 'em_contato' WHERE id = %s AND status = 'novo'", (ex["resposta_id"],))
        prim = primeiro_no(grafo)
        if not prim:
            _atualizar(q, id_, estado="erro", motivo="O fluxo não tem uma primeira mensagem"); c.commit(); return
        ex.update(chat_id=chat_id, no_atual=prim["id"], cursor_em=agora(), estado="rodando")
        q.execute("UPDATE public.whatsapp_fluxo_execucoes SET chat_id = %s, conta = %s WHERE id = %s", (chat_id, conta, id_))
        c.commit()
        atual = prim
    else:
        chat_id = ex["chat_id"]
        no_atual = no_por_id(grafo, ex["no_atual"])
        todas, novas_lead = x1._ler_chat(q, conta, chat_id, ex["cursor_em"] or ex["criado_em"])
        # O Davi escreveu por conta própria? Então ele assumiu: o fluxo para.
        proprias = [m for m in todas if m[1] and m[2] and m[3] > (ex["cursor_em"] or ex["criado_em"])]
        eu_mesmo = chat_id == numero_proprio(conta)   # teste no próprio número: o que o Davi escreve ali é a resposta do lead, não "assumi a conversa"
        if eu_mesmo:
            novas_lead = novas_lead + [m for m in proprias if not e_texto_do_robo(m[2], recentes)]   # (votos da enquete já vêm como mensagem do lead)
        # (19/11/2026) Se o Davi escreveu na conversa, o fluxo NÃO para mais: segue o roteiro até o fim (o que ele diz não conta como resposta do lead).
        # Parar continua possível só pelo botão Pausar/Parar do painel.
        modo = ex["estado"]
        if modo == "rodando":
            # Retomado depois de pausa (ou mensagem adiada de madrugada): olha o que já foi feito no bloco onde parou, para não repetir nada.
            ult = historico[-1] if historico else {}
            if ult.get("no") == ex["no_atual"] and ult.get("tipo") == "mensagem":
                modo = "aguardando_resposta" if (no_atual and aguarda_resposta(no_atual)) else "aguardando_tempo_ja"
            elif ult.get("no") == ex["no_atual"] and ult.get("tipo") == "espera":
                modo = "aguardando_tempo"
            else:
                modo = "executar"
        if modo == "executar":
            atual = no_atual
        elif modo == "aguardando_tempo_ja":   # a mensagem sem opções já saiu: segue para o próximo bloco
            atual = destino(grafo, ex["no_atual"], "proximo")
        elif modo == "aguardando_tempo":
            atual = destino(grafo, ex["no_atual"], "proximo")
            anotar(ex["no_atual"], "esperou")
        else:   # aguardando_resposta
            if not novas_lead:
                if eu_mesmo and proprias:   # só o que o próprio robô mandou chegou depois do cursor: anda o cursor para não acordar a cada segundo
                    q.execute("UPDATE public.whatsapp_fluxo_execucoes SET cursor_em = now() WHERE id = %s", (id_,))
                if ex["estado"] == "rodando":   # retomado: volta a esperar a resposta de verdade
                    _atualizar(q, id_, estado="aguardando_resposta", cursor_em=agora())
                else:
                    q.execute("UPDATE public.whatsapp_fluxo_execucoes SET trava_ate = NULL WHERE id = %s", (id_,))
                c.commit(); return
            ultimo = max(m[3] for m in novas_lead)
            voto = all(str(m[0]).split(":")[-1].startswith("voto_") for m in novas_lead)   # tocou numa opção da enquete: não há o que esperar digitar
            if voto:   # e responde rápido: "digitando…" curtinho
                comportamento = {**(comportamento or {}), "pausa_min_s": 0.4, "pausa_max_s": 1.2, "ms_por_letra": 3}
            if not voto and (agora() - ultimo).total_seconds() < DEBOUNCE_S:   # ainda digitando
                q.execute("UPDATE public.whatsapp_fluxo_execucoes SET trava_ate = NULL WHERE id = %s", (id_,)); c.commit(); return
            texto = "\n".join(m[2] for m in novas_lead)
            saida = saida_da_resposta(no_atual, texto) if no_atual else "outro"
            anotar(ex["no_atual"], f"resposta:{saida}")
            atual = destino(grafo, ex["no_atual"], saida)
            ex["cursor_em"] = ultimo
            ex["ultimo_texto"] = texto
            if not atual:   # resposta sem caminho (sem "Outra resposta" ligada): segue esperando outra
                _atualizar(q, id_, historico=historico, cursor_em=ultimo); c.commit(); return
            ex["respondeu"] = True

    # 2) anda pelos blocos até uma pausa (espera, resposta) ou o fim
    respondeu = bool(ex.get("respondeu"))
    ultimo_texto = ex.get("ultimo_texto", "")
    if not respondeu:
        q.execute("SELECT count(*) FROM public.whatsapp_mensagens WHERE conta = %s AND chat_id = %s AND NOT de_mim AND COALESCE(enviada_em, recebida_em) > %s",
                  (conta, chat_id, ex["criado_em"]))
        respondeu = (q.fetchone() or [0])[0] > 0
    novo = {}
    for _ in range(MAX_PASSOS):
        if not atual:
            novo = {"estado": "fim", "no_atual": None}; break
        tipo = atual.get("tipo")
        if tipo == "inicio":
            atual = destino(grafo, atual["id"], "proximo"); continue
        if tipo == "fim":
            anotar(atual["id"], "fim"); novo = {"estado": "fim", "no_atual": atual["id"]}; break
        if tipo == "esperar":
            minutos = max(1, int(atual.get("dados", {}).get("minutos") or 10))
            anotar(atual["id"], "espera")
            novo = {"estado": "aguardando_tempo", "no_atual": atual["id"], "proximo_em": agora() + timedelta(minutes=minutos)}; break
        if tipo == "condicao":
            sim = condicao_do_banco(q, ex, atual)
            if sim is None:
                sim = avaliar_condicao(atual, respondeu, ultimo_texto)
            anotar(atual["id"], "condicao:" + ("sim" if sim else "nao"))
            atual = destino(grafo, atual["id"], "sim" if sim else "nao"); continue
        if tipo == "tag":
            d = atual.get("dados", {}); nome_tag = (d.get("tag_nome") or "").strip().lower()[:40]
            if nome_tag:
                if d.get("tag_acao") == "remover":
                    q.execute("DELETE FROM public.quiz_lead_tags WHERE resposta_id = %s AND tag = %s", (ex["resposta_id"], nome_tag))
                else:
                    q.execute("""INSERT INTO public.quiz_lead_tags (cliente_id, user_id, resposta_id, tag, origem)
                                 SELECT cliente_id, user_id, id, %s, 'fluxo' FROM public.quiz_respostas WHERE id = %s ON CONFLICT DO NOTHING""", (nome_tag, ex["resposta_id"]))
                c.commit()
            anotar(atual["id"], "tag")
            atual = destino(grafo, atual["id"], "proximo"); continue
        if tipo == "midia":
            d = atual.get("dados", {})
            if enviar:
                enviar(conta, chat_id, f"[midia:{d.get('midia_tipo')}] {d.get('midia_url')} | {(d.get('texto') or '').strip()}", comportamento)
            else:
                _enviar_midia_padrao(conta, chat_id, atual, comportamento, log, lead)
            resumo = f"[{d.get('midia_tipo', 'arquivo')}] {(d.get('texto') or '').strip()}".strip()
            enviados_agora.append(resumo)
            recentes.append(x1.normalizar(resumo))
            anotar(atual["id"], "mensagem")
            atual = destino(grafo, atual["id"], "proximo"); continue
        if tipo == "mensagem":
            texto = texto_da_mensagem(atual, lead)
            d_img = atual.get("dados", {})
            if d_img.get("midia_url") and d_img.get("midia_tipo") in ("imagem", "video"):   # imagem ou vídeo junto: sai primeiro, o texto (e a enquete) logo depois
                if enviar:
                    enviar(conta, chat_id, f"[midia:{d_img.get('midia_tipo')}] {d_img.get('midia_url')} |", comportamento)
                else:
                    _enviar_midia_padrao(conta, chat_id, {"dados": {**d_img, "texto": ""}}, comportamento, log, lead)
            if enviar:
                enviar(conta, chat_id, texto, comportamento)
            else:
                _enviar_padrao(conta, chat_id, texto, comportamento, log)
                if usa_enquete(atual):
                    _enviar_enquete(conta, chat_id, atual, log)
            enviados_agora.append(texto)
            recentes.append(x1.normalizar(texto))
            anotar(atual["id"], "mensagem")
            if aguarda_resposta(atual):
                novo = {"estado": "aguardando_resposta", "no_atual": atual["id"], "cursor_em": agora()}; break
            atual = destino(grafo, atual["id"], "proximo"); continue
        atual = None
    else:
        novo = {"estado": "erro", "motivo": "O fluxo passou de 40 blocos seguidos (laço?)"}

    # 3) grava tudo
    if enviados_agora:
        q.execute("SELECT quiz_id FROM public.quiz_respostas WHERE id = %s", (ex["resposta_id"],))
        quiz_id = q.fetchone()[0]
        for t in enviados_agora:
            q.execute("INSERT INTO public.quiz_abordagens (quiz_id, resposta_id, cliente_id, texto, modelo) VALUES (%s, %s, %s, %s, %s)",
                      (quiz_id, ex["resposta_id"], ex["cliente_id"], t[:4000], f"Fluxo: {nome_fluxo}"[:60]))
    campos = dict(historico=historico, enviados_recentes=recentes[-20:], motivo=novo.pop("motivo", None), **novo)
    if "cursor_em" not in campos and ex.get("cursor_em"):
        campos["cursor_em"] = ex["cursor_em"]
    campos.setdefault("proximo_em", None)
    q.execute("UPDATE public.whatsapp_fluxo_execucoes SET enviados_recentes = %s WHERE id = %s", (campos.pop("enviados_recentes"), id_))
    _atualizar(q, id_, **campos)
    c.commit()
    log("fluxo WhatsApp:", nome_fluxo, "·", str(ex["resposta_id"])[:8], "→", campos.get("estado"), f"({len(enviados_agora)} mensagem(ns))")


def reenfileirar():
    """No início do ouvinte: execução que ficou travada no meio volta para ser olhada."""
    c = connect()
    try:
        q = c.cursor()
        q.execute("UPDATE public.whatsapp_fluxo_execucoes SET trava_ate = NULL WHERE trava_ate IS NOT NULL AND estado IN ('iniciar', 'rodando', 'aguardando_resposta', 'aguardando_tempo')")
        n = q.rowcount
        c.commit()
        return n
    finally:
        c.close()


if __name__ == "__main__" and "--teste" in sys.argv:
    # Autoteste da lógica pura: python3 scripts/fluxo_whatsapp.py --teste
    g = {"nos": [{"id": "inicio", "tipo": "inicio", "dados": {}},
                 {"id": "m1", "tipo": "mensagem", "dados": {"texto": "Oi, {nome}! Quer o link?", "botoes": [{"id": "b1", "tipo": "resposta", "titulo": "Quero"}, {"id": "b2", "tipo": "resposta", "titulo": "Agora não"}]}},
                 {"id": "m2", "tipo": "mensagem", "dados": {"texto": "Segue", "botoes": [{"id": "l1", "tipo": "link", "titulo": "Acessar", "url": "https://x.co"}]}},
                 {"id": "c1", "tipo": "condicao", "dados": {"condicao": "texto_contem", "palavra": "preço"}}],
         "ligacoes": [{"de": "inicio", "saida": "proximo", "para": "m1"}, {"de": "m1", "saida": "b1", "para": "m2"}]}
    m1 = no_por_id(g, "m1")
    assert primeiro_no(g)["id"] == "m1"
    assert preencher_variaveis("Oi {nome}!", {}) == "Oi!" and preencher_variaveis("{nome}, vamos?", {}) == "vamos?" and preencher_variaveis("Plano de {nome_completo} ({perfil})", {"nome": "Ana Lima", "perfil": "Rei"}) == "Plano de Ana Lima (Rei)"
    assert texto_da_mensagem(m1, {"nome": "Ana Paula"}).startswith("Oi, Ana!") and usa_enquete(m1) and "1) Quero" not in texto_da_mensagem(m1, {})
    assert "Acessar: https://x.co" in texto_da_mensagem(no_por_id(g, "m2"), {})
    assert saida_da_resposta(m1, "1") == "b1" and saida_da_resposta(m1, " 2) ") == "b2" and saida_da_resposta(m1, "quero sim") == "b1" and saida_da_resposta(m1, "talvez") == "outro" and saida_da_resposta(m1, "9") == "outro"
    assert aguarda_resposta(m1) and not aguarda_resposta(no_por_id(g, "m2"))
    assert avaliar_condicao(no_por_id(g, "c1"), False, "qual o PREÇO?") and not avaliar_condicao(no_por_id(g, "c1"), False, "preços") and avaliar_condicao({"dados": {"condicao": "respondeu"}}, True, "")
    _h, _m = marcar_lidas([{"no": "a", "tipo": "mensagem", "em": "2026-11-16T10:00:00+00:00"}, {"no": "b", "tipo": "mensagem", "em": "2026-11-16T10:05:00+00:00"}],
                          [{"fromMe": True, "ackName": "READ", "timestamp": int(datetime.fromisoformat("2026-11-16T10:05:02+00:00").timestamp())}], 0)
    assert _m and _h[0]["lida"] is True and _h[1]["lida"] is True, _h
    _h, _m = marcar_lidas([{"no": "a", "tipo": "mensagem", "em": "2026-11-16T10:00:00+00:00"}], [{"fromMe": True, "ackName": "DEVICE", "timestamp": 1}], datetime.fromisoformat("2026-11-16T13:00:00+00:00").timestamp())
    assert _h[0]["lida"] is False, _h
    _n = {"dados": {"texto": "Oi", "botoes": [{"id": "a", "tipo": "resposta", "titulo": "Sim"}, {"id": "b", "tipo": "resposta", "titulo": "Não"}]}}
    assert usa_enquete(_n) and "Responda com o número" not in texto_da_mensagem(_n, {})
    _n["dados"]["botoes"] = _n["dados"]["botoes"][:1]
    assert not usa_enquete(_n) and "1) Sim" in texto_da_mensagem(_n, {})
    assert rota_da_midia("imagem", "image/png") == ("/api/sendImage", False, True) and rota_da_midia("imagem", "image/gif")[0] == "/api/sendFile"
    assert rota_da_midia("audio") == ("/api/sendVoice", True, False) and rota_da_midia("video")[0] == "/api/sendVideo" and rota_da_midia("arquivo")[0] == "/api/sendFile"
    print("fluxo_whatsapp: autoteste ok")
