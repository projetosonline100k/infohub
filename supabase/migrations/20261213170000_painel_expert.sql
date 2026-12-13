-- Painel da expert (13/12/2026, Davi: "um dash para compartilhar com a Mariah, a expert: tráfego, páginas e atividades").
-- A expert entra com login próprio (convite de uso único, como os embaixadores) e só enxerga o projeto dela por estas
-- funções: números de tráfego e do quiz (só leitura, sem e-mail/telefone de comprador; do nome, só o primeiro) e as
-- atividades do projeto (ver, criar, editar, mover, concluir, apagar). Nunca recebe acesso direto às tabelas.

CREATE TABLE public.painel_expert (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,          -- dono do projeto
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  nome text NOT NULL,
  email text NOT NULL,
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,             -- conta da expert
  convite uuid DEFAULT gen_random_uuid(),                                    -- vira NULL quando a conta é criada
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX painel_expert_convite_idx ON public.painel_expert (convite) WHERE convite IS NOT NULL;
CREATE UNIQUE INDEX painel_expert_conta_idx ON public.painel_expert (auth_user_id) WHERE auth_user_id IS NOT NULL;
ALTER TABLE public.painel_expert ENABLE ROW LEVEL SECURITY;
CREATE POLICY dono_tudo ON public.painel_expert FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.painel_expert TO authenticated;

-- ===== Convite
CREATE FUNCTION public.expert_convite_info(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nome', e.nome, 'email', e.email, 'projeto', c.nome_especialista)
  FROM painel_expert e JOIN clientes c ON c.id = e.cliente_id
  WHERE e.convite = p_token AND e.auth_user_id IS NULL AND e.ativo
$$;

CREATE FUNCTION public.expert_aceitar_convite(p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ex painel_expert; mail text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre primeiro' USING ERRCODE = '42501'; END IF;
  SELECT lower(email) INTO mail FROM auth.users WHERE id = auth.uid();
  SELECT * INTO ex FROM painel_expert WHERE convite = p_token AND auth_user_id IS NULL AND ativo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Convite inválido ou já usado' USING ERRCODE = 'P0002'; END IF;
  IF mail IS DISTINCT FROM lower(ex.email) THEN RAISE EXCEPTION 'Use o e-mail do convite (%)', ex.email USING ERRCODE = '42501'; END IF;
  UPDATE painel_expert SET auth_user_id = auth.uid(), convite = NULL WHERE id = ex.id;
  RETURN jsonb_build_object('ok', true);
END $$;

-- Projeto da expert logada (NULL = não é expert ou foi desligada).
CREATE FUNCTION public.expert_cliente() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cliente_id FROM painel_expert WHERE auth_user_id = auth.uid() AND ativo LIMIT 1
$$;

CREATE FUNCTION public.expert_eu() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nome', e.nome, 'projeto', c.nome_especialista)
  FROM painel_expert e JOIN clientes c ON c.id = e.cliente_id
  WHERE e.auth_user_id = auth.uid() AND e.ativo
$$;

-- ===== Tráfego e quiz (só leitura). Os mesmos dados que a aba Tráfego do dono lê, para a tela calcular igual.
CREATE FUNCTION public.expert_dados(p_dias integer DEFAULT 62) RETURNS jsonb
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

-- ===== Atividades do projeto
CREATE FUNCTION public.expert_atividades() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE cli uuid := expert_cliente();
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

-- Cria (p->>'id' vazio) ou altera uma atividade. Campos: titulo, descricao, status (chave de uma coluna do projeto),
-- vence (yyyy-mm-dd ou null), responsavel, prioridade (media/alta), ordem. Ir para a coluna de conclusão conclui; sair dela reabre.
CREATE FUNCTION public.expert_atividade_salvar(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cli uuid := expert_cliente();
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

CREATE FUNCTION public.expert_atividade_apagar(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cli uuid := expert_cliente();
BEGIN
  IF cli IS NULL THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  UPDATE atividades SET deleted_at = now() WHERE id = p_id AND cliente_id = cli AND deleted_at IS NULL;
END $$;

REVOKE ALL ON FUNCTION public.expert_convite_info(uuid), public.expert_aceitar_convite(uuid), public.expert_cliente(), public.expert_eu(),
  public.expert_dados(integer), public.expert_atividades(), public.expert_atividade_salvar(jsonb), public.expert_atividade_apagar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expert_convite_info(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expert_aceitar_convite(uuid), public.expert_eu(), public.expert_dados(integer),
  public.expert_atividades(), public.expert_atividade_salvar(jsonb), public.expert_atividade_apagar(uuid) TO authenticated;
