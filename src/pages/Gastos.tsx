import { useMemo, useState } from 'react'
import { ExpenseCard } from '../components/ExpenseCard'
import { ExpenseForm } from '../components/ExpenseForm'
import { EmptyState, Fab } from '../components/ui'
import { filterExpenses, groupByMonth, sortByDateDesc, totalAmount, type ExpenseFilters } from '../lib/calc'
import { formatCurrency, formatMonthLong } from '../lib/format'
import { describeDelta, seriesDeltas } from '../lib/services'
import type { DataApi } from '../useData'
import { EXPENSE_TYPE_LABEL, type Expense, type ExpenseType } from '../types'

const NO_FILTERS: ExpenseFilters = { categoryIds: [], type: 'all' }

export function Gastos({ api }: { api: DataApi }) {
  const { data } = api
  const [filters, setFilters] = useState<ExpenseFilters>(NO_FILTERS)
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [showFilters, setShowFilters] = useState(false) // no celular os filtros ficam recolhidos; no computador sempre à vista

  const filtered = useMemo(() => sortByDateDesc(filterExpenses(data.expenses, filters)), [data.expenses, filters])
  const total = useMemo(() => totalAmount(filtered), [filtered])
  const hasFilters = filters.categoryIds.length > 0 || filters.type !== 'all' || !!filters.from || !!filters.to
  const categoryById = new Map(data.categories.map((c) => [c.id, c]))
  // séries de gasto recorrente: só as que têm gasto; previsto × feito calculado sobre todos os gastos do carro (não só os filtrados)
  const seriesList = useMemo(() => data.services.filter((s) => data.expenses.some((e) => e.serviceId === s.id)), [data.services, data.expenses])
  const serviceById = useMemo(() => new Map(seriesList.map((s) => [s.id, s])), [seriesList])
  const deltaText = useMemo(() => {
    const out = new Map<string, string>()
    for (const s of seriesList) for (const [id, d] of seriesDeltas(s, data.expenses)) out.set(id, describeDelta(d, s))
    return out
  }, [seriesList, data.expenses])

  const toggleCategory = (id: string) =>
    setFilters((f) => ({
      ...f,
      categoryIds: f.categoryIds.includes(id) ? f.categoryIds.filter((c) => c !== id) : [...f.categoryIds, id],
    }))

  function handleDelete(e: Expense) {
    if (window.confirm(`Excluir "${e.description}"? Essa ação não pode ser desfeita.`)) api.deleteExpense(e.id)
  }

  const groups = useMemo(() => groupByMonth(filtered), [filtered])
  const activeFilters = filters.categoryIds.length + (filters.type !== 'all' ? 1 : 0) + (filters.from || filters.to ? 1 : 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl">Gastos</h1>
        <button type="button" className="btn-primary hidden px-5 py-2.5 md:inline-flex" onClick={() => setEditing('new')}>+ Novo gasto</button>
      </div>

      <section aria-label="Total" className="sky-card rounded-3xl p-5 text-white sm:p-8">
        <p className="text-xs font-semibold tracking-[0.08em] text-blue-300">{hasFilters ? 'TOTAL COM OS FILTROS' : 'TOTAL GASTO'}</p>
        <p className="my-1 font-display text-[clamp(2rem,10vw,3.5rem)] leading-tight whitespace-nowrap tabular-nums">{formatCurrency(total)}</p>
        <p className="text-sm text-blue-200">
          {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'}
          {hasFilters && data.expenses.length !== filtered.length && <> de {data.expenses.length}</>}
        </p>
      </section>

      <button
        type="button"
        className="btn-outline w-full md:hidden"
        aria-expanded={showFilters}
        aria-controls="filtros"
        onClick={() => setShowFilters((v) => !v)}
      >
        Filtros{activeFilters > 0 && ` (${activeFilters})`} {showFilters ? '▴' : '▾'}
      </button>
      <section id="filtros" className={`card space-y-4 ${showFilters ? '' : 'hidden'} md:block`} aria-label="Filtros">
        <div>
          <span className="label">Categorias</span>
          <div className="flex flex-wrap gap-2">
            {data.categories.map((c) => {
              const on = filters.categoryIds.includes(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCategory(c.id)}
                  className={`rounded-full border px-3.5 py-1 text-sm font-medium ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-line-strong text-ink-soft hover:bg-track'}`}
                >
                  {c.name}
                </button>
              )
            })}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr_1fr] sm:items-end">
          <div>
            <span className="label">Tipo</span>
            <div role="group" aria-label="Tipo do gasto" className="inline-flex flex-wrap rounded-xl border border-line-strong p-1">
              {(['all', ...(Object.keys(EXPENSE_TYPE_LABEL) as ExpenseType[])] as (ExpenseType | 'all')[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={filters.type === t}
                  onClick={() => setFilters((f) => ({ ...f, type: t }))}
                  className={`rounded-lg px-3 py-1 text-sm font-medium ${filters.type === t ? 'bg-wash text-wash-ink' : 'text-ink-soft hover:bg-track'}`}
                >
                  {t === 'all' ? 'Todos' : EXPENSE_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="f-from">De</label>
            <input id="f-from" type="date" className="input" value={filters.from ?? ''} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value || undefined }))} />
          </div>
          <div>
            <label className="label" htmlFor="f-to">Até</label>
            <input id="f-to" type="date" className="input" value={filters.to ?? ''} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value || undefined }))} />
          </div>
        </div>
        {hasFilters && (
          <button type="button" className="btn-outline" onClick={() => setFilters(NO_FILTERS)}>Limpar filtros</button>
        )}
      </section>

      {data.expenses.length === 0 ? (
        <EmptyState>Nenhum gasto ainda. Toque em “+ Novo gasto” para começar.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState>Nenhum gasto encontrado com esses filtros.</EmptyState>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.month} aria-label={formatMonthLong(g.month)} className="card !py-2">
              <div className="flex items-baseline justify-between gap-3 border-b border-rule py-3">
                <h2 className="font-semibold">{formatMonthLong(g.month)}</h2>
                <span className="muted tabular-nums">{formatCurrency(g.total)} · {g.items.length} {g.items.length === 1 ? 'lançamento' : 'lançamentos'}</span>
              </div>
              <div className="divide-y divide-rule">
                {g.items.map((e) => (
                  <ExpenseCard key={e.id} expense={e} category={categoryById.get(e.categoryId)} service={e.serviceId ? serviceById.get(e.serviceId) : undefined} deltaText={deltaText.get(e.id)} onEdit={() => setEditing(e)} onDelete={() => handleDelete(e)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="md:hidden">
        <Fab onClick={() => setEditing('new')}>+ Novo gasto</Fab>
      </div>

      {editing && (
        <ExpenseForm
          title={editing === 'new' ? 'Novo gasto' : 'Editar gasto'}
          categories={data.categories}
          cars={editing === 'new' ? undefined : data.cars}
          hasPlanned={editing !== 'new' && data.planned.some((p) => p.expenseId === editing.id)}
          services={seriesList}
          initial={editing === 'new' ? undefined : editing}
          onSubmit={(input) => (editing === 'new' ? api.addExpense(input) : api.updateExpense(editing.id, input))}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
