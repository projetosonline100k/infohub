-- Vendas da Cakto (21/12/2026, projeto Croche): o mesmo link de webhook do produto passa a aceitar a Cakto.
ALTER TABLE public.vendas_plataforma_eventos
  DROP CONSTRAINT vendas_plataforma_eventos_plataforma_check,
  ADD CONSTRAINT vendas_plataforma_eventos_plataforma_check CHECK (plataforma IN ('kiwify', 'hotmart', 'eduzz', 'cakto'));
