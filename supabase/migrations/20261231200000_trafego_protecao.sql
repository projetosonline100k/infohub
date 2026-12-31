-- Regra "proteger" do Tráfego (31/12/2026): por enquanto SÓ SIMULA o que reduziria/desligaria (supabase/functions/_shared/protecaoTrafego.ts).
ALTER TABLE public.trafego_regras DROP CONSTRAINT IF EXISTS trafego_regras_tipo_check;
ALTER TABLE public.trafego_regras ADD CONSTRAINT trafego_regras_tipo_check CHECK (tipo IN ('escalar', 'recuar', 'proteger'));
ALTER TABLE public.trafego_regras ADD COLUMN IF NOT EXISTS teste_reduzir numeric NOT NULL DEFAULT 45 CHECK (teste_reduzir > 0);
ALTER TABLE public.trafego_regras ADD COLUMN IF NOT EXISTS teste_desligar numeric NOT NULL DEFAULT 60 CHECK (teste_desligar > 0);
ALTER TABLE public.trafego_regras ADD COLUMN IF NOT EXISTS checkout_folga numeric NOT NULL DEFAULT 1.5 CHECK (checkout_folga >= 1);

CREATE TABLE IF NOT EXISTS public.trafego_simulacoes (
  regra_id uuid NOT NULL REFERENCES public.trafego_regras(id) ON DELETE CASCADE,
  dia date NOT NULL,
  ref text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('reduzir', 'desligar')),
  nome text NOT NULL,
  fase text NOT NULL,
  motivo text NOT NULL,
  verba numeric NOT NULL,
  novo numeric,
  vendas_no_momento integer NOT NULL DEFAULT 0,
  vendas_depois integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (regra_id, dia, ref, acao)
);
ALTER TABLE public.trafego_simulacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY dono_le ON public.trafego_simulacoes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.trafego_regras r WHERE r.id = regra_id AND r.user_id = auth.uid()));

INSERT INTO public.trafego_regras (user_id, cliente_id, conta_ref, nome, tipo, roas_min, gasto_min)
SELECT c.user_id, c.id, 'act_1102854339419770', 'Proteger verba (só simulação)', 'proteger', 1.5, 20
FROM public.clientes c WHERE c.id = 'd0e6831a-e0a5-49d4-9c14-86278e7fc3ff'
  AND NOT EXISTS (SELECT 1 FROM public.trafego_regras r WHERE r.tipo = 'proteger' AND r.cliente_id = c.id);

SELECT cron.schedule('trafego-protecao', '17 * * * *', $$
  SELECT net.http_post(
    url := 'https://ucjyobemrxqfcoopkcgb.supabase.co/functions/v1/facebook-ads/protecao',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dalila-chave',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dalila_publicar')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$);
