"""Corrige a 1ª venda real do Croche (22/12/2026): a Cakto manda amount 14,89 (13,90 do guia + 0,99 pago pelo comprador no Apple Pay)
e o líquido certo é a parte do produtor (10,16), não amount - fees. Ajusta o evento e o dia financeiro. Idempotente."""
import sys, json
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from migration_db import connect
PRODUTO = '21c7dcde-9bca-492d-b730-85da7c73e96d'
c = connect(); cur = c.cursor()
cur.execute("select id, valor, payload->'Commissions' from vendas_plataforma_eventos where produto_id=%s and plataforma='cakto' and tipo='venda' and valor=14.89", (PRODUTO,))
linhas = cur.fetchall(); print('eventos a corrigir:', len(linhas))
for id_, valor, com in linhas:
    cur.execute("""update vendas_plataforma_eventos set valor=13.90,
        payload = jsonb_set(payload, '{Commissions}', '{"my_commission":1016,"origem":"cakto: parte do produtor"}'::jsonb) where id=%s""", (id_,))
    cur.execute("update produto_financeiro_diario set receita = receita - 0.99 where produto_id=%s and data='2026-12-22'", (PRODUTO,))
c.commit()
cur.execute("select data, receita, vendas_quantidade from produto_financeiro_diario where produto_id=%s order by data desc limit 2", (PRODUTO,)); print(cur.fetchall())
cur.execute("select valor, payload->'Commissions' from vendas_plataforma_eventos where produto_id=%s and tipo='venda'", (PRODUTO,)); print(cur.fetchall())
