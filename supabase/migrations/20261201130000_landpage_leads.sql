-- Contatos da land page (01/12/2026, Davi: o botão "Ver planos" pede nome, WhatsApp e e-mail antes de mostrar os planos).
-- Entram só pelo RPC (anon) com a página no ar, um por sessão; o plano escolhido completa a mesma linha. Cada contato vai para o CRM do projeto.
CREATE TABLE public.landpage_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  landpage_id uuid NOT NULL REFERENCES public.landpages(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  user_id uuid,
  sessao uuid NOT NULL,
  nome text NOT NULL CHECK (length(nome) BETWEEN 2 AND 200),
  email text NOT NULL CHECK (length(email) <= 200),
  whatsapp text NOT NULL CHECK (whatsapp ~ '^[0-9]{10,15}$'),
  plano text CHECK (length(plano) <= 100),
  utm jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX landpage_leads_unico ON public.landpage_leads (landpage_id, sessao);
CREATE INDEX landpage_leads_lp_idx ON public.landpage_leads (landpage_id, criado_em DESC);

ALTER TABLE public.landpage_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.landpage_leads FROM anon, authenticated;
CREATE TRIGGER team_stamp_owner BEFORE INSERT OR UPDATE ON public.landpage_leads FOR EACH ROW EXECUTE FUNCTION public.team_stamp_owner();
CREATE POLICY team_grant_acessar ON public.landpage_leads FOR SELECT TO authenticated
  USING (public.team_row_allowed('landpage_leads', to_jsonb(landpage_leads.*), 'conteudo', 'acessar'));
GRANT SELECT ON public.landpage_leads TO authenticated;

CREATE OR REPLACE FUNCTION public.landpage_lead(p_slug text, p_sessao uuid, p_nome text, p_email text, p_whatsapp text, p_plano text DEFAULT NULL, p_utm jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l record;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_zap text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
BEGIN
  IF p_sessao IS NULL OR length(v_nome) NOT BETWEEN 2 AND 200 OR length(v_email) > 200 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR v_zap !~ '^[0-9]{10,15}$' THEN RETURN false; END IF;
  SELECT id, cliente_id INTO l FROM landpages WHERE slug = p_slug AND status = 'publicado';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO landpage_leads (landpage_id, cliente_id, sessao, nome, email, whatsapp, plano, utm)
  VALUES (l.id, l.cliente_id, p_sessao, v_nome, v_email, v_zap, nullif(left(btrim(coalesce(p_plano, '')), 100), ''),
          CASE WHEN jsonb_typeof(p_utm) = 'object' AND length(p_utm::text) <= 2000 THEN p_utm END)
  ON CONFLICT (landpage_id, sessao) DO UPDATE
    SET nome = excluded.nome, email = excluded.email, whatsapp = excluded.whatsapp, plano = coalesce(excluded.plano, landpage_leads.plano), atualizado_em = now();
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.landpage_lead(text, uuid, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.landpage_lead(text, uuid, text, text, text, text, jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_da_landpage() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM crm_registrar(NEW.cliente_id, NEW.nome, NEW.whatsapp, NEW.email, NULL, 'landpage', 'novo', 'landpage',
                          'Deixou o contato na land page' || coalesce(' (plano ' || NEW.plano || ')', ''), NULL, NEW.criado_em);
  ELSIF NEW.plano IS DISTINCT FROM OLD.plano AND NEW.plano IS NOT NULL THEN
    PERFORM crm_registrar(NEW.cliente_id, NEW.nome, NEW.whatsapp, NEW.email, NULL, 'landpage', NULL, 'landpage', 'Escolheu o plano ' || NEW.plano);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;   -- o CRM nunca atrapalha o contato
END $$;
CREATE TRIGGER crm_da_landpage AFTER INSERT OR UPDATE OF plano ON public.landpage_leads FOR EACH ROW EXECUTE FUNCTION public.crm_da_landpage();

NOTIFY pgrst, 'reload schema';
