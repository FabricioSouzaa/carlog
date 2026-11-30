// Tabela FIPE pela API pública fipe.parallelum.com.br (sem chave, CORS aberto, ~500 consultas/dia por IP).
// É um serviço de terceiros que pode mudar ou sair do ar: o app nunca depende dele (falhou, some só o card do valor).
// Nada da conta do usuário é enviado: só códigos públicos de marca, modelo e ano.
import type { FipeLink } from '../types'

export const FIPE_ORIGIN = 'https://fipe.parallelum.com.br'
const BASE = `${FIPE_ORIGIN}/api/v2/cars`

export interface FipeOption { code: string; name: string }
export interface FipeQuote { price: number; month: string; label: string }

/** Os códigos vão para o caminho da URL: só letras, números e hífen (ex.: "2014-3"). */
export const isFipeCode = (v: unknown): v is string => typeof v === 'string' && /^[0-9A-Za-z-]{1,20}$/.test(v)

/** "R$ 1.234,56" → 1234.56 (null se não for um valor em reais). */
export function parseBrl(text: unknown): number | null {
  if (typeof text !== 'string') return null
  const m = /^R\$\s*([\d.]+),(\d{2})$/.exec(text.trim())
  if (!m) return null
  const n = Number(m[1].replace(/\./g, '') + '.' + m[2])
  return Number.isFinite(n) ? n : null
}

/** Variação entre o valor de referência e o atual: em reais e em % (null se a base for zero). */
export function variation(base: number, current: number): { amount: number; percent: number | null } {
  const amount = Math.round((current - base) * 100) / 100
  return { amount, percent: base > 0 ? Math.round(((current - base) / base) * 1000) / 10 : null }
}

async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(res.status === 429 ? 'FIPE_LIMIT' : 'FIPE_HTTP')
  return res.json()
}

const toOptions = (v: unknown, nameKey: string): FipeOption[] =>
  (Array.isArray(v) ? v : []).flatMap((o) => {
    const code = (o as { code?: unknown })?.code
    const name = (o as Record<string, unknown>)?.[nameKey]
    return isFipeCode(code) && typeof name === 'string' ? [{ code, name }] : []
  })

export const listBrands = async (s?: AbortSignal) => toOptions(await getJson('/brands', s), 'name')
export const listModels = async (brand: string, s?: AbortSignal) => toOptions(await getJson(`/brands/${brand}/models`, s), 'name')
export const listYears = async (brand: string, model: string, s?: AbortSignal) =>
  toOptions(await getJson(`/brands/${brand}/models/${model}/years`, s), 'name')

export async function getQuote(link: Pick<FipeLink, 'brandId' | 'modelId' | 'yearId'>, signal?: AbortSignal): Promise<FipeQuote> {
  const o = (await getJson(`/brands/${link.brandId}/models/${link.modelId}/years/${link.yearId}`, signal)) as Record<string, unknown>
  const price = parseBrl(o?.price)
  if (price === null || typeof o.referenceMonth !== 'string') throw new Error('FIPE_FORMAT')
  const label = [o.brand, o.model].filter((x): x is string => typeof x === 'string').join(' ')
  return { price, month: o.referenceMonth, label }
}
