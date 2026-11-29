-- Regressão da aba Suporte: só o dono vê compradores e dispara; envio manual não duplica e sai espaçado; reembolsado não entra.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000301','suporte-dono-test@example.com',now()),
 ('10000000-0000-0000-0000-000000000302','suporte-alheio-test@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000301',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id)
 VALUES ('10000000-0000-0000-0000-000000000303', 'Suporte teste', 30, 'x', '10000000-0000-0000-0000-000000000301');
INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, user_id)
 VALUES ('10000000-0000-0000-0000-000000000304', '10000000-0000-0000-0000-000000000303', 'App', '10000000-0000-0000-0000-000000000301');
INSERT INTO public.entrega_acesso_config(produto_id, chave, link_fixo, mensagem_nova, mensagem_entrar)
 VALUES ('10000000-0000-0000-0000-000000000304', 'segredo-suporte', 'https://app.exemplo/primeiro-acesso', 'Oi {link}', 'Oi {link}');
INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_nome, comprador_email, comprador_telefone) VALUES
 ('10000000-0000-0000-0000-000000000304','kiwify','s1','venda',97,current_date,'A','A@example.com','11999990001'),
 ('10000000-0000-0000-0000-000000000304','kiwify','s2','venda',97,current_date,'B','b@example.com','11999990002'),
 ('10000000-0000-0000-0000-000000000304','kiwify','s3','venda',97,current_date,'C','c@example.com','11999990003'),
 ('10000000-0000-0000-0000-000000000304','kiwify','s3','reembolso',97,current_date,'C','c@example.com','11999990003');

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000302',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE chamada text; BEGIN
 IF jsonb_array_length(public.suporte_acesso_painel('10000000-0000-0000-0000-000000000303')->'compradores') <> 0 THEN RAISE EXCEPTION 'alheio viu compradores'; END IF;
 FOREACH chamada IN ARRAY ARRAY[
   $q$SELECT public.suporte_acesso_enviar('10000000-0000-0000-0000-000000000304', ARRAY['a@example.com'])$q$,
   $q$SELECT public.suporte_acesso_salvar('10000000-0000-0000-0000-000000000304', true, 'x {link}', 'https://mal.exemplo', 0)$q$,
   $q$SELECT public.suporte_acesso_marcar('10000000-0000-0000-0000-000000000304', 'a@example.com')$q$,
   $q$SELECT public.suporte_acesso_testar('10000000-0000-0000-0000-000000000304', '11999990009', 't@example.com')$q$] LOOP
  BEGIN
   EXECUTE chamada;
   RAISE EXCEPTION 'alheio executou: %', chamada;
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'não autorizado' THEN RAISE; END IF;
  END;
 END LOOP;
END $$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000301',true);
DO $$ DECLARE p jsonb; n integer; BEGIN
 p := public.suporte_acesso_painel('10000000-0000-0000-0000-000000000303');
 IF jsonb_array_length(p->'compradores') <> 2 THEN RAISE EXCEPTION 'lista errada (reembolsado entrou?): %', p->'compradores'; END IF;
 IF p::text LIKE '%segredo-suporte%' THEN RAISE EXCEPTION 'chave vazou no painel'; END IF;
 n := public.suporte_acesso_enviar('10000000-0000-0000-0000-000000000304', ARRAY['a@example.com','b@example.com','c@example.com']);
 IF n <> 2 THEN RAISE EXCEPTION 'enfileirou %', n; END IF;
 IF public.suporte_acesso_enviar('10000000-0000-0000-0000-000000000304', ARRAY['a@example.com']) <> 0 THEN RAISE EXCEPTION 'duplicou'; END IF;
 IF (SELECT max(proxima_em) - min(proxima_em) FROM public.entregas_acesso WHERE produto_id = '10000000-0000-0000-0000-000000000304') <> interval '45 seconds' THEN RAISE EXCEPTION 'sem espaçamento'; END IF;
 PERFORM public.suporte_acesso_marcar('10000000-0000-0000-0000-000000000304', 'b@example.com');
 IF NOT EXISTS (SELECT 1 FROM public.entregas_acesso WHERE email = 'b@example.com' AND estado = 'enviado' AND enviado_em IS NULL) THEN RAISE EXCEPTION 'não marcou'; END IF;
 IF public.suporte_acesso_enviar('10000000-0000-0000-0000-000000000304', ARRAY['b@example.com']) <> 1 THEN RAISE EXCEPTION 'não reenviou o marcado'; END IF;
 IF (SELECT count(*) FROM public.entregas_acesso WHERE email = 'b@example.com') <> 1 THEN RAISE EXCEPTION 'criou outra linha'; END IF;
 BEGIN
  PERFORM public.suporte_acesso_salvar('10000000-0000-0000-0000-000000000304', false, 'sem o link', '', 0);
  RAISE EXCEPTION 'aceitou mensagem sem link';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'A mensagem precisa ter {link}' THEN RAISE; END IF;
 END;
 PERFORM public.suporte_acesso_salvar('10000000-0000-0000-0000-000000000304', true, 'Novo {link}', 'https://app.exemplo/primeiro-acesso', 120);
 PERFORM public.suporte_acesso_testar('10000000-0000-0000-0000-000000000304', '(11) 99999-0009', '');
 p := public.suporte_acesso_painel('10000000-0000-0000-0000-000000000303')->'produtos'->0;
 IF NOT (p->>'ativo')::boolean OR p->>'mensagem' <> 'Novo {link}' OR p->'teste'->>'estado' <> 'pendente' THEN RAISE EXCEPTION 'não salvou: %', p; END IF;
END $$;
RESET ROLE;
ROLLBACK;
