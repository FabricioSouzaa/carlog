import { APP_NAME } from '../config'
import type { Car } from '../types'
import { Logo } from './Logo'
import { NavIcon } from './NavIcons'

export interface NavTab {
  id: string
  label: string
}

interface Props {
  tabs: readonly NavTab[]
  tab: string
  onTab: (id: string) => void
  pinned: boolean
  onTogglePin: () => void
  cars: Car[]
  activeCarId: string | undefined
  onCar: (id: string) => void
  dark: boolean
  onToggleTheme: () => void
}

const item = 'flex h-11 w-full items-center gap-4 rounded-2xl px-[15px] text-sm whitespace-nowrap'

/**
 * Menu lateral do computador. Fino (só ícones) por padrão; ao passar o mouse ou navegar nele com o teclado ele abre POR CIMA do
 * conteúdo, sem empurrar a tela; o alfinete deixa ele aberto e o conteúdo se ajusta. No celular não existe: ali vale a barra de baixo.
 */
export function SideNav({ tabs, tab, onTab, pinned, onTogglePin, cars, activeCarId, onCar, dark, onToggleTheme }: Props) {
  const label = pinned ? 'opacity-100' : 'opacity-0 transition-opacity group-hover/side:opacity-100 group-has-[:focus-visible]/side:opacity-100 motion-reduce:transition-none'
  const width = pinned ? 'w-62' : 'w-19 hover:w-62 hover:shadow-2xl has-[:focus-visible]:w-62 has-[:focus-visible]:shadow-2xl'
  const active = cars.find((c) => c.id === activeCarId)

  return (
    <nav
      aria-label="Navegação principal"
      className={`group/side fixed inset-y-0 left-0 z-40 hidden flex-col gap-1.5 overflow-hidden border-r border-line bg-bar px-3 py-3.5 transition-[width,box-shadow] duration-200 motion-reduce:transition-none md:flex ${width}`}
    >
      <button
        type="button"
        onClick={() => onTab('visao')}
        aria-label={`${APP_NAME}: ir para a Visão geral`}
        className="mb-2 flex items-center gap-3 rounded-2xl px-[9px] py-1 font-display text-lg whitespace-nowrap text-ink"
      >
        <Logo size={34} />
        <span className={label}>{APP_NAME}</span>
      </button>

      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onTab(t.id)}
          aria-current={tab === t.id ? 'page' : undefined}
          className={`${item} ${tab === t.id ? 'bg-wash font-semibold text-wash-ink' : 'font-medium text-ink-soft hover:bg-track hover:text-ink'}`}
        >
          <NavIcon name={t.id} />
          <span className={label}>{t.label}</span>
        </button>
      ))}

      <div className="flex-1" />

      {active && (
        <div className="relative mb-1 flex h-12 items-center overflow-hidden rounded-2xl border border-line bg-surface whitespace-nowrap">
          <span aria-hidden="true" className="ml-[9px] grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-wash text-xs font-bold text-wash-ink">
            {active.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          {cars.length < 2 ? (
            <span className={`ml-3 truncate text-[13px] font-semibold text-ink ${label}`}>{active.name}</span>
          ) : (
            <>
              <label htmlFor="side-car" className="sr-only">Carro</label>
              {/* o seletor cobre a caixa inteira: no menu fino, tocar no círculo abre a lista; aberto, mostra o nome */}
              <select
                id="side-car"
                value={active.id}
                onChange={(e) => onCar(e.target.value)}
                className={`absolute inset-0 w-full cursor-pointer appearance-none truncate bg-transparent pr-8 pl-[52px] text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${pinned ? 'text-ink' : 'text-transparent group-hover/side:text-ink group-has-[:focus-visible]/side:text-ink'}`}
              >
                {cars.map((c) => (
                  <option key={c.id} value={c.id} className="text-ink">
                    {c.name}
                  </option>
                ))}
              </select>
              <span aria-hidden="true" className={`pointer-events-none absolute right-3 text-[10px] text-ink-soft ${label}`}>▾</span>
            </>
          )}
        </div>
      )}

      <button type="button" onClick={onToggleTheme} className={`${item} h-10 font-medium text-ink-soft hover:bg-track hover:text-ink`}>
        <NavIcon name={dark ? 'sun' : 'moon'} className="h-5 w-5" />
        <span className={label}>{dark ? 'Tema claro' : 'Tema escuro'}</span>
      </button>
      <button
        type="button"
        onClick={onTogglePin}
        aria-pressed={pinned}
        className={`${item} h-10 font-medium hover:bg-track hover:text-ink ${pinned ? 'text-link' : 'text-ink-soft'}`}
      >
        <NavIcon name="pin" className={`h-5 w-5 transition-transform motion-reduce:transition-none ${pinned ? '-rotate-[35deg]' : ''}`} />
        <span className={label}>{pinned ? 'Desafixar menu' : 'Fixar menu'}</span>
      </button>
    </nav>
  )
}
