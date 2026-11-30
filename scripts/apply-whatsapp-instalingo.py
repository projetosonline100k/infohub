"""Troca o WhatsApp do Instalingo para a conta 'instalingo' (29/11/2026, número novo).

1. COPIA para a conta nova as conversas particulares de leads, compradores e fluxos do Instalingo
   (desde 23/11, lançamento do quiz). Junta as duas conexões antigas sem repetir. Nada é apagado nem alterado nelas.
2. Aponta o projeto para a conta nova (clientes.whatsapp_conta). Para desfazer: voltar a NULL.

Uso: python3 scripts/apply-whatsapp-instalingo.py            (simula e desfaz)
     python3 scripts/apply-whatsapp-instalingo.py --aplicar
Pode rodar de novo: o que já foi copiado não duplica.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402

CLIENTE = "09d84886-647f-4daf-932f-b9e3878d1907"
CONTA = "instalingo"
COLUNAS = ("user_id, chat_id, chat_nome, eh_grupo, autor_id, autor_nome, de_mim, tipo, texto, midia_tipo, midia_duracao_s, "
           "transcricao, transcricao_status, responde_a, enviada_em, recebida_em, midia_arquivo")

c = connect()
q = c.cursor()
q.execute("BEGIN")
q.execute("SET LOCAL statement_timeout = '60s'")
q.execute(f"""CREATE TEMP TABLE fones ON COMMIT DROP AS
  SELECT DISTINCT f FROM (
    SELECT public.fone_chave(whatsapp) f FROM public.quiz_respostas WHERE cliente_id = '{CLIENTE}'
    UNION SELECT public.fone_chave(v.comprador_telefone) FROM public.vendas_plataforma_eventos v
            JOIN public.produtos_cliente p ON p.id = v.produto_id WHERE p.cliente_id = '{CLIENTE}'
    UNION SELECT public.fone_chave(split_part(chat_id, '@', 1)) FROM public.whatsapp_fluxo_execucoes
            WHERE cliente_id = '{CLIENTE}' AND chat_id LIKE '%@c.us') x
  WHERE coalesce(f, '') <> ''""")

SEL = COLUNAS.replace("transcricao_status,", "CASE WHEN transcricao_status IN ('pendente','transcrevendo') THEN NULL ELSE transcricao_status END AS transcricao_status,")
# uma instrução só: para cada mensagem (conversa, lado, tipo, texto, segundo) entra uma cópia, preferindo a da conexão principal
q.execute(f"""INSERT INTO public.whatsapp_mensagens (id, conta, {COLUNAS})
  SELECT DISTINCT ON (u.novo_id) u.novo_id, %s, {COLUNAS} FROM (
    SELECT DISTINCT ON (m.chat_id, m.de_mim, m.tipo, coalesce(m.texto, ''), date_trunc('second', m.enviada_em))
           %s || regexp_replace(m.id, '^pessoal:', '') AS novo_id, {SEL}
      FROM public.whatsapp_mensagens m
     WHERE m.conta IN ('principal', 'pessoal') AND NOT m.eh_grupo AND m.chat_id LIKE %s AND m.enviada_em >= '2026-11-23T00:00:00-03:00'
       AND public.fone_chave(split_part(m.chat_id, '@', 1)) IN (SELECT f FROM fones)
     ORDER BY m.chat_id, m.de_mim, m.tipo, coalesce(m.texto, ''), date_trunc('second', m.enviada_em), (m.conta <> 'principal'), m.id) u
   WHERE NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens n WHERE n.conta = %s AND n.chat_id = u.chat_id AND n.de_mim = u.de_mim AND n.tipo = u.tipo
           AND coalesce(n.texto, '') = coalesce(u.texto, '') AND date_trunc('second', n.enviada_em) = date_trunc('second', u.enviada_em))
   ORDER BY u.novo_id
  ON CONFLICT (id) DO NOTHING""", (CONTA, CONTA + ":", "%@c.us", CONTA))
copiadas = q.rowcount

q.execute("UPDATE public.clientes SET whatsapp_conta = %s WHERE id = %s", (CONTA, CLIENTE))
projeto = q.rowcount

q.execute("""SELECT count(*), count(DISTINCT chat_id), count(*) FILTER (WHERE eh_grupo), count(midia_arquivo)
               FROM public.whatsapp_mensagens WHERE conta = %s""", (CONTA,))
total, chats, grupos, com_midia = q.fetchone()
q.execute("""SELECT count(*) FROM (SELECT 1 FROM public.whatsapp_mensagens WHERE conta = %s
              GROUP BY chat_id, de_mim, tipo, texto, date_trunc('second', enviada_em) HAVING count(*) > 1) d""", (CONTA,))
repetidas = q.fetchone()[0]
q.execute("SELECT midia_arquivo FROM public.whatsapp_mensagens WHERE conta = %s AND midia_arquivo IS NOT NULL", (CONTA,))
arquivos = sorted({r[0] for r in q.fetchall()})

print(f"copiadas={copiadas} total_na_conta={total} conversas={chats} de_grupo={grupos} repetidas={repetidas} "
      f"com_midia={com_midia} projeto_alterado={projeto}")
if "--lista-midia" in sys.argv:
    Path(sys.argv[sys.argv.index("--lista-midia") + 1]).write_text("".join(a + "\n" for a in arquivos))
assert grupos == 0 and projeto == 1
if "--aplicar" in sys.argv:
    c.commit()
    print("APLICADO")
else:
    c.rollback()
    print("simulação: nada foi gravado")
c.close()
