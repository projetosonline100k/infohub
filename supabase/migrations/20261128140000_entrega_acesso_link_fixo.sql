-- Entrega de acesso com link fixo (28/11/2026, Davi: o Instalingo já cria o acesso na compra; o Hub espera uns 2 minutos e manda as boas-vindas
-- com o link de primeiro acesso, igual para todos). Com `link_fixo`, o robô não chama o sistema do produto.
ALTER TABLE public.entrega_acesso_config ADD COLUMN link_fixo text CHECK (link_fixo IS NULL OR link_fixo ~ '^https://');
ALTER TABLE public.entrega_acesso_config ADD COLUMN espera_seg integer NOT NULL DEFAULT 0 CHECK (espera_seg BETWEEN 0 AND 86400);
ALTER TABLE public.entrega_acesso_config DROP CONSTRAINT entrega_acesso_config_check;
ALTER TABLE public.entrega_acesso_config ADD CONSTRAINT entrega_acesso_config_check
  CHECK (NOT ativo OR ((url IS NOT NULL OR link_fixo IS NOT NULL) AND ativada_em IS NOT NULL));
NOTIFY pgrst, 'reload schema';
