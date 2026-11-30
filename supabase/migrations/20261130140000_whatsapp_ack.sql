-- Confirmação de leitura de verdade (30/11/2026, Davi: "os dois azuizinhos precisam ser verdadeiros"). O servidor grava o que o
-- WhatsApp informa: 1 = enviada, 2 = entregue, 3 = lida, 4 = áudio ouvido, -1 = erro. NULL = não sabemos (nunca vira azul).
ALTER TABLE public.whatsapp_mensagens ADD COLUMN IF NOT EXISTS ack smallint;
-- as que ainda podem mudar de estado (o servidor consulta a cada poucos segundos)
CREATE INDEX IF NOT EXISTS whatsapp_mensagens_ack_pendente_idx ON public.whatsapp_mensagens (enviada_em DESC)
  WHERE de_mim AND NOT eh_grupo AND coalesce(ack, 0) < 3;
NOTIFY pgrst, 'reload schema';
