import { newId } from '../lib/id'
import type { BackupData, Car, Category, Expense, PlannedExpense, Service } from '../types'
import { cleanupOnError } from './cleanup'
import { deleteImage, saveImage } from './images'
import { getLegacyImage } from './legacy'
import * as remote from './remote'

export interface ImportResult {
  expenses: number
  planned: number
  photos: number
  /** fotos que o servidor recusou (acima de 3 MB ou fora do JPEG): não impedem a migração */
  photosSkipped: number
}

/**
 * Adiciona os dados de `source` à conta (nunca apaga nada). Categorias são casadas pelo nome;
 * as que não existem são criadas. Ids são regenerados. Fotos só vêm da migração local.
 */
export async function importInto(
  source: BackupData,
  opts: { withLegacyImages?: boolean; carId?: string } = {},
): Promise<ImportResult> {
  const current = await remote.fetchAll()
  // carro de destino de quem vem sem carro (backup antigo): o escolhido, se ainda existir, senão o mais antigo
  const target = current.cars.find((c) => c.id === opts.carId) ?? current.cars[0]
  if (!target) throw new Error('Nenhum carro encontrado na conta.')

  const fallback = current.categories.find((c) => c.isFallback)
  if (!fallback) throw new Error('Categoria "Outros" não encontrada na conta.')

  const byName = new Map(current.categories.map((c) => [c.name.trim().toLowerCase(), c.id]))
  const categoryMap = new Map<string, string>() // id antigo -> id novo
  const toCreate: Category[] = []
  for (const c of source.categories) {
    const key = c.name.trim().toLowerCase()
    let id = byName.get(key)
    if (!id) {
      id = newId()
      toCreate.push({ id, name: c.name.trim() })
      byName.set(key, id)
    }
    categoryMap.set(c.id, id)
  }
  await remote.insertCategories(toCreate)

  // carros casados pelo nome, como as categorias; os que não existem são criados
  const carByName = new Map(current.cars.map((c) => [c.name.trim().toLowerCase(), c.id]))
  const carMap = new Map<string, string>() // id antigo -> id novo
  const carsToCreate: Car[] = []
  for (const c of source.cars ?? []) {
    const key = c.name.trim().toLowerCase()
    let id = carByName.get(key)
    if (!id) {
      id = newId()
      carsToCreate.push({ id, name: c.name.trim(), model: c.model, year: c.year, fipe: c.fipe })
      carByName.set(key, id)
    }
    carMap.set(c.id, id)
  }
  await remote.insertCars(carsToCreate)
  const mapCar = (old?: string) => (old ? carMap.get(old) : undefined) ?? target.id
  const mapCategory = (old: string) => categoryMap.get(old) ?? fallback.id

  // séries de gasto recorrente: ids novos, no carro de destino; um gasto cuja série não veio no arquivo entra sem série
  const serviceMap = new Map<string, string>() // id antigo -> id novo
  const serviceCar = new Map<string, string>() // id novo -> carro da série
  const servicesToCreate: Service[] = []
  for (const s of source.services ?? []) {
    const id = newId()
    serviceMap.set(s.id, id)
    // a série fica no carro do primeiro gasto dela (os dois precisam estar no mesmo carro); sem gasto, no carro que veio com ela
    const first = source.expenses.find((e) => e.serviceId === s.id)
    const carId = mapCar(first ? first.carId : s.carId)
    serviceCar.set(id, carId)
    servicesToCreate.push({ id, carId, name: s.name.trim(), everyKm: s.everyKm, everyMonths: s.everyMonths })
  }
  await remote.insertServices(servicesToCreate)

  let photos = 0
  const uploaded: string[] = [] // fotos já no Storage: se o servidor recusar os gastos, saem de lá (não ficam órfãs nem duplicam na nova tentativa)
  let photosSkipped = 0
  const expenseMap = new Map<string, string>()
  const expenses: Expense[] = []
  // só mantém a ligação com a série se o gasto cai no mesmo carro dela (backup incoerente entra sem série)
  const linkedService = (e: { serviceId?: string; carId?: string }) => {
    const id = e.serviceId ? serviceMap.get(e.serviceId) : undefined
    return id && serviceCar.get(id) === mapCar(e.carId) ? id : undefined
  }
  const dropUploaded = () => Promise.allSettled(uploaded.map((id) => deleteImage(id)))
  try {
    for (const e of source.expenses) {
      const id = newId()
      expenseMap.set(e.id, id)
      const attachments: string[] = []
      if (opts.withLegacyImages) {
        for (const oldId of e.attachments ?? []) {
          const blob = await getLegacyImage(oldId)
          if (!blob) continue
          const imgId = newId()
          try {
            await saveImage(imgId, blob)
          } catch {
            // o servidor recusa fotos fora do limite (3 MB, JPEG): pula só essa foto, em vez de abortar a migração inteira
            photosSkipped++
            continue
          }
          uploaded.push(imgId)
          attachments.push(imgId)
          photos++
        }
      }
      expenses.push({ ...e, id, categoryId: mapCategory(e.categoryId), carId: mapCar(e.carId), serviceId: linkedService(e), attachments: attachments.length ? attachments : undefined })
    }
  } catch (e) {
    // qualquer falha no meio do envio das fotos: as que já subiram saem do Storage antes de repassar o erro
    await dropUploaded()
    throw e
  }
  await cleanupOnError(remote.insertExpenses(expenses), dropUploaded)

  const planned: PlannedExpense[] = source.planned.map((p) => ({
    ...p,
    id: newId(),
    categoryId: mapCategory(p.categoryId),
    carId: mapCar(p.carId),
    expenseId: p.expenseId ? expenseMap.get(p.expenseId) : undefined,
    status: p.status === 'done' && p.expenseId && expenseMap.has(p.expenseId) ? 'done' : 'planned',
  }))
  await remote.insertPlanned(planned)

  return { expenses: expenses.length, planned: planned.length, photos, photosSkipped }
}
