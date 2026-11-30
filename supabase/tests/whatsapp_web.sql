-- Regressão: só o dono do número enfileira, só em conversa dele; o mesmo pedido não duplica; cancelar não mexe no que já saiu;
-- foto só é pedida para conversa própria.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000901','wweb@example.com',now()), ('10000000-0000-0000-0000-000000000902','wweb2@example.com',now());
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
VALUES ('wweb:false_1@c.us_A', 'wwebteste', '10000000-0000-0000-0000-000000000901', '1@c.us', false, false, 'texto', 'oi', now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000902',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.whatsapp_web_enviar('10000000-0000-0000-0000-0000000009a1', 'wwebteste', '1@c.us', 'intruso');
    RAISE EXCEPTION 'outra pessoa enfileirou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
  IF EXISTS (SELECT 1 FROM public.whatsapp_web_fotos('wwebteste', ARRAY['1@c.us'])) THEN RAISE EXCEPTION 'outra pessoa pediu foto'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000901',true);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto) VALUES (gen_random_uuid(), auth.uid(), 'wwebteste', '1@c.us', 'direto');
    RAISE EXCEPTION 'gravou direto na fila';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwebteste', '999@c.us', 'número novo');
    RAISE EXCEPTION 'mandou para quem nunca conversou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwebteste', '1@c.us', E'  \n ');
    RAISE EXCEPTION 'aceitou vazia';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'A mensagem precisa%' THEN RAISE; END IF; END;
  PERFORM public.whatsapp_web_enviar('10000000-0000-0000-0000-0000000009a2', 'wwebteste', '1@c.us', ' olá ', 'wweb:false_1@c.us_A');
  PERFORM public.whatsapp_web_enviar('10000000-0000-0000-0000-0000000009a2', 'wwebteste', '1@c.us', ' olá ');
  IF (SELECT count(*) FROM public.whatsapp_saida WHERE conta = 'wwebteste' AND texto = 'olá') <> 1 THEN RAISE EXCEPTION 'duplicou ou não aparou'; END IF;
  IF public.whatsapp_web_cancelar('10000000-0000-0000-0000-0000000009a2') <> 'falhou' THEN RAISE EXCEPTION 'não cancelou pendente'; END IF;
  FOR i IN 1..19 LOOP PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwebteste', '1@c.us', 'n' || i); END LOOP;
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwebteste', '1@c.us', 'a 21ª');
    RAISE EXCEPTION 'passou do limite por minuto';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Muitas mensagens%' THEN RAISE; END IF; END;
  IF (SELECT count(*) FROM public.whatsapp_web_fotos('wwebteste', ARRAY['1@c.us', '999@c.us', '1@c.us'])) <> 1 THEN RAISE EXCEPTION 'fotos: devia pedir só a da conversa própria'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000902',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida WHERE conta = 'wwebteste') THEN RAISE EXCEPTION 'outra pessoa lê a fila'; END IF;
END $$;
ROLLBACK;
