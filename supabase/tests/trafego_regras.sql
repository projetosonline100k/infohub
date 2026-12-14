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
