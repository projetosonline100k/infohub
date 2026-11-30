-- Regressão do funil do embaixador: só os dados do quiz dele, robô fora da contagem, nada sem o poder ligado.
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
DO $$ BEGIN
  IF (SELECT array_agg(sessao::text) FROM public.quiz_sessoes_de_robo('10000000-0000-0000-0000-000000000b10')) IS DISTINCT FROM ARRAY['20000000-0000-0000-0000-000000000002'] THEN RAISE EXCEPTION 'regra de robô errada'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000b02',true);
DO $$ DECLARE j jsonb; BEGIN
  j := public.embaixador_funil();
  IF jsonb_array_length(j->'leads') <> 1 OR j->'leads'->0->>'nome' <> 'Meu lead' OR j->'leads'->0->>'email' <> 'meu@ex.com' THEN RAISE EXCEPTION 'leads errados: %', j->'leads'; END IF;
  IF (SELECT count(DISTINCT e->>'sessao') FROM jsonb_array_elements(j->'eventos') e) <> 3 THEN RAISE EXCEPTION 'eventos de outro quiz ou faltando'; END IF;
  IF jsonb_typeof(j->'estrutura') <> 'object' THEN RAISE EXCEPTION 'sem estrutura'; END IF;
  IF jsonb_typeof(public.embaixador_funil(now() - interval '1 hour')->'estrutura') IS DISTINCT FROM 'null' THEN RAISE EXCEPTION 'ao vivo repete a estrutura'; END IF;
  IF (public.embaixador_painel(30)->>'visitas')::int <> 2 THEN RAISE EXCEPTION 'painel conta robô: %', public.embaixador_painel(30)->>'visitas'; END IF;
  IF (SELECT max((f->>'pessoas')::int) FROM jsonb_array_elements(public.embaixador_quiz()->'funil') f WHERE f->>'tipo' = 'visita') <> 2 THEN RAISE EXCEPTION 'meu quiz conta robô'; END IF;
  BEGIN PERFORM public.quiz_sessoes_de_robo('10000000-0000-0000-0000-000000000b10'); RAISE EXCEPTION 'função interna aberta'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF EXISTS (SELECT 1 FROM public.quiz_eventos WHERE cliente_id = '10000000-0000-0000-0000-000000000b10') THEN RAISE EXCEPTION 'lê tabela direto'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000b01',true);
DO $$ BEGIN
  IF (SELECT visitas FROM public.embaixadores_resumo('10000000-0000-0000-0000-000000000b10', 30)) <> 2 THEN RAISE EXCEPTION 'resumo do dono conta robô'; END IF;
  BEGIN PERFORM public.embaixador_funil(); RAISE EXCEPTION 'quem não é embaixador leu'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT public.embaixador_permissoes('10000000-0000-0000-0000-000000000b20', true, false, false);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000b02',true);
DO $$ BEGIN
  BEGIN PERFORM public.embaixador_funil(); RAISE EXCEPTION 'leu sem o poder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
