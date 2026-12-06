import { useState } from 'react'
import { categoryColorClass } from '../lib/categoryColor'
import { formatCurrency, formatDate, formatKm } from '../lib/format'
import { intervalText } from '../lib/services'
import type { Category, Expense, Service } from '../types'
import { StoredImage } from './StoredImage'
import { Modal, TypeBadge } from './ui'

interface Props {
  expense: Expense
  category?: Category
  /** série a que o gasto pertence e, se há, o previsto × feito dele ("adiantado 800 km") */
  service?: Service
  deltaText?: string
  onEdit: () => void
  onDelete: () => void
}

/** Uma linha da lista de gastos: data, categoria colorida e km acima do nome; valor e tipo à direita. */
export function ExpenseCard({ expense, category, service, deltaText, onEdit, onDelete }: Props) {
  const [viewing, setViewing] = useState<string | null>(null)
  const categoryName = category?.name ?? 'Sem categoria'
  return (
    <article className="py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`${categoryColorClass(categoryName)} flex flex-wrap items-center gap-x-1.5 text-xs text-ink-soft`}>
            <span>{formatDate(expense.date)}</span>
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-(--cat-dot)" />
            <span className="font-medium text-(--cat-ink)">{categoryName}</span>
            {expense.odometer != null && <span>· {formatKm(expense.odometer)}</span>}
          </p>
          <h3 className="truncate font-semibold">{expense.description}</h3>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className="font-semibold tabular-nums">{formatCurrency(expense.amount)}</p>
          <TypeBadge type={expense.type} />
        </div>
      </div>
      {service && (
        <p className="mt-1 text-xs text-ink-soft">
          <span aria-hidden="true">↻ </span>Série “{service.name}” ({intervalText(service)})
          {deltaText && <> · <span className="font-medium text-ink">{deltaText}</span></>}
        </p>
      )}
      {expense.notes && <p className="mt-2 text-sm text-ink-soft">{expense.notes}</p>}
      {expense.attachments && expense.attachments.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {expense.attachments.map((id, i) => (
            <button key={id} type="button" onClick={() => setViewing(id)} aria-label={`Ver foto ${i + 1}`} className="overflow-hidden rounded-xl border border-line">
              <StoredImage id={id} alt={`Foto ${i + 1} de ${expense.description}`} className="h-14 w-14 object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="mt-1 -mb-1 flex justify-end gap-1">
        <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={onEdit}>Editar</button>
        <button type="button" className="btn-danger !px-2 !py-1 text-xs" onClick={onDelete}>Excluir</button>
      </div>
      {viewing && (
        <Modal title={expense.description} onClose={() => setViewing(null)}>
          <StoredImage id={viewing} alt={`Foto de ${expense.description}`} className="max-h-[65dvh] w-full rounded-xl object-contain" />
        </Modal>
      )}
    </article>
  )
}
