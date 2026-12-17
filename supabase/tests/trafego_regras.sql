-- trafego_regras: só o dono vê e mexe.
DO $$ DECLARE v int; BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000aa99', true);
  SELECT count(*) INTO v FROM public.trafego_regras;
  IF v <> 0 THEN RAISE EXCEPTION 'outra conta vê regras de tráfego'; END IF;
  UPDATE public.trafego_regras SET ativa = false; GET DIAGNOSTICS v = ROW_COUNT;
  IF v <> 0 THEN RAISE EXCEPTION 'outra conta mexe em regras de tráfego'; END IF;
  RESET ROLE;
END $$;

-- trafego_sessoes: outra conta não vê sessões de um projeto que não é dela (RLS)
DO $$ DECLARE v jsonb; BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000aa99', true);
  v := public.trafego_sessoes('09d84886-647f-4daf-932f-b9e3878d1907', current_date - 30);
  IF jsonb_array_length(v) <> 0 THEN RAISE EXCEPTION 'outra conta vê sessões do quiz'; END IF;
  RESET ROLE;
END $$;
