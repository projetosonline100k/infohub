-- Venda sem UTM própria herda a origem do mesmo comprador (06/12/2026).
-- Caso real (Instalingo): a pessoa entra pelo anúncio, faz o quiz, gera um Pix e não paga; depois recebe no WhatsApp
-- um link sem UTM e compra. A venda chegava "sem origem" e o criativo perdia a venda. Agora, se a venda não tem UTM
-- de anúncio, procura (mesmo e-mail ou mesmos 8 últimos dígitos do telefone, no mesmo projeto, antes da venda):
--   1) o checkout anterior com UTM (Pix/boleto gerado, outra tentativa), senão
--   2) a resposta do quiz com UTM.
-- As colunas utm_* continuam com o que a plataforma mandou; a origem herdada fica em utm_atribuida + atribuicao.

alter table public.vendas_plataforma_eventos
  add column if not exists utm_atribuida jsonb,
  add column if not exists atribuicao text check (atribuicao in ('checkout_anterior', 'quiz'));

comment on column public.vendas_plataforma_eventos.utm_atribuida is 'UTM herdada do mesmo comprador quando a venda veio sem UTM (ex.: fechada por link do WhatsApp).';
comment on column public.vendas_plataforma_eventos.atribuicao is 'De onde veio utm_atribuida: checkout_anterior (outro checkout do comprador com UTM) ou quiz (resposta do quiz).';

create index if not exists quiz_respostas_cliente_email_idx on public.quiz_respostas (cliente_id, lower(email));
create index if not exists vendas_plataforma_eventos_email_idx on public.vendas_plataforma_eventos (lower(comprador_email));

create or replace function public.vendas_tem_utm(utm_campaign text, utm_medium text, utm_content text, utm_term text)
returns boolean language sql immutable as $$
  select exists (
    select 1 from unnest(array[utm_campaign, utm_medium, utm_content, utm_term]) v
    where coalesce(btrim(v), '') <> '' and v !~ '\{\{.*\}\}'
  );
$$;

create or replace function public.vendas_tel8(t text)
returns text language sql immutable as $$
  select nullif(right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 8), '')
$$;

-- Origem herdada para um evento (sem gravar nada).
create or replace function public.vendas_origem_herdada(
  p_id uuid, p_produto_id uuid, p_email text, p_telefone text, p_quando timestamptz,
  out utm jsonb, out fonte text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_cliente uuid;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_tel8 text := public.vendas_tel8(p_telefone);
  v_ate timestamptz := coalesce(p_quando, now());
begin
  if v_email is null and v_tel8 is null then return; end if;
  select cliente_id into v_cliente from produtos_cliente where id = p_produto_id;
  if v_cliente is null then return; end if;

  select jsonb_strip_nulls(jsonb_build_object('utm_source', e.utm_source, 'utm_medium', e.utm_medium,
           'utm_campaign', e.utm_campaign, 'utm_content', e.utm_content, 'utm_term', e.utm_term)), 'checkout_anterior'
    into utm, fonte
  from vendas_plataforma_eventos e
  join produtos_cliente p on p.id = e.produto_id and p.cliente_id = v_cliente
  where e.id is distinct from p_id
    and e.recebido_em <= v_ate and e.recebido_em > v_ate - interval '30 days'
    and public.vendas_tem_utm(e.utm_campaign, e.utm_medium, e.utm_content, e.utm_term)
    and ((v_email is not null and lower(e.comprador_email) = v_email)
      or (v_tel8 is not null and public.vendas_tel8(e.comprador_telefone) = v_tel8))
  order by e.recebido_em desc
  limit 1;
  if utm is not null then return; end if;

  select jsonb_strip_nulls(jsonb_build_object('utm_source', r.utm->>'utm_source', 'utm_medium', r.utm->>'utm_medium',
           'utm_campaign', r.utm->>'utm_campaign', 'utm_content', r.utm->>'utm_content', 'utm_term', r.utm->>'utm_term')), 'quiz'
    into utm, fonte
  from quiz_respostas r
  where r.cliente_id = v_cliente
    and r.criada_em <= v_ate and r.criada_em > v_ate - interval '30 days'
    and public.vendas_tem_utm(r.utm->>'utm_campaign', r.utm->>'utm_medium', r.utm->>'utm_content', r.utm->>'utm_term')
    and ((v_email is not null and lower(r.email) = v_email)
      or (v_tel8 is not null and public.vendas_tel8(r.whatsapp) = v_tel8))
  order by r.criada_em desc
  limit 1;
end;
$$;
revoke all on function public.vendas_origem_herdada(uuid, uuid, text, text, timestamptz) from public, anon, authenticated;

create or replace function public.vendas_atribuir_utm()
returns trigger language plpgsql security definer set search_path = public as $$
declare h record;
begin
  if public.vendas_tem_utm(new.utm_campaign, new.utm_medium, new.utm_content, new.utm_term) then
    new.utm_atribuida := null; new.atribuicao := null;
    return new;
  end if;
  select * into h from public.vendas_origem_herdada(new.id, new.produto_id, new.comprador_email, new.comprador_telefone, coalesce(new.recebido_em, now()));
  new.utm_atribuida := h.utm;
  new.atribuicao := case when h.utm is null then null else h.fonte end;
  return new;
end;
$$;

drop trigger if exists vendas_atribuir_utm on public.vendas_plataforma_eventos;
create trigger vendas_atribuir_utm before insert on public.vendas_plataforma_eventos
  for each row execute function public.vendas_atribuir_utm();

-- Preenche o que já chegou sem UTM.
do $$
declare e record; h record;
begin
  for e in select id, produto_id, comprador_email, comprador_telefone, recebido_em from public.vendas_plataforma_eventos
           where not public.vendas_tem_utm(utm_campaign, utm_medium, utm_content, utm_term) loop
    select * into h from public.vendas_origem_herdada(e.id, e.produto_id, e.comprador_email, e.comprador_telefone, e.recebido_em);
    if h.utm is not null then
      update public.vendas_plataforma_eventos set utm_atribuida = h.utm, atribuicao = h.fonte where id = e.id;
    end if;
  end loop;
end $$;
