"""Painel da expert (13/12/2026): convite com login próprio para a expert ver Resultados, Criativos, Páginas e mexer nas
Atividades do projeto (rota /painel). Escreve no banco só com pedido do Davi.

  python3 scripts/painel-expert.py listar
  python3 scripts/painel-expert.py convidar --cliente <id> --nome "Mariah" --email mariah@exemplo.com
  python3 scripts/painel-expert.py desligar --email mariah@exemplo.com     (corta o acesso na hora)
  python3 scripts/painel-expert.py ligar --email mariah@exemplo.com
  python3 scripts/painel-expert.py novo-convite --email mariah@exemplo.com  (se ela perdeu o link e ainda não criou a conta)
"""
import argparse
from migration_db import connect

SITE = "https://infopro-hub.vercel.app"
ap = argparse.ArgumentParser()
ap.add_argument("acao", choices=["listar", "convidar", "desligar", "ligar", "novo-convite"])
ap.add_argument("--cliente"); ap.add_argument("--nome"); ap.add_argument("--email")
a = ap.parse_args()
c = connect(); q = c.cursor()
link = lambda t: f"{SITE}/painel/convite/{t}" if t else "(conta já criada: entra em " + SITE + "/painel)"

if a.acao == "listar":
    q.execute("select e.nome, e.email, c.nome_especialista, e.ativo, e.auth_user_id is not null, e.convite from painel_expert e join clientes c on c.id=e.cliente_id order by e.criado_em")
    for nome, email, proj, ativo, conta, conv in q.fetchall():
        print(f"{nome} <{email}> · {proj} · {'ativo' if ativo else 'DESLIGADO'} · {link(conv)}")
elif a.acao == "convidar":
    assert a.cliente and a.nome and a.email, "precisa --cliente, --nome e --email"
    q.execute("insert into painel_expert (user_id, cliente_id, nome, email) select user_id, id, %s, lower(%s) from clientes where id=%s returning convite",
              (a.nome.strip(), a.email.strip(), a.cliente))
    r = q.fetchone(); assert r, "cliente não encontrado"
    c.commit(); print("Convite:", link(r[0]))
else:
    assert a.email, "precisa --email"
    if a.acao == "novo-convite":
        q.execute("update painel_expert set convite=gen_random_uuid() where lower(email)=lower(%s) and auth_user_id is null returning convite", (a.email,))
    else:
        q.execute("update painel_expert set ativo=%s where lower(email)=lower(%s) returning convite", (a.acao == "ligar", a.email))
    r = q.fetchall(); c.commit()
    print(f"{len(r)} alterado(s)", *(link(x[0]) for x in r))
c.close()
