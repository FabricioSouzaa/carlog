-- Mover um gasto ou planejado para outro carro, de uma vez só (atômico): o par ligado (planejado "realizado" e o gasto
-- que ele gerou) vai junto, então nunca fica metade em cada carro. Só muda o `car_id`, sem tocar nos outros campos.
-- Para PROJETOS JÁ CRIADOS: Supabase → SQL Editor → New query → cole tudo → Run. Pode rodar mais de uma vez.
-- (Projetos novos já recebem isso pelo schema.sql.) Só cria uma função: não mexe em nenhum dado. Rode ANTES de o app novo ir ao ar.
-- `security invoker` mantém o RLS, e a chave estrangeira composta (user_id, car_id) recusa carro de outra conta.

begin;

create or replace function public.move_to_car(p_kind text, p_id uuid, p_car_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_expense uuid;
begin
  if p_kind = 'expense' then
    update public.expenses set car_id = p_car_id where id = p_id;
    if not found then
      raise exception 'Gasto não encontrado.' using errcode = 'P0002';
    end if;
    update public.planned_expenses set car_id = p_car_id where expense_id = p_id;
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
end;
$$;

revoke execute on function public.move_to_car(text, uuid, uuid) from public, anon;
grant execute on function public.move_to_car(text, uuid, uuid) to authenticated;

commit;
