import type { Car } from '../types'

/** Carro ativo: o guardado neste aparelho, se ainda existir; senão o mais antigo (a lista já vem ordenada). */
export function resolveActiveCarId(cars: Car[], stored: string | null | undefined): string | undefined {
  if (stored && cars.some((c) => c.id === stored)) return stored
  return cars[0]?.id
}

/** Só os itens do carro dado (gastos e planejados). */
export function forCar<T extends { carId: string }>(items: T[], carId: string | undefined): T[] {
  return carId ? items.filter((i) => i.carId === carId) : []
}

/** Por que este carro não pode ser apagado agora (null = pode). O banco confere de novo: isto só dá a mensagem antes. */
export function deleteCarBlocker(
  cars: Car[],
  carId: string,
  usage: { expenses: { carId: string }[]; planned: { carId: string }[] },
): string | null {
  if (cars.length <= 1) return 'O último carro não pode ser removido.'
  if (usage.expenses.some((e) => e.carId === carId) || usage.planned.some((p) => p.carId === carId)) {
    return 'Esse carro tem gastos ou planejados. Apague esses lançamentos antes de remover o carro.'
  }
  return null
}

/**
 * Ao mudar um lançamento de carro, o que está ligado a ele vai junto (um planejado "realizado" e o gasto que ele gerou),
 * para o par não ficar metade num carro e metade noutro. Devolve os ids ligados, sem incluir o próprio lançamento.
 */
export function linkedToMove(
  expenses: { id: string }[],
  planned: { id: string; expenseId?: string }[],
  ref: { kind: 'expense' | 'planned'; id: string },
): { expenseIds: string[]; plannedIds: string[] } {
  if (ref.kind === 'expense') {
    return { expenseIds: [], plannedIds: planned.filter((p) => p.expenseId === ref.id).map((p) => p.id) }
  }
  const expenseId = planned.find((p) => p.id === ref.id)?.expenseId
  return { expenseIds: expenseId && expenses.some((e) => e.id === expenseId) ? [expenseId] : [], plannedIds: [] }
}
