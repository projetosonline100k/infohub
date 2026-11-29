#!/usr/bin/env python3
"""Teste da entrega de acesso (scripts/entrega_acesso.py) no banco real dentro de uma transação desfeita no fim.
Nada é enviado: o sistema do produto e o WhatsApp são de mentira."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402
import entrega_acesso as ea  # noqa: E402
import fluxo_whatsapp as fw  # noqa: E402

U, CLI, PRO, QUIZ, LEAD, FLUXO = [f"10000000-0000-0000-0000-0000000002{n}" for n in (91, 92, 93, 94, 95, 96)]
EMAIL = "comprador-teste-entrega@example.com"


class SemCommit:
    def __init__(self, c):
        self.c = c

    def cursor(self):
        return self.c.cursor()

    def commit(self):
        pass

    def rollback(self):
        pass   # se fosse erro de banco, a consulta seguinte falharia (a transação ficaria abortada)


real = connect()
c = SemCommit(real)
q = real.cursor()
falhas = []


def confere(nome, ok):
    print(("OK    " if ok else "FALHA ") + nome)
    if not ok:
        falhas.append(nome)


def um(sql, *params):
    q.execute(sql, params)
    r = q.fetchone()
    return r[0] if r else None


try:
    # entregas e configurações de verdade ficam fora desta transação
    q.execute("UPDATE public.entrega_acesso_config SET ativo = false")
    q.execute("UPDATE public.entregas_acesso SET proxima_em = now() + interval '1 day' WHERE estado = 'pendente'")
    q.execute("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (%s,'entrega-robo-test@example.com',now())", (U,))
    q.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (U,))
    q.execute("INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES (%s,'Entrega',30,'x',%s)", (CLI, U))
    q.execute("INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, user_id) VALUES (%s,%s,'App',%s)", (PRO, CLI, U))
    q.execute("INSERT INTO public.quizzes(id, cliente_id, user_id, titulo, slug, estrutura) VALUES (%s,%s,%s,'Q','entrega-teste-quiz','{}'::jsonb)", (QUIZ, CLI, U))
    # o lead usou OUTRO e-mail no quiz: a compra o encontra pelo telefone
    q.execute("INSERT INTO public.quiz_respostas(id, quiz_id, cliente_id, nome, whatsapp, email, respostas) VALUES (%s,%s,%s,'Ana Souza','(11) 98888-7766','outro@example.com','[]'::jsonb)", (LEAD, QUIZ, CLI))
    q.execute("INSERT INTO public.whatsapp_fluxos(id, cliente_id, user_id, nome, ativo, gatilho) VALUES (%s,%s,%s,'Recuperação',true,'lead_sem_compra')", (FLUXO, CLI, U))
    q.execute("INSERT INTO public.whatsapp_fluxo_execucoes(fluxo_id, cliente_id, user_id, resposta_id, estado) VALUES (%s,%s,%s,%s,'aguardando_resposta')", (FLUXO, CLI, U, LEAD))
    q.execute("""INSERT INTO public.entrega_acesso_config(produto_id, ativo, url, chave, mensagem_nova, mensagem_entrar)
                 VALUES (%s, true, 'https://exemplo.invalid/hub-acesso', 'k', %s, %s)""", (PRO, ea.MENSAGEM_NOVA, ea.MENSAGEM_ENTRAR))

    def venda(tx, tipo="venda", email=EMAIL, fone="+55 11 8888-7766"):
        q.execute("""INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_nome, comprador_email, comprador_telefone)
                     VALUES (%s,'kiwify',%s,%s,97,current_date,'ana souza',%s,%s)""", (PRO, tx, tipo, email, fone))

    chamadas, enviadas, respostas = [], [], []

    def chamar(url, chave, corpo):
        chamadas.append(corpo)
        return respostas.pop(0)

    def rodar(enviar=None):
        ea.passada(log=lambda *a: None, c=c, chamar=chamar, resolver=lambda conta, t: "5511888877 66@c.us",
                   enviar=enviar or (lambda conta, chat, texto, comp, log: enviadas.append(texto) or [texto]))

    def estado(tx):
        return um("SELECT estado FROM public.entregas_acesso WHERE produto_id = %s AND transacao_id = %s", PRO, tx)

    venda("t-pix", "pendente")
    rodar()
    confere("Pix gerado não entrega", um("SELECT count(*) FROM public.entregas_acesso WHERE produto_id = %s", PRO) == 0)

    venda("t1")
    respostas.append((409, {}))
    rodar()
    confere("compra ainda não vista lá: fica na fila", estado("t1") == "pendente" and not enviadas)
    confere("a recuperação para na compra (achou pelo telefone)", um("SELECT estado FROM public.whatsapp_fluxo_execucoes WHERE fluxo_id = %s", FLUXO) == "parado")
    q.execute(f"SELECT {fw._COMPRA} FROM public.quiz_respostas r JOIN public.whatsapp_fluxos f ON f.id = %s WHERE r.id = %s", (FLUXO, LEAD))
    confere("os fluxos reconhecem a compra pelo telefone", q.fetchone()[0] is True)
    rodar()
    confere("respeita a espera entre tentativas", len(chamadas) == 1)

    q.execute("UPDATE public.entregas_acesso SET proxima_em = now() WHERE produto_id = %s", (PRO,))
    respostas.append((200, {"ok": True, "situacao": "criada", "link": "https://app.exemplo/ativar?c=abc_-123"}))
    rodar()
    confere("conta nova: envia o link de criar a senha", estado("t1") == "enviado" and len(enviadas) == 1 and "Crie sua senha" in enviadas[0] and "https://app.exemplo/ativar?c=abc_-123" in enviadas[0])
    confere("mensagem com nome e login", enviadas and enviadas[0].startswith("🎉 Ana, sua compra") and f"Seu login é: {EMAIL}" in enviadas[0] and "{" not in enviadas[0])
    confere("o link não fica na entrega", "ativar?c=" not in str(um("SELECT to_jsonb(e)::text FROM public.entregas_acesso e WHERE produto_id = %s", PRO)))

    venda("t1-renovacao")
    rodar()
    confere("segunda compra do mesmo e-mail não manda de novo", len(enviadas) == 1 and estado("t1-renovacao") is None)

    venda("t6", email="f@example.com")
    respostas.append((200, {"ok": True, "situacao": "entrar", "link": "https://app.exemplo/"}))
    rodar()
    confere("conta que já existia: manda para entrar, sem criar senha", estado("t6") == "enviado" and "Crie sua senha" not in enviadas[-1])
    enviadas.pop()

    venda("t2", email="b@example.com")
    respostas.append((200, {"ok": True, "situacao": "entrar", "link": "javascript:alert(1)"}))
    rodar()
    confere("link estranho não é enviado", estado("t2") == "pendente" and len(enviadas) == 1)

    venda("t2", "reembolso", email="b@example.com")
    rodar()
    confere("reembolso cancela a entrega", estado("t2") == "cancelado")

    def explode(*a):
        raise TimeoutError("https://app.exemplo/ativar?c=segredo")

    venda("t3", email="c@example.com")
    respostas.append((200, {"ok": True, "situacao": "entrar", "link": "https://app.exemplo/"}))
    rodar(enviar=explode)
    confere("dúvida no envio: não reenvia sozinho", estado("t3") == "falhou")
    confere("o erro não guarda o link", "segredo" not in um("SELECT erro FROM public.entregas_acesso WHERE produto_id = %s AND transacao_id = 't3'", PRO))

    venda("t4", email="d@example.com", fone=None)
    rodar()
    confere("sem telefone: falha visível", estado("t4") == "falhou")

    q.execute("UPDATE public.entrega_acesso_config SET ativo = false WHERE produto_id = %s", (PRO,))
    venda("t5", email="e@example.com")
    rodar()
    confere("desligada não entrega", estado("t5") is None)
    q.execute("UPDATE public.entrega_acesso_config SET ativo = true WHERE produto_id = %s", (PRO,))
    q.execute("UPDATE public.entrega_acesso_config SET ativada_em = now() + interval '1 second' WHERE produto_id = %s", (PRO,))   # dentro da transação o relógio não anda
    rodar()
    confere("compra de antes de ligar não entrega", estado("t5") is None)

    # link fixo: não chama o sistema do produto e espera um pouco depois da compra
    q.execute("UPDATE public.entrega_acesso_config SET link_fixo = 'https://app.exemplo/primeiro-acesso', espera_seg = 120, url = NULL, mensagem_nova = %s WHERE produto_id = %s", (ea.MENSAGEM_BOAS_VINDAS, PRO))
    q.execute("UPDATE public.entrega_acesso_config SET ativada_em = now() WHERE produto_id = %s", (PRO,))
    antes_chamadas, antes_enviadas = len(chamadas), len(enviadas)
    venda("t7", email="g@example.com")
    rodar()
    confere("link fixo: não manda antes dos 2 minutos", estado("t7") == "pendente" and len(enviadas) == antes_enviadas)
    confere("a hora do envio é 2 minutos depois da compra", um("SELECT extract(epoch FROM e.proxima_em - v.recebido_em)::int FROM public.entregas_acesso e JOIN public.vendas_plataforma_eventos v USING (produto_id, transacao_id) WHERE e.produto_id = %s AND e.transacao_id = 't7'", PRO) == 120)
    q.execute("UPDATE public.entregas_acesso SET proxima_em = now() WHERE produto_id = %s AND transacao_id = 't7'", (PRO,))
    rodar()
    confere("link fixo: envia as boas-vindas sem chamar o sistema do produto", estado("t7") == "enviado" and len(chamadas) == antes_chamadas and len(enviadas) == antes_enviadas + 1
            and "https://app.exemplo/primeiro-acesso" in enviadas[-1] and "Digite o e-mail da compra: g@example.com" in enviadas[-1] and "{" not in enviadas[-1])

    q.execute("UPDATE public.entrega_acesso_config SET ativo = false WHERE produto_id = %s", (PRO,))
    antes_enviadas = len(enviadas)
    q.execute("SELECT public.suporte_acesso_enviar(%s, ARRAY['e@example.com'])", (PRO,))
    rodar()
    confere("aba Suporte: envio manual sai mesmo com o automático desligado", len(enviadas) == antes_enviadas + 1
            and um("SELECT estado FROM public.entregas_acesso WHERE produto_id = %s AND email = 'e@example.com'", PRO) == "enviado")
finally:
    real.rollback()
    real.close()

print("\nTUDO OK" if not falhas else f"\n{len(falhas)} falha(s)")
sys.exit(1 if falhas else 0)
