import type { Expense, Service } from '../types'
import { SERVICE_KM_MAX, SERVICE_MONTHS_MAX } from './limits'

// Gasto recorrente: regras puras (sem tela, sem banco). O próximo vencimento sai do ÚLTIMO gasto da série, pelo km real
// e/ou pela data real, e o que vier primeiro vale. Datas em yyyy-mm-dd, sem passar por fuso.

/** "Chegando": faltam 10% do intervalo em km, ou 30 dias no critério de meses. */
export const SOON_KM_FRACTION = 0.1
export const SOON_DAYS = 30
/** "No ponto": folga para não chamar de adiantado/atrasado uma diferença pequena (1% do intervalo em km, 3 dias). */
export const ON_TIME_KM_FRACTION = 0.01
export const ON_TIME_DAYS = 3

export type ServiceStatus = 'overdue' | 'soon' | 'ok' | 'unknown'

const MS_DAY = 86_400_000
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d }
}
const fmt = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Soma meses a uma data; se o dia não existe no mês de destino (31/jan + 1 mês), vale o último dia dele. */
export function addMonthsToDate(iso: string, months: number): string {
  const { y, m, d } = parse(iso)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return fmt(ny, nm, Math.min(d, last))
}

/** Dias de `from` até `to` (negativo se `to` for antes). */
export function daysBetween(from: string, to: string): number {
  const a = parse(from)
  const b = parse(to)
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / MS_DAY)
}

const byDateAsc = (a: Expense, b: Expense) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)

/** Gastos da série, do mais antigo ao mais novo. */
export function seriesExpenses(expenses: Expense[], serviceId: string): Expense[] {
  return expenses.filter((e) => e.serviceId === serviceId).sort(byDateAsc)
}

/** Km atual do carro: o do gasto mais recente que tem km (e a data dele, para mostrar de quando é a referência). */
export function currentOdometer(expenses: Expense[]): { km: number; date: string } | undefined {
  const withKm = expenses.filter((e) => e.odometer != null).sort(byDateAsc)
  const last = withKm[withKm.length - 1]
  return last ? { km: last.odometer as number, date: last.date } : undefined
}

export interface NextDue {
  service: Service
  last: Expense
  status: ServiceStatus
  /** vencimento por km e quanto falta (negativo = passou) */
  dueKm?: number
  remainingKm?: number
  /** vencimento por data e quantos dias faltam (negativo = passou) */
  dueDate?: string
  remainingDays?: number
  /** a série tem intervalo em km mas o último gasto não tem km: só vale a data (ou nada) */
  missingKm: boolean
}

const RANK: Record<ServiceStatus, number> = { overdue: 0, soon: 1, ok: 2, unknown: 3 }
const worst = (a: ServiceStatus, b: ServiceStatus) => (RANK[a] <= RANK[b] ? a : b)

/** Próximo vencimento de uma série (undefined se não tem nenhum gasto). `km` é o km atual do carro, se se sabe. */
export function nextDue(service: Service, expenses: Expense[], km: number | undefined, today: string): NextDue | undefined {
  const list = seriesExpenses(expenses, service.id)
  const last = list[list.length - 1]
  if (!last) return undefined
  const result: NextDue = { service, last, status: 'unknown', missingKm: false }
  let status: ServiceStatus | undefined
  if (service.everyKm) {
    if (last.odometer == null) result.missingKm = true
    else {
      result.dueKm = last.odometer + service.everyKm
      // sem km atual conhecido (não acontece se o último gasto tem km), vale o do último gasto
      result.remainingKm = result.dueKm - Math.max(km ?? 0, last.odometer)
      const s: ServiceStatus = result.remainingKm < 0 ? 'overdue' : result.remainingKm <= service.everyKm * SOON_KM_FRACTION ? 'soon' : 'ok'
      status = status ? worst(status, s) : s
    }
  }
  if (service.everyMonths) {
    result.dueDate = addMonthsToDate(last.date, service.everyMonths)
    result.remainingDays = daysBetween(today, result.dueDate)
    const s: ServiceStatus = result.remainingDays < 0 ? 'overdue' : result.remainingDays <= SOON_DAYS ? 'soon' : 'ok'
    status = status ? worst(status, s) : s
  }
  result.status = status ?? 'unknown'
  return result
}

/** Próximos vencimentos de várias séries, do mais urgente ao menos (séries sem gasto ficam de fora). */
export function upcoming(services: Service[], expenses: Expense[], today: string): NextDue[] {
  const km = currentOdometer(expenses)?.km
  return services
    .map((s) => nextDue(s, expenses, km, today))
    .filter((n): n is NextDue => n !== undefined)
    .sort((a, b) => RANK[a.status] - RANK[b.status] || urgency(a) - urgency(b) || a.service.name.localeCompare(b.service.name))
}

/** Menor fração do intervalo que falta (quanto menor, mais urgente); sem dado, vai para o fim. */
function urgency(n: NextDue): number {
  const parts: number[] = []
  if (n.remainingKm != null && n.service.everyKm) parts.push(n.remainingKm / n.service.everyKm)
  if (n.remainingDays != null && n.service.everyMonths) parts.push(n.remainingDays / (n.service.everyMonths * 30))
  return parts.length ? Math.min(...parts) : Infinity
}

