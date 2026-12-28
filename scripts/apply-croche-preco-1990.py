#!/usr/bin/env python3
"""27/12/2026 — Croche: 50 Vestidos de Crochê passa de R$ 13,90 para R$ 19,90 (de R$ 87,00; 77% de desconto). Atualiza a ficha da Operação low ticket
(clientes.operacao_info.preco) e o preço do produto no Hub. O preço cobrado de verdade é o da oferta na Cakto (mudado lá). Idempotente."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from migration_db import connect

conn = connect()
cur = conn.cursor()
cur.execute("""update clientes set operacao_info = jsonb_set(coalesce(operacao_info,'{}'::jsonb), '{preco}', '"19,90"') where nome_especialista='Croche' and operacao='low_ticket'""")
print("ficha:", cur.rowcount)
cur.execute("""update produtos_cliente p set preco='19,90' from clientes c where c.id=p.cliente_id and c.nome_especialista='Croche' and p.nome_produto='50 Vestidos de Crochê'""")
print("produto:", cur.rowcount)
conn.commit()
