-- edicoes_video libera leitura coluna por coluna; a 20261202140000 criou preparando_desde sem liberar,
-- e o painel de vídeos passou a falhar inteiro ("Não consegui carregar as edições agora").
GRANT SELECT (preparando_desde) ON public.edicoes_video TO authenticated;
