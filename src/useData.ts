import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppError } from './lib/appError'
import { diffAttachments } from './lib/attachments'
import { deleteCarBlocker, forCar, linkedToMove, resolveActiveCarId } from './lib/cars'
import { newId } from './lib/id'
import { useFormError } from './useFormError'
import { importInto, type ImportResult } from './storage/backup'
import { cleanupOnError, insertOnce, thenCleanup } from './storage/cleanup'
import { deleteImage } from './storage/images'
import * as remote from './storage/remote'
import type { AppData, BackupData, Car, Expense, PlannedExpense, Service } from './types'

// `carId` é opcional na entrada: sem ele, o lançamento vai para o carro ativo.
// `id` e `createdAt` (só ao criar) vêm do formulário e ficam os mesmos a cada tentativa: reenviar depois de uma falha de rede não duplica o lançamento e o payload é idêntico.
export type ServiceInput = Omit<Service, 'carId'>
// `service` cria ou atualiza a série do gasto (id novo = série nova; id existente = muda o intervalo); `serviceId` só liga a uma série que já existe
export type ExpenseInput = Omit<Expense, 'id' | 'createdAt' | 'carId'> & { id?: string; createdAt?: string; carId?: string; service?: ServiceInput }
export type PlannedInput = Omit<PlannedExpense, 'id' | 'status' | 'expenseId' | 'carId'> & { id?: string; carId?: string }
export type CarInput = Omit<Car, 'id'>

const NO_CAR = 'Os dados ainda estão carregando. Tente de novo em instantes.'
// uma chave por usuário: em navegador compartilhado, a escolha de uma conta não vale para outra
const activeCarKey = (userId: string) => `carlog:active-car:${userId}`
// só uma conveniência deste aparelho: se o armazenamento falhar, vale o carro mais antigo
const readActiveCar = (userId: string): string | null => {
  try {
    return localStorage.getItem(activeCarKey(userId))
  } catch {
    return null
  }
}

const dropPhotos = (ids: string[] = []) => Promise.allSettled(ids.map((id) => deleteImage(id)))

/** Tira a série do `input` e devolve o gasto sem ela, a série a gravar e o id dela no gasto. */
function splitService(input: ExpenseInput, carId: string, services: Service[]) {
  const { service: draft, ...rest } = input
  const existing = draft ? services.find((s) => s.id === draft.id) : undefined
  // a série existente fica no carro dela; só a nova nasce no carro do gasto
  const service: Service | undefined = draft ? { ...draft, carId: existing?.carId ?? carId } : undefined
  return { rest, service, isNewService: draft !== undefined && !existing, serviceId: service?.id ?? input.serviceId }
}
const upsertLocalService = (list: Service[], service?: Service) => (service ? [...list.filter((s) => s.id !== service.id), service] : list)

const EMPTY: AppData = { cars: [], categories: [], expenses: [], planned: [], services: [] }

/**
 * Estado do app espelhando o banco. As alterações aparecem na hora (otimista) e são enviadas
 * ao Supabase; se o envio falhar, mostra o erro e recarrega o estado real do servidor.
 */
