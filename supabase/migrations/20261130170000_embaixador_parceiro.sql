-- Embaixador parceiro (30/11/2026, pedido do Davi): além de ver vendas e comissão, o embaixador pode (1) ver o contato dos
-- leads dele, (2) editar uma CÓPIA do quiz e (3) falar com os leads dele pelo WhatsApp do projeto.
--
-- Cada poder é ligado só pelo DONO do projeto e nasce desligado. O embaixador continua sem acesso direto a qualquer tabela:
-- tudo passa pelas funções abaixo.
--
-- Cuidados:
--  * Qualquer pessoa pode preencher um quiz com o telefone de outra. Por isso o contato só vira "do embaixador" no WhatsApp se
--    a PRIMEIRA chegada daquele telefone no projeto foi com a marca dele (sem cadastro, compra ou conversa anterior), e ele só
--    enxerga as mensagens a partir desse cadastro.
--  * O quiz público roda no mesmo endereço do Hub: um link "javascript:" no quiz executaria código no navegador de quem clica.
--    O que o embaixador salva é conferido aqui; links de pagamento, WhatsApp, cupom, visual e endereços não mudam por ele.

ALTER TABLE public.embaixadores
  ADD COLUMN pode_ver_contatos boolean NOT NULL DEFAULT false,
  ADD COLUMN pode_editar_quiz boolean NOT NULL DEFAULT false,
  ADD COLUMN pode_whatsapp boolean NOT NULL DEFAULT false;

-- Quem cadastra (dono ou equipe) nunca cria já com poder: só a função do dono liga.
CREATE FUNCTION public.embaixador_nasce_sem_poder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.pode_ver_contatos := false; NEW.pode_editar_quiz := false; NEW.pode_whatsapp := false;
  RETURN NEW;
END $$;
CREATE TRIGGER embaixador_nasce_sem_poder BEFORE INSERT ON public.embaixadores FOR EACH ROW EXECUTE FUNCTION public.embaixador_nasce_sem_poder();

ALTER TABLE public.quizzes ADD COLUMN embaixador_id uuid REFERENCES public.embaixadores(id) ON DELETE SET NULL;
CREATE INDEX quizzes_embaixador_idx ON public.quizzes (embaixador_id) WHERE embaixador_id IS NOT NULL;
ALTER TABLE public.whatsapp_saida ADD COLUMN embaixador_id uuid REFERENCES public.embaixadores(id) ON DELETE SET NULL;

-- Ligar um quiz a um embaixador dá a ele poder de edição: só o dono do projeto faz isso.
CREATE FUNCTION public.quiz_dono_do_embaixador() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.embaixador_id IS NULL) OR (TG_OP = 'UPDATE' AND NEW.embaixador_id IS NOT DISTINCT FROM OLD.embaixador_id) THEN RETURN NEW; END IF;
  -- apagar o embaixador solta o quiz (ON DELETE SET NULL): isso sempre pode
  IF NEW.embaixador_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.embaixadores e WHERE e.id = OLD.embaixador_id) THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clientes c WHERE c.id = NEW.cliente_id AND c.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Só o dono do projeto define o quiz de um embaixador';
  END IF;
  IF NEW.embaixador_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.embaixadores e WHERE e.id = NEW.embaixador_id AND e.cliente_id = NEW.cliente_id) THEN
    RAISE EXCEPTION 'O embaixador é de outro projeto';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER quiz_dono_do_embaixador BEFORE INSERT OR UPDATE ON public.quizzes FOR EACH ROW EXECUTE FUNCTION public.quiz_dono_do_embaixador();

-- No quiz do embaixador, toda visita e todo lead levam a marca dele (mesmo que o anúncio use outro utm_content, que é
-- guardado em utm_term quando este está vazio). Assim as regras de venda e comissão que já existem valem sem mudança.
CREATE FUNCTION public.quiz_marca_do_embaixador() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE marca text; u jsonb;
BEGIN
  SELECT 'aff_' || e.codigo INTO marca FROM public.quizzes q JOIN public.embaixadores e ON e.id = q.embaixador_id WHERE q.id = NEW.quiz_id;
  IF marca IS NULL THEN RETURN NEW; END IF;
  u := coalesce(NEW.utm, '{}'::jsonb);
  IF lower(coalesce(u->>'utm_content', '')) <> marca THEN
    IF coalesce(u->>'utm_content', '') <> '' AND coalesce(u->>'utm_term', '') = '' THEN u := u || jsonb_build_object('utm_term', u->>'utm_content'); END IF;
    u := u || jsonb_build_object('utm_content', marca);
  END IF;
  IF coalesce(u->>'utm_source', '') = '' THEN u := u || jsonb_build_object('utm_source', 'embaixador'); END IF;
  NEW.utm := u;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_quiz_marca_do_embaixador BEFORE INSERT OR UPDATE OF utm ON public.quiz_respostas FOR EACH ROW EXECUTE FUNCTION public.quiz_marca_do_embaixador();
