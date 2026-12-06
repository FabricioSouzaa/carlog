import { useEffect, useState } from 'react'
import { getQuote, listBrands, listModels, listYears, type FipeOption } from '../lib/fipe'
import type { FipeLink } from '../types'
import { Modal } from './ui'
import { Notice } from './Notice'
import { useFormError } from '../useFormError'

type Options = { items: FipeOption[]; loading: boolean; failed: boolean }
type Done = { key: string | null; items: FipeOption[]; failed: boolean }
const NONE: Options = { items: [], loading: false, failed: false }

/** Pede um tipo de lista (marcas, modelos ou anos) à FIPE e guarda o resultado; trata falha e troca de escolha. */
function useOptions(key: string | null, load: (s: AbortSignal) => Promise<FipeOption[]>): Options {
  // só o resultado do último pedido concluído; sem `key` igual ao atual, ainda está carregando (derivado na renderização)
  const [done, setDone] = useState<Done>({ key: null, items: [], failed: false })
  // pedido novo (ou volta ao mesmo): zera o resultado antigo na própria renderização, para não mostrar lista ou erro velhos como se fossem atuais
  const [lastKey, setLastKey] = useState(key)
  if (key !== lastKey) {
    setLastKey(key)
    setDone({ key: null, items: [], failed: false })
  }
  useEffect(() => {
    if (key === null) return
    const ctl = new AbortController()
    load(ctl.signal)
      .then((items) => !ctl.signal.aborted && setDone({ key, items, failed: false }))
      .catch(() => !ctl.signal.aborted && setDone({ key, items: [], failed: true }))
    return () => ctl.abort()
    // `key` identifica o pedido; `load` muda a cada render e não deve disparar de novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (key === null) return NONE
  return done.key === key ? { items: done.items, loading: false, failed: done.failed } : { items: [], loading: true, failed: false }
}

/** Escolha em cascata marca → modelo → ano; ao confirmar, busca o valor atual e devolve o vínculo pronto. */
export function FipePicker({ onPick, onClose }: { onPick: (link: FipeLink) => void; onClose: () => void }) {
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [year, setYear] = useState('')
  const [filter, setFilter] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError, errorKey] = useFormError()

  const brands = useOptions('brands', (s) => listBrands(s))
  const models = useOptions(brand ? `m:${brand}` : null, (s) => listModels(brand, s))
  const years = useOptions(brand && model ? `y:${brand}:${model}` : null, (s) => listYears(brand, model, s))
  const shownModels = filter.trim()
    ? models.items.filter((m) => m.code === model || m.name.toLowerCase().includes(filter.trim().toLowerCase()))
    : models.items
  const failed = brands.failed || models.failed || years.failed

  async function confirm() {
    if (!brand || !model || !year || saving) return
    setSaving(true)
    setError('')
    try {
      const q = await getQuote({ brandId: brand, modelId: model, yearId: year })
      onPick({ brandId: brand, modelId: model, yearId: year, label: q.label, basePrice: q.price, baseMonth: q.month })
      onClose()
    } catch {
      setError('Não foi possível consultar o valor agora. Tente de novo em instantes.')
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Vincular à tabela FIPE"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={() => void confirm()} disabled={!year || saving}>{saving ? 'Consultando…' : 'Vincular'}</button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="muted">Escolha o carro como aparece na FIPE. O app guarda só os códigos e o valor de hoje, para mostrar quanto o carro valorizou ou desvalorizou.</p>
        <div>
          <label className="label" htmlFor="fipe-brand">Marca</label>
          <select id="fipe-brand" className="input" value={brand} disabled={brands.loading} onChange={(e) => { setBrand(e.target.value); setModel(''); setYear(''); setFilter('') }}>
            <option value="">{brands.loading ? 'Carregando…' : 'Selecione'}</option>
            {brands.items.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="fipe-model">Modelo</label>
          {models.items.length > 30 && (
            <input className="input mb-2" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar modelos (ex.: civic)" aria-label="Filtrar modelos" />
          )}
          <select id="fipe-model" className="input" value={model} disabled={!brand || models.loading} onChange={(e) => { setModel(e.target.value); setYear('') }}>
            <option value="">{models.loading ? 'Carregando…' : 'Selecione'}</option>
            {shownModels.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="fipe-year">Ano</label>
          <select id="fipe-year" className="input" value={year} disabled={!model || years.loading} onChange={(e) => setYear(e.target.value)}>
            <option value="">{years.loading ? 'Carregando…' : 'Selecione'}</option>
            {years.items.map((y) => <option key={y.code} value={y.code}>{y.name}</option>)}
          </select>
        </div>
        {(failed || error) && (
          <Notice key={errorKey} tone="error">
            {error || 'A tabela FIPE não respondeu agora. Feche e tente de novo em instantes.'}
          </Notice>
        )}
      </div>
    </Modal>
  )
}