export interface Delta {
  /** km feito − km previsto (negativo = adiantado) */
  km?: number
  /** dias feito − data prevista (negativo = adiantado) */
  days?: number
}

/**
 * Previsto × feito: para cada gasto da série (menos o primeiro), a diferença entre quando ele aconteceu e quando o
 * anterior previa. Só entra o critério que existe nos dois gastos (km precisa de km nos dois).
 */
export function seriesDeltas(service: Service, expenses: Expense[]): Map<string, Delta> {
  const list = seriesExpenses(expenses, service.id)
  const out = new Map<string, Delta>()
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1]
    const cur = list[i]
    const delta: Delta = {}
    if (service.everyKm && prev.odometer != null && cur.odometer != null) delta.km = cur.odometer - (prev.odometer + service.everyKm)
    if (service.everyMonths) delta.days = daysBetween(addMonthsToDate(prev.date, service.everyMonths), cur.date)
    if (delta.km !== undefined || delta.days !== undefined) out.set(cur.id, delta)
  }
  return out
}

const numberFmt = new Intl.NumberFormat('pt-BR')
const plural = (n: number, one: string, many: string) => `${numberFmt.format(n)} ${n === 1 ? one : many}`

function daysText(days: number): string {
  const abs = Math.abs(days)
  if (abs >= 60) return plural(Math.round(abs / 30), 'mês', 'meses')
  if (abs >= 14) return plural(Math.round(abs / 7), 'semana', 'semanas')
  return plural(abs, 'dia', 'dias')
}

/** "adiantado 800 km", "atrasado 3 semanas", "no ponto" (km e prazo juntos, se os dois existem). */
export function describeDelta(delta: Delta, service: Pick<Service, 'everyKm'>): string {
  const parts: string[] = []
  if (delta.km !== undefined && service.everyKm) {
    const tolerance = Math.round(service.everyKm * ON_TIME_KM_FRACTION)
    if (Math.abs(delta.km) <= tolerance) parts.push('no km previsto')
    else parts.push(`${delta.km < 0 ? 'adiantado' : 'atrasado'} ${numberFmt.format(Math.abs(delta.km))} km`)
  }
  if (delta.days !== undefined) {
    if (Math.abs(delta.days) <= ON_TIME_DAYS) parts.push('no prazo')
    else parts.push(`${delta.days < 0 ? 'adiantado' : 'atrasado'} ${daysText(delta.days)}`)
  }
  return parts.join(' · ')
}

/** Confere o intervalo digitado: devolve o erro em pt-BR ou null. */
export function intervalProblem(everyKm: number | undefined, everyMonths: number | undefined): string | null {
  if (everyKm === undefined && everyMonths === undefined) return 'Informe de quanto em quanto tempo repete (em km, em meses ou os dois).'
  if (everyKm !== undefined && (!Number.isInteger(everyKm) || everyKm < 1 || everyKm > SERVICE_KM_MAX)) return `Intervalo em km inválido (de 1 a ${numberFmt.format(SERVICE_KM_MAX)}).`
  if (everyMonths !== undefined && (!Number.isInteger(everyMonths) || everyMonths < 1 || everyMonths > SERVICE_MONTHS_MAX)) return `Intervalo em meses inválido (de 1 a ${SERVICE_MONTHS_MAX}).`
  return null
}

/** "a cada 10.000 km ou 12 meses" */
export function intervalText(service: Pick<Service, 'everyKm' | 'everyMonths'>): string {
  const parts: string[] = []
  if (service.everyKm) parts.push(`${numberFmt.format(service.everyKm)} km`)
  if (service.everyMonths) parts.push(plural(service.everyMonths, 'mês', 'meses'))
  return parts.length ? `a cada ${parts.join(' ou ')}` : ''
}

const STATUS_LABEL: Record<ServiceStatus, string> = { overdue: 'Atrasado', soon: 'Chegando', ok: 'Em dia', unknown: 'Sem km' }
export const statusLabel = (s: ServiceStatus) => STATUS_LABEL[s]

const dayWord = (days: number) => plural(Math.abs(days), 'dia', 'dias')

/** Frases do vencimento: por km ("aos 174.200 km, faltam 9.200 km") e por data ("até 01/01/2027, em 120 dias"). */
export function describeDue(n: NextDue, formatDate: (iso: string) => string): { km?: string; date?: string; note?: string } {
  const out: { km?: string; date?: string; note?: string } = {}
  if (n.dueKm !== undefined && n.remainingKm !== undefined) {
    out.km = `aos ${numberFmt.format(n.dueKm)} km (${n.remainingKm < 0 ? `passou ${numberFmt.format(-n.remainingKm)} km` : n.remainingKm === 0 ? 'é agora' : `faltam ${numberFmt.format(n.remainingKm)} km`})`
  }
  if (n.dueDate !== undefined && n.remainingDays !== undefined) {
    const when = n.remainingDays < 0 ? `venceu há ${dayWord(n.remainingDays)}` : n.remainingDays === 0 ? 'vence hoje' : `em ${dayWord(n.remainingDays)}`
    out.date = `até ${formatDate(n.dueDate)} (${when})`
  }
  if (n.missingKm) out.note = n.dueDate ? 'Sem km no último registro: só vale o prazo.' : 'Falta o km do último registro para calcular.'
  return out
}
