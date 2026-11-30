// Menu lateral (computador): fino por padrão, abre ao passar o mouse; a pessoa pode fixar aberto. A escolha fica neste aparelho.

const KEY = 'carlog:menu-pinned'

export function readMenuPinned(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function saveMenuPinned(pinned: boolean): void {
  try {
    localStorage.setItem(KEY, pinned ? '1' : '0')
  } catch {
    // sem armazenamento (janela privada etc.): vale só até recarregar
  }
}
