-- Regra "recuar" do Tráfego (31/12/2026, Davi): verba aumentada com ROAS abaixo do mínimo volta ao valor de antes.
-- Lógica em supabase/functions/_shared/recuoTrafego.ts; roda de hora em hora (facebook-ads/recuo).
ALTER TABLE public.trafego_regras DROP CONSTRAINT IF EXISTS trafego_regras_tipo_check;
ALTER TABLE public.trafego_regras ADD CONSTRAINT trafego_regras_tipo_check CHECK (tipo IN ('escalar', 'recuar'));
ALTER TABLE public.trafego_regras ADD COLUMN IF NOT EXISTS roas_min numeric NOT NULL DEFAULT 1.5 CHECK (roas_min > 0);
ALTER TABLE public.trafego_regras ADD COLUMN IF NOT EXISTS gasto_min numeric NOT NULL DEFAULT 20 CHECK (gasto_min > 0);

-- Última verba vista de cada campanha/conjunto, e o aumento que está sendo vigiado.
CREATE TABLE IF NOT EXISTS public.trafego_verbas (
  regra_id uuid NOT NULL REFERENCES public.trafego_regras(id) ON DELETE CASCADE,
  nivel text NOT NULL CHECK (nivel IN ('campanha', 'conjunto')),
  ref text NOT NULL,
  nome text NOT NULL,
  verba numeric NOT NULL,
  antes numeric,
  aumentou_em date,
  gasto_base numeric NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (regra_id, nivel, ref)
);
ALTER TABLE public.trafego_verbas ENABLE ROW LEVEL SECURITY;
CREATE POLICY dono_le ON public.trafego_verbas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.trafego_regras r WHERE r.id = regra_id AND r.user_id = auth.uid()));

-- Leitura Speed: ROAS mínimo 1,5, julga a partir de R$ 20 gastos depois do aumento.
INSERT INTO public.trafego_regras (user_id, cliente_id, conta_ref, nome, tipo, roas_min, gasto_min)
SELECT c.user_id, c.id, 'act_1102854339419770', 'Recuar: aumento com ROAS abaixo de 1,5 volta ao valor de antes', 'recuar', 1.5, 20
FROM public.clientes c WHERE c.id = 'd0e6831a-e0a5-49d4-9c14-86278e7fc3ff'
  AND NOT EXISTS (SELECT 1 FROM public.trafego_regras r WHERE r.tipo = 'recuar' AND r.cliente_id = c.id);

-- De hora em hora (minuto 7).
SELECT cron.schedule('trafego-recuo', '7 * * * *', $$
  SELECT net.http_post(
    url := 'https://ucjyobemrxqfcoopkcgb.supabase.co/functions/v1/facebook-ads/recuo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dalila-chave',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dalila_publicar')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$);
