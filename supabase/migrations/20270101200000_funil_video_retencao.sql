-- Retenção da VSL: 'livros_s<segundo>' = assistiu até ali (de 5 em 5 s); 'livros_d<segundo>' = abriu a página com vídeo, botões nesse segundo.
ALTER TABLE public.funil_eventos DROP CONSTRAINT IF EXISTS funil_eventos_passo_check;
ALTER TABLE public.funil_eventos ADD CONSTRAINT funil_eventos_passo_check CHECK (
  passo IN ('pagina_abriu','pagina_planos','checkout_basico','checkout_completo','insta_abriu','insta_sim','insta_nao','livros_abriu','livros_video','livros_oferta','livros_sim','livros_nao')
  OR passo ~ '^livros_[sd][0-9]{1,4}$'
);
