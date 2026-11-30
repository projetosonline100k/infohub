"""Teste da fila do WhatsApp pela web: roda numa transação que é desfeita, com envio e foto de mentira (nada sai).
Uso: python3 scripts/teste-whatsapp-web.py"""
import sys
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import whatsapp_web as w  # noqa: E402
from migration_db import connect  # noqa: E402

assert w.id_no_whatsapp("instalingo:true_55@c.us_AB") == "true_55@c.us_AB"
assert w.id_no_whatsapp("false_55@c.us_AB") == "false_55@c.us_AB"
assert w.id_no_whatsapp("instalingo:voto_1") is None and w.id_no_whatsapp(None) is None
assert "saber se saiu" in w.motivo_da_falha(TimeoutError())
assert "desligado" in w.motivo_da_falha(urllib.error.URLError(ConnectionRefusedError()))

c = connect()
q = c.cursor()
nada = lambda: None  # noqa: E731  (commit de mentira: tudo é desfeito no fim)
CONTA, DONO = "testewebpy", "10000000-0000-0000-0000-000000000911"
try:
    q.execute("SET LOCAL lock_timeout = '5s'")

    # conversa conhecida: '1@c.us' já tem mensagem
    q.execute("""INSERT INTO auth.users(id, email, email_confirmed_at) VALUES (%s, 'wwebpy@example.com', now())""", (DONO,))
    q.execute("""INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
                 VALUES (%s, %s, %s, '1@c.us', false, false, 'texto', 'oi', now())""", (f"{CONTA}:false_1@c.us_Z", CONTA, DONO))

    def pedir(n, texto, minutos=0, estado="pendente", citada=None):
        q.execute("""INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, responder_a, estado, criada_em, atualizada_em)
                     VALUES (%s, %s, %s, '1@c.us', %s, %s, %s, now() - make_interval(mins => %s), now() - make_interval(mins => %s))""",
                  (f"10000000-0000-0000-0000-0000000009{n:02d}", DONO, CONTA, texto, citada, estado, minutos, minutos))

    pedir(1, "boa", citada=f"{CONTA}:true_1@c.us_ZZ")
    pedir(2, "quebra")
    pedir(3, "velha", minutos=10)
    pedir(4, "travada", minutos=10, estado="enviando")
    saiu = []

    def falso(conta, chat, texto, citada):
        if texto == "quebra":
            raise TimeoutError()
        saiu.append((texto, citada))

    w.enviar_fila(q, nada, [CONTA], enviar=falso, log=lambda *a: None)
    w.enviar_fila(q, nada, [CONTA], enviar=falso, log=lambda *a: None)   # 2ª passada: nada se repete
    assert saiu == [("boa", "true_1@c.us_ZZ")], saiu
    q.execute("SELECT texto, estado FROM public.whatsapp_saida WHERE conta = %s ORDER BY texto", (CONTA,))
    estados = dict(q.fetchall())
    assert estados == {"boa": "enviado", "quebra": "falhou", "velha": "falhou", "travada": "falhou"}, estados

    q.execute("INSERT INTO public.whatsapp_fotos (user_id, conta, chat_id) VALUES (%s, %s, 'a'), (%s, %s, 'b')", (DONO, CONTA, DONO, CONTA))
    w.buscar_fotos(q, nada, [CONTA], foto=lambda conta, chat: b"\xff\xd8x" if chat == "a" else None)
    q.execute("SELECT chat_id, foto IS NOT NULL, buscada_em IS NOT NULL FROM public.whatsapp_fotos WHERE conta = %s ORDER BY chat_id", (CONTA,))
    fotos = [tuple(r) for r in q.fetchall()]
    assert fotos == [("a", True, True), ("b", False, True)], fotos
    # conversa nova: o número é conferido antes; o id certo fica gravado, e número sem WhatsApp não recebe nada
    for n, chat, texto in ((5, "5531933334444@c.us", "lead novo"), (6, "5511900000000@c.us", "sem zap")):
        pedir(n, texto)
        q.execute("UPDATE public.whatsapp_saida SET chat_id = %s WHERE conta = %s AND texto = %s", (chat, CONTA, texto))
    destinos = []
    w.enviar_fila(q, nada, [CONTA], enviar=lambda conta, chat, texto, citada: destinos.append((texto, chat)),
                  resolver=lambda conta, chat: "553133334444@c.us" if chat.startswith("5531") else None, log=lambda *a: None)
    assert destinos == [("lead novo", "553133334444@c.us")], destinos
    q.execute("SELECT texto, estado, chat_id, erro FROM public.whatsapp_saida WHERE conta = %s AND texto IN ('lead novo', 'sem zap') ORDER BY texto", (CONTA,))
    assert [tuple(x) for x in q.fetchall()] == [("lead novo", "enviado", "553133334444@c.us", None), ("sem zap", "falhou", "5511900000000@c.us", "Esse número não tem WhatsApp")]
    pedidas = []
    w.buscar_fotos(q, nada, [CONTA], foto=lambda *a: pedidas.append(a))
    assert not pedidas, "foto já buscada foi pedida de novo"
    # arquivo salvo: vai pela rota de arquivo, com a legenda; endereço de fora é recusado
    pedir(9, "legenda do vídeo")
    q.execute("""UPDATE public.whatsapp_saida SET arquivo = '{"origem":"servidor","ficheiro":"v.mp4","tipo":"video/mp4","nome":"v.mp4"}' WHERE conta = %s AND texto = 'legenda do vídeo'""", (CONTA,))
    arquivos = []
    w.enviar_fila(q, nada, [CONTA], enviar=lambda *a: (_ for _ in ()).throw(AssertionError("arquivo não pode sair como texto")),
                  enviar_arquivo=lambda conta, chat, legenda, arq: arquivos.append((legenda, arq["tipo"])), log=lambda *a: None)
    assert arquivos == [("legenda do vídeo", "video/mp4")], arquivos
    try:
        with w._link_do_arquivo({"origem": "link", "url": "https://malvado.test/x"}):
            raise AssertionError("aceitou endereço de fora")
    except ValueError:
        pass
    import tempfile, urllib.request  # noqa: E401
    w.PRONTAS = Path(tempfile.mkdtemp())
    (w.PRONTAS / "v.mp4").write_bytes(b"conteudo")
    with w._link_do_arquivo({"origem": "servidor", "ficheiro": "../v.mp4"}) as url:
        assert url.startswith("http://127.0.0.1:") and urllib.request.urlopen(url, timeout=5).read() == b"conteudo"
    try:
        urllib.request.urlopen(url, timeout=2)
        raise AssertionError("a porta continuou aberta depois do envio")
    except urllib.error.URLError:
        pass
    assert [w.rota_do_arquivo(x) for x in ("video/mp4", "image/png", "application/pdf", "audio/mpeg")] == ["/api/sendVideo", "/api/sendImage", "/api/sendFile", "/api/sendFile"]

    # edição: vai ao WhatsApp sem o prefixo da conta; o texto guardado só muda se ele aceitar
    for n, cod, novo in ((7, "OK1", "nome certo"), (8, "NAO", "não aceita")):
        q.execute("""INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
                     VALUES (%s, %s, %s, '1@c.us', false, true, 'texto', 'nome errado', now())""", (f"{CONTA}:true_1@c.us_{cod}", CONTA, DONO))
        pedir(n, novo)
        q.execute("UPDATE public.whatsapp_saida SET editar_id = %s WHERE conta = %s AND texto = %s", (f"{CONTA}:true_1@c.us_{cod}", CONTA, novo))
    editadas = []

    def edita(conta, chat, mid, texto):
        if texto == "não aceita":
            raise TimeoutError()
        editadas.append((mid, texto))

    w.enviar_fila(q, nada, [CONTA], enviar=lambda *a: (_ for _ in ()).throw(AssertionError("editar não pode mandar mensagem nova")), editar=edita, log=lambda *a: None)
    assert editadas == [("true_1@c.us_OK1", "nome certo")], editadas
    q.execute("SELECT right(id, 3), texto, editada_em IS NOT NULL FROM public.whatsapp_mensagens WHERE conta = %s AND de_mim ORDER BY 1", (CONTA,))
    assert [tuple(x) for x in q.fetchall()] == [("NAO", "nome errado", False), ("OK1", "nome certo", True)]

    # entregue / lida: grava o que o WhatsApp informa, só sobe, não toca no que é da outra pessoa e casa mesmo com o id em @lid
    q.execute("DELETE FROM public.whatsapp_mensagens WHERE conta = %s", (CONTA,))
    for mid, de_mim in (("true_2@c.us_AAA", True), ("true_2@c.us_BBB", True), ("false_2@c.us_CCC", False)):
        q.execute("""INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
                     VALUES (%s, %s, %s, '2@c.us', false, %s, 'texto', 'x', now())""", (f"{CONTA}:{mid}", CONTA, DONO, de_mim))
    resposta = [{"id": "true_999@lid_AAA", "fromMe": True, "ack": 3}, {"id": "true_2@c.us_BBB", "fromMe": True, "ack": 2},
                {"id": "false_2@c.us_CCC", "fromMe": False, "ack": 3}]
    visto, relogio = {}, [1000.0]
    w.atualizar_acks(q, nada, [CONTA], ler=lambda *a: resposta, visto=visto, agora=lambda: relogio[0])
    estado = lambda: dict(q.execute("SELECT right(id, 3), ack FROM public.whatsapp_mensagens WHERE conta = %s", (CONTA,)) or q.fetchall())  # noqa: E731
    assert estado() == {"AAA": 3, "BBB": 2, "CCC": None}, estado()
    lidas = []
    w.atualizar_acks(q, nada, [CONTA], ler=lambda *a: lidas.append(a) or [], visto=visto, agora=lambda: relogio[0] + 5)
    assert not lidas, "conferiu de novo cedo demais"
    relogio[0] += 20
    w.atualizar_acks(q, nada, [CONTA], ler=lambda *a: [{"id": "true_2@c.us_BBB", "fromMe": True, "ack": 1}], visto=visto, agora=lambda: relogio[0])
    assert estado()["BBB"] == 2, "o estado voltou para trás"
    assert [w.intervalo_de_conferencia(s) for s in (10, 7200, 200_000)] == [15, 180, 900]
    # fila grande: as recentes passam na frente das antigas que esperam há mais tempo, e sempre sobra um lugar para uma antiga
    fila = [("u", "c", f"antiga{i}", 50_000) for i in range(200)] + [("u", "c", f"nova{i}", 60 * i) for i in range(1, 9)]
    ja = {("c", f"antiga{i}"): 1 for i in range(200)}
    ja.update({("c", f"nova{i}"): 5000 for i in range(1, 9)})
    nomes = [x[2] for x in w.escolher_para_conferir(fila, ja, 6000, 6)]
    assert sum(n.startswith("nova") for n in nomes) == 5 and sum(n.startswith("antiga") for n in nomes) == 1, nomes
    assert [x[2][:4] for x in w.escolher_para_conferir(fila[-2:], ja, 6000, 6)] == ["nova", "nova"]
    assert len(w.escolher_para_conferir(fila[:200], ja, 6000, 6)) == 6
    print("TUDO OK")
finally:
    c.rollback()
    c.close()
