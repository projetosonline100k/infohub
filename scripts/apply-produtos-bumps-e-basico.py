#!/usr/bin/env python3
"""26/12/2026 — cria no Hub os produtos que a Cakto vende e o Hub não conhecia: os 5 order bumps do Croche (R$ 7,90) e o 107 Dates Básico
(R$ 7,90), cada um com a sua chave de webhook, e registra as 2 vendas de bump que passaram sem webhook (24/12, conferidas em
Cakto > Minhas vendas). Idempotente. Escreve as URLs dos webhooks em arquivos 0600 na pasta passada em --saida (não imprime as chaves)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from migration_db import connect

DONO = "751fbfbc-af4d-4ad2-83a0-3ad6ca65fb51"
URL = "https://ucjyobemrxqfcoopkcgb.supabase.co/functions/v1/vendas-webhook?chave="
PRODUTOS = [   # (projeto, nome no Hub, nome na Cakto, arquivo)
    ("Croche", "50 Camisetas de Crochê", "Camisetas", "wh_camisetas"),
    ("Croche", "50 Pulseiras de Crochê", "Pulseiras", "wh_pulseiras"),
    ("Croche", "50 Brincos de Crochê", "Brincos", "wh_brincos"),
    ("Croche", "50 Tops Cropped de Crochê", "Tops Cropped", "wh_tops"),
    ("Croche", "50 Biquínis de Crochê", "Biquínis", "wh_biquinis"),
    ("107 Dates", "107 Dates Básico (25 dates)", "107 Dates Bás", "wh_dates_basico"),
]
VENDAS = [   # bumps vendidos sem webhook: (produto Hub, transação, UTC, comprador, e-mail)
    ("50 Biquínis de Crochê", "backfill-cakto-biquinis-20261224-0232", "2026-12-24 05:32:00+00", "Ana Paula de Oliveira Diniz", "pauladiniz1982@gmail.com"),
    ("50 Camisetas de Crochê", "backfill-cakto-camisetas-20261224-0006", "2026-12-24 03:06:00+00", "Leandra Sueza Cabelo de Oliveira", "leandrasueza@hotmail.com"),
]
saida = sys.argv[sys.argv.index("--saida") + 1] if "--saida" in sys.argv else None

c = connect(); q = c.cursor()
ids = {}
for projeto, nome, _, arq in PRODUTOS:
    q.execute("select id from clientes where nome_especialista=%s and user_id=%s", (projeto, DONO))
    cid = q.fetchone()[0]
    q.execute("select id from produtos_cliente where cliente_id=%s and nome_produto=%s", (cid, nome))
    r = q.fetchone()
    if r: pid = r[0]; print("já existe:", nome)
    else:
        q.execute("""insert into produtos_cliente (cliente_id, nome_produto, preco, status, descricao, user_id)
                     values (%s,%s,'R$ 7,90','Ativo',%s,%s) returning id""",
                  (cid, nome, "Order bump / oferta na Cakto, R$ 7,90." if projeto == "Croche" else "Plano Básico (25 dates) da página /dates. Cakto.", DONO))
        pid = q.fetchone()[0]; print("criado:", nome)
    ids[nome] = pid
    q.execute("insert into produto_vendas_webhook(produto_id) values (%s) on conflict do nothing", (pid,))
    q.execute("select chave from produto_vendas_webhook where produto_id=%s", (pid,))
    chave = q.fetchone()[0]
    if saida:
        f = os.path.join(saida, arq + ".txt")
        with open(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as fh: fh.write(URL + chave)
for nome, trans, quando, comprador, email in VENDAS:
    q.execute("select 1 from vendas_plataforma_eventos where plataforma='cakto' and transacao_id=%s", (trans,))
    if q.fetchone(): print("venda já registrada:", nome); continue
    payload = {"backfill": True, "motivo": "venda de order bump anterior ao webhook da Cakto", "conferido_em": "Cakto > Minhas vendas, 26/12/2026",
               "Commissions": {"origem": "cakto: líquido da lista de vendas (R$ 7,90 - taxa R$ 2,49)", "my_commission": 541}}
    q.execute("""insert into vendas_plataforma_eventos (produto_id, plataforma, transacao_id, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento,
                 comprador_nome, comprador_email, utm_source, utm_medium, utm_campaign, utm_content, payload)
                 values (%s,'cakto',%s,'venda',7.90,%s,%s,%s,'pix',%s,%s,'facebook','cpc','Vestidos Croche BR - ABO - 13,90',%s,%s::jsonb)""",
              (ids[nome], trans, quando[:10], quando, nome + " - Guia Digital", comprador, email, "AD01 - Criativo 01" if "Biqu" in nome else "AD02 - Criativo 02", json.dumps(payload)))
    print("venda registrada:", nome)
c.commit(); q.execute("NOTIFY pgrst, 'reload schema'"); c.commit(); c.close()
