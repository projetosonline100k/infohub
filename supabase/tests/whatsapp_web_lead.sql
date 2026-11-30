-- Regressão: o dono abre e começa conversa com lead do projeto dele; número que não é lead, DDD diferente, projeto sem número
-- próprio e outra pessoa são recusados.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000921','wwl@example.com',now()), ('10000000-0000-0000-0000-000000000922','wwl2@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000921',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id, whatsapp_conta) VALUES ('10000000-0000-0000-0000-000000000923', 'WWL', 30, 'x', '10000000-0000-0000-0000-000000000921', 'wwlteste');
INSERT INTO public.quizzes(id, cliente_id, titulo, slug, status, estrutura) VALUES ('10000000-0000-0000-0000-000000000924', '10000000-0000-0000-0000-000000000923', 'A', 'wwl-quiz', 'publicado', '{"perguntas":[{"id":"q1","texto":"v1","opcoes":[]}],"perfis":[]}');
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, nome, whatsapp) VALUES
 ('10000000-0000-0000-0000-000000000924', '10000000-0000-0000-0000-000000000923', 'Lead novo', '(11) 91111-2222'),
 ('10000000-0000-0000-0000-000000000924', '10000000-0000-0000-0000-000000000923', 'Lead com conversa', '(31) 93333-4444');
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, chat_nome, eh_grupo, de_mim, tipo, texto, enviada_em)
VALUES ('wwlteste:false_553133334444@c.us_A', 'wwlteste', '10000000-0000-0000-0000-000000000921', '553133334444@c.us', 'Já falou', false, false, 'texto', 'oi', now());
DO $$
BEGIN
  IF public.fone_br('+55 (11) 91111-2222') <> '1111112222' OR public.fone_br('551111112222') <> '1111112222' OR public.fone_br('123') IS NOT NULL THEN RAISE EXCEPTION 'fone_br errado'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM public.whatsapp_web_abrir('10000000-0000-0000-0000-000000000923', '(31) 93333-4444');
  IF r.chat_id IS DISTINCT FROM '553133334444@c.us' OR r.nova THEN RAISE EXCEPTION 'não achou a conversa sem o nono dígito: %', r; END IF;
  SELECT * INTO r FROM public.whatsapp_web_abrir('10000000-0000-0000-0000-000000000923', '11 91111-2222');
  IF r.chat_id IS DISTINCT FROM '5511911112222@c.us' OR NOT r.nova OR r.conta <> 'wwlteste' THEN RAISE EXCEPTION 'conversa nova errada: %', r; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_web_abrir('10000000-0000-0000-0000-000000000923', '(21) 91111-2222')) THEN RAISE EXCEPTION 'mesmo final com outro DDD passou'; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_web_abrir('10000000-0000-0000-0000-000000000923', '(11) 95555-6666')) THEN RAISE EXCEPTION 'quem não é lead passou'; END IF;
  PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwlteste', '5511911112222@c.us', 'olá, lead');
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwlteste', '5511955556666@c.us', 'estranho');
    RAISE EXCEPTION 'mandou para quem não é lead';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.whatsapp_web_contato_do_projeto('wwlteste', '11911112222');
    RAISE EXCEPTION 'função interna aberta';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000922',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.whatsapp_web_abrir('10000000-0000-0000-0000-000000000923', '11 91111-2222')) THEN RAISE EXCEPTION 'outra pessoa abriu'; END IF;
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwlteste', '5511911112222@c.us', 'intruso');
    RAISE EXCEPTION 'outra pessoa mandou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