CREATE TRIGGER aa_quiz_marca_do_embaixador BEFORE INSERT OR UPDATE OF utm ON public.quiz_eventos FOR EACH ROW EXECUTE FUNCTION public.quiz_marca_do_embaixador();

-- A página pública recebe a marca para levá-la também ao botão de compra.
CREATE OR REPLACE FUNCTION public.quiz_publico(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $function$
  SELECT jsonb_build_object('titulo', q.titulo,
           'estrutura', CASE WHEN q.status = 'publicado' THEN coalesce(q.estrutura_publicada, q.estrutura) ELSE q.estrutura END,
           'pixels', coalesce(q.pixels, (SELECT r.pixels FROM quizzes r WHERE r.id = q.variante_de)),
           'marca', (SELECT 'aff_' || e.codigo FROM embaixadores e WHERE e.id = q.embaixador_id))
    FROM quizzes q WHERE (q.slug = p_slug OR p_slug = ANY (q.slugs_antigos)) AND q.status IN ('revisar', 'publicado');
$function$;

CREATE OR REPLACE FUNCTION public.embaixador_eu(p_embaixador uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nome', a.nome, 'codigo', a.codigo, 'comissao_pct', a.comissao_pct, 'projeto', c.nome_especialista,
                            'pode_ver_contatos', a.pode_ver_contatos, 'pode_editar_quiz', a.pode_editar_quiz, 'pode_whatsapp', a.pode_whatsapp)
    FROM public.embaixador_alvo(p_embaixador) a JOIN public.clientes c ON c.id = a.cliente_id WHERE a.id IS NOT NULL AND a.ativo
$$;

-- ===== O que o dono liga =====
CREATE FUNCTION public.embaixador_do_dono(p_id uuid) RETURNS public.embaixadores
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores;
BEGIN
  SELECT e.* INTO emb FROM public.embaixadores e JOIN public.clientes c ON c.id = e.cliente_id WHERE e.id = p_id AND c.user_id = auth.uid();
  IF emb.id IS NULL THEN RAISE EXCEPTION 'Só o dono do projeto muda isso' USING ERRCODE = '42501'; END IF;
  RETURN emb;
END $$;
REVOKE ALL ON FUNCTION public.embaixador_do_dono(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.embaixador_permissoes(p_id uuid, p_contatos boolean, p_quiz boolean, p_whatsapp boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_do_dono(p_id); conta text;
BEGIN
  IF p_whatsapp THEN
    SELECT whatsapp_conta INTO conta FROM public.clientes WHERE id = emb.cliente_id;
    IF conta IS NULL OR conta IN ('principal', 'pessoal') THEN RAISE EXCEPTION 'Este projeto não tem um número de WhatsApp próprio'; END IF;
  END IF;
  UPDATE public.embaixadores SET pode_ver_contatos = coalesce(p_contatos, false), pode_editar_quiz = coalesce(p_quiz, false),
         pode_whatsapp = coalesce(p_whatsapp, false) WHERE id = emb.id;
END $$;

-- Cópia do quiz só para ele (o original não muda). Já nasce publicada, com o link liberado na área dele.
CREATE FUNCTION public.embaixador_quiz_criar(p_id uuid, p_origem uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_do_dono(p_id); o public.quizzes; novo text; est jsonb;
BEGIN
  SELECT slug INTO novo FROM public.quizzes WHERE embaixador_id = emb.id LIMIT 1;
  IF novo IS NOT NULL THEN RETURN novo; END IF;
  SELECT * INTO o FROM public.quizzes WHERE id = p_origem AND cliente_id = emb.cliente_id AND embaixador_id IS NULL;
  IF o.id IS NULL THEN RAISE EXCEPTION 'Quiz de origem não encontrado neste projeto'; END IF;
  est := coalesce(o.estrutura_publicada, o.estrutura);
  novo := left(o.slug, 59 - length(emb.codigo)) || '-' || emb.codigo;
  IF EXISTS (SELECT 1 FROM public.quizzes WHERE slug = novo OR novo = ANY (slugs_antigos)) THEN RAISE EXCEPTION 'Já existe um quiz no endereço %', novo; END IF;
  INSERT INTO public.quizzes (cliente_id, user_id, titulo, slug, status, estrutura, estrutura_publicada, pixels, compartilhar, embaixador_id)
  VALUES (o.cliente_id, o.user_id, o.titulo, novo, 'publicado', est, est,
          coalesce(o.pixels, (SELECT r.pixels FROM public.quizzes r WHERE r.id = o.variante_de)), o.compartilhar, emb.id);
  INSERT INTO public.embaixador_links (cliente_id, user_id, embaixador_id, titulo, destino)
  VALUES (o.cliente_id, o.user_id, emb.id, 'Seu quiz', 'https://infopro-hub.vercel.app/quiz/' || novo);
  RETURN novo;
END $$;

-- ===== Leads com contato =====
-- Telefones que são DELE no WhatsApp: a primeira chegada no projeto foi com a marca dele.
CREATE FUNCTION public.embaixador_contatos_base(emb public.embaixadores)
RETURNS TABLE (chave text, nome text, telefone text, desde timestamptz, resposta_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH conta AS (SELECT c.whatsapp_conta AS conta, c.user_id FROM public.clientes c WHERE c.id = emb.cliente_id),
  primeiro AS (
    SELECT DISTINCT ON (public.fone_br(r.whatsapp)) public.fone_br(r.whatsapp) AS chave, r.nome, r.whatsapp, r.criada_em, r.id, r.utm
      FROM public.quiz_respostas r
     WHERE r.cliente_id = emb.cliente_id AND public.fone_br(r.whatsapp) IS NOT NULL
     ORDER BY public.fone_br(r.whatsapp), r.criada_em, r.id)
  SELECT p.chave, coalesce(nullif(btrim(p.nome), ''), 'Sem nome'), p.whatsapp, p.criada_em, p.id
    FROM primeiro p
   WHERE lower(coalesce(p.utm->>'utm_content', '')) = 'aff_' || emb.codigo
     AND NOT EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente pr ON pr.id = v.produto_id
                      WHERE pr.cliente_id = emb.cliente_id AND public.fone_br(v.comprador_telefone) = p.chave
                        AND v.data < (p.criada_em AT TIME ZONE 'America/Sao_Paulo')::date)
     AND NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens m, conta
                      WHERE m.user_id = conta.user_id AND m.conta = conta.conta AND NOT m.eh_grupo AND m.chat_id LIKE '%@c.us'
                        AND public.fone_br(split_part(m.chat_id, '@', 1)) = p.chave AND m.enviada_em < p.criada_em - interval '2 minutes')
$$;
REVOKE ALL ON FUNCTION public.embaixador_contatos_base(public.embaixadores) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.embaixador_leads_contatos()
RETURNS TABLE (id uuid, nome text, email text, whatsapp text, instagram text, etapa text, em timestamptz, respostas jsonb, pode_chamar boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE emb public.embaixadores := public.embaixador_atual();
BEGIN
  IF emb.id IS NULL OR NOT emb.pode_ver_contatos THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  WITH meus AS (SELECT chave FROM public.embaixador_contatos_base(emb)), vendas AS (SELECT * FROM public.embaixador_vendas_base(emb))
  SELECT r.id, coalesce(nullif(btrim(r.nome), ''), 'Sem nome'), r.email, r.whatsapp, r.instagram,
         CASE WHEN EXISTS (SELECT 1 FROM vendas b WHERE b.tipo = 'venda' AND lower(coalesce(b.comprador_email, '')) = lower(coalesce(r.email, '#'))) THEN 'Comprou'
              ELSE coalesce((SELECT et.nome FROM public.crm_pessoas cp JOIN public.crm_etapas et ON et.id = cp.etapa_id WHERE cp.quiz_resposta_id = r.id LIMIT 1),
                            CASE r.status WHEN 'em_contato' THEN 'Em contato' ELSE 'Novo lead' END) END,
         r.criada_em, r.respostas,
         emb.pode_whatsapp AND public.fone_br(r.whatsapp) IN (SELECT chave FROM meus)
    FROM public.quiz_respostas r
   WHERE r.cliente_id = emb.cliente_id AND lower(r.utm->>'utm_content') = 'aff_' || emb.codigo
   ORDER BY r.criada_em DESC LIMIT 1000;
END $$;

-- ===== Quiz do embaixador =====
-- Todos os textos de uma estrutura, com o nome do campo e o do campo de cima (listas herdam o nome do campo).
CREATE FUNCTION public.quiz_textos(j jsonb) RETURNS TABLE (chave text, pai text, valor text)
LANGUAGE sql IMMUTABLE AS $$
  WITH RECURSIVE t(chave, pai, v) AS (
    SELECT ''::text, ''::text, j
    UNION ALL
    SELECT x.chave, x.pai, x.v FROM t CROSS JOIN LATERAL (
      SELECT o.key AS chave, t.chave AS pai, o.value AS v FROM jsonb_each(CASE WHEN jsonb_typeof(t.v) = 'object' THEN t.v ELSE '{}'::jsonb END) o
      UNION ALL
      SELECT t.chave, t.pai, a.value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.v) = 'array' THEN t.v ELSE '[]'::jsonb END) a
    ) x)
  SELECT chave, pai, v #>> '{}' FROM t WHERE jsonb_typeof(v) = 'string'
$$;

-- Devolve o motivo da recusa, ou NULL quando a mudança é só de conteúdo.
CREATE FUNCTION public.quiz_mudanca_recusada(antes jsonb, depois jsonb, pasta_dele text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE caminho text[]; r record; s text; enderecos constant text[] := ARRAY['cta_url','url','video','poster','audio','audio_url','imagem','imagens','foto','capa','capas','avatar','fontes_url','link','src','href','quadros','loop','paraquedas'];
BEGIN
  IF depois IS NULL OR jsonb_typeof(depois) <> 'object' OR jsonb_typeof(depois->'perguntas') IS DISTINCT FROM 'array' OR jsonb_array_length(depois->'perguntas') = 0 THEN
    RETURN 'O quiz precisa ter ao menos uma pergunta';
  END IF;
  IF length(depois::text) > greatest(600000, 2 * length(antes::text)) THEN RETURN 'O quiz ficou grande demais'; END IF;
  FOREACH s IN ARRAY ARRAY['visual', 'oferta.whatsapp', 'oferta.cupom', 'oferta.saida.cupom', 'oferta.cta_url', 'oferta.produto', 'oferta.rodape_legal'] LOOP
    caminho := string_to_array(s, '.');
    IF (antes #> caminho) IS DISTINCT FROM (depois #> caminho) THEN RETURN 'Link de pagamento, WhatsApp, cupom e visual só o dono do projeto muda'; END IF;
  END LOOP;
  FOR r IN
    SELECT d.chave, d.pai, d.valor,
           regexp_replace(lower(d.valor), '[\u0001- ]', '', 'g') AS limpo
      FROM public.quiz_textos(depois) d WHERE d.valor <> ''
  LOOP
    IF NOT (r.chave = ANY (enderecos) OR r.pai = 'imagens' OR r.limpo ~ '^(javascript|vbscript|file|blob):' OR r.limpo ~ '^data:[a-z]+/'
            OR position('://' IN r.limpo) > 0 OR left(r.limpo, 1) IN ('/', chr(92)) OR left(r.limpo, 4) = 'www.' OR position('url(' IN r.limpo) > 0) THEN
      CONTINUE;
    END IF;
    -- imagem que ele mesmo enviou, na pasta dele (nunca como link de compra)
    IF r.chave <> 'cta_url' AND left(r.valor, length(pasta_dele)) = pasta_dele AND substr(r.valor, length(pasta_dele) + 1) ~ '^[A-Za-z0-9._/-]+$'
       AND position('..' IN r.valor) = 0 THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.quiz_textos(antes) a
                WHERE a.valor = r.valor
                  AND CASE WHEN r.chave = 'cta_url' THEN a.chave = 'cta_url'
                           WHEN r.chave = ANY (enderecos) OR r.pai = 'imagens' THEN a.chave = ANY (enderecos) OR a.pai = 'imagens'
                           ELSE true END) THEN CONTINUE; END IF;
    RETURN 'Não dá para incluir links ou endereços novos no quiz (campo "' || r.chave || '")';
  END LOOP;
  RETURN NULL;
END $$;

CREATE FUNCTION public.embaixador_com_quiz() RETURNS public.quizzes
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_atual(); q public.quizzes;
BEGIN
  IF emb.id IS NULL OR NOT emb.pode_editar_quiz THEN RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM public.quizzes WHERE embaixador_id = emb.id AND cliente_id = emb.cliente_id ORDER BY criado_em LIMIT 1;
  RETURN q;
END $$;
REVOKE ALL ON FUNCTION public.embaixador_com_quiz() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.embaixador_quiz() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz();
BEGIN
  IF q.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('slug', q.slug, 'titulo', q.titulo, 'status', q.status, 'estrutura', q.estrutura,
    'a_publicar', q.estrutura IS DISTINCT FROM q.estrutura_publicada, 'atualizado_em', q.atualizado_em,
    -- funil dos últimos 30 dias: quantas pessoas chegaram em cada ponto
    'funil', (SELECT coalesce(jsonb_agg(jsonb_build_object('tipo', f.tipo, 'passo', f.passo, 'pessoas', f.n) ORDER BY f.tipo, f.passo), '[]')
                FROM (SELECT tipo, passo, count(DISTINCT sessao) AS n FROM public.quiz_eventos
                       WHERE quiz_id = q.id AND criado_em > now() - interval '30 days' GROUP BY tipo, passo) f));
END $$;

CREATE FUNCTION public.embaixador_quiz_salvar(p_estrutura jsonb, p_visto timestamptz) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz(); motivo text; em timestamptz;
BEGIN
  IF q.id IS NULL THEN RAISE EXCEPTION 'Seu quiz ainda não foi criado'; END IF;
  SELECT * INTO q FROM public.quizzes WHERE id = q.id FOR UPDATE;
  IF q.atualizado_em IS DISTINCT FROM p_visto THEN RAISE EXCEPTION 'O quiz mudou em outro lugar. Recarregue a página'; END IF;
  motivo := public.quiz_mudanca_recusada(q.estrutura, p_estrutura,
    'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/public/quiz-imagens/' || auth.uid() || '/');
  IF motivo IS NOT NULL THEN RAISE EXCEPTION '%', motivo; END IF;
  UPDATE public.quizzes SET estrutura = p_estrutura WHERE id = q.id RETURNING atualizado_em INTO em;
  RETURN em;
END $$;

CREATE FUNCTION public.embaixador_quiz_publicar() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.quizzes := public.embaixador_com_quiz();
BEGIN
  IF q.id IS NULL THEN RAISE EXCEPTION 'Seu quiz ainda não foi criado'; END IF;
  IF q.status <> 'publicado' THEN RAISE EXCEPTION 'Este quiz está fora do ar. Fale com o dono do projeto'; END IF;
  UPDATE public.quizzes SET estrutura_publicada = estrutura WHERE id = q.id;
END $$;

-- ===== WhatsApp: só os contatos dele =====
CREATE FUNCTION public.embaixador_com_whatsapp() RETURNS public.embaixadores
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_atual();
BEGIN
  IF emb.id IS NULL OR NOT emb.pode_whatsapp OR NOT EXISTS (SELECT 1 FROM public.clientes c WHERE c.id = emb.cliente_id
       AND c.whatsapp_conta IS NOT NULL AND c.whatsapp_conta NOT IN ('principal', 'pessoal')) THEN
    RAISE EXCEPTION 'Sem acesso' USING ERRCODE = '42501';
  END IF;
  RETURN emb;
END $$;
REVOKE ALL ON FUNCTION public.embaixador_com_whatsapp() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.embaixador_wa_conversas()
RETURNS TABLE (chave text, nome text, telefone text, desde timestamptz, ultima_em timestamptz, ultima_de_mim boolean, ultima_tipo text, ultima_texto text, comprou boolean, nao_chamar boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE emb public.embaixadores := public.embaixador_com_whatsapp();
BEGIN
  RETURN QUERY
  WITH conta AS (SELECT c.whatsapp_conta AS conta, c.user_id FROM public.clientes c WHERE c.id = emb.cliente_id),
  meus AS (SELECT * FROM public.embaixador_contatos_base(emb)),
  msgs AS (SELECT public.fone_br(split_part(m.chat_id, '@', 1)) AS chave, m.enviada_em, m.de_mim, m.tipo, coalesce(m.texto, m.transcricao) AS texto
             FROM public.whatsapp_mensagens m, conta
            WHERE m.user_id = conta.user_id AND m.conta = conta.conta AND NOT m.eh_grupo AND m.chat_id LIKE '%@c.us'),
  ultima AS (SELECT DISTINCT ON (x.chave) x.* FROM msgs x JOIN meus ON meus.chave = x.chave AND x.enviada_em >= meus.desde - interval '2 minutes'
              ORDER BY x.chave, x.enviada_em DESC)
  SELECT m.chave, m.nome, m.telefone, m.desde, u.enviada_em, u.de_mim, u.tipo, left(u.texto, 200),
         EXISTS (SELECT 1 FROM public.vendas_plataforma_eventos v JOIN public.produtos_cliente pr ON pr.id = v.produto_id
                  WHERE pr.cliente_id = emb.cliente_id AND v.tipo = 'venda' AND public.fone_br(v.comprador_telefone) = m.chave),
         EXISTS (SELECT 1 FROM public.quiz_lead_tags t JOIN public.quiz_respostas r ON r.id = t.resposta_id
                  WHERE r.cliente_id = emb.cliente_id AND public.fone_br(r.whatsapp) = m.chave AND t.tag = 'nao-receber')
    FROM meus m LEFT JOIN ultima u ON u.chave = m.chave
   ORDER BY coalesce(u.enviada_em, m.desde) DESC LIMIT 500;
END $$;

CREATE FUNCTION public.embaixador_wa_mensagens(p_chave text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_com_whatsapp(); k record; v_conta text; dono uuid;
BEGIN
  SELECT * INTO k FROM public.embaixador_contatos_base(emb) b WHERE b.chave = p_chave;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esse contato não é seu' USING ERRCODE = '42501'; END IF;
  SELECT c.whatsapp_conta, c.user_id INTO v_conta, dono FROM public.clientes c WHERE c.id = emb.cliente_id;
  RETURN jsonb_build_object(
    'mensagens', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.enviada_em), '[]') FROM (
        SELECT m.id, m.de_mim, m.tipo, m.texto, m.transcricao, m.enviada_em, m.ack, m.editada_em
          FROM public.whatsapp_mensagens m
         WHERE m.user_id = dono AND m.conta = v_conta AND NOT m.eh_grupo AND m.chat_id LIKE '%@c.us'
           AND public.fone_br(split_part(m.chat_id, '@', 1)) = p_chave AND m.enviada_em >= k.desde - interval '2 minutes'
         ORDER BY m.enviada_em DESC LIMIT 300) x),
    -- o que ele pediu para mandar e ainda não saiu (ou falhou)
    'na_fila', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'texto', s.texto, 'estado', s.estado, 'erro', s.erro, 'criada_em', s.criada_em) ORDER BY s.criada_em), '[]')
                  FROM public.whatsapp_saida s WHERE s.embaixador_id = emb.id AND public.fone_br(split_part(s.chat_id, '@', 1)) = p_chave
                   AND s.estado <> 'enviado' AND s.criada_em > now() - interval '1 day'));
