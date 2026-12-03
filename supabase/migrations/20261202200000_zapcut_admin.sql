-- Modo adm do ZapCut (02/12/2026, Davi: "ver o andamento das pessoas e personalizar melhor a edição dos usuários").
-- Só o administrador do Hub usa estas funções. As tabelas continuam sem policy; o link secreto e a chave de ninguém saem daqui.

ALTER TABLE public.zapcut_contas ADD COLUMN preferencias jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.zapcut_contas ADD COLUMN notas text NOT NULL DEFAULT '';

CREATE FUNCTION public.zapcut_admin_exigir() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce((SELECT lower(email) FROM auth.users WHERE id = auth.uid()), '') <> 'eu.daviqueiroz22@gmail.com' THEN
    RAISE EXCEPTION 'só o administrador';
  END IF;
END $$;

CREATE FUNCTION public.zapcut_admin_painel() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.zapcut_admin_exigir();
  RETURN jsonb_build_object(
    'numero', (SELECT valor FROM public.zapcut_config WHERE chave = 'numero'),
    'servico', (SELECT valor::jsonb FROM public.zapcut_config WHERE chave = 'batimento'),
    'agora', now(),
    'resumo', (SELECT jsonb_build_object(
        'hoje', count(*) FILTER (WHERE criado_em > now() - interval '24 hours'),
        'semana', count(*) FILTER (WHERE criado_em > now() - interval '7 days'),
        'prontos', count(*) FILTER (WHERE estado = 'pronto'),
        'andando', count(*) FILTER (WHERE estado IN ('na_fila', 'editando', 'enviando')),
        'erros', count(*) FILTER (WHERE estado = 'erro' AND atualizado_em > now() - interval '7 days')) FROM public.zapcut_videos),
    'pessoas', coalesce((SELECT jsonb_agg(p ORDER BY p.ultima_atividade DESC) FROM (
        SELECT c.id, c.nome, c.telefone, c.cerebro, c.modelo, c.bloqueada, c.pausada, c.chave_erro, c.criada_em,
               (c.cerebro = 'casa' OR c.chave_segredo IS NOT NULL) AS claude_ligado,
               c.preferencias <> '{}'::jsonb AS personalizada,
               (SELECT count(*) FROM public.zapcut_videos v WHERE v.conta_id = c.id) AS videos,
               (SELECT count(*) FROM public.zapcut_videos v WHERE v.conta_id = c.id AND v.estado = 'pronto') AS prontos,
               (SELECT v.estado FROM public.zapcut_videos v WHERE v.conta_id = c.id ORDER BY v.atualizado_em DESC LIMIT 1) AS ultimo_estado,
               greatest(c.criada_em,
                        (SELECT max(m.criada_em) FROM public.zapcut_mensagens m WHERE m.conta_id = c.id),
                        (SELECT max(v.atualizado_em) FROM public.zapcut_videos v WHERE v.conta_id = c.id)) AS ultima_atividade
          FROM public.zapcut_contas c) p), '[]'::jsonb));
END $$;

CREATE FUNCTION public.zapcut_admin_pessoa(p_conta uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.zapcut_contas;
BEGIN
  PERFORM public.zapcut_admin_exigir();
  SELECT * INTO c FROM public.zapcut_contas WHERE id = p_conta;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'cerebro', c.cerebro, 'modelo', c.modelo,
    'claude_ligado', c.cerebro = 'casa' OR c.chave_segredo IS NOT NULL, 'chave_final', c.chave_final, 'chave_erro', c.chave_erro,
    'bloqueada', c.bloqueada, 'pausada', c.pausada, 'criada_em', c.criada_em, 'preferencias', c.preferencias, 'notas', c.notas,
    'videos', coalesce((SELECT jsonb_agg(v ORDER BY v.criado_em DESC) FROM (
        SELECT id, estado, estilo, pedido, versao, duracao, duracao_final, mensagem, criado_em, atualizado_em,
               plano->>'resumo' AS resumo, jsonb_array_length(coalesce(plano->'cortadas', '[]'::jsonb)) AS palavras_cortadas,
               estado IN ('pronto', 'erro', 'cancelado') AND atualizado_em > now() - interval '47 hours' AS da_para_refazer
          FROM public.zapcut_videos WHERE conta_id = c.id ORDER BY criado_em DESC LIMIT 30) v), '[]'::jsonb),
    'mensagens', coalesce((SELECT jsonb_agg(m ORDER BY m.criada_em) FROM (
        SELECT id, de_mim, texto, criada_em FROM public.zapcut_mensagens WHERE conta_id = c.id ORDER BY criada_em DESC LIMIT 60) m), '[]'::jsonb));
END $$;

