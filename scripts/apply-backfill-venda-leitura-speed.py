#!/usr/bin/env python3
"""26/12/2026 — registra à mão a venda do Leitura Speed (R$ 19,90, Pix) das 07:50 (Brasília), que aconteceu ANTES dos webhooks da Cakto
existirem (criados ~10:35). A Cakto não reenvia o que veio antes do webhook. Dados conferidos em Cakto > Minhas vendas. Idempotente."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from migration_db import connect

PRODUTO = "d991623c-ffe4-44a1-bced-b48fc5b07d2a"   # Leitura Speed (R$ 19,90) no Hub
TRANSACAO = "backfill-cakto-leitura-speed-20261226-0750"
c = connect(); q = c.cursor()
q.execute("select 1 from vendas_plataforma_eventos where plataforma='cakto' and transacao_id=%s", (TRANSACAO,))
if q.fetchone():
    print("já registrada"); sys.exit(0)
payload = {"backfill": True, "motivo": "venda anterior ao webhook da Cakto", "conferido_em": "Cakto > Minhas vendas, 26/12/2026 07:50",
           "Commissions": {"origem": "cakto: líquido da lista de vendas (R$ 19,90 - taxa R$ 2,49)", "my_commission": 1741}}
q.execute(
    """insert into vendas_plataforma_eventos
       (produto_id, plataforma, transacao_id, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento,
        comprador_nome, comprador_email, utm_source, utm_medium, utm_campaign, utm_content, payload)
       values (%s,'cakto',%s,'venda',19.90,'2026-12-26','2026-12-26 10:50:00+00','Leitura Speed R$ 19,90 (quiz)','pix',
        'Maria stefanello','josset@bol.com.br','facebook','cpc',
        '[speed] [teste de criativo do 1 ao 3] [ADV+] - ABO - 1-1-1','AD01 - leitura-v1-mesa',%s::jsonb)""",
    (PRODUTO, TRANSACAO, json.dumps(payload)),
)
c.commit()
q.execute("select p.nome_produto, e.tipo, e.valor, e.data from vendas_plataforma_eventos e join produtos_cliente p on p.id=e.produto_id where e.transacao_id=%s", (TRANSACAO,))
print(q.fetchone()); c.close()
