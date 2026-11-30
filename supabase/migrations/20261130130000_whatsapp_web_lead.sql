-- Chamar o lead pelo número do projeto (30/11/2026, Davi: "quando eu clicar no link do contato… abra o WhatsApp do número da
-- Mariah"). A fila da web passa a aceitar também conversa NOVA, mas só com lead ou comprador de um projeto do próprio dono,
-- pelo número daquele projeto.

-- DDD + 8 últimos dígitos: compara telefones com e sem 55 e com e sem o nono dígito, sem confundir DDDs diferentes.
CREATE FUNCTION public.fone_br(t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN length(n) IN (10, 11) THEN left(n, 2) || right(n, 8) END
    FROM (SELECT CASE WHEN length(d) IN (12, 13) AND left(d, 2) = '55' THEN substr(d, 3) ELSE d END AS n
            FROM (SELECT regexp_replace(coalesce(t, ''), '\D', '', 'g') AS d) x) y
$$;

-- O telefone é de um lead ou comprador de um projeto meu que usa este número?
CREATE FUNCTION public.whatsapp_web_contato_do_projeto(p_conta text, p_telefone text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.fone_br(p_telefone) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.clientes c
     WHERE c.user_id = auth.uid() AND c.whatsapp_conta = p_conta AND p_conta NOT IN ('principal', 'pessoal')
       AND (EXISTS (SELECT 1 FROM public.quiz_respostas r WHERE r.cliente_id = c.id AND public.fone_br(r.whatsapp) = public.fone_br(p_telefone))
         OR EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente p ON p.id = v.produto_id
                     WHERE p.cliente_id = c.id AND public.fone_br(v.comprador_telefone) = public.fone_br(p_telefone))))
$$;

-- Qual conversa abrir para este telefone: a que já existe ou uma nova.
CREATE FUNCTION public.whatsapp_web_abrir(p_cliente uuid, p_telefone text) RETURNS TABLE (conta text, chat_id text, chat_nome text, nova boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE v_conta text; v_digitos text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
BEGIN
  SELECT c.whatsapp_conta INTO v_conta FROM public.clientes c WHERE c.id = p_cliente AND c.user_id = auth.uid();
  IF v_conta IS NULL OR v_conta IN ('principal', 'pessoal') OR public.fone_br(v_digitos) IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT v_conta, m.chat_id, m.chat_nome, false FROM public.whatsapp_mensagens m
    WHERE m.user_id = auth.uid() AND m.conta = v_conta AND NOT m.eh_grupo AND m.chat_id LIKE '%@c.us' AND public.fone_br(split_part(m.chat_id, '@', 1)) = public.fone_br(v_digitos)
    ORDER BY m.enviada_em DESC LIMIT 1;
  IF FOUND THEN RETURN; END IF;
  IF public.whatsapp_web_contato_do_projeto(v_conta, v_digitos) THEN
    RETURN QUERY SELECT v_conta, (CASE WHEN length(v_digitos) <= 11 THEN '55' || v_digitos ELSE v_digitos END) || '@c.us', NULL::text, true;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.whatsapp_web_enviar(p_id uuid, p_conta text, p_chat text, p_texto text, p_responder_a text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := btrim(coalesce(p_texto, ''), E' \t\r\n');
BEGIN
  IF auth.uid() IS NULL OR NOT (
       EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta AND m.chat_id = p_chat)
    OR (p_chat ~ '^55[0-9]{10,11}@c\.us$' AND public.whatsapp_web_contato_do_projeto(p_conta, split_part(p_chat, '@', 1)))) THEN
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

REVOKE ALL ON FUNCTION public.whatsapp_web_contato_do_projeto(text, text), public.whatsapp_web_abrir(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_web_abrir(uuid, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
