-- Regressão do embaixador parceiro: poderes só pelo dono; contato "roubado" por cadastro falso não abre conversa; o quiz
-- dele não aceita link novo nem mudança de pagamento; envio só para os próprios contatos.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000a01','dono-ep@example.com',now()), ('10000000-0000-0000-0000-000000000a02','emb-ep@example.com',now()),
 ('10000000-0000-0000-0000-000000000a03','fora-ep@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a01',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id, whatsapp_conta) VALUES ('10000000-0000-0000-0000-000000000a10', 'EP', 30, 'x', '10000000-0000-0000-0000-000000000a01', 'epteste');
INSERT INTO public.quizzes(id, cliente_id, titulo, slug, status, estrutura, estrutura_publicada) VALUES ('10000000-0000-0000-0000-000000000a11', '10000000-0000-0000-0000-000000000a10', 'EP', 'ep-quiz', 'publicado',
 '{"perguntas":[{"id":"q1","texto":"v1","opcoes":[{"texto":"a"},{"texto":"b"}]}],"perfis":[],"visual":{"base":"#000"},"telas":[{"id":"t1","depois_de":"q1","tipo":"respiro","imagem":"/quiz/mariah.png"}],"oferta":{"titulo":"Oferta","cta_url":"https://pay.kiwify.com.br/abc","whatsapp":{"numero":"5511900000000"},"saida":{"cupom":"X10","titulo":"Fica"}}}',
 '{"perguntas":[{"id":"q1","texto":"v1","opcoes":[{"texto":"a"},{"texto":"b"}]}],"perfis":[]}');
UPDATE public.quizzes SET estrutura_publicada = estrutura WHERE id = '10000000-0000-0000-0000-000000000a11';
INSERT INTO public.embaixadores(id, cliente_id, nome, email, codigo, comissao_pct, auth_user_id, pode_whatsapp) VALUES
 ('10000000-0000-0000-0000-000000000a20', '10000000-0000-0000-0000-000000000a10', 'Parceiro', 'emb-ep@example.com', 'parceiroep', 50, '10000000-0000-0000-0000-000000000a02', true);
-- cadastro antigo (do dono) e conversa antiga (sem cadastro)
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, nome, whatsapp, email, criada_em) VALUES
 ('10000000-0000-0000-0000-000000000a11', '10000000-0000-0000-0000-000000000a10', 'Já era do dono', '(11) 91111-0001', 'antigo@ex.com', now() - interval '3 days');
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, chat_nome, eh_grupo, de_mim, tipo, texto, enviada_em) VALUES
 ('epteste:A1', 'epteste', '10000000-0000-0000-0000-000000000a01', '5511911110002@c.us', 'Conversa antiga', false, false, 'texto', 'segredo antigo', now() - interval '2 days');

DO $$ BEGIN
  IF (SELECT pode_whatsapp FROM public.embaixadores WHERE codigo = 'parceiroep') THEN RAISE EXCEPTION 'nasceu com poder'; END IF;
END $$;

SET LOCAL ROLE authenticated;
-- o próprio embaixador não se dá poder nem cria a cópia
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a02',true);
DO $$ BEGIN
  BEGIN PERFORM public.embaixador_permissoes('10000000-0000-0000-0000-000000000a20', true, true, true); RAISE EXCEPTION 'ligou o próprio poder';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.embaixador_wa_conversas(); RAISE EXCEPTION 'WhatsApp sem poder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM * FROM public.embaixador_leads_contatos(); RAISE EXCEPTION 'contatos sem poder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.embaixador_quiz(); RAISE EXCEPTION 'quiz sem poder'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.embaixador_contatos_base((SELECT e FROM public.embaixadores e LIMIT 1)); RAISE EXCEPTION 'função interna aberta'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a01',true);
