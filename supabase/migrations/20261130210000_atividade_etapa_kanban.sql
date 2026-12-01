-- 30/11 (Davi: "quero uma visualização estilo kanban, e conseguir selecionar os projetos"): o Kanban geral tem
-- A fazer / Em andamento / Em revisão / Concluídas para todos os projetos. Em projeto cujas colunas são dias da
-- semana não há coluna de etapa, então a etapa escolhida no quadro fica aqui (null = calculada como antes).
alter table public.atividades add column if not exists etapa text
  check (etapa in ('afazer', 'andamento', 'revisao'));

-- A escolha vale até a tarefa andar por outro caminho: concluiu, um agente mudou a situação, ou ela foi para
-- uma coluna de etapa (Backlog, Em Execução, Revisão…) no kanban do projeto. Trocar de dia não mexe.
create or replace function public.atividade_limpa_etapa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.etapa is distinct from old.etapa then
    if coalesce(new.concluida, false) then new.etapa := null; end if;
    return new;
  end if;
  if new.etapa is null then return new; end if;
  if coalesce(new.concluida, false)
     or new.situacao is distinct from old.situacao
     or (new.status is distinct from old.status and new.cliente_id is not distinct from old.cliente_id
         and exists (select 1 from colunas_atividade c where c.cliente_id is not distinct from new.cliente_id
                       and c.status_key = new.status and public.dia_da_coluna(c.nome) is null)) then
    new.etapa := null;
  end if;
  return new;
end $$;

-- Nome começando com "zz": roda depois dos gatilhos que ajustam status/concluida.
drop trigger if exists zz_atividade_limpa_etapa on public.atividades;
create trigger zz_atividade_limpa_etapa before update on public.atividades
  for each row execute function public.atividade_limpa_etapa();
