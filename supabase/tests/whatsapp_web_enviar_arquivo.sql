-- Regressão: o arquivo avulso só sai da pasta da própria pessoa, com o endereço do Hub, e só pelo dono do número.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000951','wwa@example.com',now()), ('10000000-0000-0000-0000-000000000952','wwa2@example.com',now());
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
VALUES ('wwa:false_1@c.us_A', 'wwateste', '10000000-0000-0000-0000-000000000951', '1@c.us', false, false, 'texto', 'oi', now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000951',true);
DO $$
DECLARE caminho text := '10000000-0000-0000-0000-000000000951/avulso/10000000-0000-0000-0000-0000000009d1.jpg';
  base text := 'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/';
BEGIN
  PERFORM public.whatsapp_web_enviar_arquivo('10000000-0000-0000-0000-0000000009f1', 'wwateste', '1@c.us', caminho, 'foto.jpg', 'image/jpeg', 'olha', base || caminho || '?token=x');
  IF (SELECT (arquivo->>'tipo') || (arquivo->>'origem') || texto FROM public.whatsapp_saida WHERE id = '10000000-0000-0000-0000-0000000009f1') <> 'image/jpeglinkolha' THEN RAISE EXCEPTION 'não enfileirou'; END IF;
  BEGIN
    PERFORM public.whatsapp_web_enviar_arquivo(gen_random_uuid(), 'wwateste', '1@c.us', '10000000-0000-0000-0000-000000000952/avulso/10000000-0000-0000-0000-0000000009d2.jpg', 'a', 'image/jpeg', NULL,
      base || '10000000-0000-0000-0000-000000000952/avulso/10000000-0000-0000-0000-0000000009d2.jpg?token=x');
    RAISE EXCEPTION 'mandou arquivo de outra pessoa';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Arquivo fora da sua pasta' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.whatsapp_web_enviar_arquivo(gen_random_uuid(), 'wwateste', '1@c.us', caminho, 'a', 'image/jpeg', NULL, 'https://malvado.test/a.jpg');
    RAISE EXCEPTION 'aceitou endereço de fora';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só dá para mandar o arquivo guardado%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000952',true);
DO $$
BEGIN
  PERFORM public.whatsapp_web_enviar_arquivo(gen_random_uuid(), 'wwateste', '1@c.us', '10000000-0000-0000-0000-000000000952/avulso/10000000-0000-0000-0000-0000000009d3.jpg', 'a', 'image/jpeg', NULL,
    'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/10000000-0000-0000-0000-000000000952/avulso/10000000-0000-0000-0000-0000000009d3.jpg?token=x');
  RAISE EXCEPTION 'outra pessoa mandou';
EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF;
END $$;
ROLLBACK;
