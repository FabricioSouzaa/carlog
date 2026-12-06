import { useEffect, useRef, type ReactNode } from 'react'

const NOTICE_COLORS = {
  // `app`: telas logadas (tema pela classe `dark`/`night:`); `system`: landing e login (seguem só o sistema, `dark:`)
  app: {
    error: 'border-red-300 bg-red-50 text-red-800 night:border-red-900 night:bg-red-950 night:text-red-200',
    ok: 'border-green-300 bg-green-50 text-green-800 night:border-green-900 night:bg-green-950 night:text-green-200',
  },
  system: {
    error: 'border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
    ok: 'border-green-300 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200',
  },
}

/**
 * Aviso em destaque: erro (vermelho, `alert`, treme ao aparecer) ou sucesso (verde, `status`). Ao aparecer, rola até ficar à vista
 * (suave, salvo movimento reduzido). Para repetir o efeito num aviso de mesmo texto, troque a `key`. `action` mostra um botão ("Fechar", "Recarregar").
 */
export function Notice({
  tone,
  scheme = 'app',
  action,
  scroll = true,
  children,
}: {
  tone: 'ok' | 'error'
  scheme?: 'app' | 'system'
  action?: { label: string; onClick: () => void }
  /** Rola até o aviso ao aparecer (padrão). Desligue para avisos de uma parte da tela que falhou, para não puxar a página. */
  scroll?: boolean
  children: ReactNode
}) {
  const error = tone === 'error'
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!scroll) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ref.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  // roda só ao aparecer: um aviso novo remonta (troca de `key`)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div
      ref={ref}
      role={error ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm font-medium ${error ? 'notice-shake' : ''} ${NOTICE_COLORS[scheme][tone]}`}
    >
      <span aria-hidden="true" className="mt-px">{error ? '⚠️' : '✅'}</span>
      <p className="min-w-0 flex-1">{children}</p>
      {action && (
        <button type="button" className="shrink-0 font-medium underline" onClick={action.onClick}>{action.label}</button>
      )}
    </div>
  )
}
