import { describe, expect, it } from 'vitest'
import { validateBackup } from './backup'
import { DESCRIPTION_MAX, MAX_ATTACHMENTS, NOTES_MAX } from './limits'

const expense = (over: Record<string, unknown> = {}) => ({
  id: 'e1', description: 'Troca de óleo', amount: 250.5, date: '2026-03-10', categoryId: 'c1', type: 'maintenance', createdAt: '2026-03-10T12:00:00Z', ...over,
})
const planned = (over: Record<string, unknown> = {}) => ({
  id: 'p1', description: 'LED', estimatedAmount: 400, categoryId: 'c1', type: 'upgrade', priority: 'high', status: 'planned', ...over,
})
const backup = (over: Record<string, unknown> = {}) => ({
  categories: [{ id: 'c1', name: 'Manutenção' }, { id: 'c2', name: 'Outros', isFallback: true }],
  expenses: [expense()],
  planned: [planned()],
  ...over,
})
const error = (v: unknown) => {
  const r = validateBackup(v)
  return r.ok ? null : r.error
}

describe('validateBackup', () => {
  it('aceita um backup válido e devolve os dados', () => {
    const input = backup()
    const r = validateBackup(input)
    expect(r.ok && r.data).toEqual(input)
  })
  it('conta caracteres como o banco (emoji vale 1)', () => {
    expect(validateBackup(backup({ expenses: [expense({ description: '🚗'.repeat(DESCRIPTION_MAX) })] })).ok).toBe(true)
    expect(error(backup({ expenses: [expense({ description: '🚗'.repeat(DESCRIPTION_MAX + 1) })] }))).toMatch(/descrição com mais de 200/)
  })
  it('aceita campos opcionais ausentes ou nulos', () => {
    expect(validateBackup(backup({ expenses: [expense({ odometer: null, notes: null, attachments: undefined })] })).ok).toBe(true)
  })
  it('recusa o que não é backup', () => {
    for (const v of [null, 'x', 42, [], {}, { categories: [], expenses: [] }]) expect(error(v)).toMatch(/não parece um backup/)
  })
  it('recusa quantidade absurda', () => {
    expect(error(backup({ expenses: Array.from({ length: 10_001 }, () => expense()) }))).toMatch(/Gastos demais/)
  })
  it('aponta o gasto com problema pelo número', () => {
    expect(error(backup({ expenses: [expense(), expense({ amount: -5 })] }))).toBe('Gasto 2: valor inválido.')
    expect(error(backup({ expenses: [expense({ amount: '10' })] }))).toBe('Gasto 1: valor inválido.')
    expect(error(backup({ expenses: [expense({ amount: 1e10 })] }))).toMatch(/valor inválido/)
  })
  it('confere data real, tipo e quilometragem', () => {
    expect(error(backup({ expenses: [expense({ date: '2026-02-30' })] }))).toMatch(/data inválida/)
    expect(error(backup({ expenses: [expense({ date: '10/03/2026' })] }))).toMatch(/data inválida/)
    expect(error(backup({ expenses: [expense({ type: 'outro' })] }))).toMatch(/tipo inválido/)
    expect(error(backup({ expenses: [expense({ odometer: 12.5 })] }))).toMatch(/quilometragem inválida/)
    expect(error(backup({ expenses: [expense({ odometer: -1 })] }))).toMatch(/quilometragem inválida/)
  })
  it('limita descrição, observações e fotos', () => {
    expect(error(backup({ expenses: [expense({ description: 'a'.repeat(DESCRIPTION_MAX + 1) })] }))).toMatch(/descrição com mais de 200/)
    expect(error(backup({ expenses: [expense({ description: '   ' })] }))).toMatch(/descrição vazia/)
    expect(error(backup({ expenses: [expense({ notes: 'a'.repeat(NOTES_MAX + 1) })] }))).toMatch(/observações com mais de 2000/)
    expect(error(backup({ expenses: [expense({ attachments: Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) => `f${i}`) })] }))).toMatch(/mais de 5 fotos/)
    expect(error(backup({ expenses: [expense({ attachments: [1] })] }))).toMatch(/fotos inválidas/)
  })
  it('valida os planejados', () => {
    expect(error(backup({ planned: [planned({ priority: 'urgente' })] }))).toBe('Planejado 1: prioridade inválida.')
    expect(error(backup({ planned: [planned({ estimatedMax: 100 })] }))).toBe('Planejado 1: valor máximo inválido.')
    expect(error(backup({ planned: [planned({ status: 'feito' })] }))).toBe('Planejado 1: situação inválida.')
    expect(error(backup({ planned: [planned({ estimatedMax: 0 })] }))).toBe('Planejado 1: valor máximo inválido.')
    expect(validateBackup(backup({ planned: [planned({ estimatedMax: 500 })] })).ok).toBe(true)
  })
  it('valida as categorias', () => {
    expect(error(backup({ categories: [{ id: 'c1', name: '' }] }))).toMatch(/Categoria 1: nome vazia/)
    expect(error(backup({ categories: [{ id: 'c1', name: 'x', isFallback: 'sim' }] }))).toMatch(/marca inválida/)
  })

  it('aceita backup antigo (sem carros) e com carros', () => {
    expect(validateBackup(backup()).ok).toBe(true)
    expect(validateBackup(backup({ cars: [{ id: 'k1', name: 'Gol', model: '1.0', year: 2012 }], expenses: [expense({ carId: 'k1' })] })).ok).toBe(true)
  })

  it('valida os carros', () => {
    expect(error(backup({ cars: 'x' }))).toMatch(/não parece um backup/)
    expect(error(backup({ cars: [{ id: 'k1', name: ' ' }] }))).toMatch(/Carro 1: nome vazia/)
    expect(error(backup({ cars: [{ id: 'k1', name: 'Gol', year: 1800 }] }))).toMatch(/ano inválido/)
    expect(error(backup({ cars: [{ id: 'k1', name: 'Gol', model: 'x'.repeat(101) }] }))).toMatch(/modelo com mais de 100/)
  })

  it('valida o carId dos gastos e planejados', () => {
    expect(error(backup({ expenses: [expense({ carId: 5 })] }))).toMatch(/Gasto 1: carro inválido/)
    expect(error(backup({ planned: [planned({ carId: '' })] }))).toMatch(/Planejado 1: carro inválido/)
  })
})

