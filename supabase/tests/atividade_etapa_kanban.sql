BEGIN;
DO $$
DECLARE dono uuid; proj uuid; t uuid; e text;
BEGIN
  SELECT user_id INTO dono FROM public.clientes WHERE user_id IS NOT NULL LIMIT 1;
  INSERT INTO public.clientes (nome_especialista, idade, nicho, user_id) VALUES ('Teste etapa', 30, 'teste', dono) RETURNING id INTO proj;
  DELETE FROM public.colunas_atividade WHERE cliente_id = proj;
  INSERT INTO public.colunas_atividade (cliente_id, user_id, nome, status_key, ordem, eh_conclusao) VALUES
    (proj, dono, 'Segunda-feira', 'segunda_feira', 0, false), (proj, dono, 'Terça-feira', 'terca_feira', 1, false),
    (proj, dono, 'Revisão', 'revisao', 2, false), (proj, dono, 'Finalizado', 'finalizado', 3, true);
  INSERT INTO public.atividades (titulo, cliente_id, user_id, status, data_atividade, data_vencimento)
    VALUES ('t', proj, dono, 'segunda_feira', current_date, '2026-11-30') RETURNING id INTO t;

  UPDATE public.atividades SET etapa = 'andamento' WHERE id = t;
  SELECT etapa INTO e FROM public.atividades WHERE id = t;
  ASSERT e = 'andamento', 'guarda a etapa';

  UPDATE public.atividades SET data_vencimento = '2026-12-01' WHERE id = t;
  SELECT etapa INTO e FROM public.atividades WHERE id = t;
  ASSERT e = 'andamento', 'trocar de dia mantém a etapa';

  UPDATE public.atividades SET status = 'revisao' WHERE id = t;
  SELECT etapa INTO e FROM public.atividades WHERE id = t;
  ASSERT e IS NULL, 'ir para coluna de etapa limpa a escolha';

  UPDATE public.atividades SET etapa = 'andamento' WHERE id = t;
  UPDATE public.atividades SET situacao = 'aguardando_aprovacao' WHERE id = t;
  SELECT etapa INTO e FROM public.atividades WHERE id = t;
  ASSERT e IS NULL, 'situação mudada pelo agente limpa a escolha';

  UPDATE public.atividades SET etapa = 'afazer' WHERE id = t;
  UPDATE public.atividades SET concluida = true WHERE id = t;
  SELECT etapa INTO e FROM public.atividades WHERE id = t;
  ASSERT e IS NULL, 'concluir limpa a escolha';

  BEGIN
    UPDATE public.atividades SET concluida = false, etapa = 'qualquer' WHERE id = t;
    ASSERT false, 'etapa inválida devia falhar';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
ROLLBACK;
