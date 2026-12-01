-- Regressão: contato só entra com a página no ar e com dados válidos; um por sessão (o plano completa a mesma linha);
-- vai para o CRM do projeto; anônimo não lê a tabela e outro usuário não vê.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000281','lpl-test@example.com',now()),
 ('10000000-0000-0000-0000-000000000282','lpl-outro@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000281',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id)
 VALUES ('10000000-0000-0000-0000-000000000283', 'LP leads', 30, 'x', '10000000-0000-0000-0000-000000000281');
INSERT INTO public.landpages(id, cliente_id, nome, slug, config) VALUES
 ('10000000-0000-0000-0000-000000000284', '10000000-0000-0000-0000-000000000283', 'A', 'lp-leads-a', '{"blocos":[{"id":"b1","tipo":"titulo"}]}');

DO $$
DECLARE s uuid := '10000000-0000-0000-0000-000000000285';
BEGIN
  IF public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ana@example.com', '(11) 98888-7777') THEN RAISE EXCEPTION 'aceitou contato com a página fora do ar'; END IF;
  UPDATE public.landpages SET status = 'publicado', publicada = config WHERE id = '10000000-0000-0000-0000-000000000284';
  IF public.landpage_lead('lp-leads-a', s, 'A', 'ana@example.com', '11988887777') THEN RAISE EXCEPTION 'aceitou nome curto'; END IF;
  IF public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ana@', '11988887777') THEN RAISE EXCEPTION 'aceitou e-mail inválido'; END IF;
  IF public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ana@example.com', '1234') THEN RAISE EXCEPTION 'aceitou telefone curto'; END IF;
  IF NOT public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ANA@example.com', '(11) 98888-7777') THEN RAISE EXCEPTION 'recusou contato válido'; END IF;
  IF NOT public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ana@example.com', '11988887777', 'Anual') THEN RAISE EXCEPTION 'recusou o plano'; END IF;
  PERFORM public.landpage_lead('lp-leads-a', s, 'Ana Teste', 'ana@example.com', '11988887777');
  IF (SELECT count(*) FROM public.landpage_leads WHERE sessao = s) <> 1 THEN RAISE EXCEPTION 'duplicou o contato da sessão'; END IF;
  IF (SELECT plano FROM public.landpage_leads WHERE sessao = s) IS DISTINCT FROM 'Anual' THEN RAISE EXCEPTION 'perdeu o plano escolhido'; END IF;
  IF (SELECT user_id FROM public.landpage_leads WHERE sessao = s) IS DISTINCT FROM '10000000-0000-0000-0000-000000000281'::uuid THEN RAISE EXCEPTION 'contato sem o dono certo'; END IF;
  IF (SELECT count(*) FROM public.crm_pessoas WHERE cliente_id = '10000000-0000-0000-0000-000000000283' AND email = 'ana@example.com' AND origem = 'landpage') <> 1 THEN RAISE EXCEPTION 'contato não entrou no CRM'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_eventos WHERE cliente_id = '10000000-0000-0000-0000-000000000283' AND texto = 'Escolheu o plano Anual') THEN RAISE EXCEPTION 'escolha do plano não foi para o CRM'; END IF;
  IF has_table_privilege('anon', 'public.landpage_leads', 'SELECT') THEN RAISE EXCEPTION 'anônimo lê contatos'; END IF;
  IF has_table_privilege('authenticated', 'public.landpage_leads', 'INSERT') THEN RAISE EXCEPTION 'contato entra sem o RPC'; END IF;
END $$;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.landpage_leads WHERE cliente_id = '10000000-0000-0000-0000-000000000283') <> 1 THEN RAISE EXCEPTION 'o dono não vê o contato'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000282',true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.landpage_leads) <> 0 THEN RAISE EXCEPTION 'outro usuário viu o contato'; END IF;
END $$;
ROLLBACK;
