BEGIN;
DO $$
DECLARE v_token text; v_conta uuid; p jsonb; v_chave text := 'sk-ant-api03-' || repeat('x', 40) || 'FIM1';
BEGIN
  INSERT INTO public.zapcut_contas (telefone, chat_id, nome) VALUES ('5500000000000', '5500000000000@c.us', 'Teste') RETURNING id, token INTO v_conta, v_token;
  IF length(v_token) <> 48 THEN RAISE EXCEPTION 'token curto'; END IF;
  IF has_table_privilege('anon', 'public.zapcut_contas', 'SELECT') OR has_table_privilege('authenticated', 'public.zapcut_videos', 'SELECT')
     OR has_table_privilege('authenticated', 'public.zapcut_mensagens', 'SELECT') THEN RAISE EXCEPTION 'tabela do zapcut aberta'; END IF;
  SET LOCAL ROLE anon;
  IF public.zapcut_painel('errado') IS NOT NULL THEN RAISE EXCEPTION 'link errado abriu painel'; END IF;
  p := public.zapcut_painel(v_token);
  IF (p->'claude'->>'ligado')::boolean THEN RAISE EXCEPTION 'nasceu ligado'; END IF;
  IF p::text LIKE '%' || v_token || '%' OR p::text LIKE '%5500000000000%' THEN RAISE EXCEPTION 'painel devolve demais'; END IF;
  BEGIN PERFORM public.zapcut_conectar_claude(v_token, 'qualquer coisa'); RAISE EXCEPTION 'aceitou chave estranha';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM = 'aceitou chave estranha' THEN RAISE; END IF; END;
  PERFORM public.zapcut_conectar_claude(v_token, v_chave, 'claude-sonnet-5-5');
  p := public.zapcut_painel(v_token);
  IF NOT (p->'claude'->>'ligado')::boolean OR p->'claude'->>'final' <> 'FIM1' OR p->>'modelo' <> 'claude-sonnet-5-5' THEN RAISE EXCEPTION 'não conectou'; END IF;
  IF p::text LIKE '%' || repeat('x', 40) || '%' THEN RAISE EXCEPTION 'painel devolveu a chave'; END IF;
  RESET ROLE;
  IF (SELECT d.decrypted_secret FROM public.zapcut_contas c JOIN vault.decrypted_secrets d ON d.id = c.chave_segredo WHERE c.id = v_conta) <> v_chave THEN
    RAISE EXCEPTION 'o servidor não lê a chave'; END IF;
  SET LOCAL ROLE anon;
  PERFORM public.zapcut_desconectar_claude(v_token);
  IF (public.zapcut_painel(v_token)->'claude'->>'ligado')::boolean THEN RAISE EXCEPTION 'não desconectou'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name LIKE 'zapcut-' || v_conta || '-%') THEN RAISE EXCEPTION 'segredo ficou no cofre'; END IF;
END $$;
ROLLBACK;
