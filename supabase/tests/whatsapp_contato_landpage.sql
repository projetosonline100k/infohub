-- Regressão: o dono do número chama pelo número dele só quem deixou contato numa land page dele; telefone de fora não passa;
-- outro usuário (sem mensagens daquele número) não consegue usar o número, mesmo com um contato na página dele.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000291','zap-lp@example.com',now()),
 ('10000000-0000-0000-0000-000000000292','zap-lp-outro@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000291',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES ('10000000-0000-0000-0000-000000000293', 'Zap LP', 30, 'x', '10000000-0000-0000-0000-000000000291');
INSERT INTO public.landpages(id, cliente_id, nome, slug, config) VALUES ('10000000-0000-0000-0000-000000000294', '10000000-0000-0000-0000-000000000293', 'A', 'zap-lp-a', '{"blocos":[{"id":"b1","tipo":"titulo"}]}');
UPDATE public.landpages SET status = 'publicado', publicada = config WHERE id = '10000000-0000-0000-0000-000000000294';
SELECT public.landpage_lead('zap-lp-a', '10000000-0000-0000-0000-000000000295', 'Ana Teste', 'ana@example.com', '11900000001');
INSERT INTO public.whatsapp_mensagens(id, user_id, conta, chat_id, de_mim, tipo, texto, enviada_em)
 VALUES ('teste-zap-lp-1', '10000000-0000-0000-0000-000000000291', 'pessoal', '5511900009999@c.us', false, 'texto', 'oi', now());

DO $$
BEGIN
  IF NOT public.whatsapp_web_contato_do_projeto('pessoal', '5511900000001') THEN RAISE EXCEPTION 'não liberou o contato da land page'; END IF;
  IF public.whatsapp_web_contato_do_projeto('pessoal', '5511900000002') THEN RAISE EXCEPTION 'liberou telefone que não é contato'; END IF;
  IF public.whatsapp_web_contato_do_projeto('instalingo', '5511900000001') THEN RAISE EXCEPTION 'liberou por um número que não é meu'; END IF;
  PERFORM public.whatsapp_web_enviar('10000000-0000-0000-0000-000000000296', 'pessoal', '5511900000001@c.us', 'teste');
  BEGIN
    PERFORM public.whatsapp_web_enviar('10000000-0000-0000-0000-000000000297', 'pessoal', '5511900000002@c.us', 'teste');
    RAISE EXCEPTION 'enviou para quem não é contato';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Só o dono%' THEN RAISE; END IF; END;
END $$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000292',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES ('10000000-0000-0000-0000-000000000298', 'Outro', 30, 'x', '10000000-0000-0000-0000-000000000292');
INSERT INTO public.landpages(id, cliente_id, nome, slug, config) VALUES ('10000000-0000-0000-0000-000000000299', '10000000-0000-0000-0000-000000000298', 'B', 'zap-lp-b', '{"blocos":[{"id":"b1","tipo":"titulo"}]}');
UPDATE public.landpages SET status = 'publicado', publicada = config WHERE id = '10000000-0000-0000-0000-000000000299';
SELECT public.landpage_lead('zap-lp-b', '10000000-0000-0000-0000-000000000300', 'Bia Teste', 'bia@example.com', '11900000003');
DO $$
BEGIN
  IF public.whatsapp_web_contato_do_projeto('pessoal', '5511900000003') THEN RAISE EXCEPTION 'outro usuário usaria o meu número'; END IF;
END $$;
ROLLBACK;
