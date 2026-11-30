-- Regressão: cada um só vê e usa as suas; o arquivo não aponta para fora da própria pasta; o envio só aceita o endereço do arquivo salvo.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000941','wwp@example.com',now()), ('10000000-0000-0000-0000-000000000942','wwp2@example.com',now());
INSERT INTO public.whatsapp_mensagens (id, conta, user_id, chat_id, eh_grupo, de_mim, tipo, texto, enviada_em)
VALUES ('wwp:false_1@c.us_A', 'wwpteste', '10000000-0000-0000-0000-000000000941', '1@c.us', false, false, 'texto', 'oi', now());
-- arquivo posto pelo administrador direto no servidor
INSERT INTO public.whatsapp_prontas (id, user_id, conta, titulo, arquivo_path, arquivo_nome, arquivo_tipo)
VALUES ('10000000-0000-0000-0000-0000000009c1', '10000000-0000-0000-0000-000000000941', 'wwpteste', 'do servidor', 'servidor:video.mp4', 'video.mp4', 'video/mp4');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000941',true);
DO $$
DECLARE caminho text := '10000000-0000-0000-0000-000000000941/10000000-0000-0000-0000-0000000009d1.pdf'; novo uuid;
BEGIN
  INSERT INTO public.whatsapp_prontas (conta, titulo, texto) VALUES ('wwpteste', 'saudação', 'Oi, {nome}!');
  BEGIN
    INSERT INTO public.whatsapp_prontas (conta, titulo) VALUES ('wwpteste', 'vazia');
    RAISE EXCEPTION 'aceitou pronta vazia';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.whatsapp_prontas (conta, titulo, arquivo_path) VALUES ('wwpteste', 'roubo', 'servidor:video.mp4');
    RAISE EXCEPTION 'criou arquivo do servidor pela tela';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Arquivo fora da sua pasta' THEN RAISE; END IF; END;
  BEGIN
    INSERT INTO public.whatsapp_prontas (conta, titulo, arquivo_path) VALUES ('wwpteste', 'alheio', '10000000-0000-0000-0000-000000000942/10000000-0000-0000-0000-0000000009d2.pdf');
    RAISE EXCEPTION 'apontou para a pasta de outra pessoa';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Arquivo fora da sua pasta' THEN RAISE; END IF; END;
  UPDATE public.whatsapp_prontas SET titulo = 'renomeado' WHERE id = '10000000-0000-0000-0000-0000000009c1';
  INSERT INTO public.whatsapp_prontas (conta, titulo, arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho) VALUES ('wwpteste', 'pdf', caminho, 'a.pdf', 'application/pdf', 10) RETURNING id INTO novo;
  PERFORM public.whatsapp_web_enviar_pronta('10000000-0000-0000-0000-0000000009e1', 'wwpteste', '1@c.us', '10000000-0000-0000-0000-0000000009c1', 'legenda');
  PERFORM public.whatsapp_web_enviar_pronta('10000000-0000-0000-0000-0000000009e2', 'wwpteste', '1@c.us', novo, NULL, 'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/' || caminho || '?token=x');
  IF (SELECT arquivo->>'ficheiro' FROM public.whatsapp_saida WHERE id = '10000000-0000-0000-0000-0000000009e1') <> 'video.mp4' THEN RAISE EXCEPTION 'não enfileirou o do servidor'; END IF;
  IF (SELECT arquivo->>'origem' || texto FROM public.whatsapp_saida WHERE id = '10000000-0000-0000-0000-0000000009e2') <> 'link' THEN RAISE EXCEPTION 'não enfileirou o do Hub'; END IF;
  BEGIN
    PERFORM public.whatsapp_web_enviar_pronta(gen_random_uuid(), 'wwpteste', '1@c.us', novo, NULL, 'https://malvado.test/a.pdf');
    RAISE EXCEPTION 'aceitou endereço de fora';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só dá para mandar o arquivo guardado%' THEN RAISE; END IF; END;
  BEGIN
    PERFORM public.whatsapp_web_enviar(gen_random_uuid(), 'wwpteste', '1@c.us', '');
    RAISE EXCEPTION 'texto vazio passou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'A mensagem precisa%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000942',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.whatsapp_prontas WHERE conta = 'wwpteste') THEN RAISE EXCEPTION 'outra pessoa vê as prontas'; END IF;
  BEGIN
    PERFORM public.whatsapp_web_enviar_pronta(gen_random_uuid(), 'wwpteste', '1@c.us', '10000000-0000-0000-0000-0000000009c1');
    RAISE EXCEPTION 'outra pessoa mandou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
