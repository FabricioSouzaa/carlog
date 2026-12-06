import { describe, expect, it } from 'vitest'
import { AppError, saveErrorMessage } from './appError'

describe('saveErrorMessage', () => {
  it('erro do app mostra a própria mensagem', () => {
    expect(saveErrorMessage(new AppError('Esse gasto não existe mais. Recarregue a página.'))).toBe('Esse gasto não existe mais. Recarregue a página.')
  })
  it('qualquer outra falha cai no aviso de conexão', () => {
    expect(saveErrorMessage(new Error('Failed to fetch'))).toMatch(/Verifique a conexão/)
    expect(saveErrorMessage('x')).toMatch(/o que você digitou foi mantido/)
  })
})
