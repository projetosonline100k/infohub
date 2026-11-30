-- Funil e "ao vivo" do embaixador (30/11/2026, Davi: "preciso que tenha aquela minha visualização: quantas pessoas estão avançando
-- no funil e quem está ao vivo; e filtra os robôs do Facebook"). Ele segue sem acesso a tabelas: só os dados do quiz DELE.

-- Mesma regra de src/lib/quiz/robos.ts: a UTM chega com "+" no lugar dos espaços E a sessão não fez nada além de abrir.
CREATE FUNCTION public.quiz_sessoes_de_robo(p_cliente uuid) RETURNS TABLE (sessao uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.sessao FROM public.quiz_eventos e WHERE e.cliente_id = p_cliente
   GROUP BY e.sessao
  HAVING bool_or(EXISTS (SELECT 1 FROM unnest(ARRAY[e.utm->>'utm_campaign', e.utm->>'utm_term', e.utm->>'utm_medium']) v WHERE position('+' IN v) > 0 AND v !~ '\s'))
     AND NOT bool_or(CASE WHEN e.tipo = 'passo' THEN e.passo >= 2 ELSE e.tipo <> 'visita' END)
$$;
REVOKE ALL ON FUNCTION public.quiz_sessoes_de_robo(uuid) FROM PUBLIC, anon, authenticated;

-- Os dados do quiz dele, no formato que as telas do painel já usam. Sem p_desde: o último ano e a estrutura publicada.
-- Com p_desde (o "ao vivo"): só o que chegou desde então.
CREATE FUNCTION public.embaixador_funil(p_desde timestamptz DEFAULT NULL) RETURNS jsonb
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
               CASE WHEN emb.pode_ver_contatos THEN (SELECT v.comprador_telefone FROM public.vendas_plataforma_eventos v
                    WHERE v.transacao_id = b.transacao_id AND v.tipo = b.tipo LIMIT 1) END AS comprador_telefone
          FROM public.embaixador_vendas_base(emb) b WHERE p_desde IS NULL OR b.data >= (desde AT TIME ZONE 'America/Sao_Paulo')::date) x));
END $$;
REVOKE ALL ON FUNCTION public.embaixador_funil(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.embaixador_funil(timestamptz) TO authenticated;

-- As contagens de visita que já existiam também passam a deixar os robôs de fora.
CREATE OR REPLACE FUNCTION public.embaixador_painel(p_dias integer DEFAULT 30, p_embaixador uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE emb public.embaixadores := public.embaixador_alvo(p_embaixador); ini date; res jsonb;
BEGIN
  IF emb.id IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  p_dias := least(greatest(coalesce(p_dias, 30), 1), 365);
  ini := (now() AT TIME ZONE 'America/Sao_Paulo')::date - (p_dias - 1);
  WITH dias AS (SELECT d::date AS dia FROM generate_series(ini, (now() AT TIME ZONE 'America/Sao_Paulo')::date, interval '1 day') d),
  vis AS (SELECT (min(e.criado_em) AT TIME ZONE 'America/Sao_Paulo')::date AS dia FROM public.quiz_eventos e
          WHERE e.cliente_id = emb.cliente_id AND lower(e.utm->>'utm_content') = 'aff_' || emb.codigo
            AND e.sessao NOT IN (SELECT rb.sessao FROM public.quiz_sessoes_de_robo(emb.cliente_id) rb) GROUP BY e.sessao),
  led AS (SELECT (r.criada_em AT TIME ZONE 'America/Sao_Paulo')::date AS dia FROM public.quiz_respostas r
          WHERE r.cliente_id = emb.cliente_id AND lower(r.utm->>'utm_content') = 'aff_' || emb.codigo),
  pos AS (SELECT (p.postada_em AT TIME ZONE 'America/Sao_Paulo')::date AS dia FROM public.embaixador_postagens p WHERE p.embaixador_id = emb.id AND p.status = 'postada'),
  ven AS (SELECT * FROM public.embaixador_vendas_base(emb)),
  serie AS (
    SELECT d.dia, (SELECT count(*) FROM vis WHERE vis.dia = d.dia) AS visitas, (SELECT count(*) FROM led WHERE led.dia = d.dia) AS leads,
           (SELECT count(*) FROM ven WHERE ven.tipo = 'venda' AND ven.data = d.dia) AS vendas,
           (SELECT coalesce(sum(valor), 0) FROM ven WHERE ven.tipo = 'venda' AND ven.data = d.dia) AS receita,
           (SELECT count(*) FROM pos WHERE pos.dia = d.dia) AS postagens
    FROM dias d ORDER BY d.dia)
  SELECT jsonb_build_object(
    'visitas', (SELECT count(*) FROM vis WHERE vis.dia >= ini),
    'leads', (SELECT count(*) FROM led WHERE led.dia >= ini),
    'vendas', (SELECT count(*) FROM ven WHERE tipo = 'venda' AND data >= ini),
    'bruto', (SELECT coalesce(sum(valor), 0) FROM ven WHERE tipo = 'venda' AND data >= ini),
    'reembolsado', (SELECT coalesce(sum(valor), 0) FROM ven WHERE tipo = 'reembolso' AND data >= ini),
    'comissao_pct', emb.comissao_pct,
    'trouxe_total', (SELECT count(*) FROM public.quiz_respostas r WHERE r.cliente_id = emb.cliente_id AND lower(r.utm->>'utm_content') = 'aff_' || emb.codigo),
    'postagens', (SELECT count(*) FROM pos WHERE pos.dia >= ini),
    'dias', (SELECT coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'visitas', visitas, 'leads', leads, 'vendas', vendas, 'receita', receita, 'postagens', postagens)), '[]') FROM serie)
  ) INTO res;
  RETURN res;
