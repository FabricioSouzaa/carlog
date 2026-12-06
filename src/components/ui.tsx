import { useEffect, type ReactNode } from 'react'
import { EXPENSE_TYPE_LABEL, type ExpenseType } from '../types'

/**
 * Janela por cima da tela, em três partes: título, corpo que rola e `footer` fixo embaixo. O rodapé fica FORA da área que rola:
 * nada passa por baixo dele nem fica escondido atrás (antes era uma barra `sticky` dentro do corpo, que cobria o fim do conteúdo e dos erros).
 */
export function Modal({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85dvh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-xl sm:max-w-lg sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        <div className="overflow-x-hidden overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>
  )
}

const TYPE_STYLE: Record<ExpenseType, string> = {
  maintenance: 'bg-blue-100 text-blue-800 night:bg-blue-950 night:text-blue-300',
  upgrade: 'bg-orange-100 text-orange-800 night:bg-orange-950 night:text-orange-300',
  routine: 'bg-emerald-100 text-emerald-800 night:bg-emerald-950 night:text-emerald-300',
}

export function TypeBadge({ type }: { type: ExpenseType }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_STYLE[type]}`}>
      {EXPENSE_TYPE_LABEL[type]}
    </span>
  )
}

export function Fab({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed right-4 bottom-20 z-30 rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-700 md:bottom-6"
    >
      {children}
    </button>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="card py-10 text-center text-ink-soft">{children}</p>
}
