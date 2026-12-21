#!/usr/bin/env python3
"""Cria o projeto "Croche" (21/12/2026) no Hub, do dono Davi. Idempotente: se já existir, não duplica."""
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from migration_db import connect
DONO = "751fbfbc-af4d-4ad2-83a0-3ad6ca65fb51"
c = connect(); q = c.cursor()
q.execute("select id from clientes where user_id=%s and nome_especialista='Croche'", (DONO,))
r = q.fetchone()
if r: print("já existe", r[0])
else:
    q.execute("insert into clientes (nome_especialista, idade, nicho, user_id) values ('Croche', 18, 'Crochê', %s) returning id", (DONO,))
    print("criado", q.fetchone()[0]); c.commit()
c.close()
