-- WhatsApp pela web (30/11/2026, Davi: "eu não vou conseguir ver na versão web?"). O navegador não fala com o WAHA nem tem a
-- chave: ele só põe o texto numa fila, e o servidor (scripts/whatsapp_web.py) envia. Só o dono do número usa, e só em conversa
-- que já existe. As fotos de perfil fazem o caminho contrário: a web pede, o servidor busca e guarda.
CREATE TABLE public.whatsapp_saida (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  conta text NOT NULL,
  chat_id text NOT NULL,
  texto text NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
  responder_a text,
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'enviando', 'enviado', 'falhou')),
  erro text,
  criada_em timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_saida_fila_idx ON public.whatsapp_saida (criada_em) WHERE estado IN ('pendente', 'enviando');
CREATE INDEX whatsapp_saida_dono_idx ON public.whatsapp_saida (user_id, criada_em DESC);

CREATE TABLE public.whatsapp_fotos (
  user_id uuid NOT NULL,
  conta text NOT NULL,
  chat_id text NOT NULL,
  foto text,                         -- JPEG em base64; NULL = sem foto visível
  pedida_em timestamptz NOT NULL DEFAULT now(),
  buscada_em timestamptz,
  PRIMARY KEY (user_id, conta, chat_id)
);
CREATE INDEX whatsapp_fotos_fila_idx ON public.whatsapp_fotos (pedida_em) WHERE buscada_em IS NULL OR pedida_em > buscada_em;

ALTER TABLE public.whatsapp_saida ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_fotos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_saida, public.whatsapp_fotos FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_saida TO authenticated;   -- para a tela acompanhar o envio; escrever, só pelas funções
CREATE POLICY dono_le ON public.whatsapp_saida FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE FUNCTION public.whatsapp_web_enviar(p_id uuid, p_conta text, p_chat text, p_texto text, p_responder_a text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_texto, ''), E' \t\r\n');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat) THEN
    RAISE EXCEPTION 'Só o dono do número responde por aqui';
  END IF;
  IF t = '' OR length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter de 1 a 4000 letras'; END IF;
  IF p_responder_a IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.id = p_responder_a AND m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat) THEN
    RAISE EXCEPTION 'A mensagem citada não é desta conversa';
  END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;   -- o mesmo pedido de novo não manda duas vezes
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.user_id = auth.uid() AND s.criada_em > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  DELETE FROM public.whatsapp_saida s WHERE s.user_id = auth.uid() AND s.criada_em < now() - interval '7 days';
  INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, responder_a) VALUES (p_id, auth.uid(), p_conta, p_chat, t, p_responder_a);
END; $$;

-- A tela desistiu de esperar: só cancela o que o servidor ainda não pegou. Devolve como ficou.
CREATE FUNCTION public.whatsapp_web_cancelar(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e text;
BEGIN
  UPDATE public.whatsapp_saida SET estado = 'falhou', erro = 'O servidor não pegou a mensagem a tempo', atualizada_em = now()
   WHERE id = p_id AND user_id = auth.uid() AND estado = 'pendente';
  SELECT estado INTO e FROM public.whatsapp_saida WHERE id = p_id AND user_id = auth.uid();
  RETURN e;
END; $$;

-- Devolve as fotos que já há e pede as que faltam (ou têm mais de 3 dias).
CREATE FUNCTION public.whatsapp_web_fotos(p_conta text, p_chats text[]) RETURNS TABLE (chat_id text, foto text, pronta boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  IF coalesce(array_length(p_chats, 1), 0) > 60 THEN RAISE EXCEPTION 'No máximo 60 de cada vez'; END IF;
  INSERT INTO public.whatsapp_fotos AS f (user_id, conta, chat_id)
  SELECT auth.uid(), p_conta, c FROM unnest(p_chats) AS c
   WHERE EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = c)
   GROUP BY c
  ON CONFLICT (user_id, conta, chat_id) DO UPDATE SET pedida_em = now() WHERE f.buscada_em < now() - interval '3 days' AND f.pedida_em <= f.buscada_em;
  RETURN QUERY SELECT f.chat_id, f.foto, f.buscada_em IS NOT NULL FROM public.whatsapp_fotos f
    WHERE f.user_id = auth.uid() AND f.conta = p_conta AND f.chat_id = ANY (p_chats);
END; $$;

REVOKE ALL ON FUNCTION public.whatsapp_web_enviar(uuid, text, text, text, text), public.whatsapp_web_cancelar(uuid), public.whatsapp_web_fotos(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_enviar(uuid, text, text, text, text), public.whatsapp_web_cancelar(uuid), public.whatsapp_web_fotos(text, text[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