describe('validateBackup: carro com FIPE', () => {
  const fipe = { brandId: '25', modelId: '4828', yearId: '2014-3', label: 'Honda Civic', basePrice: 70000, baseMonth: 'novembro de 2026' }
  const car = (over: Record<string, unknown> = {}) => ({ id: 'k1', name: 'Civic', fipe, ...over })
  it('aceita o vínculo válido', () => expect(validateBackup(backup({ cars: [car()] })).ok).toBe(true))
  it('recusa código que não é seguro para a URL', () => {
    expect(error(backup({ cars: [car({ fipe: { ...fipe, modelId: '../x' } })] }))).toMatch(/códigos da FIPE/)
  })
  it('recusa valor inválido e texto grande demais', () => {
    expect(error(backup({ cars: [car({ fipe: { ...fipe, basePrice: -1 } })] }))).toMatch(/valor da FIPE/)
    expect(error(backup({ cars: [car({ fipe: { ...fipe, label: 'x'.repeat(201) } })] }))).toMatch(/texto da FIPE/)
    expect(error(backup({ cars: [car({ fipe: { ...fipe, label: '' } })] }))).toMatch(/texto da FIPE/)
    expect(error(backup({ cars: [car({ fipe: { ...fipe, baseMonth: ' ' } })] }))).toMatch(/texto da FIPE/)
  })
  describe('séries (gasto recorrente)', () => {
    const service = (over: Record<string, unknown> = {}) => ({ id: 's1', carId: 'k1', name: 'Troca de óleo', everyKm: 10000, everyMonths: 12, ...over })
    it('aceita backup com séries e gasto ligado a uma', () => {
      expect(validateBackup(backup({ services: [service()], expenses: [expense({ serviceId: 's1' })] })).ok).toBe(true)
      expect(validateBackup(backup({ services: [service({ everyMonths: undefined })] })).ok).toBe(true)
    })
    it('backup antigo, sem séries, continua valendo', () => expect(validateBackup(backup()).ok).toBe(true))
    it('recusa série sem intervalo ou com intervalo fora da faixa', () => {
      expect(error(backup({ services: [service({ everyKm: undefined, everyMonths: undefined })] }))).toMatch(/Série 1: sem intervalo/)
      expect(error(backup({ services: [service({ everyKm: 0 })] }))).toMatch(/km inválido/)
      expect(error(backup({ services: [service({ everyMonths: 241 })] }))).toMatch(/meses inválido/)
      expect(error(backup({ services: [service({ everyKm: 1.5 })] }))).toMatch(/km inválido/)
    })
    it('recusa série com nome vazio e lista que não é lista', () => {
      expect(error(backup({ services: [service({ name: '  ' })] }))).toMatch(/Série 1: nome vazia/)
      expect(error(backup({ services: 'x' }))).toMatch(/não parece um backup/)
    })
    it('recusa serviceId inválido no gasto', () => expect(error(backup({ expenses: [expense({ serviceId: 5 })] }))).toMatch(/série inválida/))
  })
})
