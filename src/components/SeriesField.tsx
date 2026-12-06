import type { Service } from '../types'
import { intervalText } from '../lib/services'

export const NEW_SERIES = '__new'

interface Props {
  /** séries do carro (só as que já têm gasto) */
  services: Service[]
  /** '' = não repete, NEW_SERIES = série nova, ou o id de uma série existente */
  value: string
  everyKm: string
  everyMonths: string
  onChange: (value: string) => void
  onKm: (v: string) => void
  onMonths: (v: string) => void
}

/** "Repete?" do formulário de gasto: liga o gasto a uma série (troca de óleo a cada 10.000 km ou 12 meses) ou cria uma nova. */
export function SeriesField({ services, value, everyKm, everyMonths, onChange, onKm, onMonths }: Props) {
  const existing = services.find((s) => s.id === value)
  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <div>
        <label className="label" htmlFor="series">Repete? (manutenção recorrente)</label>
        <select id="series" className="input" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Não se repete</option>
          <option value={NEW_SERIES}>Sim, começar uma série nova</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>Entrar na série “{s.name}” ({intervalText(s)})</option>
          ))}
        </select>
      </div>
      {value !== '' && (
        <>
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <div>
              <label className="label" htmlFor="every-km">A cada (km)</label>
              <input id="every-km" className="input" inputMode="numeric" value={everyKm} onChange={(e) => onKm(e.target.value)} placeholder="Ex.: 10000" />
            </div>
            <div>
              <label className="label" htmlFor="every-months">e/ou a cada (meses)</label>
              <input id="every-months" className="input" inputMode="numeric" value={everyMonths} onChange={(e) => onMonths(e.target.value)} placeholder="Ex.: 12" />
            </div>
          </div>
          <p className="muted">
            Preencha um ou os dois: vale o que vier primeiro. O próximo vencimento conta a partir do km e da data do último gasto da série.
            {existing && ' Mudar o intervalo vale para a série toda.'}
          </p>
        </>
      )}
    </div>
  )
}