-- Só entra preferência conhecida e dentro dos limites; o que vier vazio sai (a pessoa volta ao padrão).
CREATE FUNCTION public.zapcut_limpar_preferencias(p jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE r jsonb := '{}'::jsonb; k text; v text; ok boolean;
BEGIN
  FOR k, v IN SELECT key, btrim(value) FROM jsonb_each_text(coalesce(p, '{}'::jsonb)) LOOP
    CONTINUE WHEN v IS NULL OR v = '';
    ok := CASE k
      WHEN 'estilo' THEN v IN ('destaque', 'limpo', 'impacto', 'cortes')
      WHEN 'velocidade' THEN v IN ('1.1', '1.2', '1.3')
      WHEN 'musica' THEN v IN ('gymnopedie-1', 'gymnopedie-3', 'gnossienne-1', 'gnossienne-3', 'clair-de-lune', 'air-bach')
      WHEN 'volume' THEN v IN ('baixo', 'medio', 'alto')
      WHEN 'cor' THEN v IN ('viva', 'quente', 'fria', 'pb')
      WHEN 'legenda_cor' THEN v IN ('amarelo', 'branco', 'verde', 'azul', 'rosa')
      WHEN 'legenda_tamanho' THEN v IN ('pequena', 'grande')
      WHEN 'legenda_posicao' THEN v IN ('meio', 'baixo')
      WHEN 'instrucoes' THEN length(v) <= 800
      ELSE false END;
    IF NOT ok THEN RAISE EXCEPTION 'preferência inválida: %', k; END IF;
    r := r || jsonb_build_object(k, v);
  END LOOP;
  RETURN r;
END $$;

CREATE FUNCTION public.zapcut_admin_salvar(p_conta uuid, p_preferencias jsonb, p_notas text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.zapcut_admin_exigir();
  UPDATE public.zapcut_contas SET preferencias = public.zapcut_limpar_preferencias(p_preferencias), notas = left(coalesce(p_notas, ''), 2000)
   WHERE id = p_conta;
  IF NOT FOUND THEN RAISE EXCEPTION 'pessoa não encontrada'; END IF;
END $$;

CREATE FUNCTION public.zapcut_admin_bloquear(p_conta uuid, p_bloquear boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.zapcut_admin_exigir();
  UPDATE public.zapcut_contas SET bloqueada = p_bloquear WHERE id = p_conta;
  IF NOT FOUND THEN RAISE EXCEPTION 'pessoa não encontrada'; END IF;
  IF p_bloquear THEN
    UPDATE public.zapcut_videos SET estado = 'cancelado', atualizado_em = now()
     WHERE conta_id = p_conta AND estado IN ('aguardando_claude', 'aguardando_estilo', 'na_fila');
  END IF;
END $$;

-- 'refazer' coloca o vídeo de volta na fila (ele é enviado para a pessoa quando ficar pronto); 'cancelar' tira da espera.
CREATE FUNCTION public.zapcut_admin_video(p_video uuid, p_acao text, p_estilo text DEFAULT NULL, p_pedido text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.zapcut_videos;
BEGIN
  PERFORM public.zapcut_admin_exigir();
  SELECT * INTO v FROM public.zapcut_videos WHERE id = p_video FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'vídeo não encontrado'; END IF;
  IF p_acao = 'cancelar' THEN
    IF v.estado NOT IN ('aguardando_claude', 'aguardando_estilo', 'na_fila') THEN RAISE EXCEPTION 'esse vídeo não está esperando'; END IF;
    UPDATE public.zapcut_videos SET estado = 'cancelado', atualizado_em = now() WHERE id = v.id;
  ELSIF p_acao = 'refazer' THEN
    IF v.estado NOT IN ('pronto', 'erro', 'cancelado', 'aguardando_estilo') THEN RAISE EXCEPTION 'esse vídeo já está andando'; END IF;
    IF v.atualizado_em < now() - interval '47 hours' THEN RAISE EXCEPTION 'o arquivo já foi apagado do servidor (fica 2 dias)'; END IF;
    IF coalesce(p_estilo, v.estilo) IS NULL THEN RAISE EXCEPTION 'escolha o estilo'; END IF;
    IF EXISTS (SELECT 1 FROM public.zapcut_contas WHERE id = v.conta_id AND bloqueada) THEN RAISE EXCEPTION 'a pessoa está bloqueada'; END IF;
    UPDATE public.zapcut_videos SET estado = 'na_fila', estilo = coalesce(p_estilo, v.estilo), pedido = left(coalesce(p_pedido, v.pedido), 1000),
           versao = versao + CASE WHEN v.estado = 'pronto' THEN 1 ELSE 0 END, mensagem = NULL, atualizado_em = now() WHERE id = v.id;
  ELSE
    RAISE EXCEPTION 'ação desconhecida';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.zapcut_admin_exigir(), public.zapcut_limpar_preferencias(jsonb), public.zapcut_admin_painel(), public.zapcut_admin_pessoa(uuid),
  public.zapcut_admin_salvar(uuid, jsonb, text), public.zapcut_admin_bloquear(uuid, boolean), public.zapcut_admin_video(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zapcut_admin_painel(), public.zapcut_admin_pessoa(uuid), public.zapcut_admin_salvar(uuid, jsonb, text),
  public.zapcut_admin_bloquear(uuid, boolean), public.zapcut_admin_video(uuid, text, text, text) TO authenticated;
