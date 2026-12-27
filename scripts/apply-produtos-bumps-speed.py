#!/usr/bin/env python3
"""27/12/2026 — traz para o Hub os produtos do funil do Leitura Speed que a Cakto vende e o Hub não conhecia (bumps MINDHACKER R$ 17,90
e 20 Maneiras de Ser Mais Produtivo R$ 7,90, upsell Instalivros anual R$ 127), com chave de webhook; registra as vendas de bump que passaram
sem webhook (27/12) e as 2 vendas de bump do Croche (25/12 11:03) cujo reembolso chegou sem a venda. Valores conferidos em Cakto > Minhas vendas.
Idempotente. As URLs dos webhooks vão para arquivos 0600 em --saida (não imprime as chaves)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from migration_db import connect

DONO = "751fbfbc-af4d-4ad2-83a0-3ad6ca65fb51"
URL = "https://ucjyobemrxqfcoopkcgb.supabase.co/functions/v1/vendas-webhook?chave="
PRODUTOS = [  # (projeto, nome no Hub, preço, arquivo, descrição)
    ("Leitura Speed", "MINDHACKER", "R$ 17,90", "wh_mindhacker", "Order bump do Leitura Speed na Cakto: videoaulas do método de aprendizado do Dr. Ângelo Thomaz."),
    ("Leitura Speed", "20 Maneiras de Ser Mais Produtivo", "R$ 7,90", "wh_20maneiras", "Order bump do Leitura Speed na Cakto."),
    ("Leitura Speed", "Instalivros anual (upsell Speed)", "R$ 127,00", "wh_upsell", "Upsell do Leitura Speed na Cakto: 1 ano de Instalivros."),
]
VENDAS = [  # (produto Hub, transação, UTC, líquido em centavos, e-mail do comprador da venda principal, bruto)
    ("MINDHACKER", "backfill-cakto-mindhacker-20261227-0704", "2026-12-27 10:04:00+00", 1541, "antoniocesarkarsburg@gmail.com", 17.90, "Antônio César Karsburg"),
    ("MINDHACKER", "backfill-cakto-mindhacker-20261227-0658", "2026-12-27 09:58:00+00", 1541, "claudia.reginajp79@gmail.com", 17.90, "Claudia Regina de Souza"),
    ("20 Maneiras de Ser Mais Produtivo", "backfill-cakto-20maneiras-20261227-0658", "2026-12-27 09:58:00+00", 541, "claudia.reginajp79@gmail.com", 7.90, "Claudia Regina de Souza"),
    # bumps do Croche vendidos em 25/12 11:03 (reembolsados em 26/12): a venda não chegou, o reembolso sim; mesma transação do reembolso
    ("50 Pulseiras de Crochê", "2479d3b4-90c1-47da-8ed3-061cee129d3d", "2026-12-25 14:03:00+00", 541, "rir-ricieri@hotmail.com", 7.90, "Renata Izabela Ricieri Soares"),
    ("50 Biquínis de Crochê", "dfd52a06-464a-44a2-9de8-9ff06df475bd", "2026-12-25 14:03:00+00", 541, "rir-ricieri@hotmail.com", 7.90, "Renata Izabela Ricieri Soares"),
]
saida = sys.argv[sys.argv.index("--saida") + 1] if "--saida" in sys.argv else None
c = connect(); q = c.cursor(); ids = {}
for projeto, nome, preco, arq, desc in PRODUTOS:
    q.execute("select id from clientes where nome_especialista=%s and user_id=%s", (projeto, DONO)); cid = q.fetchone()[0]
    q.execute("select id from produtos_cliente where cliente_id=%s and nome_produto=%s", (cid, nome)); r = q.fetchone()
    if r: pid = r[0]; print("já existe:", nome)
    else:
        q.execute("insert into produtos_cliente (cliente_id, nome_produto, preco, status, descricao, user_id) values (%s,%s,%s,'Ativo',%s,%s) returning id", (cid, nome, preco, desc, DONO))
        pid = q.fetchone()[0]; print("criado:", nome)
    ids[nome] = pid
    q.execute("insert into produto_vendas_webhook(produto_id) values (%s) on conflict do nothing", (pid,))
    q.execute("select chave from produto_vendas_webhook where produto_id=%s", (pid,)); chave = q.fetchone()[0]
    if saida:
        with open(os.open(os.path.join(saida, arq + ".txt"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as fh: fh.write(URL + chave)
for nome, trans, quando, liq, email, bruto, comprador in VENDAS:
    if nome not in ids:
        q.execute("select p.id from produtos_cliente p where p.nome_produto=%s and p.user_id=%s", (nome, DONO)); ids[nome] = q.fetchone()[0]
    q.execute("select 1 from vendas_plataforma_eventos where plataforma='cakto' and transacao_id=%s and tipo='venda'", (trans,))
    if q.fetchone(): print("venda já registrada:", nome, email); continue
    q.execute("select utm_source, utm_medium, utm_campaign, utm_content, utm_term from vendas_plataforma_eventos where comprador_email=%s and tipo='venda' and recebido_em between %s::timestamptz - interval '2 hours' and %s::timestamptz + interval '2 hours' order by recebido_em limit 1", (email, quando, quando))
    utm = q.fetchone() or (None,) * 5
    payload = {"backfill": True, "motivo": "venda de bump/upsell anterior ao webhook da Cakto", "conferido_em": "Cakto > Minhas vendas, 27/12/2026",
               "Commissions": {"origem": "cakto: líquido da lista de vendas", "my_commission": liq}}
    q.execute("""insert into vendas_plataforma_eventos (produto_id, plataforma, transacao_id, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento,
                 comprador_nome, comprador_email, utm_source, utm_medium, utm_campaign, utm_content, utm_term, payload)
                 values (%s,'cakto',%s,'venda',%s,(%s::timestamptz at time zone 'America/Sao_Paulo')::date,%s,%s,'pix',%s,%s,%s,%s,%s,%s,%s,%s::jsonb)""",
              (ids[nome], trans, bruto, quando, quando, nome, comprador, email, *utm, json.dumps(payload)))
    print("venda registrada:", nome, "|", "utm herdada" if utm[2] else "sem utm")
c.commit(); q.execute("NOTIFY pgrst, 'reload schema'"); c.commit(); c.close()
