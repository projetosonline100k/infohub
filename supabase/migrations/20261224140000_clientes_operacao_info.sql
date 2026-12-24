-- 24/12/2026: ficha de cada projeto da Operação low ticket (página de venda, checkout, Pixel, preço). Só informação para consulta na tela.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS operacao_info jsonb NOT NULL DEFAULT '{}'::jsonb;
