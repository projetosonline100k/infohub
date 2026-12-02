BEGIN;
DO $$
BEGIN
  PERFORM 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'edicoes_video' AND column_name = 'preparando_desde' AND is_nullable = 'YES';
  IF NOT FOUND THEN RAISE EXCEPTION 'faltou edicoes_video.preparando_desde'; END IF;
  UPDATE public.edicoes_video SET preparando_desde = now() WHERE false;
END $$;
ROLLBACK;
