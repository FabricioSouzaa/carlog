import { useCallback, useState } from 'react'

/**
 * Erro de formulário com uma "chave" que muda a cada erro novo (mesmo com o texto igual): usada como `key` do `Notice`,
 * ela faz o aviso aparecer de novo, rolar até ele e tremer a cada tentativa, em vez de ficar parado quando o erro se repete.
 */
export function useFormError(initial = ''): [string, (message: string) => void, number] {
  const [error, setText] = useState(initial)
  const [count, setCount] = useState(0)
  const setError = useCallback((message: string) => {
    setText(message)
    if (message) setCount((c) => c + 1)
  }, [])
  return [error, setError, count]
}
