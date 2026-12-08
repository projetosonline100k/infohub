-- Regressão: só o dono do número pede a mídia; texto não tem mídia; o mesmo pedido não duplica; a pasta no Storage é só dele.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000911','wmid@example.com',now()), ('10000000-0000-0000-0000-000000000912','wmid2@example.com',now());
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em) VALUES
  ('wmid:false_1@c.us_F', 'wmidteste', '10000000-0000-0000-0000-000000000911', '1@c.us', false, false, 'imagem', NULL, now()),
  ('wmid:false_1@c.us_T', 'wmidteste', '10000000-0000-0000-0000-000000000911', '1@c.us', false, false, 'texto', 'oi', now());
INSERT INTO storage.objects (bucket_id, name) VALUES ('whatsapp-midia', '10000000-0000-0000-0000-000000000911/teste.jpg');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000912',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.whatsapp_web_midia('wmid:false_1@c.us_F');
    RAISE EXCEPTION 'outra pessoa pediu a mídia';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'whatsapp-midia' AND name LIKE '%000000000911/%') THEN RAISE EXCEPTION 'outra pessoa viu o arquivo'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000911',true);
DO $$
BEGIN
  BEGIN
    PERFORM public.whatsapp_web_midia('wmid:false_1@c.us_T');
    RAISE EXCEPTION 'texto virou mídia';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
  IF public.whatsapp_web_midia('wmid:false_1@c.us_F')->>'estado' <> 'pendente' THEN RAISE EXCEPTION 'não ficou pendente'; END IF;
  PERFORM public.whatsapp_web_midia('wmid:false_1@c.us_F');
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'whatsapp-midia' AND name LIKE '%000000000911/%') THEN RAISE EXCEPTION 'o dono não viu o arquivo'; END IF;
  BEGIN
    PERFORM 1 FROM public.whatsapp_midia_web;
    RAISE EXCEPTION 'leu a fila direto';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.whatsapp_midia_web WHERE conta = 'wmidteste') <> 1 THEN RAISE EXCEPTION 'duplicou o pedido'; END IF;
END $$;
ROLLBACK;
