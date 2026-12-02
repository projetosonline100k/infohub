BEGIN;
DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.edicoes_video', 'preparando_desde', 'SELECT') THEN
    RAISE EXCEPTION 'o app não consegue ler edicoes_video.preparando_desde';
  END IF;
  IF has_column_privilege('authenticated', 'public.edicoes_video', 'preparando_desde', 'UPDATE') THEN
    RAISE EXCEPTION 'só o serviço do Danilo escreve preparando_desde';
  END IF;
END $$;
-- a consulta do painel, com o papel do app
SET LOCAL ROLE authenticated;
SELECT id, titulo, status, mensagem, versao, final_drive, duracao, formato, opcoes_formato, previa_url, projeto_em, cliente_id,
       criado_em, atualizado_em, video_vertical_id, atividade_id, preparando_desde FROM public.edicoes_video LIMIT 1;
RESET ROLE;
ROLLBACK;
