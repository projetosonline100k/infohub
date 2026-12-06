-- Regressão: venda sem UTM herda a origem do mesmo comprador (checkout anterior com UTM, senão quiz); venda com UTM própria não herda; outro projeto não empresta origem.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('10000000-0000-0000-0000-000000000481','va-dono@example.com',now());
INSERT INTO public.clientes(id, nome_especialista, idade, nicho, user_id) VALUES
  ('10000000-0000-0000-0000-000000000482', 'VA', 30, 'x', '10000000-0000-0000-0000-000000000481'),
  ('10000000-0000-0000-0000-000000000483', 'VB', 30, 'x', '10000000-0000-0000-0000-000000000481');
INSERT INTO public.produtos_cliente(id, cliente_id, nome_produto, user_id) VALUES
  ('10000000-0000-0000-0000-000000000484', '10000000-0000-0000-0000-000000000482', 'P', '10000000-0000-0000-0000-000000000481'),
  ('10000000-0000-0000-0000-000000000485', '10000000-0000-0000-0000-000000000483', 'Q', '10000000-0000-0000-0000-000000000481');
INSERT INTO public.quizzes(id, cliente_id, titulo, user_id) VALUES ('10000000-0000-0000-0000-000000000486', '10000000-0000-0000-0000-000000000482', 'Q', '10000000-0000-0000-0000-000000000481');
INSERT INTO public.quiz_respostas(quiz_id, cliente_id, user_id, email, whatsapp, criada_em, utm) VALUES
  ('10000000-0000-0000-0000-000000000486', '10000000-0000-0000-0000-000000000482', '10000000-0000-0000-0000-000000000481', 'Ana@X.com', '(11) 98765-4321', now() - interval '2 days', '{"utm_source":"FB","utm_content":"ad-quiz|111111"}'),
  ('10000000-0000-0000-0000-000000000486', '10000000-0000-0000-0000-000000000482', '10000000-0000-0000-0000-000000000481', 'bia@x.com', null, now() - interval '2 days', '{"utm_source":"FB","utm_content":"ad-bia|222222"}');
DO $$
DECLARE r record;
BEGIN
  -- Ana: Pix com UTM, depois compra sem UTM pelo telefone → herda do checkout anterior.
  INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_email, comprador_telefone, utm_source, utm_content, recebido_em)
    VALUES ('10000000-0000-0000-0000-000000000484', 'kiwify', 'va-1', 'pendente', 47, current_date, 'outro@x.com', '+55 11 98765-4321', 'FB', 'ad-pix|333333', now() - interval '1 hour');
  INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_email, comprador_telefone, recebido_em)
    VALUES ('10000000-0000-0000-0000-000000000484', 'kiwify', 'va-2', 'venda', 47, current_date, 'ana@x.com', '11987654321', now());
  SELECT * INTO r FROM public.vendas_plataforma_eventos WHERE transacao_id = 'va-2';
  IF r.atribuicao IS DISTINCT FROM 'checkout_anterior' OR r.utm_atribuida->>'utm_content' <> 'ad-pix|333333' THEN RAISE EXCEPTION 'não herdou do checkout anterior: % %', r.atribuicao, r.utm_atribuida; END IF;
  IF r.utm_content IS NOT NULL THEN RAISE EXCEPTION 'mexeu na UTM original'; END IF;

  -- Bia: só o quiz → herda do quiz (e-mail sem diferença de caixa).
  INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_email, recebido_em)
    VALUES ('10000000-0000-0000-0000-000000000484', 'kiwify', 'va-3', 'venda', 47, current_date, 'BIA@x.com', now());
  SELECT * INTO r FROM public.vendas_plataforma_eventos WHERE transacao_id = 'va-3';
  IF r.atribuicao IS DISTINCT FROM 'quiz' OR r.utm_atribuida->>'utm_content' <> 'ad-bia|222222' THEN RAISE EXCEPTION 'não herdou do quiz'; END IF;

  -- Venda com UTM própria: não herda.
  INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_email, utm_content, recebido_em)
    VALUES ('10000000-0000-0000-0000-000000000484', 'kiwify', 'va-4', 'venda', 47, current_date, 'bia@x.com', 'ad-proprio|444444', now());
  IF (SELECT atribuicao FROM public.vendas_plataforma_eventos WHERE transacao_id = 'va-4') IS NOT NULL THEN RAISE EXCEPTION 'herdou tendo UTM própria'; END IF;

  -- Mesmo e-mail em OUTRO projeto: não empresta origem.
  INSERT INTO public.vendas_plataforma_eventos(produto_id, plataforma, transacao_id, tipo, valor, data, comprador_email, recebido_em)
    VALUES ('10000000-0000-0000-0000-000000000485', 'kiwify', 'va-5', 'venda', 47, current_date, 'bia@x.com', now());
  IF (SELECT utm_atribuida FROM public.vendas_plataforma_eventos WHERE transacao_id = 'va-5') IS NOT NULL THEN RAISE EXCEPTION 'herdou de outro projeto'; END IF;
END $$;
ROLLBACK;
