import { describe, expect, it } from 'vitest'
import type { Expense, Service } from '../types'
import { addMonthsToDate, currentOdometer, daysBetween, describeDelta, describeDue, intervalProblem, intervalText, nextDue, seriesDeltas, statusLabel, upcoming } from './services'

let n = 0
const ex = (serviceId: string | undefined, date: string, odometer?: number): Expense => ({
  id: `e${++n}`, description: 'x', amount: 1, date, categoryId: 'c', carId: 'k', type: 'maintenance', odometer, serviceId, createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`,
})
const oil: Service = { id: 's1', carId: 'k', name: 'Óleo', everyKm: 10000, everyMonths: 12 }
const kmOnly: Service = { id: 's2', carId: 'k', name: 'Pneus', everyKm: 40000 }
const monthsOnly: Service = { id: 's3', carId: 'k', name: 'Seguro', everyMonths: 12 }

describe('datas', () => {
  it('soma meses', () => expect(addMonthsToDate('2026-03-15', 12)).toBe('2027-03-15'))
  it('31/jan + 1 mês cai no último dia de fevereiro', () => expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28'))
  it('29/fev em ano bissexto + 12 meses', () => expect(addMonthsToDate('2028-02-29', 12)).toBe('2029-02-28'))
  it('vira o ano', () => expect(addMonthsToDate('2026-11-10', 3)).toBe('2027-02-10'))
  it('dias entre datas', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30)
    expect(daysBetween('2026-02-01', '2026-01-01')).toBe(-31)
  })
})

describe('currentOdometer', () => {
  it('é o km do gasto mais recente que tem km', () => {
    expect(currentOdometer([ex(undefined, '2026-01-01', 100), ex(undefined, '2026-03-01', 300), ex(undefined, '2026-04-01')])).toEqual({ km: 300, date: '2026-03-01' })
  })
  it('sem km nenhum, undefined', () => expect(currentOdometer([ex(undefined, '2026-01-01')])).toBeUndefined())
})

describe('nextDue', () => {
  it('sem gasto na série, undefined', () => expect(nextDue(oil, [], 0, '2026-06-01')).toBeUndefined())
  it('conta a partir do km REAL do último, não do previsto', () => {
    const list = [ex('s1', '2026-01-10', 155000), ex('s1', '2026-03-01', 164200)]
    const r = nextDue(oil, list, 165000, '2026-03-02')!
    expect(r.dueKm).toBe(174200)
    expect(r.remainingKm).toBe(9200)
    expect(r.last.date).toBe('2026-03-01')
    expect(r.status).toBe('ok')
  })
  it('só km: chegando quando falta até 10% do intervalo', () => {
    const list = [ex('s2', '2026-01-01', 10000)]
    expect(nextDue(kmOnly, list, 46000, '2026-06-01')!.status).toBe('soon') // faltam 4000 = 10%
    expect(nextDue(kmOnly, list, 45000, '2026-06-01')!.status).toBe('ok')
  })
  it('só km: atrasado quando passa do km', () => {
    const r = nextDue(kmOnly, [ex('s2', '2026-01-01', 10000), ex('x', '2026-05-01', 51000)], 51000, '2026-06-01')!
    expect(r.remainingKm).toBe(-1000)
    expect(r.status).toBe('overdue')
  })
  it('só meses: chegando faltando 30 dias, atrasado depois', () => {
    const list = [ex('s3', '2025-07-01')]
    expect(nextDue(monthsOnly, list, undefined, '2026-06-01')!.status).toBe('soon') // vence 01/07/2026: 30 dias
    expect(nextDue(monthsOnly, list, undefined, '2026-05-31')!.status).toBe('ok') // 31 dias
    expect(nextDue(monthsOnly, list, undefined, '2026-05-01')!.status).toBe('ok')
    const late = nextDue(monthsOnly, list, undefined, '2026-07-02')!
    expect(late.remainingDays).toBe(-1)
    expect(late.status).toBe('overdue')
  })
  it('os dois: vale o pior (o que vier primeiro)', () => {
    const list = [ex('s1', '2026-01-01', 100000)]
    // km longe (ok) mas prazo vencido
    expect(nextDue(oil, list, 101000, '2027-02-01')!.status).toBe('overdue')
    // prazo longe (ok) mas km vencido
    expect(nextDue(oil, list, 111000, '2026-02-01')!.status).toBe('overdue')
  })
  it('série por km sem km no último gasto: aponta a falta e fica desconhecida', () => {
    const r = nextDue(kmOnly, [ex('s2', '2026-01-01')], undefined, '2026-06-01')!
    expect(r.missingKm).toBe(true)
    expect(r.status).toBe('unknown')
  })
  it('série dos dois sem km no último gasto: só vale o prazo', () => {
    const r = nextDue(oil, [ex('s1', '2026-01-01')], undefined, '2026-06-01')!
    expect(r.missingKm).toBe(true)
    expect(r.dueDate).toBe('2027-01-01')
    expect(r.status).toBe('ok')
  })
  it('a base é o gasto mais recente, mesmo fora de ordem na lista', () => {
    const list = [ex('s1', '2026-05-01', 20000), ex('s1', '2026-01-01', 10000)]
    expect(nextDue(oil, list, 20000, '2026-05-02')!.dueKm).toBe(30000)
  })
})

describe('upcoming', () => {
  it('ordena do mais urgente ao menos e ignora série sem gasto', () => {
    const late: Service = { id: 'a', carId: 'k', name: 'A', everyKm: 10000 }
    const fine: Service = { id: 'b', carId: 'k', name: 'B', everyKm: 10000 }
    const empty: Service = { id: 'c', carId: 'k', name: 'C', everyKm: 10000 }
    const list = [ex('a', '2026-01-01', 1000), ex('b', '2026-02-01', 20000)]
    const r = upcoming([fine, empty, late], list, '2026-03-01')
    expect(r.map((x) => x.service.id)).toEqual(['a', 'b'])
    expect(r[0].status).toBe('overdue')
  })
})

describe('seriesDeltas / describeDelta', () => {
  it('km: adiantado quando trocou antes do previsto (caso do 164,2 mil)', () => {
    const list = [ex('s2', '2026-01-01', 154200), ex('s2', '2026-06-01', 190000)]
    const d = seriesDeltas({ ...kmOnly, everyKm: 40000 }, list)
    expect([...d.values()][0].km).toBe(-4200)
  })
  it('primeiro gasto da série não tem previsto', () => {
    const list = [ex('s1', '2026-01-01', 1000), ex('s1', '2026-12-01', 11000)]
    const d = seriesDeltas(oil, list)
    expect(d.size).toBe(1)
    expect(d.has(list[0].id)).toBe(false)
  })
  it('km exige km nos dois; prazo não', () => {
    const list = [ex('s1', '2026-01-01'), ex('s1', '2027-01-20', 9000)]
    const d = seriesDeltas(oil, list).get(list[1].id)!
    expect(d.km).toBeUndefined()
    expect(d.days).toBe(19)
  })
  it('texto', () => {
    expect(describeDelta({ km: -800 }, oil)).toBe('adiantado 800 km')
    expect(describeDelta({ km: 50 }, oil)).toBe('no km previsto')
    expect(describeDelta({ km: 3000, days: -2 }, oil)).toBe('atrasado 3.000 km · no prazo')
    expect(describeDelta({ days: 21 }, monthsOnly)).toBe('atrasado 3 semanas')
    expect(describeDelta({ days: -90 }, monthsOnly)).toBe('adiantado 3 meses')
    expect(describeDelta({ days: 5 }, monthsOnly)).toBe('atrasado 5 dias')
  })
})

describe('intervalProblem', () => {
  it('exige ao menos um', () => expect(intervalProblem(undefined, undefined)).toMatch(/Informe/))
  it('valida faixas', () => {
    expect(intervalProblem(0, undefined)).toMatch(/km/)
    expect(intervalProblem(undefined, 241)).toMatch(/meses/)
    expect(intervalProblem(1.5, undefined)).toMatch(/km/)
  })
  it('aceita um ou os dois', () => {
    expect(intervalProblem(10000, undefined)).toBeNull()
    expect(intervalProblem(undefined, 12)).toBeNull()
    expect(intervalProblem(10000, 12)).toBeNull()
  })
})

describe('textos do vencimento', () => {
  const br = (iso: string) => iso.split('-').reverse().join('/')
  it('km e data', () => {
    const r = nextDue(oil, [ex('s1', '2026-01-01', 100000)], 101000, '2026-06-01')!
    expect(describeDue(r, br)).toEqual({ km: 'aos 110.000 km (faltam 9.000 km)', date: 'até 01/01/2027 (em 214 dias)' })
  })
  it('passou', () => {
    const r = nextDue(oil, [ex('s1', '2026-01-01', 100000)], 111000, '2027-01-03')!
    const d = describeDue(r, br)
    expect(d.km).toBe('aos 110.000 km (passou 1.000 km)')
    expect(d.date).toBe('até 01/01/2027 (venceu há 2 dias)')
  })
  it('sem km no último registro', () => {
    expect(describeDue(nextDue(kmOnly, [ex('s2', '2026-01-01')], undefined, '2026-06-01')!, br).note).toMatch(/Falta o km/)
    expect(describeDue(nextDue(oil, [ex('s1', '2026-01-01')], undefined, '2026-06-01')!, br).note).toMatch(/só vale o prazo/)
  })
  it('intervalo e rótulo', () => {
    expect(intervalText(oil)).toBe('a cada 10.000 km ou 12 meses')
    expect(intervalText(kmOnly)).toBe('a cada 40.000 km')
    expect(intervalText({ everyMonths: 1 })).toBe('a cada 1 mês')
    expect(statusLabel('soon')).toBe('Chegando')
  })
})
