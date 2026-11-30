"""Botão de WhatsApp da oferta dos quizzes do Instalingo → número novo (29/11/2026, pedido do Davi).

Muda só `oferta.whatsapp.numero`, na versão publicada e no rascunho dos dois quizzes.
Uso: python3 scripts/apply-quiz-instalingo-botao-whatsapp.py [--aplicar]   (sem --aplicar, simula e desfaz)
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402

CLIENTE = "09d84886-647f-4daf-932f-b9e3878d1907"
ANTIGO, NOVO = "5511974743455", "5511957776769"

c = connect()
q = c.cursor()
q.execute("BEGIN")
q.execute("SET LOCAL lock_timeout = '5s'")
ler = "SELECT slug, estrutura, estrutura_publicada FROM public.quizzes WHERE cliente_id = %s ORDER BY slug"
q.execute(ler, (CLIENTE,))
j = lambda v: json.loads(v) if isinstance(v, str) else v  # noqa: E731
antes = {s: (j(e), j(p)) for s, e, p in q.fetchall()}

for coluna in ("estrutura", "estrutura_publicada"):
    q.execute(f"""UPDATE public.quizzes SET {coluna} = jsonb_set({coluna}, '{{oferta,whatsapp,numero}}', to_jsonb(%s::text), false)
                   WHERE cliente_id = %s AND {coluna} #>> '{{oferta,whatsapp,numero}}' = %s""", (NOVO, CLIENTE, ANTIGO))
    print(coluna, "alterados:", q.rowcount)

q.execute(ler, (CLIENTE,))
for slug, e, p in q.fetchall():
    for nome, velho, atual in (("rascunho", antes[slug][0], j(e)), ("publicado", antes[slug][1], j(p))):
        esperado = json.loads(json.dumps(velho).replace(f'"numero": "{ANTIGO}"', f'"numero": "{NOVO}"'))
        assert atual == esperado, f"{slug} {nome}: mudou mais do que o número"
        assert atual["oferta"]["whatsapp"]["numero"] == NOVO, f"{slug} {nome}: número não trocado"
        print(slug, nome, "ok", atual["oferta"]["whatsapp"]["numero"])

if "--aplicar" in sys.argv:
    c.commit()
    print("APLICADO")
else:
    c.rollback()
    print("simulação: nada foi gravado")
c.close()
