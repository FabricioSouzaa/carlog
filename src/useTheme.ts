import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { readThemeChoice, resolveTheme, startTheme, type Theme, type ThemeChoice } from './lib/theme'

/** Liga o tema do app (classe no <html>) enquanto o componente existe e devolve a escolha atual e como trocá-la. */
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice)
  // o tema de fato (claro ou escuro), para quem precisa saber o que está na tela (ex.: o botão rápido do menu)
  const [resolved, setResolved] = useState<Theme>(() =>
    resolveTheme(readThemeChoice(), typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches),
  )
  const controller = useRef<ReturnType<typeof startTheme> | null>(null)

  // antes da primeira pintura: sem isso o app piscaria na paleta "clássica" antes de trocar para Areia ou Marinho
  useLayoutEffect(() => {
    const c = startTheme(readThemeChoice(), setResolved)
    controller.current = c
    document.body.classList.add('app-shell')
    return () => {
      c.stop()
      controller.current = null
      document.body.classList.remove('app-shell')
    }
  }, [])

  const change = useCallback((next: ThemeChoice) => {
    setChoice(next)
    controller.current?.set(next)
  }, [])

  /** Alterna entre claro e escuro a partir do que está na tela (sai do "Sistema" e passa a valer a escolha explícita). */
  const toggle = useCallback(() => change(resolved === 'dark' ? 'light' : 'dark'), [change, resolved])

  return { choice, resolved, change, toggle }
}

export type ThemeApi = ReturnType<typeof useTheme>
