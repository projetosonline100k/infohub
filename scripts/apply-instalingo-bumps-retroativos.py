"""Lança os 14 order bumps do Insta lingo (03 a 11/12/2026) que a Kiwify nunca mandou ao Hub
(os produtos do bump não tinham webhook). Levantados no painel de vendas da Kiwify em 11/12/2026.
Cada bump herda UTM/atribuição/comprador da venda principal da mesma pessoa e grava o líquido exato
em payload.Commissions.my_commission. Idempotente (chave plataforma+transacao_id+tipo)."""
import json
from migration_db import connect

INSTA_LINGO = "28e0a8d7-bc75-4a44-815a-40dedb36b7a1"
PRECO = {"Inglês de Ouvido": (27.90, 2539), "Pare de Traduzir": (17.90, 1629)}
BUMPS = [  # (pedido Kiwify, produto, e-mail, quando em Brasília)
    ("c73496b5-c8da-4e89-91b1-75aa81732b66", "Inglês de Ouvido", "nadinaelpqd@hotmail.com", "2026-12-11 21:01"),
    ("80d60f0c-b748-4e5c-bc17-3c2e38c3885e", "Pare de Traduzir", "nadinaelpqd@hotmail.com", "2026-12-11 21:01"),
    ("e1b766bf-7873-4687-8c58-fea1c8f56c1a", "Pare de Traduzir", "mwrp@terra.com.br", "2026-12-10 05:38"),
    ("c1318034-3abf-4778-a584-3a4c2769d68e", "Inglês de Ouvido", "mwrp@terra.com.br", "2026-12-10 05:38"),
    ("323ed7e0-646a-4f65-8826-9d39356215a6", "Inglês de Ouvido", "saulomarcelino2018@gmail.com", "2026-12-10 02:04"),
    ("111d8313-b802-4c51-8a19-2d60ae097f2b", "Pare de Traduzir", "saulomarcelino2018@gmail.com", "2026-12-10 02:04"),
    ("b37cf200-3b43-4a0c-96d4-6664672e5841", "Pare de Traduzir", "jujufanelligalvani@gmail.com", "2026-12-09 14:43"),
    ("bf9ca65f-8ade-4484-ba17-25c65b23a696", "Pare de Traduzir", "jeudes57@gmail.com", "2026-12-08 18:19"),
    ("3250e3b4-34ce-4f46-b441-28255c2d08dd", "Inglês de Ouvido", "jeudes57@gmail.com", "2026-12-08 18:19"),
    ("b52efe0d-2486-4bee-8603-4fa36af71152", "Inglês de Ouvido", "acris.melo13@gmail.com", "2026-12-08 08:34"),
    ("8b2fa3bb-5d0d-4b4a-8fbb-96a0489ddfa0", "Pare de Traduzir", "acris.melo13@gmail.com", "2026-12-08 08:34"),
    ("fd43a3f2-ebbe-481a-a0e3-492e8ec3c7be", "Inglês de Ouvido", "enielsanto@gmail.com", "2026-12-08 06:11"),
    ("040ac785-8a48-43ec-8eb3-67ea5ae3cfa6", "Pare de Traduzir", "enielsanto@gmail.com", "2026-12-08 06:11"),
    ("ead9236a-247d-4074-9d7c-3686b4ef7604", "Inglês de Ouvido", "teachereliana16@gmail.com", "2026-12-03 16:56"),
]

SQL = """
insert into vendas_plataforma_eventos
  (produto_id, plataforma, transacao_id, tipo, valor, data, produto_plataforma, payload, recebido_em,
   utm_source, utm_medium, utm_campaign, utm_content, utm_term, comprador_nome, comprador_email,
   comprador_telefone, metodo_pagamento, utm_atribuida, atribuicao)
select %s, 'kiwify', %s, 'venda', %s, (%s::timestamp)::date, %s, %s::jsonb, (%s::timestamp at time zone 'America/Sao_Paulo'),
   p.utm_source, p.utm_medium, p.utm_campaign, p.utm_content, p.utm_term, p.comprador_nome, %s,
   p.comprador_telefone, p.metodo_pagamento, p.utm_atribuida, p.atribuicao
from (select 1) x
left join lateral (
  select * from vendas_plataforma_eventos v
  where v.produto_id = %s and v.tipo = 'venda' and lower(v.comprador_email) = %s
  order by abs(extract(epoch from v.recebido_em - (%s::timestamp at time zone 'America/Sao_Paulo'))) limit 1
) p on true
on conflict (plataforma, transacao_id, tipo) do nothing
returning id
"""

conn = connect()
cur = conn.cursor()
novos = 0
for pedido, produto, email, quando in BUMPS:
    valor, liq = PRECO[produto]
    payload = {"order_id": pedido, "order_status": "paid", "lancado_manual": True,
               "origem": "order bump levantado na Kiwify em 11/12/2026 (produto sem webhook)",
               "Product": {"product_name": produto},
               "Commissions": {"product_base_price": round(valor * 100), "my_commission": liq}}
    cur.execute(SQL, (INSTA_LINGO, pedido, valor, quando, produto, json.dumps(payload), quando,
                      email, INSTA_LINGO, email, quando))
    novos += len(cur.fetchall())
conn.commit()
print(f"bumps gravados: {novos} de {len(BUMPS)}")
