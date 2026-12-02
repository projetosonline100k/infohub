-- ZapCut (02/12/2026): produto à parte do Hub. A pessoa manda o vídeo no WhatsApp, escolhe o estilo e recebe editado, usando o Claude dela.
-- Quem usa o ZapCut NÃO tem conta no Hub: o acesso é só pelo link secreto que o número manda no WhatsApp dela. Por isso as tabelas
-- não têm nenhuma policy (ninguém do app lê direto) e a página fala apenas com as funções zapcut_*. Quem escreve é o serviço no servidor.

CREATE TABLE public.zapcut_contas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telefone text NOT NULL UNIQUE,
  chat_id text NOT NULL,
  nome text,
  token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
  -- 'chave' = a chave da API da Anthropic da própria pessoa; 'casa' = o Claude do servidor (só liberado por script, para o dono testar)
  cerebro text NOT NULL DEFAULT 'chave' CHECK (cerebro IN ('chave', 'casa')),
  chave_segredo uuid,           -- id do segredo no Vault; a chave em si nunca fica nesta tabela
  chave_final text,             -- últimos 4 caracteres, só para a pessoa reconhecer
  chave_erro text,
  modelo text NOT NULL DEFAULT 'claude-opus-5-5' CHECK (modelo IN ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5')),
  bloqueada boolean NOT NULL DEFAULT false,
  criada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.zapcut_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conta_id uuid NOT NULL REFERENCES public.zapcut_contas(id) ON DELETE CASCADE,
  estado text NOT NULL DEFAULT 'aguardando_claude'
    CHECK (estado IN ('aguardando_claude', 'aguardando_estilo', 'na_fila', 'editando', 'enviando', 'pronto', 'erro', 'cancelado', 'expirado')),
  estilo text CHECK (estilo IN ('destaque', 'limpo', 'impacto', 'cortes')),
  pedido text NOT NULL DEFAULT '',
  versao integer NOT NULL DEFAULT 1,
  duracao numeric,
  duracao_final numeric,
  mensagem text,
  plano jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX zapcut_videos_conta ON public.zapcut_videos (conta_id, criado_em DESC);
CREATE INDEX zapcut_videos_fila ON public.zapcut_videos (estado, atualizado_em) WHERE estado IN ('aguardando_claude', 'na_fila');

CREATE TABLE public.zapcut_mensagens (
  id text PRIMARY KEY,          -- id do WhatsApp (o mesmo aviso pode chegar duas vezes)
  conta_id uuid NOT NULL REFERENCES public.zapcut_contas(id) ON DELETE CASCADE,
  de_mim boolean NOT NULL,
  texto text NOT NULL DEFAULT '',
  criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX zapcut_mensagens_conta ON public.zapcut_mensagens (conta_id, criada_em DESC);

CREATE TABLE public.zapcut_config (chave text PRIMARY KEY, valor text NOT NULL);

ALTER TABLE public.zapcut_contas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zapcut_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zapcut_mensagens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zapcut_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zapcut_contas, public.zapcut_videos, public.zapcut_mensagens, public.zapcut_config FROM anon, authenticated;

-- O número do ZapCut, para o botão da página pública.
CREATE FUNCTION public.zapcut_publico() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('numero', (SELECT valor FROM public.zapcut_config WHERE chave = 'numero'))
$$;

CREATE FUNCTION public.zapcut_painel(p_token text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.zapcut_contas;
BEGIN
  SELECT * INTO c FROM public.zapcut_contas WHERE token = p_token AND NOT bloqueada;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'nome', c.nome, 'telefone_final', right(c.telefone, 4), 'modelo', c.modelo,
    'claude', jsonb_build_object('ligado', c.cerebro = 'casa' OR c.chave_segredo IS NOT NULL, 'casa', c.cerebro = 'casa', 'final', c.chave_final, 'erro', c.chave_erro),
    'numero', (SELECT valor FROM public.zapcut_config WHERE chave = 'numero'),
    'videos', coalesce((SELECT jsonb_agg(v ORDER BY v.criado_em DESC) FROM (
        SELECT estado, estilo, versao, duracao, duracao_final, mensagem, criado_em FROM public.zapcut_videos
         WHERE conta_id = c.id ORDER BY criado_em DESC LIMIT 20) v), '[]'::jsonb));
END $$;

CREATE FUNCTION public.zapcut_conectar_claude(p_token text, p_chave text, p_modelo text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.zapcut_contas; v_chave text := btrim(coalesce(p_chave, '')); v_id uuid;
BEGIN
  SELECT * INTO c FROM public.zapcut_contas WHERE token = p_token AND NOT bloqueada FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'link inválido'; END IF;
  IF p_modelo IS NOT NULL THEN UPDATE public.zapcut_contas SET modelo = p_modelo WHERE id = c.id; END IF;
  IF v_chave = '' THEN RETURN; END IF;     -- só trocou o modelo
  IF v_chave !~ '^sk-ant-api[0-9]{2}-[A-Za-z0-9_-]{20,}$' OR length(v_chave) > 400 THEN
    RAISE EXCEPTION 'isso não parece uma chave da API da Anthropic (começa com sk-ant-api)';
  END IF;
  v_id := vault.create_secret(v_chave, 'zapcut-' || c.id || '-' || gen_random_uuid());
  IF c.chave_segredo IS NOT NULL THEN DELETE FROM vault.secrets WHERE id = c.chave_segredo; END IF;
  UPDATE public.zapcut_contas SET chave_segredo = v_id, chave_final = right(v_chave, 4), chave_erro = NULL, cerebro = 'chave' WHERE id = c.id;
END $$;

CREATE FUNCTION public.zapcut_desconectar_claude(p_token text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.zapcut_contas;
BEGIN
  SELECT * INTO c FROM public.zapcut_contas WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'link inválido'; END IF;
  IF c.chave_segredo IS NOT NULL THEN DELETE FROM vault.secrets WHERE id = c.chave_segredo; END IF;
  UPDATE public.zapcut_contas SET chave_segredo = NULL, chave_final = NULL, chave_erro = NULL, cerebro = 'chave' WHERE id = c.id;
END $$;

REVOKE ALL ON FUNCTION public.zapcut_publico(), public.zapcut_painel(text), public.zapcut_conectar_claude(text, text, text), public.zapcut_desconectar_claude(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zapcut_publico(), public.zapcut_painel(text), public.zapcut_conectar_claude(text, text, text), public.zapcut_desconectar_claude(text) TO anon, authenticated;
