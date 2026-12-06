import { useCallback, useEffect, useState } from 'react'
import { getImage } from '../storage/images'

/**
 * Baixa as fotos escolhidas do relatório ANTES de liberar a impressão: assim o PDF nunca sai com quadrado de "carregando".
 * Devolve só as que carregaram (`urls`, endereços locais); as que falharam vêm em `failedIds` (quem usa decide o que fazer).
 * `ids` precisa ser estável entre renderizações (use `useMemo`): a troca de lista dispara um novo carregamento.
 * `retry` tenta de novo: `getImage` guarda no cache as que deram certo, então só as que falharam vão à rede outra vez.
 */
export function useReportPhotos(ids: string[], enabled: boolean) {
  const [done, setDone] = useState<{ ids: string[]; urls: Record<string, string>; failedIds: string[] } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled || ids.length === 0) return
    let cancelled = false
    const created: string[] = []
    void Promise.allSettled(ids.map((id) => getImage(id))).then((results) => {
      const urls: Record<string, string> = {}
      const failedIds: string[] = []
      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value) {
          const url = URL.createObjectURL(r.value)
          created.push(url)
          urls[ids[i]] = url
        } else failedIds.push(ids[i])
      })
      if (cancelled) return created.forEach((u) => URL.revokeObjectURL(u))
      setDone({ ids, urls, failedIds })
    })
    return () => {
      cancelled = true
      created.forEach((u) => URL.revokeObjectURL(u))
      // os endereços acima deixam de valer: sem zerar, voltar à escolha e entrar de novo mostraria fotos quebradas
      setDone(null)
    }
  }, [ids, enabled, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const ready = ids.length === 0 || done?.ids === ids
  return { loading: enabled && !ready, urls: ready && done ? done.urls : {}, failedIds: ready && done ? done.failedIds : [], retry }
}
