// If a screen breaks, the error stays in it: the side navigation keeps working
// and it can be retried without reloading the whole site.
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { dictionary, type Language } from '../i18n/state'

// after a new deploy, an open tab still points to the old bundle chunks,
// which no longer exist; reloading fixes it in that case, and only once per session
const KEY = 'lastro:recarregou'
export const isVersionError = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch/i.test(String((e as Error)?.message ?? e))

export function reloadOnce() {
  try {
    if (sessionStorage.getItem(KEY)) return false
    sessionStorage.setItem(KEY, '1')
  } catch {
    return false
  }
  location.reload()
  return true
}

type Props = { children: ReactNode; chave: string; idioma: Language }
type State = { erro: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null }

  static getDerivedStateFromError(erro: Error): State {
    return { erro }
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    if (isVersionError(erro) && reloadOnce()) return
    console.error('Erro na tela', erro, info.componentStack)
  }

  componentDidUpdate(previous: Props) {
    // screen changed: start clean
    if (previous.chave !== this.props.chave && this.state.erro) this.setState({ erro: null })
  }

  render() {
    if (!this.state.erro) return this.props.children
    const t = dictionary(this.props.idioma).protecao
    return (
      <div className="estado erro" role="alert">
        <strong>{t.titulo}</strong>
        <span>{t.texto}</span>
        <button className="botao" onClick={() => this.setState({ erro: null })}>
          {t.tentar}
        </button>
      </div>
    )
  }
}
