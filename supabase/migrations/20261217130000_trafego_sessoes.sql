-- Tráfego mais rápido (17/12/2026): a tela baixava 20 mil eventos do quiz em 21 pedidos seguidos (vários segundos).
-- Agora vem uma linha por sessão (visitou, passo máximo, terminou, clicou na oferta, UTM da visita), num pedido só.
-- SECURITY INVOKER: vale a mesma RLS de quiz_eventos/quizzes (dono e equipe com acesso ao cliente).
CREATE FUNCTION public.trafego_sessoes(p_cliente uuid, p_de date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public SET statement_timeout = '20s' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('s', x.sessao, 't', x.t, 'v', x.v, 'u', x.u, 'p', x.p, 'f', x.f, 'c', x.c)), '[]'::jsonb)
  FROM (SELECT e.sessao, min(e.criado_em) t, bool_or(e.tipo = 'visita') v,
               (array_agg(e.utm ORDER BY e.criado_em DESC) FILTER (WHERE e.tipo = 'visita'))[1] u,
               max(e.passo) FILTER (WHERE e.tipo = 'passo') p, bool_or(e.tipo = 'fim') f, bool_or(e.tipo = 'cta') c
        FROM quiz_eventos e JOIN quizzes q ON q.id = e.quiz_id
        WHERE q.cliente_id = p_cliente AND q.status <> 'cancelado' AND e.criado_em >= p_de::timestamp AT TIME ZONE 'UTC'
        GROUP BY e.sessao) x
$$;
REVOKE ALL ON FUNCTION public.trafego_sessoes(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trafego_sessoes(uuid, date) TO authenticated;
