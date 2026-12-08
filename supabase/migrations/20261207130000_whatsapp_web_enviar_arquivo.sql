-- Foto, vídeo ou documento avulso pelo navegador (07/12/2026, Davi: "preciso conseguir subir imagens"). O navegador sobe o
-- arquivo na pasta da pessoa em whatsapp-prontas/<uid>/avulso/ e manda um endereço temporário; o servidor do WhatsApp
-- busca por ele (mesmo caminho das prontas). Mesmas travas do envio de pronta: só o dono do número e só arquivo do Hub.
CREATE FUNCTION public.whatsapp_web_enviar_arquivo(p_id uuid, p_conta text, p_chat text, p_caminho text, p_nome text, p_tipo text, p_legenda text DEFAULT NULL, p_url text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_legenda, ''), E' \t\r\n');
BEGIN
  IF auth.uid() IS NULL OR NOT (
       EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat)
    OR (p_chat ~ '^55[0-9]{10,11}@c\.us$' AND public.whatsapp_web_contato_do_projeto(p_conta, split_part(p_chat, '@', 1)))) THEN
    RAISE EXCEPTION 'Só o dono do número responde por aqui';
  END IF;
  IF p_caminho IS NULL OR p_caminho !~ ('^' || auth.uid()::text || '/avulso/[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$') THEN
    RAISE EXCEPTION 'Arquivo fora da sua pasta';
  END IF;
  IF p_url IS NULL OR strpos(p_url, 'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/sign/whatsapp-prontas/' || p_caminho || '?') <> 1 THEN
    RAISE EXCEPTION 'Só dá para mandar o arquivo guardado no Hub';
  END IF;
  IF length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter até 4000 letras'; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.user_id = auth.uid() AND s.criada_em > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, arquivo)
  VALUES (p_id, auth.uid(), p_conta, p_chat, t, jsonb_build_object('origem', 'link', 'url', p_url,
    'tipo', coalesce(nullif(left(p_tipo, 100), ''), 'application/octet-stream'), 'nome', coalesce(nullif(left(p_nome, 200), ''), 'arquivo')));
END; $$;
REVOKE ALL ON FUNCTION public.whatsapp_web_enviar_arquivo(uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_enviar_arquivo(uuid, text, text, text, text, text, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
