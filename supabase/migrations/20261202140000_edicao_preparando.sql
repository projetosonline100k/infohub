-- 02/12/2026 (Davi: "o status que aparece tem que ser o que aparece quando eu clico; diz revisar e ainda está sendo editado"):
-- a edição automática do Danilo gera a prévia (status 'revisar') no meio do trabalho e ainda continua conferindo e refazendo.
-- Enquanto ele não termina, preparando_desde fica preenchido e a tela mostra "Em edição". Só o serviço do Danilo escreve.
ALTER TABLE public.edicoes_video ADD COLUMN IF NOT EXISTS preparando_desde timestamptz;
