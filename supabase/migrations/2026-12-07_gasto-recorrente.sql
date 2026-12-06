-- Gasto recorrente (issue #83): uma "série" (tabela `services`) guarda o intervalo em km e/ou em meses, e cada gasto pode
-- apontar para uma série (`expenses.service_id`). O app calcula o que vem por aí a partir do último gasto da série.
-- Para PROJETOS JÁ CRIADOS: Supabase → SQL Editor → New query → cole tudo → Run. Pode rodar mais de uma vez.
-- (Projetos novos já recebem isso pelo schema.sql.) Só ADICIONA (tabela e coluna opcional) e troca uma função: não mexe em
-- nenhum dado existente, e o app antigo continua funcionando. Rode ANTES de o app novo ir ao ar.
--
-- Apagar uma série só solta os gastos (service_id volta a nulo); os gastos ficam. A chave composta (user_id, ...) impede
-- apontar para série de outra conta. `move_to_car` passa a levar a série inteira junto (todos os gastos dela e os planejados ligados).
--
-- Conferir depois (só leitura): select count(*) as series from public.services;   -- 0 no começo

begin;

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  car_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  every_km integer check (every_km between 1 and 1000000),
  every_months integer check (every_months between 1 and 240),
  created_at timestamptz not null default now(),
  -- cascade: carro sem gastos leva embora as séries vazias dele (carro COM gastos continua protegido pela chave dos gastos, que recusa e desfaz tudo)
  constraint services_user_car_fk foreign key (user_id, car_id) references public.cars (user_id, id) on delete cascade,
  constraint services_name_len check (char_length(name) <= 200),
  -- pelo menos um intervalo
  constraint services_interval check (every_km is not null or every_months is not null)
);
create unique index if not exists services_user_id_id_idx on public.services (user_id, id);
create index if not exists services_user_car_idx on public.services (user_id, car_id);

alter table public.services enable row level security;
drop policy if exists "own rows" on public.services;
create policy "own rows" on public.services for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.expenses add column if not exists service_id uuid;
alter table public.expenses drop constraint if exists expenses_user_service_fk;
-- set null só em service_id: um set null simples também zeraria user_id (obrigatório). Postgres 15+.
alter table public.expenses add constraint expenses_user_service_fk
  foreign key (user_id, service_id) references public.services (user_id, id) on delete set null (service_id);
create index if not exists expenses_user_service_idx on public.expenses (user_id, service_id);

create or replace function public.move_to_car(p_kind text, p_id uuid, p_car_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_expense uuid;
  v_service uuid;
begin
  if p_kind = 'expense' then
    update public.expenses set car_id = p_car_id where id = p_id;
    if not found then
      raise exception 'Gasto não encontrado.' using errcode = 'P0002';
    end if;
    update public.planned_expenses set car_id = p_car_id where expense_id = p_id;
    v_expense := p_id;
  elsif p_kind = 'planned' then
    update public.planned_expenses set car_id = p_car_id where id = p_id returning expense_id into v_expense;
    if not found then
      raise exception 'Planejado não encontrado.' using errcode = 'P0002';
    end if;
    if v_expense is not null then
      update public.expenses set car_id = p_car_id where id = v_expense;
    end if;
  else
    raise exception 'Tipo inválido.' using errcode = '22023';
  end if;
  -- gasto de uma série: a série inteira (e os planejados ligados aos gastos dela) vai junto
  if v_expense is not null then
    select service_id into v_service from public.expenses where id = v_expense;
    if v_service is not null then
      update public.services set car_id = p_car_id where id = v_service;
      update public.planned_expenses set car_id = p_car_id
        where expense_id in (select id from public.expenses where service_id = v_service);
      update public.expenses set car_id = p_car_id where service_id = v_service;
    end if;
  end if;
end;
$$;

revoke execute on function public.move_to_car(text, uuid, uuid) from public, anon;
grant execute on function public.move_to_car(text, uuid, uuid) to authenticated;

commit;