SELECT public.embaixador_permissoes('10000000-0000-0000-0000-000000000a20', true, true, true);
DO $$ BEGIN
  IF public.embaixador_quiz_criar('10000000-0000-0000-0000-000000000a20', '10000000-0000-0000-0000-000000000a11') <> 'ep-quiz-parceiroep' THEN RAISE EXCEPTION 'slug da cópia'; END IF;
  IF public.embaixador_quiz_criar('10000000-0000-0000-0000-000000000a20', '10000000-0000-0000-0000-000000000a11') <> 'ep-quiz-parceiroep' THEN RAISE EXCEPTION 'criou duas cópias'; END IF;
END $$;
RESET ROLE;

-- leads no quiz dele: um novo (com utm do anúncio), um com o telefone de quem já era do dono e um com o da conversa antiga
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, nome, whatsapp, email, utm)
SELECT q.id, q.cliente_id, v.nome, v.fone, v.email, v.utm::jsonb FROM public.quizzes q,
 (VALUES ('Lead novo', '(11) 92222-0003', 'novo@ex.com', '{"utm_source":"meta","utm_content":"video7"}'),
         ('Falso 1', '11 91111-0001', 'x1@ex.com', NULL), ('Falso 2', '11 91111-0002', 'x2@ex.com', NULL)) v(nome, fone, email, utm)
 WHERE q.slug = 'ep-quiz-parceiroep';
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, chat_nome, eh_grupo, de_mim, tipo, texto, enviada_em) VALUES
 ('epteste:A2', 'epteste', '10000000-0000-0000-0000-000000000a01', '551122220003@c.us', 'Lead novo', false, false, 'texto', 'oi, quero saber', now() + interval '1 second');
DO $$ DECLARE u jsonb; BEGIN
  SELECT utm INTO u FROM public.quiz_respostas WHERE nome = 'Lead novo' AND email = 'novo@ex.com';
  IF u->>'utm_content' <> 'aff_parceiroep' OR u->>'utm_term' <> 'video7' OR u->>'utm_source' <> 'meta' THEN RAISE EXCEPTION 'marca errada: %', u; END IF;
  IF public.quiz_publico('ep-quiz-parceiroep')->>'marca' <> 'aff_parceiroep' OR public.quiz_publico('ep-quiz')->>'marca' IS NOT NULL THEN RAISE EXCEPTION 'marca pública errada'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a02',true);
DO $$
DECLARE n int; k text; msg jsonb;
BEGIN
  SELECT count(*), min(c.chave) INTO n, k FROM public.embaixador_wa_conversas() c;
  IF n <> 1 OR k <> '1122220003' THEN RAISE EXCEPTION 'conversas erradas: % %', n, k; END IF;
  BEGIN PERFORM public.embaixador_wa_mensagens('1111110001'); RAISE EXCEPTION 'abriu contato do dono'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.embaixador_wa_mensagens('1111110002'); RAISE EXCEPTION 'abriu conversa antiga'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.embaixador_wa_enviar(gen_random_uuid(), '1111110002', 'oi'); RAISE EXCEPTION 'mandou para quem não é dele'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  msg := public.embaixador_wa_mensagens(k);
  IF jsonb_array_length(msg->'mensagens') <> 1 THEN RAISE EXCEPTION 'mensagens: %', msg; END IF;
  PERFORM public.embaixador_wa_enviar('10000000-0000-0000-0000-000000000a99', k, 'Olá!');
  PERFORM public.embaixador_wa_enviar('10000000-0000-0000-0000-000000000a99', k, 'Olá!');
  IF jsonb_array_length(public.embaixador_wa_mensagens(k)->'na_fila') <> 1 THEN RAISE EXCEPTION 'fila errada'; END IF;
