"""Lança no Hub as 3 vendas do produto novo "Insta lingo (1 ano de acesso)" de 07/12/2026 que a Kiwify não avisou
(o webhook "Hub 1 ano" só foi criado às 16:32). Pedido do Davi no chat ("pode gravar").

Ordem, numa transação só:
  1. entrega "já enviada (manual)" de cada um: os 3 receberam o acesso à mão pelo WhatsApp do Hub; assim a entrega
     automática (scripts/entrega_acesso.py) não manda de novo;
  2. a venda, com o código da transação da Kiwify (se a Kiwify reenviar o aviso, a chave única ignora).
`--testar` faz e desfaz (nada gravado).
"""
import json
import sys
from migration_db import connect

PRODUTO = "28e0a8d7-bc75-4a44-815a-40dedb36b7a1"   # INSTALINGO · Insta lingo (mesmo produto que recebe o webhook)
CLIENTE = "09d84886-647f-4daf-932f-b9e3878d1907"
VENDAS = [
    # transação Kiwify, aprovada em (Brasília), nome, e-mail, telefone, mensagem manual (Brasília), UTMs da Kiwify
    ("d098123b-98b8-49b5-bbc9-e4cce69f6193", "2026-12-07 13:42", "José Fredson Barreto de Jesus", "fredsonbj@gmail.com", "+5567998549412", "2026-12-07 14:09", {}),
    ("8556514d-282f-4c04-9a17-5490021a7040", "2026-12-07 15:16", "Georgios Thomaz", "gtmgeor@yahoo.com.br", "+5512996655733", "2026-12-07 16:19", {}),   # UTM veio com {{macros}}: deixa o Hub achar a origem
    ("f7e4e2d0-9c02-4263-adbe-0134c445bf36", "2026-12-07 15:53", "William felix", "williamfelixdefarias@gmail.com", "+5521979242206", "2026-12-07 16:19", {
        "utm_source": "FB",
        "utm_medium": "Aberto BR Compra - mariah-10|120249042826100656",
        "utm_campaign": "Vendas - Instalingo - Mariah Bloco 2 - Quiz v3 - ABO 1-5-1|120249042826070656",
        "utm_term": "Instagram_Reels",
        "utm_content": "mariah-10|120249042826160656",
    }),
]

c = connect()
try:
    q = c.cursor()
    q.execute("SET LOCAL lock_timeout = '5s'")
    q.execute("SELECT user_id FROM public.produtos_cliente WHERE id = %s", (PRODUTO,))
    dono = q.fetchone()[0]
    for tx, aprovada, nome, email, tel, manual_em, utm in VENDAS:
        q.execute("SELECT 1 FROM public.vendas_plataforma_eventos WHERE plataforma = 'kiwify' AND transacao_id = %s AND tipo = 'venda'", (tx,))
        if q.fetchone():
            print("já existe, pulei:", nome)
            continue
        q.execute("""INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, nome, telefone, estado, situacao, manual, enviado_em, proxima_em, criado_em)
                     VALUES (%s, %s, %s, %s, lower(btrim(%s)), %s, %s, 'enviado', 'criada', true, (%s::timestamp AT TIME ZONE 'America/Sao_Paulo'), now(), now())""",
                  (PRODUTO, CLIENTE, dono, tx, email, nome, tel, manual_em))
        payload = {"origem": "lancada_a_mao", "motivo": "webhook do produto novo criado depois da venda", "product_name": "Insta lingo (1 ano de acesso)", "order_id": tx}
        q.execute("""INSERT INTO public.vendas_plataforma_eventos (produto_id, plataforma, transacao_id, tipo, valor, data, produto_plataforma, payload, recebido_em,
                                                                   comprador_nome, comprador_email, comprador_telefone, metodo_pagamento,
                                                                   utm_source, utm_medium, utm_campaign, utm_term, utm_content)
                     VALUES (%s, 'kiwify', %s, 'venda', 47, %s::date, 'Insta lingo (1 ano de acesso)', %s, (%s::timestamp AT TIME ZONE 'America/Sao_Paulo'),
                             %s, %s, %s, 'pix', %s, %s, %s, %s, %s)""",
                  (PRODUTO, tx, aprovada[:10], json.dumps(payload), aprovada, nome, email, tel,
                   utm.get("utm_source"), utm.get("utm_medium"), utm.get("utm_campaign"), utm.get("utm_term"), utm.get("utm_content")))
        print("lançada:", nome)
    q.execute("""SELECT comprador_nome, valor, atribuicao, coalesce(utm_atribuida->>'utm_content', utm_content) FROM public.vendas_plataforma_eventos
                 WHERE transacao_id = ANY(%s) ORDER BY recebido_em""", ([v[0] for v in VENDAS],))
    for r in q.fetchall():
        print("  ", r)
    if "--testar" in sys.argv:
        c.rollback()
        print("testada (nada gravado)")
    else:
        c.commit()
        print("GRAVADO")
finally:
    c.close()
