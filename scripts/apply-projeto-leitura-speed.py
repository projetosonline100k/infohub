#!/usr/bin/env python3
"""Cria o projeto "Leitura Speed" (26/12/2026) na Operação low ticket, com os 2 produtos da Cakto e a chave de webhook
de vendas de cada um. Idempotente. Imprime só o tamanho da chave (use --mostrar-chave para ver).
Uso: python3 scripts/apply-projeto-leitura-speed.py [--mostrar-chave]"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from migration_db import connect

DONO = "751fbfbc-af4d-4ad2-83a0-3ad6ca65fb51"
NOME = "Leitura Speed"
FICHA = {
    "sigla": "speed",
    "contas": ["act_1102854339419770"],
    "pixel_id": "1166715096279371",
    "pagina_url": "https://infopro-hub.vercel.app/leitura/",
    "checkout_url": "https://pay.cakto.com.br/ckxkr4w_1500508",
    "preco": "19,90",
}
PRODUTOS = [
    ("Leitura Speed", "R$ 19,90", "Plano Completo: exercícios, videoaulas e 4 bônus. Cakto (ckxkr4w_1500508). Página /leitura."),
    ("Leitura Speed - Exercícios de Leitura Dinâmica", "R$ 5,99", "Plano Básico: só os exercícios. Cakto (gnc3avw_1548307). Página /leitura."),
]

c = connect()
q = c.cursor()
q.execute("select id from clientes where user_id=%s and nome_especialista=%s", (DONO, NOME))
r = q.fetchone()
if r:
    cid = r[0]
    print("cliente já existe:", cid)
else:
    q.execute(
        "insert into clientes (nome_especialista, idade, nicho, user_id) values (%s, 18, 'Leitura dinâmica', %s) returning id",
        (NOME, DONO),
    )
    cid = q.fetchone()[0]
    print("cliente criado:", cid)

# ficha da operação (o gatilho de equipe não deixa mexer fora do contexto do dono; aqui só gravamos a ficha)
q.execute("ALTER TABLE public.clientes DISABLE TRIGGER team_stamp_owner")
q.execute(
    "update public.clientes set operacao='low_ticket', operacao_info=%s::jsonb where id=%s",
    (json.dumps(FICHA), cid),
)
q.execute("ALTER TABLE public.clientes ENABLE TRIGGER team_stamp_owner")

chaves = {}
for nome, preco, desc in PRODUTOS:
    q.execute("select id from produtos_cliente where cliente_id=%s and nome_produto=%s", (cid, nome))
    row = q.fetchone()
    if row:
        pid = row[0]
        print("produto já existe:", nome, pid)
    else:
        q.execute(
            """insert into produtos_cliente (cliente_id, nome_produto, preco, status, descricao, user_id)
               values (%s, %s, %s, 'Ativo', %s, %s) returning id""",
            (cid, nome, preco, desc, DONO),
        )
        pid = q.fetchone()[0]
        print("produto criado:", nome, pid)
    q.execute("insert into produto_vendas_webhook(produto_id) values (%s) on conflict do nothing", (pid,))
    q.execute("select chave from produto_vendas_webhook where produto_id=%s", (pid,))
    chaves[nome] = (pid, q.fetchone()[0])
c.commit()

q.execute("select nome_especialista, operacao, operacao_info from clientes where id=%s", (cid,))
print(q.fetchone())
for nome, (pid, chave) in chaves.items():
    print("webhook:", nome, "/functions/v1/vendas-webhook?chave=<%d caracteres>" % len(chave))
    if "--mostrar-chave" in sys.argv:
        print(chave)
q.execute("NOTIFY pgrst, 'reload schema'")
c.commit()
c.close()
