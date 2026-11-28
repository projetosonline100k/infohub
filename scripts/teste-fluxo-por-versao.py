#!/usr/bin/env python3
"""Fluxo do WhatsApp por versão do quiz: o fluxo que escolhe a versão ganha do geral. Banco real, em transação desfeita; nada é enviado."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402
import fluxo_whatsapp as fw  # noqa: E402

U, CLI, QA, QB, LA, LB, GERAL, ESPEC = [f"10000000-0000-0000-0000-000000000{n}" for n in range(301, 309)]


class SemCommit:
    def __init__(self, c):
        self.c = c

    def cursor(self):
        return self.c.cursor()

    def commit(self):
        pass


real = connect()
c, q = SemCommit(real), real.cursor()
falhas = []
try:
    q.execute("UPDATE public.whatsapp_fluxos SET ativo = false")
    q.execute("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (%s,'fluxo-versao-test@example.com',now())", (U,))
    q.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (U,))
    q.execute("INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES (%s,'Versao',30,'x',%s)", (CLI, U))
    q.execute("INSERT INTO public.quizzes(id, cliente_id, user_id, titulo, slug, estrutura) VALUES (%s,%s,%s,'A','versao-teste-a','{}'::jsonb)", (QA, CLI, U))
    q.execute("INSERT INTO public.quizzes(id, cliente_id, user_id, titulo, slug, estrutura, variante_de) VALUES (%s,%s,%s,'B','versao-teste-b','{}'::jsonb,%s)", (QB, CLI, U, QA))
    for fid, nome, quiz in [(GERAL, "Geral", None), (ESPEC, "Versão B", QB)]:
        q.execute("INSERT INTO public.whatsapp_fluxos(id, cliente_id, user_id, nome, ativo, gatilho, gatilho_quiz_id) VALUES (%s,%s,%s,%s,true,'virou_lead',%s)", (fid, CLI, U, nome, quiz))

    def leads():
        q.execute("DELETE FROM public.whatsapp_fluxo_execucoes WHERE cliente_id = %s", (CLI,))
        fw.disparar_gatilhos(c, q, log=lambda *a: None)
        q.execute("SELECT resposta_id::text, fluxo_id::text FROM public.whatsapp_fluxo_execucoes WHERE cliente_id = %s", (CLI,))
        return sorted(map(tuple, q.fetchall()))

    for lid, quiz in [(LA, QA), (LB, QB)]:
        q.execute("INSERT INTO public.quiz_respostas(id, quiz_id, cliente_id, nome, whatsapp, respostas) VALUES (%s,%s,%s,'L','11999990000','[]'::jsonb)", (lid, quiz, CLI))

    def confere(nome, esperado):
        achado = leads()
        ok = achado == sorted(esperado)
        print(("OK    " if ok else f"FALHA {achado} ") + nome)
        if not ok:
            falhas.append(nome)

    confere("geral pega a versão principal; a versão B vai só para o fluxo dela", [(LA, GERAL), (LB, ESPEC)])
    q.execute("UPDATE public.whatsapp_fluxos SET gatilho_quiz_id = %s WHERE id = %s", (QA, GERAL))
    confere("fluxo do quiz principal também deixa a versão B para o dela", [(LA, GERAL), (LB, ESPEC)])
    q.execute("UPDATE public.whatsapp_fluxos SET ativo = false WHERE id = %s", (ESPEC,))
    confere("sem fluxo próprio ligado, tudo segue como antes", [(LA, GERAL), (LB, GERAL)])
finally:
    real.rollback()
    real.close()
print("\nTUDO OK" if not falhas else f"\n{len(falhas)} falha(s)")
sys.exit(1 if falhas else 0)
