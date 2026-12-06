import { describe, expect, it } from 'vitest'
import { isFipeCode, parseBrl, variation, withChange } from './fipe'

describe('parseBrl', () => {
  it('lê valores em reais da FIPE', () => {
    expect(parseBrl('R$ 10.000,00')).toBe(10000)
    expect(parseBrl('R$ 1.234.567,89')).toBe(1234567.89)
    expect(parseBrl('R$ 950,50')).toBe(950.5)
  })
  it('recusa o que não é valor', () => {
    expect(parseBrl('10000')).toBeNull()
    expect(parseBrl('R$ abc')).toBeNull()
    expect(parseBrl(undefined)).toBeNull()
  })
})

describe('variation', () => {
  it('calcula em reais e em porcentagem com uma casa', () => {
    expect(variation(100000, 95000)).toEqual({ amount: -5000, percent: -5 })
    expect(variation(80000, 81234.56)).toEqual({ amount: 1234.56, percent: 1.5 })
  })
  it('base zero não dá porcentagem', () => expect(variation(0, 10).percent).toBeNull())
})

describe('isFipeCode', () => {
  it('só aceita o que é seguro num caminho de URL', () => {
    expect(isFipeCode('2014-3')).toBe(true)
    expect(isFipeCode('59')).toBe(true)
    expect(isFipeCode('../x')).toBe(false)
    expect(isFipeCode('1/2')).toBe(false)
    expect(isFipeCode('')).toBe(false)
    expect(isFipeCode(5)).toBe(false)
  })
})

describe('withChange', () => {
  it('mostra a mudança de cada mês em relação ao anterior', () => {
    const r = withChange([{ month: 'a', price: 85179 }, { month: 'b', price: 84753 }, { month: 'c', price: 85386 }])
    expect(r.map((p) => p.change)).toEqual([null, -426, 633])
  })
  it('lista vazia dá lista vazia', () => expect(withChange([])).toEqual([]))
})
