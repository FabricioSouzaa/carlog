import { useEffect, useState } from 'react'
import { getPastMonths, getQuote, variation, withChange, type FipePoint, type FipeQuote } from '../lib/fipe'
import { formatCurrency } from '../lib/format'
import type { FipeLink } from '../types'

const TTL_MS = 30 * 60 * 1000
const pastCache = new Map<string, { at: number; points: FipePoint[] }>() // mesmo prazo da cotação: vira o mês, muda a lista
const cache = new Map<string, { at: number; quote: FipeQuote }>() // só na memória: a FIPE muda uma vez por mês

/** Valor atual do carro na tabela FIPE e quanto mudou desde que foi vinculado. Se a FIPE falhar, só este card avisa. */
export function FipeCard({ carName, fipe }: { carName: string; fipe?: FipeLink }) {
  const key = fipe ? `${fipe.brandId}/${fipe.modelId}/${fipe.yearId}` : ''
  const [state, setState] = useState<{ key: string; quote?: FipeQuote; failed?: boolean }>({ key: '' })
  const [past, setPast] = useState<{ key: string; points: FipePoint[] }>({ key: '', points: [] })

  useEffect(() => {
    if (!fipe) return
    const ctl = new AbortController()
    // do cache ou da rede, o estado só muda quando a resposta chega (não direto no efeito)
    const hit = cache.get(key)
    const request =
      hit && Date.now() - hit.at < TTL_MS
        ? Promise.resolve(hit.quote)
        : getQuote(fipe, ctl.signal).then((quote) => {
            cache.set(key, { at: Date.now(), quote })
            return quote
          })
    request
      .then((quote) => !ctl.signal.aborted && setState({ key, quote }))
      .catch(() => !ctl.signal.aborted && setState({ key, failed: true }))
    return () => ctl.abort()
    // o vínculo só muda quando o código muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // meses anteriores: não bloqueiam o valor atual e, se falharem, só somem
  useEffect(() => {
    if (!fipe) return
    const ctl = new AbortController()
    const hit = pastCache.get(key)
    const request =
      hit && Date.now() - hit.at < TTL_MS
        ? Promise.resolve(hit.points)
        : getPastMonths(fipe, ctl.signal).then((points) => {
            pastCache.set(key, { at: Date.now(), points })
            return points
          })
    request.then((points) => !ctl.signal.aborted && setPast({ key, points })).catch(() => {})
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  if (!fipe) {
    return (
      <section aria-label="Valor do carro" className="card">
        <h2 className="font-semibold">Valor do carro</h2>
        <p className="muted mt-1">Vincule {carName || 'o carro'} à tabela FIPE em Ajustes → Carros para ver quanto ele vale hoje.</p>
      </section>
    )
  }
  const current = state.key === key ? state : { key }
  const diff = current.quote ? variation(fipe.basePrice, current.quote.price) : null
  const up = diff !== null && diff.amount > 0
  const history = current.quote ? withChange([...(past.key === key ? past.points : []), { month: current.quote.month, price: current.quote.price }]) : []
  return (
    <section aria-label="Valor do carro" className="card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Valor do carro</h2>
        <span className="muted text-xs">Tabela FIPE{current.quote && ` · ${current.quote.month}`}</span>
      </div>
      {current.failed ? (
        <p className="muted mt-2">Não foi possível consultar a tabela FIPE agora. O resto do app não é afetado.</p>
      ) : !current.quote ? (
        <p className="muted mt-2">Consultando…</p>
      ) : (
        <>
          <p className="mt-1 font-display text-3xl whitespace-nowrap tabular-nums">{formatCurrency(current.quote.price)}</p>
          <p className="muted truncate">{current.quote.label}</p>
          {diff && (
            <p className={`mt-2 text-sm ${diff.amount === 0 ? 'text-ink-soft' : up ? 'text-green-700 night:text-green-400' : 'text-red-700 night:text-red-400'}`}>
              {diff.amount === 0
                ? `Sem variação desde ${fipe.baseMonth}.`
                : `${up ? 'Valorizou' : 'Desvalorizou'} ${formatCurrency(Math.abs(diff.amount))}${diff.percent !== null ? ` (${Math.abs(diff.percent).toString().replace('.', ',')}%)` : ''} desde ${fipe.baseMonth}.`}
            </p>
          )}
          {history.length > 1 && (
            <div className="mt-4 border-t border-rule pt-3">
              <p className="muted mb-1 text-xs">Últimos {history.length} meses</p>
              <ul className="divide-y divide-rule">
                {[...history].reverse().map((h) => (
                  <li key={h.month} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <span className="text-ink-soft">{h.month}</span>
                    <span className="flex items-baseline gap-3 tabular-nums">
                      {h.change !== null && h.change !== 0 && (
                        <span className={`text-xs ${h.change > 0 ? 'text-green-700 night:text-green-400' : 'text-red-700 night:text-red-400'}`}>
                          {h.change > 0 ? '+' : '−'}{formatCurrency(Math.abs(h.change))}
                        </span>
                      )}
                      <span className="font-semibold">{formatCurrency(h.price)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}
