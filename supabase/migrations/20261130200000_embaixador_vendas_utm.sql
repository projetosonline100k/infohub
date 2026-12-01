-- Aba "Vendas" do embaixador igual à do dono (30/11/2026): vendas dele com origem e forma de pagamento, e o investimento em
-- anúncios que ele digita no quiz DELE.
CREATE OR REPLACE FUNCTION public.embaixador_funil(p_desde timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz(); emb public.embaixadores := public.embaixador_atual();
        desde timestamptz := greatest(coalesce(p_desde, now() - interval '365 days'), now() - interval '365 days');
BEGIN
  IF q.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'estrutura', CASE WHEN p_desde IS NULL THEN coalesce(q.estrutura_publicada, q.estrutura) END,
    'eventos', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.criado_em), '[]') FROM (
        SELECT e.sessao, e.tipo, e.passo, e.criado_em, e.utm, e.detalhe FROM public.quiz_eventos e
         WHERE e.quiz_id = q.id AND e.criado_em >= desde ORDER BY e.criado_em DESC LIMIT 60000) x),
    'leads', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.criada_em DESC), '[]') FROM (
        SELECT r.id, r.perfil, r.nome,
               CASE WHEN emb.pode_ver_contatos THEN r.email END AS email, CASE WHEN emb.pode_ver_contatos THEN r.whatsapp END AS whatsapp,
               r.criada_em, coalesce(r.respostas, '[]'::jsonb) AS respostas, r.status, r.utm, r.sessao
          FROM public.quiz_respostas r
         WHERE r.quiz_id = q.id AND r.criada_em >= CASE WHEN p_desde IS NULL THEN desde ELSE desde - interval '1 day' END
         ORDER BY r.criada_em DESC LIMIT 5000) x),
    -- só as vendas creditadas a ele (para marcar "comprou" no lead)
    'vendas', (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]') FROM (
        SELECT b.transacao_id, b.tipo, b.valor, b.data, CASE WHEN emb.pode_ver_contatos THEN b.comprador_email END AS comprador_email,
               CASE WHEN emb.pode_ver_contatos THEN v.comprador_telefone END AS comprador_telefone,
               v.metodo_pagamento, v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content
          FROM public.embaixador_vendas_base(emb) b
          LEFT JOIN LATERAL (SELECT w.* FROM public.vendas_plataforma_eventos w WHERE w.transacao_id = b.transacao_id AND w.tipo = b.tipo LIMIT 1) v ON true
         WHERE p_desde IS NULL OR b.data >= (desde AT TIME ZONE 'America/Sao_Paulo')::date) x));
END $$;

CREATE FUNCTION public.embaixador_investimentos() RETURNS TABLE (chave text, valor numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE q public.quizzes := public.embaixador_com_quiz();
BEGIN
  RETURN QUERY SELECT i.chave, i.valor FROM public.quiz_investimentos i WHERE i.quiz_id = q.id;
END $$;
CREATE FUNCTION public.embaixador_investimento_salvar(p_chave text, p_valor numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz();
BEGIN
  IF q.id IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  IF p_chave IS NULL OR length(p_chave) > 300 OR p_valor IS NULL OR p_valor < 0 OR p_valor > 10000000 THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_investimentos WHERE quiz_id = q.id AND chave = p_chave)
     AND (SELECT count(*) FROM public.quiz_investimentos WHERE quiz_id = q.id) >= 500 THEN RAISE EXCEPTION 'Linhas demais'; END IF;
  INSERT INTO public.quiz_investimentos (quiz_id, cliente_id, user_id, chave, valor, atualizado_em)
  VALUES (q.id, q.cliente_id, q.user_id, p_chave, p_valor, now())
  ON CONFLICT (quiz_id, chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now();
END $$;
REVOKE ALL ON FUNCTION public.embaixador_investimentos(), public.embaixador_investimento_salvar(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.embaixador_investimentos(), public.embaixador_investimento_salvar(text, numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
