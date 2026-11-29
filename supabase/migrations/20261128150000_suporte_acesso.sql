-- Aba Suporte do X1 (28/11/2026, Davi: "a opção de mandar manualmente ou ativar alguma coisa de suporte, para mandar para quem comprou e não recebeu
-- o acesso"). Tudo por função, só para o dono do produto; a chave da integração continua sem sair do banco. Envio manual vale mesmo com o automático desligado.
ALTER TABLE public.entregas_acesso ADD COLUMN manual boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.suporte_acesso_dono(p_produto uuid) RETURNS public.produtos_cliente
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.produtos_cliente;
BEGIN
  SELECT * INTO p FROM public.produtos_cliente WHERE id = p_produto AND user_id = auth.uid();
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.entrega_acesso_config WHERE produto_id = p_produto) THEN RAISE EXCEPTION 'não autorizado'; END IF;
  RETURN p;
END; $$;

CREATE OR REPLACE FUNCTION public.suporte_acesso_painel(p_cliente uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH prods AS (
    SELECT p.id, p.nome_produto, cf.ativo, cf.link_fixo, cf.url, cf.espera_seg, cf.mensagem_nova
      FROM public.produtos_cliente p JOIN public.entrega_acesso_config cf ON cf.produto_id = p.id
     WHERE p.cliente_id = p_cliente AND p.user_id = auth.uid()
  ), validas AS (
    SELECT DISTINCT ON (v.produto_id, lower(btrim(v.comprador_email)))
           v.produto_id, lower(btrim(v.comprador_email)) AS email, v.comprador_nome AS nome, v.comprador_telefone AS telefone, v.recebido_em AS comprado_em
      FROM public.vendas_plataforma_eventos v JOIN prods ON prods.id = v.produto_id
     WHERE v.tipo = 'venda' AND btrim(coalesce(v.comprador_email, '')) <> '' AND v.recebido_em > now() - interval '180 days'
       AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = v.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = v.transacao_id)
     ORDER BY v.produto_id, lower(btrim(v.comprador_email)), v.recebido_em DESC
  ), recentes AS (SELECT * FROM validas ORDER BY comprado_em DESC LIMIT 1000)
  SELECT jsonb_build_object(
    'produtos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'nome', nome_produto, 'ativo', ativo, 'link', link_fixo, 'integrado', url IS NOT NULL,
                  'espera_seg', espera_seg, 'mensagem', mensagem_nova,
                  'teste', (SELECT jsonb_build_object('estado', t.estado, 'erro', t.erro, 'criado_em', t.criado_em) FROM public.entregas_acesso t
                             WHERE t.produto_id = prods.id AND t.teste ORDER BY t.criado_em DESC LIMIT 1)) ORDER BY nome_produto) FROM prods), '[]'::jsonb),
    'compradores', COALESCE((SELECT jsonb_agg(jsonb_build_object('produto_id', r.produto_id, 'email', r.email, 'nome', r.nome, 'telefone', r.telefone, 'comprado_em', r.comprado_em,
                  'entrega', (SELECT jsonb_build_object('estado', e.estado, 'erro', e.erro, 'enviado_em', e.enviado_em, 'proxima_em', e.proxima_em, 'manual', e.manual)
                                FROM public.entregas_acesso e WHERE e.produto_id = r.produto_id AND e.email = r.email AND NOT e.teste AND e.estado <> 'cancelado' LIMIT 1))
                  ORDER BY r.comprado_em DESC) FROM recentes r), '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.suporte_acesso_salvar(p_produto uuid, p_ativo boolean, p_mensagem text, p_link text, p_espera_seg integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.suporte_acesso_dono(p_produto);
  IF position('{link}' IN coalesce(p_mensagem, '')) = 0 THEN RAISE EXCEPTION 'A mensagem precisa ter {link}'; END IF;
  IF length(p_mensagem) > 2000 THEN RAISE EXCEPTION 'Mensagem grande demais'; END IF;
  IF nullif(btrim(p_link), '') IS NOT NULL AND btrim(p_link) !~ '^https://[^[:space:]]+$' THEN RAISE EXCEPTION 'O link precisa começar com https://'; END IF;
  UPDATE public.entrega_acesso_config SET ativo = p_ativo, mensagem_nova = p_mensagem, link_fixo = nullif(btrim(p_link), ''),
         espera_seg = least(greatest(coalesce(p_espera_seg, 0), 0), 86400) WHERE produto_id = p_produto;
END; $$;

-- Põe na fila quem foi escolhido (inclusive reenvio). Um a cada 45 segundos, para o número não disparar tudo junto.
CREATE OR REPLACE FUNCTION public.suporte_acesso_enviar(p_produto uuid, p_emails text[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.produtos_cliente; v record; quando timestamptz; n integer := 0; ex record;
BEGIN
  p := public.suporte_acesso_dono(p_produto);
  IF coalesce(array_length(p_emails, 1), 0) > 100 THEN RAISE EXCEPTION 'No máximo 100 de cada vez'; END IF;
  SELECT greatest(now(), max(proxima_em) + interval '45 seconds') INTO quando
    FROM public.entregas_acesso WHERE produto_id = p_produto AND manual AND estado = 'pendente';
  quando := coalesce(quando, now());
  FOR v IN
    SELECT DISTINCT ON (lower(btrim(s.comprador_email))) lower(btrim(s.comprador_email)) AS email, s.transacao_id, s.comprador_nome, s.comprador_telefone
      FROM public.vendas_plataforma_eventos s
     WHERE s.produto_id = p_produto AND s.tipo = 'venda' AND lower(btrim(s.comprador_email)) = ANY (p_emails)
       AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos rb WHERE rb.produto_id = s.produto_id AND rb.tipo = 'reembolso' AND rb.transacao_id = s.transacao_id)
     ORDER BY lower(btrim(s.comprador_email)), s.recebido_em DESC
  LOOP
    SELECT id, estado, manual, proxima_em INTO ex FROM public.entregas_acesso
     WHERE produto_id = p_produto AND NOT teste AND (email = v.email OR transacao_id = v.transacao_id)
     ORDER BY (estado <> 'cancelado') DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      -- já está saindo (ou já pedido à mão): não duplica
      CONTINUE WHEN ex.estado = 'enviando' OR (ex.estado = 'pendente' AND ex.manual);
      UPDATE public.entregas_acesso SET estado = 'pendente', manual = true, tentativas = 0, proxima_em = quando, erro = NULL, enviado_em = NULL,
             transacao_id = v.transacao_id, nome = v.comprador_nome, telefone = v.comprador_telefone, atualizado_em = now() WHERE id = ex.id;
    ELSE
      INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, nome, telefone, manual, proxima_em)
      VALUES (p_produto, p.cliente_id, p.user_id, v.transacao_id, v.email, v.comprador_nome, v.comprador_telefone, true, quando);
    END IF;
    quando := quando + interval '45 seconds';
    n := n + 1;
  END LOOP;
  RETURN n;
END; $$;

-- "Já recebeu por outro caminho": sai da lista de pendentes (e da fila, se estiver nela) sem mandar nada.
CREATE OR REPLACE FUNCTION public.suporte_acesso_marcar(p_produto uuid, p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.produtos_cliente; ex record; tx text;
BEGIN
  p := public.suporte_acesso_dono(p_produto);
  SELECT id, estado INTO ex FROM public.entregas_acesso WHERE produto_id = p_produto AND email = p_email AND NOT teste AND estado <> 'cancelado' FOR UPDATE;
  IF FOUND THEN
    IF ex.estado = 'enviando' THEN RAISE EXCEPTION 'A mensagem está saindo agora'; END IF;
    IF ex.estado <> 'enviado' THEN
      UPDATE public.entregas_acesso SET estado = 'enviado', manual = true, enviado_em = NULL, erro = NULL, atualizado_em = now() WHERE id = ex.id;
    END IF;
    RETURN;
  END IF;
  SELECT s.transacao_id INTO tx FROM public.vendas_plataforma_eventos s
   WHERE s.produto_id = p_produto AND s.tipo = 'venda' AND lower(btrim(s.comprador_email)) = p_email
     AND NOT EXISTS (SELECT 1 FROM public.entregas_acesso e WHERE e.produto_id = p_produto AND NOT e.teste AND e.transacao_id = s.transacao_id)
   ORDER BY s.recebido_em DESC LIMIT 1;
  IF tx IS NULL THEN RAISE EXCEPTION 'Compra não encontrada'; END IF;
  INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, estado, manual)
  VALUES (p_produto, p.cliente_id, p.user_id, tx, p_email, 'enviado', true);
END; $$;

CREATE OR REPLACE FUNCTION public.suporte_acesso_testar(p_produto uuid, p_telefone text, p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.produtos_cliente;
BEGIN
  p := public.suporte_acesso_dono(p_produto);
  IF length(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g')) < 10 THEN RAISE EXCEPTION 'Coloque o WhatsApp com DDD'; END IF;
  INSERT INTO public.entregas_acesso (produto_id, cliente_id, user_id, transacao_id, email, nome, telefone, teste, manual)
  VALUES (p_produto, p.cliente_id, p.user_id, 'teste-' || gen_random_uuid(), coalesce(nullif(lower(btrim(p_email)), ''), 'teste@exemplo.com'), 'Teste', p_telefone, true, true);
END; $$;

-- "Tentar de novo" do Financeiro também vale com o automático desligado.
CREATE OR REPLACE FUNCTION public.entrega_acesso_tentar_de_novo(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.entregas_acesso SET estado = 'pendente', manual = true, tentativas = 0, proxima_em = now(), erro = NULL, atualizado_em = now()
   WHERE id = p_id AND user_id = auth.uid() AND estado = 'falhou';
  IF NOT FOUND THEN RAISE EXCEPTION 'não autorizado'; END IF;
END; $$;

REVOKE ALL ON FUNCTION public.suporte_acesso_dono(uuid) FROM PUBLIC, anon, authenticated;
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['suporte_acesso_painel(uuid)', 'suporte_acesso_salvar(uuid, boolean, text, text, integer)', 'suporte_acesso_enviar(uuid, text[])',
                           'suporte_acesso_marcar(uuid, text)', 'suporte_acesso_testar(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
