import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { saveErrorMessage } from '../lib/appError'
import { intervalProblem } from '../lib/services'
import { compressImage } from '../lib/image'
import { parseMoney, todayISO } from '../lib/format'
import { newId } from '../lib/id'
import { DESCRIPTION_MAX, MAX_ATTACHMENTS, NOTES_MAX } from '../lib/limits'
import { deleteImage, saveImage } from '../storage/images'
import type { ExpenseInput } from '../useData'
import { EXPENSE_TYPE_HINT, EXPENSE_TYPE_LABEL, type Car, type Category, type ExpenseType, type Service } from '../types'
import { CarField } from './CarField'
import { NEW_SERIES, SeriesField } from './SeriesField'
import { useFormError } from '../useFormError'
import { StoredImage } from './StoredImage'
import { Modal } from './ui'
import { Notice } from './Notice'

const TYPES: ExpenseType[] = ['maintenance', 'upgrade', 'routine']

interface NewPhoto {
  id: string
  blob: Blob
  url: string // object URL só para a prévia
}

const noop = () => {} // durante o envio o formulário não fecha: a falha precisa aparecer aqui

interface Props {
  title: string
  submitLabel?: string
  categories: Category[]
  /** Só ao editar (quem cria ou realiza um planejado não passa): mostra a escolha do carro, e mudar move o gasto. */
  cars?: Car[]
  /** Há um planejado ligado a este gasto: ele vai junto se o carro mudar. */
  hasPlanned?: boolean
  /** Séries do carro (só as que já têm gasto): quando vem (mesmo vazia), o formulário mostra "Repete?". Quem realiza um planejado não passa. */
  services?: Service[]
  initial?: Partial<ExpenseInput>
  /** Devolve a gravação: o formulário só fecha quando ela dá certo; se falhar, fica aberto com o que foi digitado. */
  onSubmit: (input: ExpenseInput) => Promise<void> | void
  onClose: () => void
}

