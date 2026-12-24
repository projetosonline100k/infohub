"""24/12/2026 — Operação low ticket: aplica 20261224130000_clientes_operacao e arruma os dois primeiros projetos.
- Croche entra na operação.
- 107 Dates deixa de ser produto do Instalivros e vira projeto próprio (mesmo dono), com o produto, a entrega de acesso e os custos levados junto;
  as vendas seguem o produto (vendas_plataforma_eventos.produto_id), então o webhook da Cakto continua valendo sem trocar nada.
`--testar` faz tudo e desfaz no fim (nada gravado)."""
from pathlib import Path
import sys
from migration_db import connect

root = Path(__file__).resolve().parents[1]
version, name = '20261224130000', 'clientes_operacao'
sql = (root / 'supabase/migrations' / f'{version}_{name}.sql').read_text()
testar = '--testar' in sys.argv
CROCHE = 'bc6655a7-ecbd-48af-badc-3a9d9162c178'
INSTALIVROS = 'e354f4be-8a8d-4c34-8f47-f85e5981b8d3'
PRODUTO_DATES = '4ea548ac-5cc0-4b77-ace4-7262fe14107e'

c = connect()
phase = 'migration'
try:
    q = c.cursor()
    q.execute(sql)
    phase = 'croche'
    q.execute("UPDATE public.clientes SET operacao='low_ticket' WHERE id=%s", (CROCHE,))
    phase = '107 dates'
    q.execute("SELECT id, user_id FROM public.clientes WHERE nome_especialista='107 Dates'")
    ja = q.fetchall()
    if ja:
        novo = ja[0][0]
    else:
        q.execute("SELECT user_id FROM public.clientes WHERE id=%s", (INSTALIVROS,))
        dono = q.fetchone()[0]
        q.execute("INSERT INTO public.clientes (nome_especialista, idade, nicho, user_id, operacao) VALUES ('107 Dates', 30, 'Dates para recém-casados', %s, 'low_ticket') RETURNING id", (dono,))
        novo = q.fetchone()[0]
    q.execute("UPDATE public.clientes SET operacao='low_ticket' WHERE id=%s", (novo,))
    # ATENÇÃO: o gatilho team_stamp_owner zera user_id em clientes criados por esta conexão (auth.uid() nulo) e a RLS esconde o projeto do dono.
    # Foi corrigido à mão em 24/12 (gatilho pausado, user_id = dono, gatilho religado). Quem recriar este script deve repetir isso.
    q.execute("UPDATE public.produtos_cliente SET cliente_id=%s WHERE id=%s AND cliente_id=%s", (novo, PRODUTO_DATES, INSTALIVROS))
    q.execute("UPDATE public.entregas_acesso SET cliente_id=%s WHERE produto_id=%s", (novo, PRODUTO_DATES))
    q.execute("SELECT count(*) FROM public.produtos_cliente WHERE cliente_id=%s", (novo,))
    print('produtos no projeto 107 Dates:', q.fetchone()[0], flush=True)
    if testar:
        c.rollback()
        print('OPERACAO_TESTADA (nada gravado)')
        sys.exit(0)
    phase = 'record_migration'
    q.execute(
        'INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (%s,%s,%s) ON CONFLICT (version) DO NOTHING',
        (version, name, [sql]),
    )
    q.execute("NOTIFY pgrst, 'reload schema'")
    c.commit()
    print('OPERACAO_APPLIED', novo)
except Exception as e:
    c.rollback()
    d = e.args[0] if e.args and isinstance(e.args[0], dict) else {}
    print('FAILED', phase, d.get('C'), d.get('M'), e if not d else '')
    sys.exit(1)
finally:
    c.close()
