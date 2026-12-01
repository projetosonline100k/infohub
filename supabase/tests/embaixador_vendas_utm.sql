-- Regressão da aba Vendas do embaixador: venda dele com origem e pagamento; investimento só no quiz dele.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000b01','dono-ef@example.com',now()), ('10000000-0000-0000-0000-000000000b02','emb-ef@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000b01',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES ('10000000-0000-0000-0000-000000000b10', 'EF', 30, 'x', '10000000-0000-0000-0000-000000000b01');
INSERT INTO public.quizzes(id, cliente_id, titulo, slug, status, estrutura) VALUES ('10000000-0000-0000-0000-000000000b11', '10000000-0000-0000-0000-000000000b10', 'EF', 'ef-quiz', 'publicado', '{"perguntas":[{"id":"q1","texto":"v1","opcoes":[{"texto":"a"},{"texto":"b"}]}],"perfis":[]}');
INSERT INTO public.embaixadores(id, cliente_id, nome, email, codigo, comissao_pct, auth_user_id) VALUES ('10000000-0000-0000-0000-000000000b20', '10000000-0000-0000-0000-000000000b10', 'Parceiro', 'emb-ef@example.com', 'parceiroef', 50, '10000000-0000-0000-0000-000000000b02');
SELECT public.embaixador_permissoes('10000000-0000-0000-0000-000000000b20', true, true, false);
SELECT public.embaixador_quiz_criar('10000000-0000-0000-0000-000000000b20', '10000000-0000-0000-0000-000000000b11');
-- no quiz dele: uma pessoa que avança, um robô que só abre, e alguém com "+" que respondeu (esse conta); no quiz do dono: uma pessoa
INSERT INTO public.quiz_eventos(quiz_id, cliente_id, sessao, tipo, passo, utm)
SELECT q.id, q.cliente_id, v.s::uuid, v.tipo, v.passo, v.utm::jsonb FROM public.quizzes q, (VALUES
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000001','visita',-1,'{"utm_campaign":"Brasil + EUA"}'),
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000001','passo',2,'{"utm_campaign":"Brasil + EUA"}'),
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000002','visita',-1,'{"utm_campaign":"Vendas+-+Teste"}'),
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000002','passo',1,'{"utm_campaign":"Vendas+-+Teste"}'),
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000003','visita',-1,'{"utm_term":"a+b"}'),
 ('ef-quiz-parceiroef','20000000-0000-0000-0000-000000000003','passo',3,'{"utm_term":"a+b"}'),
 ('ef-quiz','20000000-0000-0000-0000-000000000004','visita',-1,NULL)) v(slug,s,tipo,passo,utm) WHERE q.slug = v.slug;
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, nome, whatsapp, email, sessao)
SELECT id, cliente_id, 'Meu lead', '(11) 90000-1111', 'meu@ex.com', '20000000-0000-0000-0000-000000000001' FROM public.quizzes WHERE slug = 'ef-quiz-parceiroef';
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, nome, whatsapp, email) VALUES ('10000000-0000-0000-0000-000000000b11', '10000000-0000-0000-0000-000000000b10', 'Lead do dono', '(11) 90000-2222', 'dono@ex.com');
INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, status) VALUES ('10000000-0000-0000-0000-000000000b30', '10000000-0000-0000-0000-000000000b10', 'P', 'Ativo');
INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, utm_source, utm_content, metodo_pagamento, comprador_email) VALUES
 ('10000000-0000-0000-0000-000000000b30', 'kiwify', 'EF-1', 'venda', 97, current_date, 'meta', 'aff_parceiroef', 'pix', 'a@ex.com'),
 ('10000000-0000-0000-0000-000000000b30', 'kiwify', 'EF-2', 'venda', 50, current_date, 'meta', NULL, 'pix', 'estranho@ex.com');
INSERT INTO public.quiz_investimentos(quiz_id, cliente_id, chave, valor) VALUES ('10000000-0000-0000-0000-000000000b11', '10000000-0000-0000-0000-000000000b10', 'do-dono', 999);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000b02',true);
DO $$ DECLARE v jsonb; BEGIN
  v := public.embaixador_funil()->'vendas';
  IF jsonb_array_length(v) <> 1 OR v->0->>'utm_source' <> 'meta' OR v->0->>'metodo_pagamento' <> 'pix' THEN RAISE EXCEPTION 'vendas erradas: %', v; END IF;
  PERFORM public.embaixador_investimento_salvar('meta|x', 10);
  PERFORM public.embaixador_investimento_salvar('meta|x', 25);
  IF (SELECT count(*) FROM public.embaixador_investimentos()) <> 1 OR (SELECT valor FROM public.embaixador_investimentos()) <> 25 THEN RAISE EXCEPTION 'investimento errado'; END IF;
  BEGIN PERFORM public.embaixador_investimento_salvar('y', -1); RAISE EXCEPTION 'aceitou negativo'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Valor inválido%' THEN RAISE; END IF; END;
  IF EXISTS (SELECT 1 FROM public.quiz_investimentos WHERE cliente_id = '10000000-0000-0000-0000-000000000b10') THEN RAISE EXCEPTION 'lê tabela direto'; END IF;
END $$;
ROLLBACK;
