import { describeDue, intervalText, statusLabel, type NextDue, type ServiceStatus } from '../lib/services'
import { formatDate, formatKm } from '../lib/format'
import type { Expense } from '../types'

const BADGE: Record<ServiceStatus, string> = {
  overdue: 'bg-red-100 text-red-800 night:bg-red-950 night:text-red-300',
  soon: 'bg-amber-100 text-amber-800 night:bg-amber-950 night:text-amber-300',
  ok: 'bg-green-100 text-green-800 night:bg-green-950 night:text-green-300',
  unknown: 'bg-track text-ink-soft',
}

interface Props {
  items: NextDue[]
  /** km atual do carro e de quando é essa referência (do gasto mais recente que tem km) */
  odometer?: { km: number; date: string }
  onRepeat: (last: Expense) => void
}

/** Cartão "Próximas manutenções" da Visão geral: o que vence primeiro, com "Registrar de novo". */
export function UpcomingCard({ items, odometer, onRepeat }: Props) {
  if (items.length === 0) return null
  return (
    <section className="card" aria-label="Próximas manutenções">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Próximas manutenções</h2>
        {odometer && <span className="muted text-xs">km atual: {formatKm(odometer.km)} ({formatDate(odometer.date)})</span>}
      </div>
      <ul className="-my-3 divide-y divide-rule">
        {items.map((n) => {
          const due = describeDue(n, formatDate)
          return (
            <li key={n.service.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{n.service.name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[n.status]}`}>{statusLabel(n.status)}</span>
                </p>
                <p className="text-sm text-ink-soft">
                  {[due.km, due.date].filter(Boolean).join(' ou ') || due.note}
                </p>
                {due.note && (due.km || due.date) && <p className="text-xs text-ink-soft">{due.note}</p>}
                <p className="text-xs text-ink-soft">
                  Repete {intervalText(n.service)} · último: {formatDate(n.last.date)}
                  {n.last.odometer != null && `, ${formatKm(n.last.odometer)}`}
                </p>
              </div>
              <button type="button" className="btn-outline shrink-0 !px-3 !py-1.5 text-sm" onClick={() => onRepeat(n.last)}>Registrar de novo</button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
