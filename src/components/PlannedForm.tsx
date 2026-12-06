import { useId, useState, type FormEvent } from 'react'
import { saveErrorMessage } from '../lib/appError'
import { newId } from '../lib/id'
import { parseMoney } from '../lib/format'
import { DESCRIPTION_MAX, NOTES_MAX } from '../lib/limits'
import type { PlannedInput } from '../useData'
import {
  EXPENSE_TYPE_LABEL,
  PRIORITY_LABEL,
  type Car,
  type Category,
  type ExpenseType,
  type PlannedExpense,
  type Priority,
} from '../types'
import { CarField } from './CarField'
import { useFormError } from '../useFormError'
import { Modal } from './ui'
import { Notice } from './Notice'

const TYPES: ExpenseType[] = ['maintenance', 'upgrade', 'routine']
const PRIORITIES: Priority[] = ['low', 'medium', 'high']
const asText = (n?: number) => (n != null ? String(n).replace('.', ',') : '')

const noop = () => {} // durante o envio o formulário não fecha: a falha precisa aparecer aqui

interface Props {
  categories: Category[]
  /** Só ao editar: com 2+ carros, mostra a escolha do carro (mudar move o planejado). */
  cars?: Car[]
  initial?: PlannedExpense
  /** Devolve a gravação: o formulário só fecha quando ela dá certo; se falhar, fica aberto com o que foi digitado. */
  onSubmit: (input: PlannedInput) => Promise<void> | void
  onClose: () => void
}

export function PlannedForm({ categories, cars, initial, onSubmit, onClose }: Props) {
  const [carId, setCarId] = useState(initial?.carId ?? '')
  // o mesmo id a cada tentativa de salvar: reenviar depois de uma falha de rede não duplica o planejado
  const [draftId] = useState(newId)
  const [busy, setBusy] = useState(false)
  const [description, setDescription] = useState(initial?.description ?? '')
  const [estimated, setEstimated] = useState(asText(initial?.estimatedAmount))
  const [max, setMax] = useState(asText(initial?.estimatedMax))
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? '')
  const [type, setType] = useState<ExpenseType>(initial?.type ?? 'upgrade')
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'medium')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [error, setError, errorKey] = useFormError()
  const formId = useId()

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const min = parseMoney(estimated)
    const hi = max.trim() ? parseMoney(max) : null
    if (!description.trim()) return setError('Informe uma descrição.')
    if (description.trim().length > DESCRIPTION_MAX) return setError(`Descrição muito longa (máximo ${DESCRIPTION_MAX} caracteres).`)
    if (notes.length > NOTES_MAX) return setError(`Observações muito longas (máximo ${NOTES_MAX} caracteres).`)
    if (min === null || min <= 0) return setError('Informe o valor estimado.')
    if (max.trim() && (hi === null || hi < min)) return setError('O valor máximo deve ser maior ou igual ao estimado.')
    setError('')
    setBusy(true)
    try {
      await onSubmit({
        id: draftId,
        description: description.trim(),
        estimatedAmount: min,
        estimatedMax: hi && hi > min ? hi : undefined,
        categoryId,
        type,
        priority,
        notes: notes.trim() || undefined,
        carId: cars ? carId : undefined,
      })
    } catch (e) {
      // nada foi perdido: o formulário continua aqui para tentar de novo
      setBusy(false)
      return setError(saveErrorMessage(e))
    }
    onClose()
  }

  return (
    <Modal
      title={initial ? 'Editar gasto planejado' : 'Planejar gasto'}
      onClose={busy ? noop : onClose}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" form={formId} className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="label" htmlFor="p-desc">O que você quer fazer?</label>
          <input id="p-desc" className="input" maxLength={DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Trocar faróis para LED" autoFocus />
        </div>
        {cars && <CarField id="p-car" cars={cars} value={carId} original={initial?.carId} linked={initial?.expenseId ? 'o gasto gerado por ele' : undefined} onChange={setCarId} />}
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div>
            <label className="label" htmlFor="p-est">Valor estimado</label>
            <div className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-display text-lg text-ink-soft">R$</span>
              <input id="p-est" className="input !py-3 !pl-11 font-display text-xl tabular-nums" inputMode="decimal" value={estimated} onChange={(e) => setEstimated(e.target.value)} placeholder="0,00" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-max">Até (opcional)</label>
            <div className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-display text-lg text-ink-soft">R$</span>
              <input id="p-max" className="input !py-3 !pl-11 font-display text-xl tabular-nums" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="0,00" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
          <div>
            <label className="label" htmlFor="p-cat">Categoria</label>
            <select id="p-cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="p-type">Tipo</label>
            <select id="p-type" className="input" value={type} onChange={(e) => setType(e.target.value as ExpenseType)}>
              {TYPES.map((t) => (
                <option key={t} value={t}>{EXPENSE_TYPE_LABEL[t]}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <span className="label">Prioridade</span>
          <div className="grid grid-cols-3 gap-2">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                aria-pressed={priority === p}
                className={`rounded-lg border px-2 py-2 text-sm font-medium ${
                  priority === p
                    ? 'border-blue-600 bg-wash text-wash-ink'
                    : 'border-line-strong text-ink-soft'
                }`}
              >
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="p-notes">Observações ou link (opcional)</label>
          <textarea id="p-notes" className="input" rows={2} maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        {error && <Notice key={errorKey} tone="error">{error}</Notice>}
      </form>
    </Modal>
  )
}
