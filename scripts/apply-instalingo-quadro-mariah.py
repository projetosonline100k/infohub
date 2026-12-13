"""Quadro de atividades do Instalingo igual ao do Davi (13/12/2026): colunas Implementações / Atividades da semana /
Hoje / Acompanhar / Finalizado e as 8 tarefas do print. Backlog e Em Execução só mudam de nome; Revisão (vazia) sai.
Idempotente: não duplica coluna nem tarefa com o mesmo título."""
from migration_db import connect

CLI = "09d84886-647f-4daf-932f-b9e3878d1907"
COLUNAS = [("backlog", "Implementações", 0, False), ("em_progresso", "Atividades da semana", 1, False),
           ("hoje", "Hoje", 2, False), ("acompanhar", "Acompanhar", 3, False), ("finalizado", "Finalizado", 4, True)]
TAREFAS = [  # (título, coluna, descrição, vence, responsável)
    ("Criar la de suporte", "backlog", None, None, None),
    ("Montar mais produtos de esteira", "backlog", None, None, None),
    ("Testar venda com VSL", "backlog", None, None, None),
    ("Criar conteúdo com conteúdo dark", "backlog", None, None, None),
    ("Editar os novos criativos", "em_progresso", None, None, None),
    ("Escrever novos roteiros", "em_progresso", None, None, None),
    ("Deixar usável o instalingo", "hoje", "Ficar com a jaja até dar certo", "2026-12-09", "Mariah"),
    ("Mariah finalizar os 2 bônus", "acompanhar", None, "2026-12-13", "Mariah"),
]

c = connect(); q = c.cursor()
q.execute("select user_id from clientes where id=%s", (CLI,)); dono = q.fetchone()[0]
q.execute("select count(*) from atividades where cliente_id=%s and status='revisao' and deleted_at is null", (CLI,))
if q.fetchone()[0] == 0:
    q.execute("delete from colunas_atividade where cliente_id=%s and status_key='revisao'", (CLI,))
for chave, nome, ordem, fim in COLUNAS:
    q.execute("update colunas_atividade set nome=%s, ordem=%s, eh_conclusao=%s where cliente_id=%s and status_key=%s", (nome, ordem, fim, CLI, chave))
    if q.rowcount == 0:
        q.execute("insert into colunas_atividade (cliente_id, user_id, nome, status_key, ordem, eh_conclusao) values (%s,%s,%s,%s,%s,%s)", (CLI, dono, nome, chave, ordem, fim))
novas = 0
for i, (titulo, col, desc, vence, resp) in enumerate(TAREFAS):
    q.execute("select 1 from atividades where cliente_id=%s and titulo=%s and deleted_at is null", (CLI, titulo))
    if q.fetchone(): continue
    q.execute("""insert into atividades (cliente_id, user_id, titulo, descricao, status, data_vencimento, responsavel_nome, ordem)
                 values (%s,%s,%s,%s,%s,%s,%s,%s)""", (CLI, dono, titulo, desc, col, vence, resp, i + 1))
    novas += 1
c.commit()
q.execute("select nome, status_key, (select count(*) from atividades a where a.cliente_id=k.cliente_id and a.status=k.status_key and a.deleted_at is null) from colunas_atividade k where cliente_id=%s order by ordem", (CLI,))
for r in q.fetchall(): print(r)
print("tarefas novas:", novas)
