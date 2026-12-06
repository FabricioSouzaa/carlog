import type { Expense, ExpenseType } from '../types'
import { sumAmounts, totalByType } from './calc'

/** Tipos que já vêm marcados no relatório: o que mostra o cuidado com o carro (rotina fica de fora). */
export const REPORT_DEFAULT_TYPES: ExpenseType[] = ['maintenance', 'upgrade']

/** Ids dos lançamentos dos tipos dados: a seleção inicial. */
export function defaultReportIds(expenses: Expense[], types: ExpenseType[] = REPORT_DEFAULT_TYPES): string[] {
  return expenses.filter((e) => types.includes(e.type)).map((e) => e.id)
}

/** Marca ou desmarca de uma vez todos os lançamentos de um tipo: se todos já estão marcados, desmarca; senão marca todos. */
export function toggleTypeSelection(expenses: Expense[], selected: string[], type: ExpenseType): string[] {
  const ofType = expenses.filter((e) => e.type === type).map((e) => e.id)
  if (ofType.length === 0) return selected
  const chosen = new Set(selected)
  const allOn = ofType.every((id) => chosen.has(id))
  for (const id of ofType) {
    if (allOn) chosen.delete(id)
    else chosen.add(id)
  }
  return [...chosen]
}

/**
 * Mantém só as fotos de lançamentos que continuam selecionados. Chamada sempre que a seleção muda: foto de um lançamento
 * desmarcado volta a ficar desmarcada se ele for marcado de novo (nenhuma foto entra sem escolha explícita).
 */
export function pruneSelectedPhotos(expenses: Expense[], selectedIds: string[], photoIds: string[]): string[] {
  const chosen = new Set(selectedIds)
  const allowed = new Set(expenses.filter((e) => chosen.has(e.id)).flatMap((e) => e.attachments ?? []))
  return photoIds.filter((id) => allowed.has(id))
}

export interface ReportRow {
  expense: Expense
  /** só as fotos que o dono marcou (nenhuma vem marcada) */
  photoIds: string[]
}

/** Linhas do documento, do mais antigo para o mais novo (lê-se como uma história). Foto de lançamento fora da seleção não entra. */
export function buildReportRows(expenses: Expense[], selectedIds: string[], photoIds: string[]): ReportRow[] {
  const chosen = new Set(selectedIds)
  const photos = new Set(photoIds)
  return expenses
    .filter((e) => chosen.has(e.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((expense) => ({ expense, photoIds: (expense.attachments ?? []).filter((id) => photos.has(id)) }))
}

export interface ReportSummary {
  count: number
  photos: number
  total: number
  byType: Record<ExpenseType, number>
  firstDate?: string
  lastDate?: string
  /** km do lançamento mais recente que tem quilometragem (um km antigo digitado errado não vira o "mais recente") */
  lastOdometer?: number
}

export function reportSummary(rows: ReportRow[]): ReportSummary {
  const expenses = rows.map((r) => r.expense)
  const dates = expenses.map((e) => e.date).sort()
  // `rows` já vem do mais antigo para o mais novo: o último com km é o mais recente
  const lastWithKm = [...expenses].reverse().find((e) => e.odometer != null)
  return {
    count: rows.length,
    photos: rows.reduce((n, r) => n + r.photoIds.length, 0),
    total: sumAmounts(expenses.map((e) => e.amount)),
    byType: totalByType(expenses),
    firstDate: dates[0],
    lastDate: dates[dates.length - 1],
    lastOdometer: lastWithKm?.odometer,
  }
}
