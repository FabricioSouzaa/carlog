import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Notice } from './Notice'

interface Props {
  children: ReactNode
  /** texto mostrado no lugar do conteúdo que falhou */
  message: string
  /** `system` na landing e no login (seguem só o tema do sistema); `app` (padrão) nas telas logadas */
  scheme?: 'app' | 'system'
}

/**
 * Pega falhas de renderização, principalmente o download de um pedaço do app (lazy) que falha
 * por falta de rede ou depois de um deploy novo, e oferece recarregar em vez de deixar a tela em branco.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Notice tone="error" scheme={this.props.scheme} scroll={false} action={{ label: 'Recarregar', onClick: () => window.location.reload() }}>
        {this.props.message}
      </Notice>
    )
  }
}
