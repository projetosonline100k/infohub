BEGIN;
DO $$
DECLARE v_cliente uuid; v_id uuid; v_destinos jsonb;
BEGIN
  SELECT id INTO v_cliente FROM clientes LIMIT 1;
  INSERT INTO videos_vertical (cliente_id, titulo, status, ordem) VALUES (v_cliente, 'teste destinos', 'roteiro', 0) RETURNING id, destinos INTO v_id, v_destinos;
  IF v_destinos <> '{}'::jsonb THEN RAISE EXCEPTION 'destinos devia nascer vazio'; END IF;
  UPDATE videos_vertical SET destinos = '{"pronto": true}' WHERE id = v_id;
  BEGIN
    UPDATE videos_vertical SET destinos = '[]' WHERE id = v_id;
    RAISE EXCEPTION 'destinos aceitou lista';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
ROLLBACK;
