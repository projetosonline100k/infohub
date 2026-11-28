-- Entrega de acesso pelo WhatsApp (28/11/2026, Davi: "o Hub avisa o Instalingo da compra, o Instalingo verifica o acesso, retorna para o Hub e manda o usuário").
-- Robô: scripts/entrega_acesso.py (no servidor). Contrato com o sistema do produto: docs/INSTALINGO_ACESSO.md. O link de acesso nunca é guardado aqui.

-- Configuração por produto. A chave é segredo: sem acesso nenhum pelo app.
CREATE TABLE public.entrega_acesso_config (
  produto_id uuid PRIMARY KEY REFERENCES public.produtos_cliente(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT false,
  url text CHECK (url IS NULL OR url ~ '^https://'),
  chave text NOT NULL,
  mensagem_ativar text NOT NULL,
  mensagem_entrar text NOT NULL,
  ativada_em timestamptz,
  CHECK (NOT ativo OR (url IS NOT NULL AND ativada_em IS NOT NULL))
);
ALTER TABLE public.entrega_acesso_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entrega_acesso_config FROM anon, authenticated;

-- "Ativada desde": só compra recebida depois de ligar entra.
CREATE OR REPLACE FUNCTION public.entrega_acesso_ativada() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.ativo AND (TG_OP = 'INSERT' OR NOT OLD.ativo) THEN NEW.ativada_em := now(); END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER entrega_acesso_ativada BEFORE INSERT OR UPDATE ON public.entrega_acesso_config FOR EACH ROW EXECUTE FUNCTION public.entrega_acesso_ativada();

-- Uma entrega por comprador.
CREATE TABLE public.entregas_acesso (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES public.produtos_cliente(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  user_id uuid,
  transacao_id text NOT NULL,
  email text NOT NULL,
  nome text,
  telefone text,
  teste boolean NOT NULL DEFAULT false,
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'enviando', 'enviado', 'falhou', 'cancelado')),
  situacao text CHECK (situacao IN ('ativar', 'entrar')),
  tentativas integer NOT NULL DEFAULT 0,
  proxima_em timestamptz NOT NULL DEFAULT now(),
  erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  enviado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX entregas_acesso_transacao_uq ON public.entregas_acesso (produto_id, transacao_id) WHERE NOT teste;
CREATE UNIQUE INDEX entregas_acesso_comprador_uq ON public.entregas_acesso (produto_id, email) WHERE NOT teste AND estado <> 'cancelado';
CREATE INDEX entregas_acesso_fila_idx ON public.entregas_acesso (proxima_em) WHERE estado IN ('pendente', 'enviando');
ALTER TABLE public.entregas_acesso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entregas_acesso FROM anon, authenticated;
CREATE POLICY entregas_acesso_dono ON public.entregas_acesso FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public.entregas_acesso TO authenticated;

-- "Tentar de novo" (só o dono, só o que falhou).
CREATE OR REPLACE FUNCTION public.entrega_acesso_tentar_de_novo(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.entregas_acesso SET estado = 'pendente', tentativas = 0, proxima_em = now(), erro = NULL, atualizado_em = now()
   WHERE id = p_id AND user_id = auth.uid() AND estado = 'falhou';
  IF NOT FOUND THEN RAISE EXCEPTION 'não autorizado'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.entrega_acesso_tentar_de_novo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entrega_acesso_tentar_de_novo(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
