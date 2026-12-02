-- Tela Roteiros (02/12/2026, Davi, com um desenho: arrastar o documento para a lateral "Pronto" e escolher: criar vídeo do
-- Instalivros, criar vídeo dark ou enviar para o Davi). Guarda no próprio card para onde ele já foi:
-- {"pronto": true, "clone": {"em", "quantos"}, "dark": {"em", "perfis": ["nome"]}, "davi": {"em"}}.
-- Só uma coluna: as policies de videos_vertical continuam as mesmas.
ALTER TABLE public.videos_vertical ADD COLUMN IF NOT EXISTS destinos jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.videos_vertical DROP CONSTRAINT IF EXISTS videos_vertical_destinos_objeto;
ALTER TABLE public.videos_vertical ADD CONSTRAINT videos_vertical_destinos_objeto CHECK (jsonb_typeof(destinos) = 'object');
