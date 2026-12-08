"""Aplica 20261207130000_whatsapp_web_enviar_arquivo (foto ou arquivo avulso pelo navegador).
Transação curta: a migração e o teste dela. `--testar` faz e desfaz (nada gravado)."""
from pathlib import Path
import re
import sys
from migration_db import connect

root = Path(__file__).resolve().parents[1]
version, name = '20261207130000', 'whatsapp_web_enviar_arquivo'
sql = (root / 'supabase/migrations' / f'{version}_{name}.sql').read_text()
c = connect()
try:
    q = c.cursor()
    q.execute("SET LOCAL lock_timeout = '5s'")
    q.execute("SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = %s", (version,))
    if q.fetchone():
        raise SystemExit('já aplicada (ou o número foi usado por outra)')
    q.execute(sql)
    q.execute('SAVEPOINT regression')
    teste = (root / 'supabase/tests' / f'{name}.sql').read_text()
    q.execute(re.sub(r'^(?:BEGIN|ROLLBACK);\s*$', '', teste, flags=re.M))
    q.execute('ROLLBACK TO SAVEPOINT regression')
    print('TEST_OK', name)
    if '--testar' in sys.argv:
        c.rollback()
        print('testada (nada gravado)')
    else:
        q.execute('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (%s,%s,%s)', (version, name, [sql]))
        c.commit()
        print('APLICADA')
finally:
    c.close()
