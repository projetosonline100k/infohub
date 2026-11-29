#!/usr/bin/env python3
"""Teste: quem chama pelo botão de dúvida da oferta sai da automação (só aquele contato). No banco real, em transação desfeita no fim; nada é enviado."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402
import fluxo_whatsapp as fw  # noqa: E402

U, CLI, QUIZ, ANA, BIA, ANA2, FLUXO, POS, MANUAL = [f"10000000-0000-0000-0000-0000000003{n}" for n in range(11, 20)]
FRASE = "Oi! Vi a oferta do ProdutoTeste e fiquei com uma dúvida."


class SemCommit:
    def __init__(self, c):
        self.c = c

    def cursor(self):
        return self.c.cursor()

    def commit(self):
        pass


real = connect()
c = SemCommit(real)
q = real.cursor()
falhas = []


def confere(nome, ok):
    print(("OK    " if ok else "FALHA ") + nome)
    if not ok:
        falhas.append(nome)


def um(sql, *p):
    q.execute(sql, p)
    r = q.fetchone()
    return r[0] if r else None


try:
    q.execute("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (%s,'botao-duvida-test@example.com',now())", (U,))
    q.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (U,))
    q.execute("INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES (%s,'Botao',30,'x',%s)", (CLI, U))
    q.execute("INSERT INTO public.quizzes(id, cliente_id, user_id, titulo, slug, estrutura, estrutura_publicada) VALUES (%s,%s,%s,'Q','botao-duvida-teste','{}'::jsonb, jsonb_build_object('oferta', jsonb_build_object('whatsapp', jsonb_build_object('mensagem', %s::text))))", (QUIZ, CLI, U, FRASE))

    def lead(id_, nome, fone):
        q.execute("INSERT INTO public.quiz_respostas(id, quiz_id, cliente_id, nome, whatsapp, email, respostas, criada_em) VALUES (%s,%s,%s,%s,%s,%s,'[]'::jsonb, now())", (id_, QUIZ, CLI, nome, fone, f"{nome}@example.com"))

    lead(ANA, "ana", "(11) 97777-1001")
    lead(BIA, "bia", "(11) 97777-2002")
    for fid, gatilho in ((FLUXO, "virou_lead"), (POS, "comprou"), (MANUAL, "manual")):
        q.execute("INSERT INTO public.whatsapp_fluxos(id, cliente_id, user_id, nome, ativo, gatilho) VALUES (%s,%s,%s,%s,true,%s)", (fid, CLI, U, gatilho, gatilho))

    def execucao(fid, resp, estado="aguardando_resposta"):
        q.execute("INSERT INTO public.whatsapp_fluxo_execucoes(fluxo_id, cliente_id, user_id, resposta_id, estado, criado_em) VALUES (%s,%s,%s,%s,%s, now() - interval '1 hour')", (fid, CLI, U, resp, estado))

    execucao(FLUXO, ANA)
    execucao(FLUXO, BIA)
    execucao(POS, ANA, "aguardando_tempo")

    def msg(id_, fone, texto, de_mim=False):
        q.execute("INSERT INTO public.whatsapp_mensagens (id, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em, recebida_em, conta) VALUES (%s,%s,%s,false,%s,'texto',%s, now() - interval '1 minute', now() - interval '1 minute','principal')",
                  (id_, U, f"{fone}@c.us", de_mim, texto))

    def estado(fid, resp):
        return um("SELECT estado FROM public.whatsapp_fluxo_execucoes WHERE fluxo_id = %s AND resposta_id = %s", fid, resp)

    msg("tbd-1", "5511977772002", "oi, quanto custa?")
    msg("tbd-2", "5511977772002", FRASE, de_mim=True)
    fw.parar_para_quem_chamou(c, q, lambda *a: None)
    confere("outra mensagem (ou a frase enviada por mim) não cancela", estado(FLUXO, BIA) == "aguardando_resposta")

    msg("tbd-3", "551177771001", "oi! vi a oferta do produtoteste e fiquei com uma duvida sobre o pagamento".replace("duvida", "dúvida"))   # sem o 9º dígito
    fw.parar_para_quem_chamou(c, q, lambda *a: None)
    confere("quem chamou pelo botão: a automação para", estado(FLUXO, ANA) == "parado")
    confere("só para esse contato", estado(FLUXO, BIA) == "aguardando_resposta")
    confere("o fluxo de quem comprou segue", estado(POS, ANA) == "aguardando_tempo")
    confere("fica marcado com a tag", um("SELECT count(*) FROM public.quiz_lead_tags WHERE resposta_id = %s AND tag = %s", ANA, fw.TAG_CHAMOU) == 1)

    q.execute("INSERT INTO public.whatsapp_fluxo_execucoes(fluxo_id, cliente_id, user_id, resposta_id, estado, criado_em) VALUES (%s,%s,%s,%s,'aguardando_resposta', now())", (MANUAL, CLI, U, ANA))
    fw.parar_para_quem_chamou(c, q, lambda *a: None)
    confere("fluxo que eu iniciar à mão depois segue", estado(MANUAL, ANA) == "aguardando_resposta")

    q.execute("UPDATE public.whatsapp_fluxo_execucoes SET estado = 'aguardando_resposta', origem = 'gatilho', criado_em = now() WHERE fluxo_id = %s AND resposta_id = %s", (FLUXO, ANA))
    fw.parar_para_quem_chamou(c, q, lambda *a: None)
    confere("fluxo automático que começou depois da mensagem também para (caso do Robson)", estado(FLUXO, ANA) == "parado")

    lead(ANA2, "ana2", "+55 11 97777-1001")   # a mesma pessoa refaz o quiz
    q.execute("UPDATE public.whatsapp_fluxos SET ativado_em = now() - interval '1 day' WHERE id = %s", (FLUXO,))
    q.execute("UPDATE public.whatsapp_fluxos SET ativo = false WHERE cliente_id <> %s", (CLI,))
    q.execute("UPDATE public.whatsapp_fluxo_execucoes SET estado = 'parado' WHERE resposta_id = %s", (ANA,))
    fw.disparar_gatilhos(c, q, lambda *a: None)
    confere("refez o quiz com o mesmo telefone: não entra de novo na automação", estado(FLUXO, ANA2) is None)
finally:
    real.rollback()
    real.close()

print("\nTUDO OK" if not falhas else f"\n{len(falhas)} falha(s)")
sys.exit(1 if falhas else 0)
