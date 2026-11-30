-- Regressão: só o dono edita, só texto próprio e dentro de 15 minutos.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000931','wwe@example.com',now()), ('10000000-0000-0000-0000-000000000932','wwe2@example.com',now());
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em) VALUES
 ('wwe:true_1@c.us_NOVA', 'wweteste', '10000000-0000-0000-0000-000000000931', '1@c.us', false, true, 'texto', 'errada', now()),
 ('wwe:true_1@c.us_VELHA', 'wweteste', '10000000-0000-0000-0000-000000000931', '1@c.us', false, true, 'texto', 'antiga', now() - interval '20 minutes'),
 ('wwe:false_1@c.us_DELE', 'wweteste', '10000000-0000-0000-0000-000000000931', '1@c.us', false, false, 'texto', 'dele', now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000932',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.whatsapp_web_editar(gen_random_uuid(), 'wweteste', '1@c.us', 'wwe:true_1@c.us_NOVA', 'intruso');
    RAISE EXCEPTION 'outra pessoa editou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só dá para editar%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000931',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.whatsapp_web_editar(gen_random_uuid(), 'wweteste', '1@c.us', 'wwe:false_1@c.us_DELE', 'x');
    RAISE EXCEPTION 'editou a mensagem da outra pessoa';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só dá para editar%' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.whatsapp_web_editar(gen_random_uuid(), 'wweteste', '1@c.us', 'wwe:true_1@c.us_VELHA', 'x');
    RAISE EXCEPTION 'editou depois do prazo';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'A mensagem passou%' THEN RAISE; END IF; END;
  PERFORM public.whatsapp_web_editar('10000000-0000-0000-0000-0000000009b1', 'wweteste', '1@c.us', 'wwe:true_1@c.us_NOVA', 'certa');
  IF (SELECT editar_id FROM public.whatsapp_saida WHERE id = '10000000-0000-0000-0000-0000000009b1') <> 'wwe:true_1@c.us_NOVA' THEN RAISE EXCEPTION 'não entrou na fila'; END IF;
  IF (SELECT texto FROM public.whatsapp_mensagens WHERE id = 'wwe:true_1@c.us_NOVA') <> 'errada' THEN RAISE EXCEPTION 'mudou o texto antes de o WhatsApp aceitar'; END IF;
END $$;
ROLLBACK;
