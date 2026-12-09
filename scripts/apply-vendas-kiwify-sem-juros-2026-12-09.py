"""Tira os juros do parcelamento das vendas da Kiwify já gravadas (pedido do Davi, 09/12/2026: "pode corrigir").

A Kiwify manda em `charge_amount` o valor cobrado com os juros do parcelamento, que ficam com a Kiwify. O webhook passou a gravar
`product_base_price` quando é parcelado; aqui o mesmo vale para o que já entrou: o valor do evento vira o preço do produto e o
dia em produto_financeiro_diario perde a diferença (receita na venda, reembolsos no reembolso). A venda do Zapingo de 06/12 entrou
sem o corpo da Kiwify, mas é a mesma compra do reembolso de 07/12 (mesma transação): fica com o valor dele.
`--testar` faz e desfaz.
"""
import sys
from decimal import Decimal
from migration_db import connect

c = connect()
try:
    q = c.cursor()
    q.execute("SET LOCAL lock_timeout = '5s'")
    q.execute("""
      SELECT e.id, e.produto_id, e.data, e.tipo, e.valor, e.comprador_nome, e.produto_plataforma,
             (e.payload->'Commissions'->>'product_base_price')::numeric / 100 AS base
        FROM public.vendas_plataforma_eventos e
       WHERE e.plataforma = 'kiwify'
         AND coalesce(e.payload->>'installments', '0') ~ '^[0-9]+$' AND (e.payload->>'installments')::int > 1
         AND (e.payload->'Commissions'->>'charge_amount')::numeric > (e.payload->'Commissions'->>'product_base_price')::numeric
         AND (e.payload->'Commissions'->>'product_base_price')::numeric > 0
      UNION ALL
      SELECT v.id, v.produto_id, v.data, v.tipo, v.valor, v.comprador_nome, v.produto_plataforma,
             (r.payload->'Commissions'->>'product_base_price')::numeric / 100
        FROM public.vendas_plataforma_eventos v
        JOIN public.vendas_plataforma_eventos r ON r.plataforma = v.plataforma AND r.transacao_id = v.transacao_id AND r.tipo = 'reembolso'
       WHERE v.plataforma = 'kiwify' AND v.tipo = 'venda' AND v.payload->'Commissions' IS NULL
         AND (r.payload->>'installments')::int > 1
         AND (r.payload->'Commissions'->>'product_base_price')::numeric / 100 < v.valor
       ORDER BY 3""")
    linhas = q.fetchall()
    menos_receita = Decimal(0)
    for id_, produto, dia, tipo, valor, nome, prod, base in linhas:
        dif = Decimal(valor) - Decimal(base)
        if dif <= 0:
            continue
        q.execute("UPDATE public.vendas_plataforma_eventos SET valor = %s WHERE id = %s", (base, id_))
        if tipo in ("venda", "reembolso"):
            col = "receita" if tipo == "venda" else "reembolsos"
            q.execute(f"UPDATE public.produto_financeiro_diario SET {col} = {col} - %s WHERE produto_id = %s AND data = %s", (dif, produto, dia))
            if q.rowcount != 1:
                raise SystemExit(f"dia {dia} do produto {produto} não achado no financeiro")
            if tipo == "venda":
                menos_receita += dif
        print(f"{dia} {tipo:9} {prod:32} {nome[:28]:28} {valor} -> {base:.2f}")
    print("linhas:", len(linhas), "| receita a menos:", menos_receita)
    if "--testar" in sys.argv:
        c.rollback(); print("testada (nada gravado)")
    else:
        c.commit(); print("GRAVADO")
finally:
    c.close()
