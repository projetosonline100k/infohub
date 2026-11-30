-- Regressão: o app lê o estado de leitura, mas não consegue escrevê-lo (só o servidor).
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  PERFORM ack FROM public.whatsapp_mensagens LIMIT 1;
  BEGIN
    UPDATE public.whatsapp_mensagens SET ack = 3 WHERE false;
    RAISE EXCEPTION 'o app conseguiu marcar como lida';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