END $$;
DO $$
DECLARE total int; chamaveis int; j jsonb; base jsonb; novo jsonb; visto timestamptz; ruim jsonb;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE pode_chamar) INTO total, chamaveis FROM public.embaixador_leads_contatos();
  IF total <> 3 OR chamaveis <> 1 THEN RAISE EXCEPTION 'contatos: % %', total, chamaveis; END IF;
  j := public.embaixador_quiz(); base := j->'estrutura'; visto := (j->>'atualizado_em')::timestamptz;
  FOREACH ruim IN ARRAY ARRAY[
    jsonb_set(base, '{oferta,cta_url}', '"https://pay.kiwify.com.br/meu"'),
    jsonb_set(base, '{oferta,whatsapp,numero}', '"5511999999999"'),
    jsonb_set(base, '{oferta,saida,cupom}', '"MEU90"'),
    jsonb_set(base, '{visual,base}', '"#fff"'),
    jsonb_set(base, '{telas,0,imagem}', '"https://mau.example/x.png"'),
    jsonb_set(base, '{telas,0,imagem}', to_jsonb(E'java\tscript:alert(1)'::text)),
    jsonb_set(base, '{telas,0,botao_url}', '" JavaScript:alert(1)"'),
    jsonb_set(base, '{perfis}', '[{"id":"p","nome":"P","cta_url":"javascript:alert(1)"}]'),
    jsonb_set(base, '{perfis}', '[{"id":"p","nome":"P","cta_url":"Oferta"}]'),
    jsonb_set(base, '{intro}', '{"titulo":"veja https://mau.example"}'),
    jsonb_set(base, '{telas,0,imagem}', '"https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/public/quiz-imagens/10000000-0000-0000-0000-000000000a02/../outro.png"'),
    jsonb_set(base, '{perguntas}', '[]')] LOOP
    BEGIN PERFORM public.embaixador_quiz_salvar(ruim, visto); RAISE EXCEPTION 'aceitou mudança proibida: %', ruim;
    EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'aceitou%' THEN RAISE; END IF; END;
  END LOOP;
  -- mudança de conteúdo: texto, ordem, pergunta nova, preço, imagem dele
  novo := jsonb_set(base, '{perguntas}', '[{"id":"q2","texto":"Nova: qual o seu nível? R$ 10","opcoes":[{"texto":"x"},{"texto":"y"}]}]'::jsonb || (base->'perguntas'));
  novo := jsonb_set(novo, '{oferta,titulo}', '"Outra chamada"');
  novo := jsonb_set(novo, '{telas,0,imagem}', '"https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/public/quiz-imagens/10000000-0000-0000-0000-000000000a02/foto.png"');
  PERFORM public.embaixador_quiz_salvar(novo, visto);
  IF NOT (public.embaixador_quiz()->>'a_publicar')::boolean THEN RAISE EXCEPTION 'não marcou rascunho'; END IF;
  PERFORM public.embaixador_quiz_publicar();
  IF (public.embaixador_quiz()->>'a_publicar')::boolean THEN RAISE EXCEPTION 'não publicou'; END IF;
END $$;
-- sem acesso direto às tabelas
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.quizzes WHERE cliente_id = '10000000-0000-0000-0000-000000000a10') OR EXISTS (SELECT 1 FROM public.quiz_respostas WHERE cliente_id = '10000000-0000-0000-0000-000000000a10')
     OR EXISTS (SELECT 1 FROM public.whatsapp_mensagens WHERE conta = 'epteste') OR EXISTS (SELECT 1 FROM public.whatsapp_saida WHERE conta = 'epteste') THEN
    RAISE EXCEPTION 'embaixador lê tabela direto';
  END IF;
END $$;
-- o dono vê a camada e o quiz original continua igual
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a01',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.whatsapp_contatos_de_embaixador('epteste') WHERE embaixador = 'Parceiro') <> 1 THEN RAISE EXCEPTION 'camada errada'; END IF;
  IF (SELECT estrutura->'oferta'->>'titulo' FROM public.quizzes WHERE slug = 'ep-quiz') <> 'Oferta' THEN RAISE EXCEPTION 'original mudou'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000a03',true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.whatsapp_contatos_de_embaixador('epteste')) THEN RAISE EXCEPTION 'outra pessoa vê a camada'; END IF;
  BEGIN PERFORM public.embaixador_quiz_criar('10000000-0000-0000-0000-000000000a20', '10000000-0000-0000-0000-000000000a11'); RAISE EXCEPTION 'outra pessoa criou';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
