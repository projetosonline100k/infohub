-- Painel da expert mais leve (13/12/2026): a 1ª versão mandava 18 mil eventos do quiz e 500 anúncios (7,6 MB, 5 s).
-- Agora vai uma linha por sessão do quiz e só campanhas/conjuntos/anúncios com números no período.
CREATE OR REPLACE FUNCTION public.expert_dados(p_dias integer DEFAULT 62) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '20s' AS $$
DECLARE
  cli uuid := expert_cliente();
  v_de date := (now() AT TIME ZONE 'America/Sao_Paulo')::date - least(greatest(coalesce(p_dias, 62), 1), 62);
  v_conta text; v_moeda text;
  v_quizzes uuid[];
BEGIN
  IF cli IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  SELECT a.conta_ref, a.moeda INTO v_conta, v_moeda FROM ads_contas a WHERE a.cliente_id = cli ORDER BY a.sincronizada_em DESC NULLS LAST LIMIT 1;
  SELECT coalesce(array_agg(id), '{}') INTO v_quizzes FROM quizzes WHERE cliente_id = cli AND status <> 'cancelado';
  RETURN jsonb_build_object(
    'moeda', coalesce(v_moeda, 'BRL'),
    'sincronizada_em', (SELECT sincronizada_em FROM ads_contas WHERE conta_ref = v_conta LIMIT 1),
    'custos', (SELECT to_jsonb(t) FROM (SELECT taxa_plataforma_pct, imposto_pct, outros_custos_dia FROM trafego_custos WHERE cliente_id = cli) t),
    'vendas', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'transacao_id', v.transacao_id, 'plataforma', v.plataforma, 'tipo', v.tipo, 'valor', v.valor, 'data', v.data, 'recebido_em', v.recebido_em,
        'produto_plataforma', v.produto_plataforma, 'metodo_pagamento', v.metodo_pagamento, 'comprador_nome', nullif(split_part(btrim(coalesce(v.comprador_nome, '')), ' ', 1), ''),
        'utm_source', v.utm_source, 'utm_medium', v.utm_medium, 'utm_campaign', v.utm_campaign, 'utm_content', v.utm_content, 'utm_term', v.utm_term,
        'utm_atribuida', v.utm_atribuida, 'atribuicao', v.atribuicao, 'liquido_centavos', v.payload->'Commissions'->>'my_commission') ORDER BY v.recebido_em DESC)
      FROM vendas_plataforma_eventos v JOIN produtos_cliente p ON p.id = v.produto_id
      WHERE p.cliente_id = cli AND v.data >= v_de), '[]'),
    'campanhas', coalesce((SELECT jsonb_agg(jsonb_build_object('ref', x.campanha_ref, 'nome', x.nome, 'status', coalesce(x.status_efetivo, x.status), 'orcamento', x.orcamento_diario))
      FROM ads_campanhas x WHERE v_conta IS NOT NULL AND x.conta = v_conta
        AND EXISTS (SELECT 1 FROM ads_insights_diarios i WHERE i.conta_ref = v_conta AND i.nivel = 'campanha' AND i.ref = x.campanha_ref AND i.dia >= v_de)), '[]'),
    'conjuntos', coalesce((SELECT jsonb_agg(jsonb_build_object('ref', x.conjunto_ref, 'nome', x.nome, 'campanha_ref', x.campanha_ref, 'status', x.status, 'orcamento', x.orcamento_diario))
      FROM ads_conjuntos x WHERE x.conta_ref = v_conta
        AND EXISTS (SELECT 1 FROM ads_insights_diarios i WHERE i.conta_ref = v_conta AND i.nivel = 'conjunto' AND i.ref = x.conjunto_ref AND i.dia >= v_de)), '[]'),
    'anuncios', coalesce((SELECT jsonb_agg(jsonb_build_object('ref', x.anuncio_ref, 'nome', x.nome, 'conjunto_ref', x.conjunto_ref, 'campanha_ref', x.campanha_ref, 'status', x.status, 'miniatura', x.miniatura))
      FROM ads_anuncios x WHERE x.conta_ref = v_conta
        AND EXISTS (SELECT 1 FROM ads_insights_diarios i WHERE i.conta_ref = v_conta AND i.nivel = 'anuncio' AND i.ref = x.anuncio_ref AND i.dia >= v_de)), '[]'),
    'insights', coalesce((SELECT jsonb_agg(jsonb_build_object('nivel', x.nivel, 'ref', x.ref, 'dia', x.dia, 'gasto', x.gasto, 'impressoes', x.impressoes, 'cliques', x.cliques, 'resultados', x.resultados))
      FROM ads_insights_diarios x WHERE x.conta_ref = v_conta AND x.dia >= v_de), '[]'),
    'quizzes', coalesce((SELECT jsonb_agg(jsonb_build_object('slug', q.slug, 'status', q.status, 'variante_de', q.variante_de, 'pular_intro', coalesce(q.estrutura->'intro'->>'pular', '') = 'true'))
      FROM quizzes q WHERE q.id = ANY(v_quizzes)), '[]'),
    -- Uma linha por sessão (visitou, passo máximo, terminou, clicou na oferta, UTM da visita): a tela remonta o funil igual.
    'sessoes', coalesce((SELECT jsonb_agg(jsonb_build_object('s', x.sessao, 't', x.t, 'v', x.v, 'u', x.u, 'p', x.p, 'f', x.f, 'c', x.c))
      FROM (SELECT e.sessao, min(e.criado_em) t, bool_or(e.tipo = 'visita') v,
                   (array_agg(e.utm ORDER BY e.criado_em DESC) FILTER (WHERE e.tipo = 'visita'))[1] u,
                   max(e.passo) FILTER (WHERE e.tipo = 'passo') p, bool_or(e.tipo = 'fim') f, bool_or(e.tipo = 'cta') c
            FROM quiz_eventos e WHERE e.quiz_id = ANY(v_quizzes) AND e.criado_em >= v_de::timestamp AT TIME ZONE 'UTC'
            GROUP BY e.sessao) x), '[]'),
    'leads', coalesce((SELECT jsonb_agg(jsonb_build_object('criada_em', r.criada_em, 'utm', r.utm))
      FROM quiz_respostas r WHERE r.quiz_id = ANY(v_quizzes) AND r.criada_em >= v_de::timestamp AT TIME ZONE 'UTC'), '[]')
  );
END $$;

