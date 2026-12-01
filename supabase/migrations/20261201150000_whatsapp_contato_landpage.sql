-- Chamar quem deixou o contato na land page pelo número do Davi (01/12/2026, Davi: "pode ser até o número normal do Davi").
-- Só abre conversa NOVA para telefone que está nos contatos de uma land page de um projeto meu, e só para quem é dono do número
-- (tem mensagens dele guardadas). O projeto NÃO passa a usar o número em `clientes.whatsapp_conta`: nenhum fluxo ou agente é ligado.
CREATE OR REPLACE FUNCTION public.whatsapp_web_contato_do_projeto(p_conta text, p_telefone text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.fone_br(p_telefone) IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.clientes c
       WHERE c.user_id = auth.uid() AND c.whatsapp_conta = p_conta AND p_conta NOT IN ('principal', 'pessoal')
         AND (EXISTS (SELECT 1 FROM public.quiz_respostas r WHERE r.cliente_id = c.id AND public.fone_br(r.whatsapp) = public.fone_br(p_telefone))
           OR EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente p ON p.id = v.produto_id
                       WHERE p.cliente_id = c.id AND public.fone_br(v.comprador_telefone) = public.fone_br(p_telefone))
           OR EXISTS (SELECT 1 FROM public.landpage_leads l WHERE l.cliente_id = c.id AND public.fone_br(l.whatsapp) = public.fone_br(p_telefone))))
    OR (EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = auth.uid() AND m.conta = p_conta)
        AND EXISTS (SELECT 1 FROM public.landpage_leads l JOIN public.clientes c ON c.id = l.cliente_id
                     WHERE c.user_id = auth.uid() AND public.fone_br(l.whatsapp) = public.fone_br(p_telefone))))
$$;
REVOKE ALL ON FUNCTION public.whatsapp_web_contato_do_projeto(text, text) FROM PUBLIC, anon, authenticated;
