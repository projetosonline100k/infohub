BEGIN;
DO $$
DECLARE v_conta uuid; v_token text; v_video uuid; p jsonb; v_admin uuid; v_outro uuid;
BEGIN
  SELECT id INTO v_admin FROM auth.users WHERE lower(email) = 'eu.daviqueiroz22@gmail.com';
  SELECT id INTO v_outro FROM auth.users WHERE lower(email) <> 'eu.daviqueiroz22@gmail.com' LIMIT 1;
  INSERT INTO public.zapcut_contas (telefone, chat_id, nome) VALUES ('5500000000001', '5500000000001@c.us', 'Teste') RETURNING id, token INTO v_conta, v_token;
  INSERT INTO public.zapcut_videos (conta_id, estado, estilo) VALUES (v_conta, 'pronto', 'limpo') RETURNING id INTO v_video;
  IF has_function_privilege('anon', 'public.zapcut_admin_painel()', 'EXECUTE') THEN RAISE EXCEPTION 'adm aberto ao anônimo'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_outro, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.zapcut_admin_painel(); RAISE EXCEPTION 'outro usuário entrou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'só o administrador' THEN RAISE; END IF; END;
  BEGIN PERFORM public.zapcut_admin_bloquear(v_conta, true); RAISE EXCEPTION 'outro usuário bloqueou';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'só o administrador' THEN RAISE; END IF; END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  p := public.zapcut_admin_painel();
  IF NOT p->'pessoas' @> jsonb_build_array(jsonb_build_object('id', v_conta)) THEN RAISE EXCEPTION 'pessoa sumiu'; END IF;
  PERFORM public.zapcut_admin_salvar(v_conta, '{"velocidade":"1.2","musica":"gymnopedie-1","cor":""}', 'nota');
  p := public.zapcut_admin_pessoa(v_conta);
  IF p->'preferencias' <> '{"velocidade":"1.2","musica":"gymnopedie-1"}'::jsonb OR p->>'notas' <> 'nota' THEN RAISE EXCEPTION 'não salvou: %', p->'preferencias'; END IF;
  IF p::text LIKE '%' || v_token || '%' THEN RAISE EXCEPTION 'devolveu o link secreto'; END IF;
  BEGIN PERFORM public.zapcut_admin_salvar(v_conta, '{"musica":"../../x"}', ''); RAISE EXCEPTION 'aceitou lixo';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM = 'aceitou lixo' THEN RAISE; END IF; END;
  PERFORM public.zapcut_admin_video(v_video, 'refazer', 'impacto', 'mais rápido');
  p := public.zapcut_admin_pessoa(v_conta)->'videos'->0;
  IF p->>'estado' <> 'na_fila' OR p->>'estilo' <> 'impacto' OR (p->>'versao')::int <> 2 THEN RAISE EXCEPTION 'não refez: %', p; END IF;
  PERFORM public.zapcut_admin_bloquear(v_conta, true);
  p := public.zapcut_admin_pessoa(v_conta);
  IF NOT (p->>'bloqueada')::boolean OR p->'videos'->0->>'estado' <> 'cancelado' THEN RAISE EXCEPTION 'não bloqueou'; END IF;
  BEGIN PERFORM public.zapcut_admin_video(v_video, 'refazer'); RAISE EXCEPTION 'refez de bloqueada';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM = 'refez de bloqueada' THEN RAISE; END IF; END;
  RESET ROLE;
END $$;
ROLLBACK;
