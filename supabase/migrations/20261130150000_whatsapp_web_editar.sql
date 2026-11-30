-- Editar a mensagem enviada, também pela web (30/11/2026, Davi mandou um nome errado: "preciso ter a opção de editar rápido").
-- Vai pela mesma fila: o servidor edita no WhatsApp e só então muda o texto guardado. O WhatsApp aceita até 15 minutos.
ALTER TABLE public.whatsapp_mensagens ADD COLUMN IF NOT EXISTS editada_em timestamptz;
ALTER TABLE public.whatsapp_saida ADD COLUMN IF NOT EXISTS editar_id text;

CREATE FUNCTION public.whatsapp_web_editar(p_id uuid, p_conta text, p_chat text, p_mensagem text, p_texto text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_texto, ''), E' \t\r\n');
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens m
       WHERE m.id = p_mensagem AND m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat AND m.de_mim AND m.tipo = 'texto') THEN
    RAISE EXCEPTION 'Só dá para editar uma mensagem de texto sua';
  END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.id = p_mensagem AND m.enviada_em < now() - interval '15 minutes') THEN
    RAISE EXCEPTION 'A mensagem passou dos 15 minutos que o WhatsApp deixa editar';
  END IF;
  IF t = '' OR length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter de 1 a 4000 letras'; END IF;
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.user_id = auth.uid() AND s.criada_em > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, editar_id) VALUES (p_id, auth.uid(), p_conta, p_chat, t, p_mensagem);
END; $$;
REVOKE ALL ON FUNCTION public.whatsapp_web_editar(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_editar(uuid, text, text, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
