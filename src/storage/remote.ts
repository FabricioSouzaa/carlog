import { supabase } from '../supabase'
import type { AppData, Car, Category, Expense, PlannedExpense, Service } from '../types'
import {
  CAR_COLUMNS,
  carFromRow,
  carToRow,
  categoryFromRow,
  expenseFromRow,
  expenseToRow,
  plannedFromRow,
  plannedToRow,
  serviceFromRow,
  serviceToRow,
  type CarRow,
  type CategoryRow,
  type ExpenseRow,
  type PlannedRow,
  type ServiceRow,
} from './mappers'

// Única camada que fala com o banco. user_id é preenchido pelo próprio banco (auth.uid()).

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  // o `code` vem do servidor (Postgres/PostgREST); falha de rede não tem, e isso importa para decidir se apaga fotos
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code })
  return res.data as T
}

export async function fetchAll(): Promise<AppData> {
  const [cars, cats, exps, plans, services] = await Promise.all([
    supabase.from('cars').select(CAR_COLUMNS).order('created_at').order('id'),
    supabase.from('categories').select('id,name,is_fallback').order('created_at'),
    supabase.from('expenses').select('*').order('created_at'),
    supabase.from('planned_expenses').select('*').order('created_at'),
    supabase.from('services').select('id,car_id,name,every_km,every_months').order('created_at').order('id'),
  ])
  return {
    cars: check<CarRow[]>(cars).map(carFromRow),
    categories: check<CategoryRow[]>(cats).map(categoryFromRow),
    expenses: check<ExpenseRow[]>(exps).map(expenseFromRow),
    planned: check<PlannedRow[]>(plans).map(plannedFromRow),
    services: check<ServiceRow[]>(services).map(serviceFromRow),
  }
}

/**
 * Grava a série. Nova: cria (mesmo id a cada tentativa, então reenviar não duplica). Existente: só nome e intervalos, NUNCA o carro,
 * que só muda por `moveToCar` (um aparelho desatualizado não desfaz uma mudança de carro feita em outro).
 */
export async function saveService(s: Service, isNew: boolean): Promise<void> {
  if (isNew) {
    check(await supabase.from('services').upsert(serviceToRow(s), { onConflict: 'id' }))
    return
  }
  const { id, car_id: _car, ...row } = serviceToRow(s)
  check(await supabase.from('services').update(row).eq('id', id))
}

export async function insertServices(list: Service[]): Promise<void> {
  if (list.length === 0) return
  check(await supabase.from('services').insert(list.map(serviceToRow)))
}

export async function insertExpenses(list: Expense[]): Promise<void> {
  if (list.length === 0) return
  check(await supabase.from('expenses').insert(list.map(expenseToRow)))
}

export async function updateExpense(e: Expense): Promise<void> {
  // o carro não vai aqui: mudar de carro é `moveToCar` (atômico, leva o par ligado); assim uma edição nunca desfaz uma mudança de carro
  const { id, car_id: _car, ...row } = expenseToRow(e)
  check(await supabase.from('expenses').update(row).eq('id', id))
}

/** Muda o carro de um gasto ou planejado; o par ligado (planejado realizado ↔ gasto) vai junto, tudo numa transação. */
export async function moveToCar(kind: 'expense' | 'planned', id: string, carId: string): Promise<void> {
  check(await supabase.rpc('move_to_car', { p_kind: kind, p_id: id, p_car_id: carId }))
}

export async function deleteExpense(id: string): Promise<void> {
  // função do banco (atômica): o planejado que originou o gasto volta a ficar pendente e o gasto é apagado
  check(await supabase.rpc('delete_expense', { p_id: id }))
}

export async function insertPlanned(list: PlannedExpense[]): Promise<void> {
  if (list.length === 0) return
  check(await supabase.from('planned_expenses').insert(list.map(plannedToRow)))
}

export async function updatePlanned(p: PlannedExpense): Promise<void> {
  const { id, car_id: _car, ...row } = plannedToRow(p)
  check(await supabase.from('planned_expenses').update(row).eq('id', id))
}

export async function deletePlanned(id: string): Promise<void> {
  check(await supabase.from('planned_expenses').delete().eq('id', id))
}

export async function completePlanned(plannedId: string, e: Expense): Promise<void> {
  // função do banco (atômica): cria o gasto e liga ao planejado; se falhar, nada muda (e repetir não duplica)
  check(
    await supabase.rpc('complete_planned', {
      p_planned_id: plannedId,
      p_expense_id: e.id,
      p_description: e.description,
      p_amount: e.amount,
      p_date: e.date,
      p_category_id: e.categoryId,
      p_type: e.type,
      p_odometer: e.odometer ?? null,
      p_notes: e.notes ?? null,
      p_attachments: e.attachments ?? [],
      p_created_at: e.createdAt,
    }),
  )
}

export async function insertCars(list: Car[]): Promise<void> {
  if (list.length === 0) return
  check(await supabase.from('cars').insert(list.map(carToRow)))
}

export async function updateCar(c: Car): Promise<void> {
  const { id, ...row } = carToRow(c)
  check(await supabase.from('cars').update(row).eq('id', id))
}

/** O banco recusa apagar o último carro (gatilho, code P0002) e carro com gastos ou planejados (chave estrangeira, 23503). */
export async function deleteCar(id: string): Promise<void> {
  check(await supabase.from('cars').delete().eq('id', id))
}

export async function insertCategories(list: Category[]): Promise<void> {
  if (list.length === 0) return
  check(await supabase.from('categories').insert(list.map((c) => ({ id: c.id, name: c.name }))))
}

export async function renameCategory(id: string, name: string): Promise<void> {
  check(await supabase.from('categories').update({ name }).eq('id', id))
}

/** Move os lançamentos para a categoria "Outros" e remove a categoria (tudo numa função do banco, que acha o "Outros"). */
export async function removeCategory(id: string): Promise<void> {
  check(await supabase.rpc('remove_category', { p_id: id }))
}