END $function$;

CREATE OR REPLACE FUNCTION public.embaixadores_resumo(p_cliente uuid, p_dias integer DEFAULT 30)
 RETURNS TABLE(embaixador_id uuid, visitas bigint, leads bigint, vendas bigint, bruto numeric, reembolsado numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ini date;
BEGIN
  IF NOT public.team_allowed(p_cliente, 'conteudo', 'acessar') THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  ini := CASE WHEN p_dias IS NULL OR p_dias <= 0 THEN date '1970-01-01' ELSE (now() AT TIME ZONE 'America/Sao_Paulo')::date - (least(p_dias, 3650) - 1) END;
  RETURN QUERY
  SELECT e.id,
    (SELECT count(*) FROM (SELECT min(ev.criado_em) AS m FROM public.quiz_eventos ev
        WHERE ev.cliente_id = e.cliente_id AND lower(ev.utm->>'utm_content') = 'aff_' || e.codigo
          AND ev.sessao NOT IN (SELECT rb.sessao FROM public.quiz_sessoes_de_robo(e.cliente_id) rb) GROUP BY ev.sessao) x
      WHERE (x.m AT TIME ZONE 'America/Sao_Paulo')::date >= ini),
    (SELECT count(*) FROM public.quiz_respostas r WHERE r.cliente_id = e.cliente_id AND lower(r.utm->>'utm_content') = 'aff_' || e.codigo
        AND (r.criada_em AT TIME ZONE 'America/Sao_Paulo')::date >= ini),
    (SELECT count(*) FROM public.embaixador_vendas_base(e) b WHERE b.tipo = 'venda' AND b.data >= ini),
    coalesce((SELECT sum(b.valor) FROM public.embaixador_vendas_base(e) b WHERE b.tipo = 'venda' AND b.data >= ini), 0),
    coalesce((SELECT sum(b.valor) FROM public.embaixador_vendas_base(e) b WHERE b.tipo = 'reembolso' AND b.data >= ini), 0)
  FROM public.embaixadores e WHERE e.cliente_id = p_cliente;
END $function$;

CREATE OR REPLACE FUNCTION public.embaixador_quiz()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q public.quizzes := public.embaixador_com_quiz();
BEGIN
  IF q.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('slug', q.slug, 'titulo', q.titulo, 'status', q.status, 'estrutura', q.estrutura,
    'a_publicar', q.estrutura IS DISTINCT FROM q.estrutura_publicada, 'atualizado_em', q.atualizado_em,
    -- funil dos últimos 30 dias: quantas pessoas chegaram em cada ponto
    'funil', (SELECT coalesce(jsonb_agg(jsonb_build_object('tipo', f.tipo, 'passo', f.passo, 'pessoas', f.n) ORDER BY f.tipo, f.passo), '[]')
                FROM (SELECT tipo, passo, count(DISTINCT sessao) AS n FROM public.quiz_eventos
                       WHERE quiz_id = q.id AND criado_em > now() - interval '30 days'
                         AND sessao NOT IN (SELECT rb.sessao FROM public.quiz_sessoes_de_robo(q.cliente_id) rb) GROUP BY tipo, passo) f));
END $function$;
NOTIFY pgrst, 'reload schema';
