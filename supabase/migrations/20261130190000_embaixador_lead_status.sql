-- O embaixador organiza os leads dele como o dono organiza os dele (30/11/2026): muda o status (Novo, Em contato,
-- Convertido) só de lead do quiz DELE, e só quando o dono liberou o contato dos leads.
CREATE FUNCTION public.embaixador_lead_status(p_id uuid, p_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz(); emb public.embaixadores := public.embaixador_atual();
BEGIN
  IF q.id IS NULL OR NOT emb.pode_ver_contatos THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('novo', 'em_contato', 'convertido') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  UPDATE public.quiz_respostas SET status = p_status WHERE id = p_id AND quiz_id = q.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esse lead não é do seu quiz' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.embaixador_lead_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.embaixador_lead_status(uuid, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
