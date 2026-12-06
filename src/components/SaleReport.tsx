import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sortByDateDesc } from '../lib/calc'
import { formatCurrency, formatDate, formatKm, todayISO } from '../lib/format'
import { buildReportRows, defaultReportIds, pruneSelectedPhotos, reportSummary, toggleTypeSelection } from '../lib/report'
import { EXPENSE_TYPE_LABEL, type Car, type Category, type Expense, type ExpenseType } from '../types'
import { StoredImage } from './StoredImage'
import { useReportPhotos } from './useReportPhotos'

const TYPES: ExpenseType[] = ['maintenance', 'upgrade', 'routine']
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
// leva o foco do teclado para dentro do diálogo (o app por trás fica inerte)
const focusOnMount = (el: HTMLElement | null) => el?.focus()

interface Props {
  car?: Car
  categories: Category[]
  /** gastos do carro em uso */
  expenses: Expense[]
  onClose: () => void
}

/**
 * Relatório do histórico do carro para mostrar a um comprador. Duas etapas em tela cheia: o dono ESCOLHE o que entra
 * (por tipo e um a um; fotos das notas uma a uma, nenhuma marcada) e depois vê o documento, que sai pelo "Salvar como PDF"
 * do navegador. Tudo acontece no aparelho: nada vira link público.
 */
