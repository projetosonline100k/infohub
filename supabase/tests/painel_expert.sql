-- Regressão do painel da expert: só o projeto dela, sem e-mail/telefone de comprador, atividades só do projeto, desligar corta.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000e01','dono-px@example.com',now()), ('10000000-0000-0000-0000-000000000e02','expert-px@example.com',now()), ('10000000-0000-0000-0000-000000000e03','outra-px@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e01',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES
 ('10000000-0000-0000-0000-000000000e10', 'PX', 30, 'x', '10000000-0000-0000-0000-000000000e01'),
 ('10000000-0000-0000-0000-000000000e11', 'Outro', 30, 'x', '10000000-0000-0000-0000-000000000e01');
INSERT INTO public.colunas_atividade(cliente_id, user_id, nome, status_key, ordem, eh_conclusao) VALUES
 ('10000000-0000-0000-0000-000000000e10','10000000-0000-0000-0000-000000000e01','Fazer','fazer',0,false),
 ('10000000-0000-0000-0000-000000000e10','10000000-0000-0000-0000-000000000e01','Feito','feito',1,true);
INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, status, user_id) VALUES
 ('10000000-0000-0000-0000-000000000e20','10000000-0000-0000-0000-000000000e10','P','Ativo','10000000-0000-0000-0000-000000000e01'),
 ('10000000-0000-0000-0000-000000000e21','10000000-0000-0000-0000-000000000e11','Q','Ativo','10000000-0000-0000-0000-000000000e01');
INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_nome, comprador_email, comprador_telefone, payload) VALUES
 ('10000000-0000-0000-0000-000000000e20','kiwify','px-1','venda',67,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'Maria Silva','maria@ex.com','11999990000','{"Commissions":{"my_commission":5849}}'),
 ('10000000-0000-0000-0000-000000000e21','kiwify','px-2','venda',99,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'Outro','o@ex.com',null,null);
INSERT INTO public.atividades(id, cliente_id, user_id, titulo, status) VALUES
 ('10000000-0000-0000-0000-000000000e30','10000000-0000-0000-0000-000000000e11','10000000-0000-0000-0000-000000000e01','De outro projeto','backlog');
INSERT INTO public.painel_expert(id, user_id, cliente_id, nome, email) VALUES ('10000000-0000-0000-0000-000000000e40','10000000-0000-0000-0000-000000000e01','10000000-0000-0000-0000-000000000e10','Expert','expert-px@example.com');

