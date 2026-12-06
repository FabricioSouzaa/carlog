import { describe, expect, it } from 'vitest'
import type { Expense } from '../types'
import { buildReportRows, defaultReportIds, pruneSelectedPhotos, reportSummary, toggleTypeSelection } from './report'

const exp = (over: Partial<Expense> & { id: string }): Expense => ({
  description: 'x',
  amount: 100,
  date: '2026-01-10',
  categoryId: 'c',
  carId: 'k',
  type: 'maintenance',
  createdAt: '2026-01-10T10:00:00Z',
  ...over,
})

const list = [
  exp({ id: 'a', type: 'maintenance', date: '2026-03-01', odometer: 155000, attachments: ['p1', 'p2'] }),
  exp({ id: 'b', type: 'upgrade', date: '2026-01-05', amount: 0.1 }),
  exp({ id: 'c', type: 'routine', date: '2026-02-01', amount: 0.2 }),
  exp({ id: 'd', type: 'maintenance', date: '2026-02-01', odometer: 150000, createdAt: '2026-02-01T09:00:00Z' }),
]

describe('defaultReportIds', () => {
  it('vem marcado manutenção e valorização, não rotina', () => expect(defaultReportIds(list)).toEqual(['a', 'b', 'd']))
})

describe('toggleTypeSelection', () => {
  it('marca todos do tipo quando falta algum', () => {
    expect(toggleTypeSelection(list, ['b'], 'maintenance').sort()).toEqual(['a', 'b', 'd'])
  })
  it('desmarca todos do tipo quando todos já estão marcados', () => {
    expect(toggleTypeSelection(list, ['a', 'b', 'd'], 'maintenance')).toEqual(['b'])
  })
  it('tipo sem lançamentos não muda nada', () => {
    expect(toggleTypeSelection([list[0]], ['a'], 'routine')).toEqual(['a'])
  })
})

describe('buildReportRows', () => {
  it('ordena do mais antigo para o mais novo, desempatando pela criação', () => {
    const rows = buildReportRows(list, ['a', 'b', 'c', 'd'], [])
    expect(rows.map((r) => r.expense.id)).toEqual(['b', 'c', 'd', 'a'])
  })
  it('só entra o que está selecionado', () => {
    expect(buildReportRows(list, ['d'], []).map((r) => r.expense.id)).toEqual(['d'])
  })
  it('nenhuma foto vem marcada; só entram as escolhidas', () => {
    expect(buildReportRows(list, ['a'], [])[0].photoIds).toEqual([])
    expect(buildReportRows(list, ['a'], ['p2'])[0].photoIds).toEqual(['p2'])
  })
  it('foto marcada de lançamento fora da seleção não entra', () => {
    expect(buildReportRows(list, ['d'], ['p1'])[0].photoIds).toEqual([])
  })
})

describe('reportSummary', () => {
  it('conta, soma em centavos, período, km e fotos', () => {
    const s = reportSummary(buildReportRows(list, ['a', 'b', 'c', 'd'], ['p1']))
    expect(s.count).toBe(4)
    expect(s.photos).toBe(1)
    expect(s.total).toBe(200.3) // 0,1 + 0,2 sem erro de ponto flutuante
    expect(s.firstDate).toBe('2026-01-05')
    expect(s.lastDate).toBe('2026-03-01')
    expect(s.lastOdometer).toBe(155000)
    expect(s.byType.routine).toBe(0.2)
  })
  it('sem lançamentos fica vazio', () => {
    const s = reportSummary([])
    expect(s).toMatchObject({ count: 0, photos: 0, total: 0 })
    expect(s.firstDate).toBeUndefined()
    expect(s.lastOdometer).toBeUndefined()
  })
  it('sem quilometragem em nenhum lançamento, não inventa km', () => {
    expect(reportSummary(buildReportRows(list, ['b'], [])).lastOdometer).toBeUndefined()
  })
})

describe('pruneSelectedPhotos', () => {
  it('foto de lançamento desmarcado sai da seleção (não volta marcada ao remarcar)', () => {
    expect(pruneSelectedPhotos(list, ['b', 'd'], ['p1', 'p2'])).toEqual([])
  })
  it('foto de lançamento ainda marcado fica', () => {
    expect(pruneSelectedPhotos(list, ['a'], ['p2'])).toEqual(['p2'])
  })
  it('ignora ids de foto que não existem mais', () => {
    expect(pruneSelectedPhotos(list, ['a'], ['p1', 'fantasma'])).toEqual(['p1'])
  })
})

describe('reportSummary: km mais recente', () => {
  it('usa o km do lançamento mais recente, não o maior (km antigo digitado errado)', () => {
    const typo = [
      exp({ id: 'x', date: '2024-01-01', odometer: 1500000 }),
      exp({ id: 'y', date: '2026-01-01', odometer: 150000 }),
    ]
    expect(reportSummary(buildReportRows(typo, ['x', 'y'], [])).lastOdometer).toBe(150000)
  })
  it('pula o lançamento mais recente se ele não tem km', () => {
    const mixed = [
      exp({ id: 'x', date: '2025-01-01', odometer: 140000 }),
      exp({ id: 'y', date: '2026-01-01' }),
    ]
    expect(reportSummary(buildReportRows(mixed, ['x', 'y'], [])).lastOdometer).toBe(140000)
  })
})