END $$;

CREATE FUNCTION public.embaixador_wa_enviar(p_id uuid, p_chave text, p_texto text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE emb public.embaixadores := public.embaixador_com_whatsapp(); k record; v_conta text; dono uuid; chat text; d text;
        t text := btrim(coalesce(p_texto, ''), E' \t\r\n');
BEGIN
  SELECT * INTO k FROM public.embaixador_contatos_base(emb) b WHERE b.chave = p_chave;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esse contato não é seu' USING ERRCODE = '42501'; END IF;
  IF t = '' OR length(t) > 4000 THEN RAISE EXCEPTION 'A mensagem precisa ter de 1 a 4000 letras'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('embaixador-wa:' || emb.id));
  IF EXISTS (SELECT 1 FROM public.whatsapp_saida s WHERE s.id = p_id) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.quiz_lead_tags g JOIN public.quiz_respostas r ON r.id = g.resposta_id
              WHERE r.cliente_id = emb.cliente_id AND public.fone_br(r.whatsapp) = p_chave AND g.tag = 'nao-receber') THEN
    RAISE EXCEPTION 'Essa pessoa pediu para não receber mensagens';
  END IF;
  SELECT c.whatsapp_conta, c.user_id INTO v_conta, dono FROM public.clientes c WHERE c.id = emb.cliente_id;
  -- limites que protegem o número contra bloqueio do WhatsApp
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.embaixador_id = emb.id AND s.criada_em > now() - interval '1 minute') >= 10 THEN
    RAISE EXCEPTION 'Muitas mensagens em um minuto. Espere um pouco';
  END IF;
  IF (SELECT count(*) FROM public.whatsapp_saida s WHERE s.embaixador_id = emb.id AND s.criada_em > now() - interval '1 day') >= 200 THEN
    RAISE EXCEPTION 'Limite de 200 mensagens por dia atingido';
  END IF;
  SELECT m.chat_id INTO chat FROM public.whatsapp_mensagens m
   WHERE m.user_id = dono AND m.conta = v_conta AND NOT m.eh_grupo AND m.chat_id LIKE '%@c.us' AND public.fone_br(split_part(m.chat_id, '@', 1)) = p_chave
   ORDER BY m.enviada_em DESC LIMIT 1;
  IF chat IS NULL THEN
    IF (SELECT count(DISTINCT s.chat_id) FROM public.whatsapp_saida s WHERE s.embaixador_id = emb.id AND s.criada_em > now() - interval '1 day'
          AND NOT EXISTS (SELECT 1 FROM public.whatsapp_mensagens m WHERE m.user_id = dono AND m.conta = v_conta AND m.chat_id = s.chat_id AND NOT m.de_mim)) >= 30 THEN
      RAISE EXCEPTION 'Você já chamou 30 pessoas novas hoje. Continue amanhã para o número não ser bloqueado';
    END IF;
    d := regexp_replace(k.telefone, '\D', '', 'g');
    IF length(d) <= 11 THEN d := '55' || d; END IF;
    IF d !~ '^55[0-9]{10,11}$' THEN RAISE EXCEPTION 'O telefone desse lead não é um número brasileiro válido'; END IF;
    chat := d || '@c.us';
  END IF;
  INSERT INTO public.whatsapp_saida (id, user_id, conta, chat_id, texto, embaixador_id) VALUES (p_id, dono, v_conta, chat, t, emb.id);