SET LOCAL ROLE authenticated;
-- outra conta não aceita o convite
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e03',true);
DO $$ DECLARE t uuid; BEGIN
  SELECT convite INTO t FROM public.painel_expert WHERE id = '10000000-0000-0000-0000-000000000e40';
  IF t IS NOT NULL THEN RAISE EXCEPTION 'outra conta lê a tabela do dono'; END IF;
  BEGIN PERFORM public.expert_dados(); RAISE EXCEPTION 'sem convite e leu dados'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE t uuid; BEGIN
  SELECT convite INTO t FROM public.painel_expert WHERE id = '10000000-0000-0000-0000-000000000e40';
  PERFORM set_config('px.convite', t::text, true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.expert_aceitar_convite(current_setting('px.convite')::uuid); RAISE EXCEPTION 'aceitou com outro e-mail'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- a expert aceita e vê só o projeto dela
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e02',true);
DO $$ DECLARE j jsonb; id1 uuid; BEGIN
  IF public.expert_convite_info(current_setting('px.convite')::uuid)->>'projeto' <> 'PX' THEN RAISE EXCEPTION 'convite sem projeto'; END IF;
  PERFORM public.expert_aceitar_convite(current_setting('px.convite')::uuid);
  IF public.expert_eu()->>'projeto' <> 'PX' THEN RAISE EXCEPTION 'expert_eu errado'; END IF;
  j := public.expert_dados(30);
  IF jsonb_array_length(j->'vendas') <> 1 THEN RAISE EXCEPTION 'vendas de outro projeto: %', j->'vendas'; END IF;
  IF j->'vendas'->0->>'comprador_nome' <> 'Maria' OR j->'vendas'->0->>'liquido_centavos' <> '5849' THEN RAISE EXCEPTION 'venda errada: %', j->'vendas'->0; END IF;
  IF j::text LIKE '%maria@ex.com%' OR j::text LIKE '%11999990000%' OR j::text LIKE '%Silva%' THEN RAISE EXCEPTION 'vazou dado do comprador'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos WHERE transacao_id IN ('px-1','px-2')) THEN RAISE EXCEPTION 'lê tabela de vendas direto'; END IF;
  -- atividades: cria na primeira coluna, conclui movendo, reabre, apaga; a de outro projeto não aparece nem muda
  id1 := public.expert_atividade_salvar('{"titulo":"Gravar bônus","vence":"2026-12-20"}');
  IF (SELECT a->>'status' FROM jsonb_array_elements(public.expert_atividades()->'atividades') a WHERE a->>'id' = id1::text) <> 'fazer' THEN RAISE EXCEPTION 'não caiu na 1ª coluna'; END IF;
  PERFORM public.expert_atividade_salvar(jsonb_build_object('id', id1, 'status', 'feito'));
  IF (SELECT (a->>'concluida')::boolean FROM jsonb_array_elements(public.expert_atividades()->'atividades') a WHERE a->>'id' = id1::text) IS NOT TRUE THEN RAISE EXCEPTION 'não concluiu'; END IF;
  PERFORM public.expert_atividade_salvar(jsonb_build_object('id', id1, 'status', 'fazer', 'titulo', 'Gravar 2 bônus'));
  IF (SELECT (a->>'concluida')::boolean FROM jsonb_array_elements(public.expert_atividades()->'atividades') a WHERE a->>'id' = id1::text) IS NOT FALSE THEN RAISE EXCEPTION 'não reabriu'; END IF;
  IF jsonb_array_length(public.expert_atividades()->'atividades') <> 1 THEN RAISE EXCEPTION 'vê atividade de outro projeto'; END IF;
  BEGIN PERFORM public.expert_atividade_salvar('{"id":"10000000-0000-0000-0000-000000000e30","titulo":"hack"}'); RAISE EXCEPTION 'mexeu em outro projeto'; EXCEPTION WHEN no_data_found THEN NULL; END;
  BEGIN PERFORM public.expert_atividade_salvar('{"titulo":"x","status":"backlog"}'); RAISE EXCEPTION 'aceitou coluna de fora'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.expert_atividade_apagar(id1);
  IF jsonb_array_length(public.expert_atividades()->'atividades') <> 0 THEN RAISE EXCEPTION 'não apagou'; END IF;
END $$;
-- prévia: o dono vê como a expert; outra conta não
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e01',true);
DO $$ BEGIN
  IF public.expert_eu('10000000-0000-0000-0000-000000000e40')->>'projeto' <> 'PX' THEN RAISE EXCEPTION 'dono sem prévia'; END IF;
  IF jsonb_array_length(public.expert_dados(30, '10000000-0000-0000-0000-000000000e40')->'vendas') <> 1 THEN RAISE EXCEPTION 'prévia com vendas erradas'; END IF;
  IF public.expert_eu() IS NOT NULL THEN RAISE EXCEPTION 'dono virou expert sem pedir'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e03',true);
DO $$ BEGIN
  IF public.expert_eu('10000000-0000-0000-0000-000000000e40') IS NOT NULL THEN RAISE EXCEPTION 'outra conta abre a prévia'; END IF;
  BEGIN PERFORM public.expert_atividades('10000000-0000-0000-0000-000000000e40'); RAISE EXCEPTION 'outra conta lê atividades pela prévia'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- o dono desliga: acabou o acesso
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e01',true);
UPDATE public.painel_expert SET ativo = false WHERE id = '10000000-0000-0000-0000-000000000e40';
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000e02',true);
DO $$ BEGIN
  BEGIN PERFORM public.expert_atividades(); RAISE EXCEPTION 'desligada e ainda vê'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