export function useData(userId: string) {
  const [data, setData] = useState<AppData>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [error, setError, errorKey] = useFormError()
  const [storedCar, setStoredCar] = useState(() => readActiveCar(userId))
  const activeCarId = resolveActiveCarId(data.cars, storedCar)

  const dataRef = useRef(data)
  useEffect(() => {
    dataRef.current = data
  }, [data])

  // as telas veem só o carro ativo (categorias e lista de carros são da conta toda); `allData` é para o backup
  const view = useMemo<AppData>(
    () => ({ ...data, expenses: forCar(data.expenses, activeCarId), planned: forCar(data.planned, activeCarId), services: forCar(data.services, activeCarId) }),
    [data, activeCarId],
  )

  // gravações de carro em andamento: um gasto num carro recém-criado espera o carro chegar ao banco (a chave estrangeira recusaria antes)
  const carWrites = useRef<Promise<unknown>>(Promise.resolve())
  const afterCars = useCallback(<T,>(run: () => Promise<T>): Promise<T> => carWrites.current.then(run), [])
  /** Gravação de carro em fila: cada uma espera a anterior (inserir, renomear e apagar o mesmo carro seguem a ordem dos toques). */
  const queueCar = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    const write = carWrites.current.then(run)
    carWrites.current = write.catch(() => {})
    return write
  }, [])

  const activeCarRef = useRef(activeCarId)
  useEffect(() => {
    activeCarRef.current = activeCarId
  }, [activeCarId])

  const setActiveCar = useCallback((id: string) => {
    setStoredCar(id)
    try {
      localStorage.setItem(activeCarKey(userId), id)
    } catch {
      // sem armazenamento (janela privada etc.): vale só até recarregar
    }
  }, [userId])

  const refresh = useCallback(async () => {
    try {
      setData(await remote.fetchAll())
      setError('')
    } catch {
      setError('Não foi possível carregar os dados. Verifique a conexão e recarregue a página.')
    } finally {
      setLoading(false)
    }
  }, [setError])

  useEffect(() => {
    let alive = true
    remote
      .fetchAll()
      .then((d) => alive && setData(d))
      .catch(() => alive && setError('Não foi possível carregar os dados. Verifique a conexão e recarregue a página.'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [setError])

  const persist = useCallback(
    (op: Promise<unknown>) => {
      op.catch(() => {
        setError('Não foi possível salvar na nuvem. Os dados foram recarregados do servidor.')
        void refresh()
      })
    },
    [refresh, setError],
  )

  // Criar e editar gasto/planejado só mexem na tela DEPOIS de o servidor confirmar e devolvem a falha ao formulário,
  // que continua aberto com o que foi digitado (nada se perde se o sinal cair na hora de salvar).
  const addExpense = useCallback(
    async (input: ExpenseInput): Promise<void> => {
      const carId = input.carId ?? activeCarRef.current
      if (!carId) throw new AppError(NO_CAR)
      const { rest, service, isNewService, serviceId } = splitService(input, carId, dataRef.current.services)
      const expense: Expense = { ...rest, serviceId, carId, id: input.id ?? newId(), createdAt: input.createdAt ?? new Date().toISOString() }
      // a série vai antes do gasto (a chave estrangeira exige); gravar a série de novo com o mesmo id é seguro
      const write = afterCars(async () => {
        if (service) await remote.saveService(service, isNewService)
        await insertOnce(remote.insertExpenses([expense]))
      })
      await cleanupOnError(write, () => dropPhotos(expense.attachments))
      setData((d) => ({ ...d, services: upsertLocalService(d.services, service), expenses: [...d.expenses.filter((e) => e.id !== expense.id), expense] }))
    },
    [afterCars],
  )

  const updateExpense = useCallback(
    async (id: string, input: ExpenseInput): Promise<void> => {
      const prev = dataRef.current.expenses.find((e) => e.id === id)
      if (!prev) throw new AppError('Esse gasto não existe mais. Recarregue a página.')
      const { rest, service, isNewService, serviceId } = splitService(input, prev.carId, dataRef.current.services)
      const next: Expense = { ...prev, ...rest, serviceId, id, createdAt: prev.createdAt, carId: input.carId ?? prev.carId }
      // fotos tiradas do gasto só são apagadas depois de o banco confirmar a gravação
      const { added, removed } = diffAttachments(prev.attachments, next.attachments)
      // fotos novas (enviadas antes de gravar) saem se o banco recusar; as tiradas só saem se ele aceitar
      const write = async () => {
        if (service) await remote.saveService(service, isNewService)
        await remote.updateExpense(next)
      }
      await thenCleanup(cleanupOnError(write(), () => dropPhotos(added)), () => dropPhotos(removed))
      // a edição já está no banco: a tela mostra o que foi gravado (ainda no carro antigo) antes da mudança de carro, que pode falhar
      setData((d) => ({ ...d, services: upsertLocalService(d.services, service), expenses: d.expenses.map((e) => (e.id === id ? { ...next, carId: prev.carId } : e)) }))
      // a mudança de carro é uma chamada à parte (atômica, leva o par ligado); espera o carro novo chegar ao banco
      if (next.carId === prev.carId) return
      await afterCars(() => remote.moveToCar('expense', id, next.carId))
      // o planejado ligado a este gasto foi junto, e a série inteira (gastos, planejados e a própria série)
      const { plannedIds, expenseIds, serviceIds } = linkedToMove(dataRef.current.expenses, dataRef.current.planned, { kind: 'expense', id })
      setData((d) => ({
        ...d,
        expenses: d.expenses.map((e) => (e.id === id || expenseIds.includes(e.id) ? { ...e, carId: next.carId } : e)),
        planned: d.planned.map((p) => (plannedIds.includes(p.id) ? { ...p, carId: next.carId } : p)),
        services: d.services.map((s) => (serviceIds.includes(s.id) ? { ...s, carId: next.carId } : s)),
      }))
    },
    [afterCars],
  )

  const deleteExpense = useCallback(
    (id: string) => {
      const target = dataRef.current.expenses.find((e) => e.id === id)
      setData((d) => ({
        ...d,
        expenses: d.expenses.filter((e) => e.id !== id),
        planned: d.planned.map((p) => (p.expenseId === id ? { ...p, status: 'planned', expenseId: undefined } : p)),
      }))
      // as fotos só são apagadas depois de o banco confirmar que apagou o gasto
      const photos = target?.attachments ?? []
      persist(thenCleanup(remote.deleteExpense(id), () => dropPhotos(photos)))
    },
    [persist],
  )

  const addPlanned = useCallback(
    async (input: PlannedInput): Promise<void> => {
      const carId = input.carId ?? activeCarRef.current
      if (!carId) throw new AppError(NO_CAR)
      const item: PlannedExpense = { ...input, carId, id: input.id ?? newId(), status: 'planned' }
      await insertOnce(afterCars(() => remote.insertPlanned([item])))
      setData((d) => ({ ...d, planned: [...d.planned.filter((p) => p.id !== item.id), item] }))
    },
    [afterCars],
  )

  const updatePlanned = useCallback(
    async (id: string, input: PlannedInput): Promise<void> => {
      const prev = dataRef.current.planned.find((p) => p.id === id)
      if (!prev) throw new AppError('Esse planejado não existe mais. Recarregue a página.')
      const next: PlannedExpense = { ...prev, ...input, id, carId: input.carId ?? prev.carId }
      await remote.updatePlanned(next)
      // a edição já está no banco: a tela mostra o que foi gravado (ainda no carro antigo) antes da mudança de carro, que pode falhar
      setData((d) => ({ ...d, planned: d.planned.map((p) => (p.id === id ? { ...next, carId: prev.carId } : p)) }))
      if (next.carId === prev.carId) return
      await afterCars(() => remote.moveToCar('planned', id, next.carId))
      // o gasto que este planejado gerou foi junto (e, se ele é de uma série, a série inteira)
      const { expenseIds, plannedIds, serviceIds } = linkedToMove(dataRef.current.expenses, dataRef.current.planned, { kind: 'planned', id })
      setData((d) => ({
        ...d,
        planned: d.planned.map((p) => (p.id === id || plannedIds.includes(p.id) ? { ...p, carId: next.carId } : p)),
        expenses: d.expenses.map((e) => (expenseIds.includes(e.id) ? { ...e, carId: next.carId } : e)),
        services: d.services.map((s) => (serviceIds.includes(s.id) ? { ...s, carId: next.carId } : s)),
      }))
    },
    [afterCars],
  )

  const deletePlanned = useCallback(
    (id: string) => {
      setData((d) => ({ ...d, planned: d.planned.filter((p) => p.id !== id) }))
      persist(remote.deletePlanned(id))
    },
    [persist],
  )

  /** Cria o gasto real e marca o planejado como realizado. A função do banco é repetível com o mesmo id (reenvio depois de falha de rede). */
  const completePlanned = useCallback(
    async (plannedId: string, input: ExpenseInput): Promise<void> => {
      // o banco copia o carro do planejado para o gasto (o cliente não escolhe): o estado local faz o mesmo
      const planned = dataRef.current.planned.find((p) => p.id === plannedId)
      if (!planned) throw new AppError('Esse planejado não existe mais. Recarregue a página.')
      const expense: Expense = { ...input, carId: planned.carId, id: input.id ?? newId(), createdAt: input.createdAt ?? new Date().toISOString() }
      await cleanupOnError(remote.completePlanned(plannedId, expense), () => dropPhotos(expense.attachments))
      setData((d) => ({
        ...d,
        expenses: [...d.expenses.filter((e) => e.id !== expense.id), expense],
        planned: d.planned.map((p) => (p.id === plannedId ? { ...p, status: 'done', expenseId: expense.id } : p)),
      }))
    },
    [],
  )

  const addCar = useCallback(
    (input: CarInput) => {
      const car: Car = { ...input, id: newId() }
      setData((d) => ({ ...d, cars: [...d.cars, car] }))
      persist(queueCar(() => remote.insertCars([car])))
    },
    [persist, queueCar],
  )

  const updateCar = useCallback(
    (id: string, input: CarInput) => {
      setData((d) => ({ ...d, cars: d.cars.map((c) => (c.id === id ? { ...c, ...input } : c)) }))
      persist(queueCar(() => remote.updateCar({ ...input, id })))
    },
    [persist, queueCar],
  )

  /** Só apaga carro vazio e que não seja o último; devolve o motivo quando recusa (o banco confere de novo). */
  const deleteCar = useCallback(
    (id: string): string | null => {
      const { cars, expenses, planned } = dataRef.current
      const blocker = deleteCarBlocker(cars, id, { expenses, planned })
      if (blocker) return blocker
      setData((d) => ({ ...d, cars: d.cars.filter((c) => c.id !== id), services: d.services.filter((s) => s.carId !== id) }))
      persist(queueCar(() => remote.deleteCar(id)))
      return null
    },
    [persist, queueCar],
  )

  const addCategory = useCallback(
    (name: string) => {
      const category = { id: newId(), name }
      setData((d) => ({ ...d, categories: [...d.categories, category] }))
      persist(remote.insertCategories([category]))
    },
    [persist],
  )

  const renameCategory = useCallback(
    (id: string, name: string) => {
      setData((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, name } : c)) }))
      persist(remote.renameCategory(id, name))
    },
    [persist],
  )

  /** Gastos e planejados da categoria removida vão para "Outros". */
  const removeCategory = useCallback(
    (id: string) => {
      const fallback = dataRef.current.categories.find((c) => c.isFallback)
      if (!fallback || fallback.id === id) return
      const move = <T extends { categoryId: string }>(item: T): T =>
        item.categoryId === id ? { ...item, categoryId: fallback.id } : item
      setData((d) => ({
        ...d,
        categories: d.categories.filter((c) => c.id !== id),
        expenses: d.expenses.map(move),
        planned: d.planned.map(move),
      }))
      persist(remote.removeCategory(id))
    },
    [persist],
  )

  /** Adiciona dados (backup ou migração) à conta e recarrega. */
  const importData = useCallback(
    async (source: BackupData, opts?: { withLegacyImages?: boolean; carId?: string }): Promise<ImportResult> => {
      // quem vem sem carro (backup antigo) cai no carro escolhido; sem escolha, no carro ativo
      const result = await importInto(source, { ...opts, carId: opts?.carId ?? activeCarRef.current })
      await refresh()
      return result
    },
    [refresh],
  )

  return {
    data: view,
    allData: data,
    loading,
    error,
    errorKey,
    clearError: () => setError(''),
    activeCarId,
    setActiveCar,
    addCar,
    updateCar,
    deleteCar,
    addExpense,
    updateExpense,
    deleteExpense,
    addPlanned,
    updatePlanned,
    deletePlanned,
    completePlanned,
    addCategory,
    renameCategory,
    removeCategory,
    importData,
  }
}

export type DataApi = ReturnType<typeof useData>
