-- Regressão: sem login só sobe no endereço anotado num pedido pendente, e não enxerga o arquivo de ninguém.
BEGIN;
INSERT INTO public.whatsapp_midia_web (mensagem_id, user_id, conta, caminho) VALUES ('wenv:1', '10000000-0000-0000-0000-000000000921', 'wenvteste', '10000000-0000-0000-0000-000000000921/segredo.jpg');
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('whatsapp-midia', '10000000-0000-0000-0000-000000000921/outro.jpg');
    RAISE EXCEPTION 'subiu fora do endereço';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('whatsapp-midia', '10000000-0000-0000-0000-000000000921/segredo.jpg');
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'whatsapp-midia' AND name LIKE '%000000000921/%') THEN RAISE EXCEPTION 'sem login leu o arquivo'; END IF;
END $$;
ROLLBACK;
