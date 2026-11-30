-- Mensagens prontas e arquivos de sempre do WhatsApp (30/11/2026, Davi: "o vídeo é uma coisa que eu sempre vou ficar mandando,
-- ou uma mensagem pronta"). Texto, arquivo ou os dois, por número e só do dono. O arquivo fica em área privada; no envio, o
-- navegador gera um endereço temporário. "servidor:<nome>" é arquivo posto direto no servidor (só quem administra o banco cria).
CREATE TABLE public.whatsapp_prontas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  conta text NOT NULL,
  titulo text NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 80),
  texto text CHECK (length(texto) <= 4000),
  arquivo_path text,
  arquivo_nome text,
  arquivo_tipo text,
  arquivo_tamanho bigint CHECK (arquivo_tamanho BETWEEN 1 AND 52428800),
  criada_em timestamptz NOT NULL DEFAULT now(),
  CHECK (coalesce(btrim(texto), '') <> '' OR arquivo_path IS NOT NULL)
);
CREATE INDEX whatsapp_prontas_dono_idx ON public.whatsapp_prontas (user_id, conta, titulo);
ALTER TABLE public.whatsapp_prontas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_prontas FROM anon, authenticated;
GRANT SELECT, DELETE ON public.whatsapp_prontas TO authenticated;
GRANT INSERT (conta, titulo, texto, arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho) ON public.whatsapp_prontas TO authenticated;
GRANT UPDATE (titulo, texto, arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho) ON public.whatsapp_prontas TO authenticated;
CREATE POLICY dono ON public.whatsapp_prontas TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- pela tela, o arquivo só pode apontar para a pasta da própria pessoa
CREATE FUNCTION public.whatsapp_pronta_confere() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.arquivo_path IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.arquivo_path IS DISTINCT FROM OLD.arquivo_path)
     AND NEW.arquivo_path !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$') THEN
    RAISE EXCEPTION 'Arquivo fora da sua pasta';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER whatsapp_pronta_confere BEFORE INSERT OR UPDATE ON public.whatsapp_prontas FOR EACH ROW EXECUTE FUNCTION public.whatsapp_pronta_confere();

INSERT INTO storage.buckets (id, name, public, file_size_limit) VALUES ('whatsapp-prontas', 'whatsapp-prontas', false, 52428800) ON CONFLICT (id) DO NOTHING;
CREATE POLICY whatsapp_prontas_le ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'whatsapp-prontas' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY whatsapp_prontas_poe ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'whatsapp-prontas' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY whatsapp_prontas_tira ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'whatsapp-prontas' AND (storage.foldername(name))[1] = auth.uid()::text);

ALTER TABLE public.whatsapp_saida ADD COLUMN arquivo jsonb;
ALTER TABLE public.whatsapp_saida DROP CONSTRAINT whatsapp_saida_texto_check;
ALTER TABLE public.whatsapp_saida ADD CONSTRAINT whatsapp_saida_texto_check CHECK (length(texto) <= 4000 AND (arquivo IS NOT NULL OR length(texto) >= 1));

CREATE FUNCTION public.whatsapp_web_enviar_pronta(p_id uuid, p_conta text, p_chat text, p_pronta uuid, p_legenda text DEFAULT NULL, p_url text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_legenda, ''), E' \t\r\n'); a public.whatsapp_prontas; v_arquivo jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (
       EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat)
    OR (p_chat ~ '^55[0-9]{10,11}@c\.us$' AND public.whatsapp_web_contato_do_projeto(p_conta, split_part(p_chat, '@', 1)))) THEN
    RAISE EXCEPTION 'Só o dono do número responde por aqui';
  END IF;
  SELECT * INTO a FROM public.whatsapp_prontas x WHERE x.id = p_pronta AND x.user_id = auth.uid() AND x.conta = p_conta AND x.arquivo_path IS NOT NULL;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Só dá para mandar um arquivo salvo neste número'; END IF;
  IF length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter até 4000 letras'; END IF;
  IF a.arquivo_path LIKE 'servidor:%' THEN
    v_arquivo := jsonb_build_object('origem', 'servidor', 'ficheiro', substr(a.arquivo_path, 10));
  ELSE
    IF p_url IS NULL OR strpos(p_url, 'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/' || a.arquivo_path || '?') <> 1 THEN
      RAISE EXCEPTION 'Só dá para mandar o arquivo guardado no Hub';
    END IF;
    v_arquivo := jsonb_build_object('origem', 'link', 'url', p_url);
  END IF;
  v_arquivo := v_arquivo || jsonb_build_object('tipo', coalesce(a.arquivo_tipo, 'application/octet-stream'), 'nome', coalesce(a.arquivo_nome, 'arquivo'));
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.user_id = auth.uid() AND s.criada_em > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, arquivo) VALUES (p_id, auth.uid(), p_conta, p_chat, t, v_arquivo);
END; $$;
REVOKE ALL ON FUNCTION public.whatsapp_web_enviar_pronta(uuid, text, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_enviar_pronta(uuid, text, text, uuid, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
