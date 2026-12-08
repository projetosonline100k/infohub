-- O servidor do WhatsApp só tem a chave pública do Storage. Ele sobe o arquivo num endereço com código aleatório, anotado
-- antes na fila; a regra deixa subir só ali enquanto o pedido está pendente, e apagar só o que foi marcado para apagar.
ALTER TABLE public.whatsapp_midia_web DROP CONSTRAINT whatsapp_midia_web_estado_check;
ALTER TABLE public.whatsapp_midia_web ADD CONSTRAINT whatsapp_midia_web_estado_check CHECK (estado IN ('pendente', 'pronta', 'erro', 'apagar'));
CREATE INDEX whatsapp_midia_web_caminho_idx ON public.whatsapp_midia_web (caminho) WHERE caminho IS NOT NULL;

CREATE FUNCTION public.whatsapp_midia_vaga(p_nome text, p_estado text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.whatsapp_midia_web w WHERE w.caminho = p_nome AND w.estado = p_estado)
$$;
REVOKE ALL ON FUNCTION public.whatsapp_midia_vaga(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.whatsapp_midia_vaga(text, text) TO anon, authenticated;

CREATE POLICY whatsapp_midia_servidor_sobe ON storage.objects FOR INSERT TO anon
  WITH CHECK (bucket_id = 'whatsapp-midia' AND public.whatsapp_midia_vaga(name, 'pendente'));
CREATE POLICY whatsapp_midia_servidor_ve_o_velho ON storage.objects FOR SELECT TO anon
  USING (bucket_id = 'whatsapp-midia' AND public.whatsapp_midia_vaga(name, 'apagar'));
CREATE POLICY whatsapp_midia_servidor_apaga ON storage.objects FOR DELETE TO anon
  USING (bucket_id = 'whatsapp-midia' AND public.whatsapp_midia_vaga(name, 'apagar'));
NOTIFY pgrst, 'reload schema';
