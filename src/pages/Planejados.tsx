import { useState } from 'react'
import { ExpenseForm } from '../components/ExpenseForm'
import { PlannedForm } from '../components/PlannedForm'
import { EmptyState, Fab, TypeBadge } from '../components/ui'
import { plannedTotals } from '../lib/calc'
import { categoryColorClass } from '../lib/categoryColor'
import { formatCurrency } from '../lib/format'
import { safeHttpUrl } from '../lib/url'
import type { DataApi } from '../useData'
import { PRIORITY_LABEL, type PlannedExpense, type Priority } from '../types'

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }
const PRIORITY_STYLE: Record<Priority, string> = {
  high: 'bg-red-100 text-red-800 night:bg-red-950 night:text-red-300',
  medium: 'bg-amber-100 text-amber-800 night:bg-amber-950 night:text-amber-300',
  low: 'bg-track text-ink-soft',
}

const estimate = (p: PlannedExpense) =>
  p.estimatedMax ? `${formatCurrency(p.estimatedAmount)} – ${formatCurrency(p.estimatedMax)}` : formatCurrency(p.estimatedAmount)

function Notes({ text }: { text: string }) {
  const href = safeHttpUrl(text)
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="mt-2 block truncate text-sm text-link underline">{text}</a>
  ) : (
    <p className="mt-2 text-sm text-ink-soft">{text}</p>
  )
}

export function Planejados({ api }: { api: DataApi }) {
  const { data } = api
  const [editing, setEditing] = useState<PlannedExpense | 'new' | null>(null)
  const [completing, setCompleting] = useState<PlannedExpense | null>(null)

  const pending = data.planned
    .filter((p) => p.status === 'planned')
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
  const done = data.planned.filter((p) => p.status === 'done')
  const totals = plannedTotals(data.planned)
  const categoryName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? 'Sem categoria'

  function handleDelete(p: PlannedExpense) {
    if (window.confirm(`Excluir "${p.description}" dos planejados?`)) api.deletePlanned(p.id)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl">Planejados</h1>
        <button type="button" className="btn-primary hidden px-5 py-2.5 md:inline-flex" onClick={() => setEditing('new')}>+ Planejar gasto</button>
      </div>

      <section aria-label="Total estimado" className="sky-card rounded-3xl p-5 text-white sm:p-8">
        <p className="text-xs font-semibold tracking-[0.08em] text-blue-300">TOTAL ESTIMADO</p>
        <p className="my-1 font-display text-[clamp(2rem,10vw,3.5rem)] leading-tight whitespace-nowrap tabular-nums">
          {formatCurrency(totals.min)}
        </p>
        <p className="text-sm text-blue-200">
          {totals.count} {totals.count === 1 ? 'item planejado' : 'itens planejados'}
          {totals.max > totals.min && <> · pode chegar a {formatCurrency(totals.max)}</>}
        </p>
      </section>

      {pending.length === 0 ? (
        <EmptyState>Nada planejado. Anote aqui o que você quer fazer no carro e quanto deve custar.</EmptyState>
      ) : (
        <section aria-label="Itens planejados" className="card !py-2">
          <div className="divide-y divide-rule">
            {pending.map((p) => (
              <article key={p.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`${categoryColorClass(categoryName(p.categoryId))} flex flex-wrap items-center gap-x-1.5 text-xs`}>
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-(--cat-dot)" />
                      <span className="font-medium text-(--cat-ink)">{categoryName(p.categoryId)}</span>
                    </p>
                    <h3 className="font-semibold">{p.description}</h3>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className="font-semibold tabular-nums">{estimate(p)}</p>
                    <div className="flex items-center gap-1.5">
                      <TypeBadge type={p.type} />
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLE[p.priority]}`}>
                        {PRIORITY_LABEL[p.priority]}
                      </span>
                    </div>
                  </div>
                </div>
                {p.notes && <Notes text={p.notes} />}
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1">
                  <button type="button" className="btn-primary !px-3 !py-1.5 text-sm" onClick={() => setCompleting(p)}>Marcar como realizado</button>
                  <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setEditing(p)}>Editar</button>
                  <button type="button" className="btn-danger !px-2 !py-1 text-xs" onClick={() => handleDelete(p)}>Excluir</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {done.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-medium">Realizados ({done.length})</summary>
          <ul className="mt-3 divide-y divide-rule">
            {done.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate text-ink-soft line-through">{p.description}</span>
                <button type="button" className="btn-danger !px-2 !py-1 text-xs" onClick={() => handleDelete(p)}>Excluir</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="md:hidden">
        <Fab onClick={() => setEditing('new')}>+ Planejar gasto</Fab>
      </div>

      {editing && (
        <PlannedForm
          categories={data.categories}
          cars={editing === 'new' ? undefined : data.cars}
          initial={editing === 'new' ? undefined : editing}
          onSubmit={(input) => (editing === 'new' ? api.addPlanned(input) : api.updatePlanned(editing.id, input))}
          onClose={() => setEditing(null)}
        />
      )}

      {completing && (
        <ExpenseForm
          title="Marcar como realizado"
          submitLabel="Registrar gasto"
          categories={data.categories}
          initial={{
            description: completing.description,
            amount: completing.estimatedAmount,
            categoryId: completing.categoryId,
            type: completing.type,
            notes: completing.notes,
          }}
          onSubmit={(input) => api.completePlanned(completing.id, input)}
          onClose={() => setCompleting(null)}
        />
      )}
    </div>
  )
}
