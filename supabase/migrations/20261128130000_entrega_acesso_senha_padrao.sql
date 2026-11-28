-- Entrega de acesso com senha padrão (28/11/2026, Davi: "preciso que a senha padrão seja essa"): no lugar do link de ativação, a conta criada na
-- compra já vem com a senha padrão e a mensagem leva login e senha. A senha vem do sistema do produto (docs/INSTALINGO_ACESSO.md).
ALTER TABLE public.entrega_acesso_config RENAME COLUMN mensagem_ativar TO mensagem_nova;
ALTER TABLE public.entregas_acesso DROP CONSTRAINT entregas_acesso_situacao_check;
UPDATE public.entregas_acesso SET situacao = 'criada' WHERE situacao = 'ativar';
ALTER TABLE public.entregas_acesso ADD CONSTRAINT entregas_acesso_situacao_check CHECK (situacao IN ('criada', 'entrar'));
NOTIFY pgrst, 'reload schema';
