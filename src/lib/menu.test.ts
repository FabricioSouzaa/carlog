import { afterEach, describe, expect, it } from 'vitest'
import { readMenuPinned, saveMenuPinned } from './menu'

describe('menu fixado', () => {
  const store = new Map<string, string>()
  const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
  afterEach(() => {
    store.clear()
    // @ts-expect-error volta ao ambiente de teste
    delete globalThis.localStorage
  })
  it('sem nada guardado o menu não está fixado', () => {
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })
    expect(readMenuPinned()).toBe(false)
  })
  it('guarda e lê a escolha', () => {
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })
    saveMenuPinned(true)
    expect(readMenuPinned()).toBe(true)
    saveMenuPinned(false)
    expect(readMenuPinned()).toBe(false)
  })
  it('armazenamento que falha não derruba', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') } },
      configurable: true,
    })
    expect(readMenuPinned()).toBe(false)
    expect(() => saveMenuPinned(true)).not.toThrow()
  })
})
