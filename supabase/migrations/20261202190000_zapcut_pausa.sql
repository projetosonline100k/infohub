-- ZapCut num número pessoal: a conversa só vale depois de a pessoa escrever "zapcut" e pode ser encerrada ("sair", ou o dono responder à mão).
ALTER TABLE public.zapcut_contas ADD COLUMN IF NOT EXISTS pausada boolean NOT NULL DEFAULT false;
