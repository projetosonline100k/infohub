"""Liga o pixel da Meta numa land page (rascunho e versão publicada). Uso: python3 scripts/apply-landpage-pixel.py <slug> <id do pixel>"""
import re
import sys

from migration_db import connect

if len(sys.argv) != 3 or not re.fullmatch(r"\d{8,20}", sys.argv[2]):
    sys.exit("Uso: python3 scripts/apply-landpage-pixel.py <slug> <id do pixel>")
slug, pixel = sys.argv[1], sys.argv[2]

db = connect()
cur = db.cursor()
novo = "jsonb_set({c}, '{{pixels}}', coalesce({c}->'pixels', '{{}}'::jsonb) || jsonb_build_object('meta', %s::text))"
cur.execute(
    f"update landpages set config = {novo.format(c='config')}, "
    f"publicada = case when publicada is null then null else {novo.format(c='publicada')} end "
    "where slug = %s returning slug, config->'pixels'->>'meta', publicada->'pixels'->>'meta'",
    (pixel, pixel, slug),
)
linhas = cur.fetchall()
if len(linhas) != 1:
    db.rollback()
    sys.exit(f"Esperava 1 land page com o endereço {slug}, achei {len(linhas)}.")
db.commit()
print("OK", linhas[0])
