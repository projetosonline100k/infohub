-- Regressão: a chave da entrega de acesso não aparece para o app; só o dono vê as entregas e manda tentar de novo.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000281','entrega-dono-test@example.com',now()),
 ('10000000-0000-0000-0000-000000000282','entrega-alheio-test@example.com',now());
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000281',true);
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id)
 VALUES ('10000000-0000-0000-0000-000000000283', 'Entrega teste', 30, 'x', '10000000-0000-0000-0000-000000000281');
INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, user_id)
 VALUES ('10000000-0000-0000-0000-000000000284', '10000000-0000-0000-0000-000000000283', 'App', '10000000-0000-0000-0000-000000000281');
INSERT INTO public.entregas_acesso(id, produto_id, cliente_id, user_id, transacao_id, email, estado)
 VALUES ('10000000-0000-0000-0000-000000000285', '10000000-0000-0000-0000-000000000284', '10000000-0000-0000-0000-000000000283',
         '10000000-0000-0000-0000-000000000281', 't1', 'a@example.com', 'falhou');

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000282',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.entregas_acesso WHERE id = '10000000-0000-0000-0000-000000000285') THEN RAISE EXCEPTION 'alheio viu a entrega'; END IF;
 BEGIN
  PERFORM public.entrega_acesso_tentar_de_novo('10000000-0000-0000-0000-000000000285');
  RAISE EXCEPTION 'alheio reenviou';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'não autorizado' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM 1 FROM public.entrega_acesso_config;
  RAISE EXCEPTION 'app leu a configuração';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000281',true);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.entregas_acesso WHERE id = '10000000-0000-0000-0000-000000000285') THEN RAISE EXCEPTION 'dono não viu'; END IF;
 PERFORM public.entrega_acesso_tentar_de_novo('10000000-0000-0000-0000-000000000285');
 IF (SELECT estado FROM public.entregas_acesso WHERE id = '10000000-0000-0000-0000-000000000285') <> 'pendente' THEN RAISE EXCEPTION 'não voltou para a fila'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
