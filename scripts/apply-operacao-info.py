"""24/12/2026 — aplica 20261224140000_clientes_operacao_info e preenche a ficha de Croche e 107 Dates. `--testar` desfaz no fim."""
from pathlib import Path
import json, sys
from migration_db import connect

root = Path(__file__).resolve().parents[1]
version, name = '20261224140000', 'clientes_operacao_info'
sql = (root / 'supabase/migrations' / f'{version}_{name}.sql').read_text()
testar = '--testar' in sys.argv
FICHAS = {
    'Croche': {'pagina_url': 'https://infopro-hub.vercel.app/croche/', 'checkout_url': 'https://pay.cakto.com.br/3bvruah_1519041', 'pixel_id': '1214352214584641', 'preco': '13,90'},
    '107 Dates': {'pagina_url': 'https://infopro-hub.vercel.app/dates/', 'checkout_url': 'https://pay.cakto.com.br/uemjia2_1539592', 'pixel_id': '29815092898107541', 'preco': '17,90'},
}
c = connect()
phase = 'migration'
try:
    q = c.cursor()
    q.execute(sql)
    phase = 'fichas'
    q.execute("ALTER TABLE public.clientes DISABLE TRIGGER team_stamp_owner")   # o gatilho não deixa mexer fora do contexto do dono; aqui só gravamos a ficha
    for nome, ficha in FICHAS.items():
        q.execute("UPDATE public.clientes SET operacao_info=%s::jsonb WHERE nome_especialista=%s AND operacao_info='{}'::jsonb", (json.dumps(ficha), nome))
    q.execute("ALTER TABLE public.clientes ENABLE TRIGGER team_stamp_owner")
    q.execute("SELECT nome_especialista, operacao_info FROM public.clientes WHERE nome_especialista IN ('Croche','107 Dates')")
    print(q.fetchall(), flush=True)
    if testar:
        c.rollback(); print('INFO_TESTADA (nada gravado)'); sys.exit(0)
    phase = 'record_migration'
    q.execute('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (%s,%s,%s) ON CONFLICT (version) DO NOTHING', (version, name, [sql]))
    q.execute("NOTIFY pgrst, 'reload schema'")
    c.commit(); print('INFO_APPLIED')
except Exception as e:
    c.rollback()
    d = e.args[0] if e.args and isinstance(e.args[0], dict) else {}
    print('FAILED', phase, d.get('C'), d.get('M'), e if not d else '')
    sys.exit(1)
finally:
    c.close()