END $$;

-- Para o dono: de quais embaixadores são os contatos do número (a "camada" na tela do WhatsApp).
CREATE FUNCTION public.whatsapp_contatos_de_embaixador(p_conta text) RETURNS TABLE (chave text, embaixador text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.chave, e.nome
    FROM public.clientes c
    JOIN public.embaixadores e ON e.cliente_id = c.id AND e.pode_whatsapp
    CROSS JOIN LATERAL public.embaixador_contatos_base(e) b
   WHERE c.user_id = auth.uid() AND c.whatsapp_conta = p_conta AND p_conta NOT IN ('principal', 'pessoal')
$$;

REVOKE ALL ON FUNCTION public.embaixador_permissoes(uuid, boolean, boolean, boolean), public.embaixador_quiz_criar(uuid, uuid), public.embaixador_leads_contatos(),
  public.embaixador_quiz(), public.embaixador_quiz_salvar(jsonb, timestamptz), public.embaixador_quiz_publicar(), public.embaixador_wa_conversas(),
  public.embaixador_wa_mensagens(text), public.embaixador_wa_enviar(uuid, text, text), public.whatsapp_contatos_de_embaixador(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.embaixador_permissoes(uuid, boolean, boolean, boolean), public.embaixador_quiz_criar(uuid, uuid), public.embaixador_leads_contatos(),
  public.embaixador_quiz(), public.embaixador_quiz_salvar(jsonb, timestamptz), public.embaixador_quiz_publicar(), public.embaixador_wa_conversas(),
  public.embaixador_wa_mensagens(text), public.embaixador_wa_enviar(uuid, text, text), public.whatsapp_contatos_de_embaixador(text) TO authenticated;
NOTIFY pgrst, 'reload schema';
