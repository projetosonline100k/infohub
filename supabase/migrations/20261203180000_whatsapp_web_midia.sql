-- Ver fotos, vídeos, áudios e documentos do WhatsApp pelo navegador (03/12/2026, Davi: "preciso conseguir ver imagens").
-- A mídia fica no servidor do WhatsApp. A web pede por mensagem, o servidor (scripts/whatsapp_web.py) sobe o arquivo
-- para uma pasta privada do dono no Storage e a tela abre com link temporário. O que subiu é apagado depois de 7 dias.
CREATE TABLE public.whatsapp_midia_web (
  mensagem_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  conta text NOT NULL,
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'pronta', 'erro')),
  caminho text,
  erro text,
  pedida_em timestamptz NOT NULL DEFAULT now(),
  pronta_em timestamptz
);
CREATE INDEX whatsapp_midia_web_fila_idx ON public.whatsapp_midia_web (pedida_em) WHERE estado = 'pendente';
ALTER TABLE public.whatsapp_midia_web ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_midia_web FROM anon, authenticated;

-- Pede a mídia de uma mensagem própria (ou diz como está o pedido). Erro pode ser pedido de novo depois de 10 s.
CREATE FUNCTION public.whatsapp_web_midia(p_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; p public.whatsapp_midia_web;
BEGIN
  SELECT conta INTO m FROM public.whatsapp_mensagens
   WHERE id = p_id AND user_id = auth.uid() AND tipo IN ('imagem', 'video', 'audio', 'documento', 'figurinha');
  IF NOT FOUND THEN RAISE EXCEPTION 'Só o dono do número vê esse arquivo'; END IF;
  SELECT * INTO p FROM public.whatsapp_midia_web WHERE mensagem_id = p_id;
  IF p.mensagem_id IS NULL OR (p.estado = 'erro' AND p.pedida_em < now() - interval '10 seconds') THEN
    IF (SELECT count(*) FROM public.whatsapp_midia_web w WHERE w.user_id = auth.uid() AND w.pedida_em > now() - interval '1 minute') >= 120 THEN
      RAISE EXCEPTION 'Muitos arquivos em um minuto. Espere um pouco';
    END IF;
    INSERT INTO public.whatsapp_midia_web AS w (mensagem_id, user_id, conta) VALUES (p_id, auth.uid(), m.conta)
    ON CONFLICT (mensagem_id) DO UPDATE SET estado = 'pendente', erro = NULL, caminho = NULL, pedida_em = now()
    RETURNING * INTO p;
  END IF;
  RETURN jsonb_build_object('estado', p.estado, 'caminho', p.caminho, 'erro', p.erro);
END; $$;
REVOKE ALL ON FUNCTION public.whatsapp_web_midia(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_midia(text) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit) VALUES ('whatsapp-midia', 'whatsapp-midia', false, 52428800)
ON CONFLICT (id) DO NOTHING;
CREATE POLICY whatsapp_midia_dono_le ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'whatsapp-midia' AND (storage.foldername(name))[1] = auth.uid()::text);
NOTIFY pgrst, 'reload schema';
