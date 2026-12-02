BEGIN;
DO $$
BEGIN
  INSERT INTO public.zapcut_contas (telefone, chat_id) VALUES ('5500000000009', 'x@c.us');
  IF (SELECT pausada FROM public.zapcut_contas WHERE telefone = '5500000000009') THEN RAISE EXCEPTION 'nasceu pausada'; END IF;
  IF has_table_privilege('anon', 'public.zapcut_contas', 'SELECT') THEN RAISE EXCEPTION 'tabela aberta'; END IF;
END $$;
ROLLBACK;
