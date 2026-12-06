import { useEffect, useState } from 'react'
import { getImage } from '../storage/images'

/**
 * Baixa as fotos escolhidas do relatório ANTES de liberar a impressão: assim o PDF nunca sai com quadrado de "carregando".
 * Devolve só as que carregaram (`urls`, endereços locais); as que falharam são contadas em `failed` e ficam de fora.
 * `ids` precisa ser estável entre renderizações (use `useMemo`): a troca de lista dispara um novo carregamento.
 */
export function useReportPhotos(ids: string[], enabled: boolean) {
  const [done, setDone] = useState<{ ids: string[]; urls: Record<string, string>; failed: number } | null>(null)

  useEffect(() => {
    if (!enabled || ids.length === 0) return
    let cancelled = false
    const created: string[] = []
    void Promise.allSettled(ids.map((id) => getImage(id))).then((results) => {
      const urls: Record<string, string> = {}
      let failed = 0
      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value) {
          const url = URL.createObjectURL(r.value)
          created.push(url)
          urls[ids[i]] = url
        } else failed++
      })
      if (cancelled) return created.forEach((u) => URL.revokeObjectURL(u))
      setDone({ ids, urls, failed })
    })
    return () => {
      cancelled = true
      created.forEach((u) => URL.revokeObjectURL(u))
      // os endereços acima deixam de valer: sem zerar, voltar à escolha e entrar de novo mostraria fotos quebradas
      setDone(null)
    }
  }, [ids, enabled])

  const ready = ids.length === 0 || done?.ids === ids
  return { loading: enabled && !ready, urls: ready && done ? done.urls : {}, failed: ready && done ? done.failed : 0 }
}
