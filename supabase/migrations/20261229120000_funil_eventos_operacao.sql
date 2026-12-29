-- Passos das páginas de venda e de upsell da Operação low ticket (funil). Sem dado pessoal: sessão aleatória, passo e UTM.
CREATE TABLE IF NOT EXISTS public.funil_eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  sessao text NOT NULL CHECK (length(sessao) BETWEEN 8 AND 64),
  passo text NOT NULL CHECK (passo IN ('pagina_abriu','pagina_planos','checkout_basico','checkout_completo','insta_abriu','insta_sim','insta_nao','livros_abriu','livros_video','livros_oferta','livros_sim','livros_nao')),
  utm jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cliente_id, sessao, passo)
);
CREATE INDEX IF NOT EXISTS funil_eventos_cliente_dia_idx ON public.funil_eventos (cliente_id, criado_em);
ALTER TABLE public.funil_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.funil_eventos FROM anon, authenticated;
GRANT SELECT ON public.funil_eventos TO authenticated;
CREATE POLICY funil_dono_le ON public.funil_eventos FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clientes c WHERE c.id = funil_eventos.cliente_id AND c.user_id = auth.uid()));

-- única porta de escrita das páginas públicas: valida o projeto e ignora repetição
CREATE OR REPLACE FUNCTION public.funil_registrar(p_projeto uuid, p_sessao text, p_passo text, p_utm jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE limpa jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM clientes WHERE id = p_projeto AND operacao = 'low_ticket') THEN RETURN; END IF;
  SELECT coalesce(jsonb_object_agg(k, left(v, 200)), '{}'::jsonb) INTO limpa
    FROM jsonb_each_text(CASE WHEN jsonb_typeof(p_utm) = 'object' THEN p_utm ELSE '{}'::jsonb END) AS t(k, v)
   WHERE k IN ('utm_source','utm_medium','utm_campaign','utm_content','utm_term');
  INSERT INTO funil_eventos (cliente_id, sessao, passo, utm) VALUES (p_projeto, p_sessao, p_passo, limpa)
  ON CONFLICT (cliente_id, sessao, passo) DO NOTHING;
EXCEPTION WHEN check_violation THEN RETURN;
END $$;
REVOKE ALL ON FUNCTION public.funil_registrar(uuid, text, text, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.funil_registrar(uuid, text, text, jsonb) TO anon, authenticated;