export function SaleReport({ car: openedCar, categories, expenses: openedWith, onClose }: Props) {
  // o relatório trabalha sobre uma cópia do momento em que abriu (carro e gastos juntos, para o título nunca ser de um carro e os gastos de outro):
  // uma gravação em segundo plano não refaz a lista nem recarrega as fotos
  const [car] = useState(openedCar)
  const [expenses] = useState(openedWith)
  const [step, setStep] = useState<'pick' | 'view'>('pick')
  const [selected, setSelected] = useState(() => defaultReportIds(expenses))
  const [photoIds, setPhotoIds] = useState<string[]>([])
  const [showAmounts, setShowAmounts] = useState(true)
  const [showNotes, setShowNotes] = useState(false)

  const sorted = useMemo(() => sortByDateDesc(expenses), [expenses])
  const rows = useMemo(() => buildReportRows(expenses, selected, photoIds), [expenses, selected, photoIds])
  const summary = useMemo(() => reportSummary(rows), [rows])
  const chosenPhotos = useMemo(() => rows.flatMap((r) => r.photoIds), [rows])
  const photos = useReportPhotos(chosenPhotos, step === 'view')
  // qual foto falhou, em palavras: "Troca de óleo (foto 2)"
  const failedLabels = photos.failedIds.map((id) => {
    const e = expenses.find((x) => x.attachments?.includes(id))
    return e ? `${e.description} (foto ${(e.attachments ?? []).indexOf(id) + 1})` : 'uma foto'
  })
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories])

  // `onClose` costuma mudar de identidade a cada renderização de quem abre: os efeitos abaixo leem sempre o atual por uma ref
  const onCloseRef = useRef(onClose)
  useLayoutEffect(() => {
    onCloseRef.current = onClose
  })

  // Só ao abrir e ao fechar (não a cada troca de etapa, senão o foco voltaria ao botão de origem no meio do uso):
  // a página de trás não rola, o app por trás fica inerte (Tab e leitor de tela não chegam aos botões de Ajustes
  // escondidos pelo relatório) e, ao fechar, o foco volta ao botão que abriu.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const root = document.getElementById('root')
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root?.setAttribute('inert', '')
    return () => {
      document.body.style.overflow = prev
      root?.removeAttribute('inert')
      opener?.focus()
    }
  }, [])

  // Esc na pré-visualização volta à escolha (não perde a seleção, ex.: ao fechar o diálogo de impressão); na escolha, fecha
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (step === 'view') setStep('pick')
      else onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  // ao imprimir, o estilo de impressão esconde o app e deixa só o documento
  useEffect(() => {
    if (step !== 'view') return
    document.body.classList.add('printing-report')
    return () => document.body.classList.remove('printing-report')
  }, [step])

  // toda mudança de seleção tira as fotos dos lançamentos desmarcados: ao marcar de novo, a foto volta DESMARCADA
  const changeSelection = (next: string[]) => {
    setSelected(next)
    setPhotoIds((p) => pruneSelectedPhotos(expenses, next, p))
  }
  const toggleExpense = (id: string) => changeSelection(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  const togglePhoto = (id: string) => setPhotoIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  if (step === 'pick') {
    return createPortal(
      <div key="pick" ref={focusOnMount} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-surface text-ink outline-none" role="dialog" aria-modal="true" aria-label="Relatório para venda">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-lg font-semibold">Relatório para venda</h2>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-2xl space-y-5 p-4">
            <p className="muted">Siga os 3 passos para montar o que o comprador vai ver{car ? ` de ${car.name}` : ''}.</p>

            <fieldset className="card space-y-3">
              <legend className="sr-only">Tipos de gasto</legend>
              <h3 className="text-base font-semibold"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-wash text-sm text-wash-ink" aria-hidden="true">1</span>Quais tipos de gasto entram?</h3>
              <p className="muted">Toque para marcar ou desmarcar. Na lista do passo 3 você ainda ajusta lançamento a lançamento.</p>
              <div className="flex flex-wrap gap-2">
                {TYPES.map((t) => {
                  const ofType = expenses.filter((e) => e.type === t)
                  const on = ofType.length > 0 && ofType.every((e) => selected.includes(e.id))
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={on}
                      disabled={ofType.length === 0}
                      onClick={() => changeSelection(toggleTypeSelection(expenses, selected, t))}
                      className={`rounded-xl border px-3 py-2 text-sm font-medium disabled:opacity-40 ${
                        on ? 'border-blue-600 bg-wash text-wash-ink' : 'border-line-strong text-ink-soft'
                      }`}
                    >
                      <span aria-hidden="true" className="mr-1.5">{on ? '✓' : '+'}</span>
                      {EXPENSE_TYPE_LABEL[t]} ({ofType.length})
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <section className="card space-y-3">
              <h3 className="text-base font-semibold"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-wash text-sm text-wash-ink" aria-hidden="true">2</span>O que mostrar</h3>
              <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5 accent-blue-600" checked={showAmounts} onChange={(e) => setShowAmounts(e.target.checked)} />
                Mostrar os valores (R$)
              </label>
              <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5 accent-blue-600" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} />
                Mostrar as observações
              </label>
              {showNotes && <p className="muted ml-8">Confira: observações e descrições são texto livre e podem ter placa, CPF ou endereço.</p>}
            </section>

            <section className="card space-y-3">
              <h3 className="text-base font-semibold"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-wash text-sm text-wash-ink" aria-hidden="true">3</span>Lançamentos e fotos das notas</h3>
            {expenses.some((e) => e.attachments && e.attachments.length > 0) && (
              <p className="rounded-xl border border-line bg-wash p-3 text-sm text-wash-ink">
                <strong>Fotos das notas:</strong> nenhuma entra no PDF sozinha (nota pode ter CPF, placa ou endereço). Marque o quadradinho no canto de cada miniatura para ela aparecer.
              </p>
            )}

            {sorted.length === 0 ? (
              <p className="py-8 text-center text-ink-soft">Este carro ainda não tem gastos para entrar no relatório.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {sorted.map((e) => {
                  const on = selected.includes(e.id)
                  return (
                    <li key={e.id} className="py-3">
                      <label className="flex items-start gap-3">
                        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-blue-600" checked={on} onChange={() => toggleExpense(e.id)} aria-label={`Incluir ${e.description}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-ink-soft">
                            {formatDate(e.date)} · {categoryName.get(e.categoryId) ?? 'Sem categoria'} · {EXPENSE_TYPE_LABEL[e.type]}
                            {e.odometer != null && ` · ${formatKm(e.odometer)}`}
                          </span>
                          <span className="block truncate font-medium">{e.description}</span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums">{formatCurrency(e.amount)}</span>
                      </label>
                      {e.attachments && e.attachments.length > 0 && (
                        <div className="mt-2 ml-8 flex flex-wrap gap-2">
                          {e.attachments.map((id, i) => (
                            <label key={id} className={`relative block overflow-hidden rounded-xl border ${on ? 'border-line' : 'border-line opacity-40'}`}>
                              <StoredImage id={id} alt={`Foto ${i + 1} de ${e.description}`} className="h-16 w-16 object-cover" />
                              <input
                                type="checkbox"
                                className="absolute top-1 left-1 h-5 w-5 accent-blue-600"
                                checked={on && photoIds.includes(id)}
                                disabled={!on}
                                onChange={() => togglePhoto(id)}
                                aria-label={`Incluir foto ${i + 1} de ${e.description}`}
                              />
                            </label>
                          ))}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            </section>
          </div>
        </div>
        <footer className="shrink-0 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">
              {plural(summary.count, 'lançamento', 'lançamentos')} · {plural(summary.photos, 'foto', 'fotos')}
              {showAmounts && ` · ${formatCurrency(summary.total)}`}
            </p>
            <button type="button" className="btn-primary" disabled={summary.count === 0} onClick={() => setStep('view')}>
              Ver relatório
            </button>
          </div>
        </footer>
      </div>,
      document.body,
    )
  }

  // O documento é sempre claro (vai para o papel/PDF), por isso cores fixas, inclusive nos botões da barra, e não os tokens do tema
  // do app (`btn-outline` ficaria com texto claro sobre o fundo branco no tema escuro).
  const title = car ? [car.name, car.model, car.year].filter(Boolean).join(' · ') : 'Veículo'
  const period =
    summary.firstDate && summary.lastDate
      ? summary.firstDate === summary.lastDate
        ? formatDate(summary.firstDate)
        : `${formatDate(summary.firstDate)} a ${formatDate(summary.lastDate)}`
      : '—'
  const availablePhotos = expenses.filter((e) => selected.includes(e.id)).reduce((n, e) => n + (e.attachments?.length ?? 0), 0)
  const typeTotals = TYPES.filter((t) => summary.byType[t] > 0)
  return createPortal(
    <div key="view" ref={focusOnMount} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Relatório para venda: pré-visualização" className="report-root fixed inset-0 z-50 overflow-y-auto bg-slate-200 text-slate-900 outline-none night:bg-slate-900">
      <div className="report-noprint sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-300 bg-slate-100/95 px-4 py-3 backdrop-blur night:border-slate-700 night:bg-slate-800/95">
        <button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800" onClick={() => setStep('pick')}>
          ← Voltar
        </button>
        <button type="button" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => window.print()} disabled={photos.loading || photos.failedIds.length > 0}>
          {photos.loading ? 'Carregando fotos…' : 'Imprimir ou salvar PDF'}
        </button>
      </div>
      {photos.failedIds.length > 0 && (
        <p role="alert" className="report-noprint border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Não carregou: {failedLabels.join(', ')}. Para o comprador não receber um PDF sem a nota, a impressão fica bloqueada: tente de novo ou volte e desmarque a foto.{' '}
          <button type="button" className="font-semibold underline" onClick={photos.retry}>Tentar de novo</button>
        </p>
      )}
      {availablePhotos > 0 && chosenPhotos.length === 0 && (
        <p className="report-noprint border-b border-slate-300 bg-sky-50 px-4 py-2 text-sm text-sky-900">
          Nenhuma foto de nota entra neste relatório. Para incluir, toque em "← Voltar" e marque as fotos desejadas.
        </p>
      )}
      <article className="mx-auto my-4 max-w-3xl rounded-lg bg-white px-6 py-8 shadow-xl sm:my-6 sm:px-10 print:my-0 print:rounded-none print:shadow-none">
        {photos.loading && (
          <p className="hidden rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 print:mb-4 print:block">
            As fotos ainda estavam carregando quando a impressão começou. Cancele e imprima de novo em instantes.
          </p>
        )}
        {photos.failedIds.length > 0 && (
          <p className="hidden rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 print:mb-4 print:block">
            Faltam fotos neste documento (não carregaram): {failedLabels.join(', ')}. Cancele e tente de novo antes de enviar.
          </p>
        )}
        <p className="text-xs font-semibold tracking-widest text-slate-500 uppercase">Carlog · histórico do veículo</p>
        <h1 className="font-display mt-1 text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">Gerado em {formatDate(todayISO())}</p>

        <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-slate-500">Período</dt>
            <dd className="font-semibold">{period}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Lançamentos</dt>
            <dd className="font-semibold">{summary.count}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Km mais recente</dt>
            <dd className="font-semibold">{summary.lastOdometer != null ? formatKm(summary.lastOdometer) : '—'}</dd>
          </div>
          {showAmounts && (
            <div>
              <dt className="text-slate-500">Total</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(summary.total)}</dd>
            </div>
          )}
        </dl>
        {showAmounts && typeTotals.length > 1 && (
          <p className="mt-2 text-sm text-slate-500">
            {typeTotals.map((t) => `${EXPENSE_TYPE_LABEL[t]} ${formatCurrency(summary.byType[t])}`).join(' · ')}
          </p>
        )}

        <ol className="mt-6">
          {rows.map(({ expense: e, photoIds: rowPhotos }) => (
            <li key={e.id} className="report-item border-b border-slate-200 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    {formatDate(e.date)} · {categoryName.get(e.categoryId) ?? 'Sem categoria'} · {EXPENSE_TYPE_LABEL[e.type]}
                    {e.odometer != null && ` · ${formatKm(e.odometer)}`}
                  </p>
                  <h3 className="font-semibold">{e.description}</h3>
                </div>
                {showAmounts && <p className="shrink-0 font-semibold tabular-nums">{formatCurrency(e.amount)}</p>}
              </div>
              {showNotes && e.notes && <p className="mt-1 text-sm text-slate-600">{e.notes}</p>}
              {rowPhotos.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {rowPhotos.map((id) =>
                    photos.urls[id] ? (
                      <img key={id} src={photos.urls[id]} alt={`Foto ${(e.attachments ?? []).indexOf(id) + 1} de ${e.description}`} className="report-photo max-h-64 w-full rounded-lg border border-slate-200 object-contain" />
                    ) : null,
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>

        <p className="mt-8 text-xs text-slate-500">
          Relatório gerado pelo dono do veículo a partir dos próprios registros no Carlog. Os dados são informados por ele e não foram verificados por terceiros.
        </p>
      </article>
    </div>,
    document.body,
  )
}
