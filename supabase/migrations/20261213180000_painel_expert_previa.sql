-- Prévia do dono (13/12/2026, Davi: "eu consigo ver a visualização dela?"): as funções expert_* aceitam p_expert
-- (id em painel_expert). Só vale para o dono daquele painel; a expert continua sem passar nada (usa a própria conta).
DROP FUNCTION public.expert_eu(); DROP FUNCTION public.expert_dados(integer); DROP FUNCTION public.expert_atividades();
DROP FUNCTION public.expert_atividade_salvar(jsonb); DROP FUNCTION public.expert_atividade_apagar(uuid); DROP FUNCTION public.expert_cliente();

CREATE FUNCTION public.expert_cliente(p_expert uuid DEFAULT NULL) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cliente_id FROM painel_expert
  WHERE ativo AND CASE WHEN p_expert IS NULL THEN auth_user_id = auth.uid() ELSE id = p_expert AND user_id = auth.uid() END
  LIMIT 1
$$;

CREATE FUNCTION public.expert_eu(p_expert uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nome', e.nome, 'projeto', c.nome_especialista)
  FROM painel_expert e JOIN clientes c ON c.id = e.cliente_id
  WHERE e.ativo AND CASE WHEN p_expert IS NULL THEN e.auth_user_id = auth.uid() ELSE e.id = p_expert AND e.user_id = auth.uid() END
$$;


CREATE FUNCTION public.expert_dados(p_dias integer DEFAULT 62, p_expert uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '20s' AS $$
DECLARE
  cli uuid := expert_cliente(p_expert);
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

CREATE FUNCTION public.expert_atividades(p_expert uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cli uuid := expert_cliente(p_expert);
BEGIN
  IF cli IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'colunas', coalesce((SELECT jsonb_agg(jsonb_build_object('chave', c.status_key, 'nome', c.nome, 'conclusao', c.eh_conclusao) ORDER BY c.ordem)
      FROM colunas_atividade c WHERE c.cliente_id = cli), '[]'),
    'atividades', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'titulo', a.titulo, 'descricao', a.descricao, 'status', a.status, 'concluida', a.concluida,
        'vence', a.data_vencimento, 'responsavel', a.responsavel_nome, 'prioridade', a.prioridade, 'ordem', a.ordem, 'criada_em', a.created_at, 'concluida_em', a.concluida_em)
        ORDER BY a.ordem, a.created_at)
      FROM atividades a WHERE a.cliente_id = cli AND a.deleted_at IS NULL
        AND (NOT a.concluida OR a.concluida_em IS NULL OR a.concluida_em > now() - interval '30 days')), '[]')
  );
END $$;

CREATE FUNCTION public.expert_atividade_salvar(p jsonb, p_expert uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cli uuid := expert_cliente(p_expert);
  dono uuid;
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_status text;
  v_fim boolean;
BEGIN
  IF cli IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  SELECT user_id INTO dono FROM clientes WHERE id = cli;
  IF p ? 'status' THEN
    SELECT status_key, eh_conclusao INTO v_status, v_fim FROM colunas_atividade WHERE cliente_id = cli AND status_key = p->>'status';
    IF v_status IS NULL THEN RAISE EXCEPTION 'Coluna inválida' USING ERRCODE = '22023'; END IF;
  END IF;
  IF p ? 'titulo' AND length(btrim(coalesce(p->>'titulo', ''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Título vazio' USING ERRCODE = '22023'; END IF;
  IF p ? 'prioridade' AND coalesce(p->>'prioridade', '') NOT IN ('media', 'alta') THEN RAISE EXCEPTION 'Prioridade inválida' USING ERRCODE = '22023'; END IF;

  IF v_id IS NULL THEN
    IF v_status IS NULL THEN
      SELECT status_key, eh_conclusao INTO v_status, v_fim FROM colunas_atividade WHERE cliente_id = cli AND NOT eh_conclusao ORDER BY ordem LIMIT 1;
    END IF;
    INSERT INTO atividades (cliente_id, user_id, titulo, descricao, status, concluida, data_vencimento, responsavel_nome, prioridade, ordem)
    VALUES (cli, dono, btrim(p->>'titulo'), nullif(left(coalesce(p->>'descricao', ''), 5000), ''), v_status, coalesce(v_fim, false),
            nullif(p->>'vence', '')::date, nullif(left(btrim(coalesce(p->>'responsavel', '')), 100), ''), coalesce(p->>'prioridade', 'media'),
            coalesce((p->>'ordem')::int, (SELECT coalesce(max(ordem), 0) + 1 FROM atividades WHERE cliente_id = cli AND status = v_status AND deleted_at IS NULL)))
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;

  UPDATE atividades a SET
    titulo = CASE WHEN p ? 'titulo' THEN btrim(p->>'titulo') ELSE a.titulo END,
    descricao = CASE WHEN p ? 'descricao' THEN nullif(left(coalesce(p->>'descricao', ''), 5000), '') ELSE a.descricao END,
    status = coalesce(v_status, a.status),
    concluida = CASE WHEN v_status IS NOT NULL THEN v_fim ELSE a.concluida END,
    data_vencimento = CASE WHEN p ? 'vence' THEN nullif(p->>'vence', '')::date ELSE a.data_vencimento END,
    responsavel_nome = CASE WHEN p ? 'responsavel' THEN nullif(left(btrim(coalesce(p->>'responsavel', '')), 100), '') ELSE a.responsavel_nome END,
    prioridade = coalesce(p->>'prioridade', a.prioridade),
    ordem = coalesce((p->>'ordem')::int, a.ordem)
  WHERE a.id = v_id AND a.cliente_id = cli AND a.deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Atividade não encontrada' USING ERRCODE = 'P0002'; END IF;
  RETURN v_id;
END $$;

CREATE FUNCTION public.expert_atividade_apagar(p_id uuid, p_expert uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cli uuid := expert_cliente(p_expert);
BEGIN
  IF cli IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  UPDATE atividades SET deleted_at = now() WHERE id = p_id AND cliente_id = cli AND deleted_at IS NULL;
END $$;

REVOKE ALL ON FUNCTION public.expert_cliente(uuid), public.expert_eu(uuid), public.expert_dados(integer, uuid), public.expert_atividades(uuid),
  public.expert_atividade_salvar(jsonb, uuid), public.expert_atividade_apagar(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expert_eu(uuid), public.expert_dados(integer, uuid), public.expert_atividades(uuid),
  public.expert_atividade_salvar(jsonb, uuid), public.expert_atividade_apagar(uuid, uuid) TO authenticated;
