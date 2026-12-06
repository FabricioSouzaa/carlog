import { describe, expect, it } from 'vitest'
import { deleteCarBlocker, forCar, linkedToMove, resolveActiveCarId } from './cars'

const cars = [{ id: 'a', name: 'Gol' }, { id: 'b', name: 'Civic' }]

describe('resolveActiveCarId', () => {
  it('usa o guardado se existir', () => expect(resolveActiveCarId(cars, 'b')).toBe('b'))
  it('guardado que não existe mais cai no mais antigo', () => expect(resolveActiveCarId(cars, 'zzz')).toBe('a'))
  it('sem guardado usa o mais antigo', () => expect(resolveActiveCarId(cars, null)).toBe('a'))
  it('sem carros devolve undefined', () => expect(resolveActiveCarId([], 'a')).toBeUndefined())
})

describe('forCar', () => {
  const items = [{ carId: 'a', n: 1 }, { carId: 'b', n: 2 }]
  it('filtra pelo carro', () => expect(forCar(items, 'b')).toEqual([{ carId: 'b', n: 2 }]))
  it('sem carro devolve vazio', () => expect(forCar(items, undefined)).toEqual([]))
})

describe('deleteCarBlocker', () => {
  const none = { expenses: [], planned: [] }
  it('o último carro não sai', () => expect(deleteCarBlocker([cars[0]], 'a', none)).toMatch(/último/))
  it('carro com gasto não sai', () => expect(deleteCarBlocker(cars, 'a', { expenses: [{ carId: 'a' }], planned: [] })).toMatch(/gastos/))
  it('carro com planejado não sai', () => expect(deleteCarBlocker(cars, 'a', { expenses: [], planned: [{ carId: 'a' }] })).toMatch(/planejados/))
  it('carro vazio e não último pode sair', () => expect(deleteCarBlocker(cars, 'a', { expenses: [{ carId: 'b' }], planned: [] })).toBeNull())
})

describe('linkedToMove', () => {
  const expenses = [{ id: 'e1' }, { id: 'e2' }]
  const planned = [{ id: 'p1', expenseId: 'e1' }, { id: 'p2' }, { id: 'p3', expenseId: 'sumiu' }]
  it('gasto leva o planejado que o gerou', () =>
    expect(linkedToMove(expenses, planned, { kind: 'expense', id: 'e1' })).toEqual({ expenseIds: [], plannedIds: ['p1'], serviceIds: [] }))
  it('gasto sem planejado não leva nada', () =>
    expect(linkedToMove(expenses, planned, { kind: 'expense', id: 'e2' })).toEqual({ expenseIds: [], plannedIds: [], serviceIds: [] }))
  it('planejado realizado leva o gasto', () =>
    expect(linkedToMove(expenses, planned, { kind: 'planned', id: 'p1' })).toEqual({ expenseIds: ['e1'], plannedIds: [], serviceIds: [] }))
  it('planejado pendente não leva nada', () =>
    expect(linkedToMove(expenses, planned, { kind: 'planned', id: 'p2' })).toEqual({ expenseIds: [], plannedIds: [], serviceIds: [] }))
  it('ignora gasto que não existe mais', () =>
    expect(linkedToMove(expenses, planned, { kind: 'planned', id: 'p3' })).toEqual({ expenseIds: [], plannedIds: [], serviceIds: [] }))
  describe('série', () => {
    const ex = [{ id: 'e1', serviceId: 's' }, { id: 'e2', serviceId: 's' }, { id: 'e3' }]
    const pl = [{ id: 'p1', expenseId: 'e1' }, { id: 'p2', expenseId: 'e2' }, { id: 'p3', expenseId: 'e3' }]
    it('gasto da série leva os outros gastos, a série e os planejados ligados', () =>
      expect(linkedToMove(ex, pl, { kind: 'expense', id: 'e1' })).toEqual({ expenseIds: ['e2'], plannedIds: ['p1', 'p2'], serviceIds: ['s'] }))
    it('planejado de um gasto da série leva a série inteira', () =>
      expect(linkedToMove(ex, pl, { kind: 'planned', id: 'p1' })).toEqual({ expenseIds: ['e1', 'e2'], plannedIds: ['p2'], serviceIds: ['s'] }))
    it('gasto fora de série não leva a série', () =>
      expect(linkedToMove(ex, pl, { kind: 'expense', id: 'e3' })).toEqual({ expenseIds: [], plannedIds: ['p3'], serviceIds: [] }))
  })
})
