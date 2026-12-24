-- 24/12/2026: "Operação low ticket" (Davi testa vários produtos baratos e quer vê-los juntos: projetos, métricas e tráfego).
-- Um projeto entra na operação quando clientes.operacao = 'low_ticket'. Nada muda nas políticas: quem já edita o projeto edita a marca.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS operacao text;
ALTER TABLE public.clientes DROP CONSTRAINT IF EXISTS clientes_operacao_check;
ALTER TABLE public.clientes ADD CONSTRAINT clientes_operacao_check CHECK (operacao IS NULL OR operacao IN ('low_ticket'));
CREATE INDEX IF NOT EXISTS clientes_operacao_idx ON public.clientes (operacao) WHERE operacao IS NOT NULL;
