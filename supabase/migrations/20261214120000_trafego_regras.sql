-- Regras automáticas do Tráfego (14/12/2026). Davi: "passou 3 dias vendendo e com lucro, aumenta 30%, 00:00".
-- Roda no servidor (pg_cron → facebook-ads/regras), mesmo com o Mac desligado. Cada verba mudada entra em ads_acoes
-- (aparece no histórico do Tráfego com "regra automática"). Lógica em supabase/functions/_shared/regrasTrafego.ts.
CREATE TABLE public.trafego_regras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  conta_ref text NOT NULL,
  nome text NOT NULL,
  tipo text NOT NULL DEFAULT 'escalar' CHECK (tipo IN ('escalar')),
  dias integer NOT NULL DEFAULT 3 CHECK (dias BETWEEN 1 AND 14),
  aumento_pct numeric NOT NULL DEFAULT 30 CHECK (aumento_pct > 0 AND aumento_pct <= 100),
  teto_verba numeric CHECK (teto_verba IS NULL OR teto_verba > 0),   -- verba diária máxima que a regra pode dar (por campanha/conjunto)
  ativa boolean NOT NULL DEFAULT true,
  ultima_execucao timestamptz,
  ultimo_resultado jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.trafego_regras ENABLE ROW LEVEL SECURITY;
CREATE POLICY dono_tudo ON public.trafego_regras FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Instalingo: +30% para quem vendeu com lucro nos 3 dias anteriores.
INSERT INTO public.trafego_regras (user_id, cliente_id, conta_ref, nome, dias, aumento_pct)
SELECT c.user_id, c.id, 'act_981372650047496', 'Escalar: 3 dias vendendo com lucro → +30%', 3, 30
FROM public.clientes c WHERE c.id = '09d84886-647f-4daf-932f-b9e3878d1907';

-- Todo dia às 00:00 de Brasília (03:00 UTC).
SELECT cron.schedule('trafego-regras', '0 3 * * *', $$
  SELECT net.http_post(
    url := 'https://ucjyobemrxqfcoopkcgb.supabase.co/functions/v1/facebook-ads/regras',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dalila-chave',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dalila_publicar')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$);