export function ExpenseForm({ title, submitLabel = 'Salvar', categories, cars, hasPlanned, services, initial, onSubmit, onClose }: Props) {
  const [carId, setCarId] = useState(initial?.carId ?? '')
  // o mesmo id a cada tentativa de salvar: reenviar depois de uma falha de rede não duplica o gasto
  const [draftId] = useState(newId)
  const [draftAt] = useState(() => new Date().toISOString())
  const [description, setDescription] = useState(initial?.description ?? '')
  const [amount, setAmount] = useState(initial?.amount != null ? String(initial.amount).replace('.', ',') : '')
  const [date, setDate] = useState(initial?.date ?? todayISO())
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? '')
  const [type, setType] = useState<ExpenseType>(initial?.type ?? 'routine')
  const [odometer, setOdometer] = useState(initial?.odometer != null ? String(initial.odometer) : '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  // série de gasto recorrente: '' = não repete, NEW_SERIES = nova, ou o id de uma existente (com o intervalo dela, editável)
  const initialService = services?.find((s) => s.id === initial?.serviceId)
  const [seriesValue, setSeriesValue] = useState(initialService?.id ?? '')
  const [everyKm, setEveryKm] = useState(initialService?.everyKm != null ? String(initialService.everyKm) : '')
  const [everyMonths, setEveryMonths] = useState(initialService?.everyMonths != null ? String(initialService.everyMonths) : '')
  const [draftServiceId] = useState(newId)
  const [error, setError, errorKey] = useFormError()
  const formId = useId()
  const [kept, setKept] = useState<string[]>(initial?.attachments ?? [])
  const [added, setAdded] = useState<NewPhoto[]>([])
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const addedRef = useRef(added)
  useEffect(() => {
    addedRef.current = added
  }, [added])

  // libera as URLs de prévia ao fechar o formulário
  useEffect(() => () => addedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  async function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    const room = MAX_ATTACHMENTS - kept.length - added.length
    if (files.length > room) setError(`Máximo de ${MAX_ATTACHMENTS} fotos por gasto.`)
    else setError('')
    setBusy(true)
    try {
      const next: NewPhoto[] = []
      for (const file of files.slice(0, Math.max(room, 0))) {
        const blob = await compressImage(file)
        next.push({ id: newId(), blob, url: URL.createObjectURL(blob) })
      }
      setAdded((prev) => [...prev, ...next])
    } catch {
      setError('Não foi possível usar essa imagem. Tente outra foto.')
    } finally {
      setBusy(false)
    }
  }

  function removeAdded(id: string) {
    setAdded((prev) => {
      prev.filter((p) => p.id === id).forEach((p) => URL.revokeObjectURL(p.url))
      return prev.filter((p) => p.id !== id)
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const value = parseMoney(amount)
    if (!description.trim()) return setError('Informe uma descrição.')
    if (description.trim().length > DESCRIPTION_MAX) return setError(`Descrição muito longa (máximo ${DESCRIPTION_MAX} caracteres).`)
    if (notes.length > NOTES_MAX) return setError(`Observações muito longas (máximo ${NOTES_MAX} caracteres).`)
    if (value === null || value <= 0) return setError('Informe um valor maior que zero.')
    if (!date) return setError('Informe a data.')
    const km = odometer.trim() ? Number(odometer.replace(/\./g, '')) : undefined
    if (km !== undefined && (!Number.isFinite(km) || km < 0)) return setError('Quilometragem inválida.')
    // série: ao mudar de carro ela some do formulário (a série inteira vai junto, sem mudar), então não vale o que está escondido
    const seriesShown = services !== undefined && !(cars && initial?.carId !== undefined && carId !== initial.carId)
    const chosen = seriesShown ? seriesValue : (initial?.serviceId ?? '')
    let serviceFields: Pick<ExpenseInput, 'service' | 'serviceId'> = { serviceId: chosen || undefined }
    if (seriesShown && chosen !== '') {
      const kmValue = everyKm.trim() ? Number(everyKm.replace(/\./g, '')) : undefined
      const monthsValue = everyMonths.trim() ? Number(everyMonths.trim()) : undefined
      const problem = intervalProblem(kmValue, monthsValue)
      if (problem) return setError(problem)
      if (chosen === NEW_SERIES) {
        serviceFields = { service: { id: draftServiceId, name: description.trim(), everyKm: kmValue, everyMonths: monthsValue } }
      } else {
        const current = services?.find((s) => s.id === chosen)
        // só regrava a série se o intervalo mudou
        serviceFields = current && current.everyKm === kmValue && current.everyMonths === monthsValue
          ? { serviceId: chosen }
          : { service: { id: chosen, name: current?.name ?? description.trim(), everyKm: kmValue, everyMonths: monthsValue } }
      }
    }
    setBusy(true)
    try {
      for (const p of added) await saveImage(p.id, p.blob)
    } catch {
      // se parou no meio, as que já subiram não ficam sozinhas no Storage
      await Promise.allSettled(added.map((p) => deleteImage(p.id)))
      setBusy(false)
      return setError('Não foi possível enviar as fotos. Verifique a conexão, ou remova-as e tente de novo.')
    }
    const attachments = [...kept, ...added.map((p) => p.id)]
    setError('')
    try {
      await onSubmit({
        id: draftId,
        createdAt: draftAt,
        description: description.trim(),
        amount: value,
        date,
        categoryId,
        type,
        odometer: km,
        notes: notes.trim() || undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
        carId: cars ? carId : undefined,
        ...serviceFields,
      })
    } catch (e) {
      // nada foi perdido: o formulário e as fotos continuam aqui para tentar de novo
      setBusy(false)
      return setError(saveErrorMessage(e))
    }
    // as fotos removidas na edição são apagadas por useData.updateExpense, só depois de o banco confirmar
    onClose()
  }

  // o que vai junto se o carro mudar: o planejado que originou o gasto e, se ele é de uma série, a série inteira
  const carChanged = cars !== undefined && initial?.carId !== undefined && carId !== initial.carId
  const linkedText = [hasPlanned && 'o planejado que o originou', initial?.serviceId && 'a série inteira (os outros gastos dela)'].filter(Boolean).join(' e ') || undefined

  return (
    <Modal
      title={title}
      onClose={busy ? noop : onClose}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" form={formId} className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : submitLabel}</button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="label" htmlFor="amount">Valor</label>
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-display text-xl text-ink-soft">R$</span>
            <input id="amount" className="input !py-3 !pl-12 font-display text-2xl tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" autoFocus />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="desc">Descrição</label>
          <input id="desc" className="input" maxLength={DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Troca de óleo" />
        </div>
        {cars && <CarField id="car" cars={cars} value={carId} original={initial?.carId} linked={linkedText} onChange={setCarId} />}
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div>
            <label className="label" htmlFor="date">Data</label>
            <input id="date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="cat">Categoria</label>
            <select id="cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <span className="label">Tipo</span>
          <div className="grid grid-cols-3 gap-2">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                aria-pressed={type === t}
                className={`rounded-xl border px-2 py-2 text-sm font-medium ${
                  type === t
                    ? 'border-blue-600 bg-wash text-wash-ink'
                    : 'border-line-strong text-ink-soft'
                }`}
              >
                {EXPENSE_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <p className="muted mt-1">{EXPENSE_TYPE_HINT[type]}</p>
        </div>
        <div>
          <label className="label" htmlFor="km">Quilometragem (opcional)</label>
          <input id="km" className="input" inputMode="numeric" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder="Ex.: 45000" />
        </div>
        {services !== undefined && !carChanged && (
          <SeriesField
            services={services}
            value={seriesValue}
            everyKm={everyKm}
            everyMonths={everyMonths}
            onChange={(v) => {
              setSeriesValue(v)
              // trocar de série traz o intervalo dela; "nova" começa vazio
              const next = services.find((s) => s.id === v)
              setEveryKm(next?.everyKm != null ? String(next.everyKm) : '')
              setEveryMonths(next?.everyMonths != null ? String(next.everyMonths) : '')
            }}
            onKm={setEveryKm}
            onMonths={setEveryMonths}
          />
        )}
        <div>
          <label className="label" htmlFor="notes">Observações (opcional)</label>
          <textarea id="notes" className="input" rows={2} maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div>
          <span className="label">Fotos / nota fiscal (opcional)</span>
          <div className="flex flex-wrap gap-2">
            {kept.map((id, i) => (
              <div key={id} className="relative">
                <StoredImage id={id} alt={`Foto ${i + 1}`} className="h-16 w-16 rounded-lg object-cover" />
                <button type="button" onClick={() => setKept((k) => k.filter((x) => x !== id))} aria-label={`Remover foto ${i + 1}`} className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-xs text-white">✕</button>
              </div>
            ))}
            {added.map((p, i) => (
              <div key={p.id} className="relative">
                <img src={p.url} alt={`Nova foto ${i + 1}`} className="h-16 w-16 rounded-lg object-cover" />
                <button type="button" onClick={() => removeAdded(p.id)} aria-label={`Remover nova foto ${i + 1}`} className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-xs text-white">✕</button>
              </div>
            ))}
            {kept.length + added.length < MAX_ATTACHMENTS && (
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex h-16 w-16 flex-col items-center justify-center rounded-lg border border-dashed border-line-strong text-xs text-ink-soft disabled:opacity-50">
                <span className="text-xl leading-none">{busy ? '…' : '📷'}</span>
                {busy ? 'Lendo' : 'Adicionar'}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />
          <p className="muted mt-1">Tire uma foto ou escolha da galeria. Até {MAX_ATTACHMENTS} imagens, reduzidas automaticamente.</p>
        </div>
        {error && <Notice key={errorKey} tone="error">{error}</Notice>}
      </form>
    </Modal>
  )
}
