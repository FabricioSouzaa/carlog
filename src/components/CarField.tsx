import type { Car } from '../types'

/** Escolha do carro de um lançamento já existente (só aparece com 2+ carros): mudar o carro move o lançamento. */
export function CarField({ id, cars, value, original, onChange }: { id: string; cars: Car[]; value: string; original?: string; onChange: (id: string) => void }) {
  if (cars.length < 2) return null
  const moving = original !== undefined && value !== original
  return (
    <div>
      <label className="label" htmlFor={id}>Carro</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {cars.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      {moving && <p className="muted mt-1">Ao salvar, este lançamento sai do carro atual e vai para o escolhido.</p>}
    </div>
  )
}
