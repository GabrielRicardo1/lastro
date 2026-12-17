// Se uma tela quebrar, o erro fica nela: a navegação lateral continua funcionando
// e dá para tentar de novo sem recarregar o site inteiro.
import { Component, type ErrorInfo, type ReactNode } from 'react'

// depois de um deploy novo, uma aba aberta ainda aponta para os pedaços antigos do
// bundle, que não existem mais; nesse caso recarregar resolve, e só uma vez por sessão
const CHAVE = 'lastro:recarregou'
export const erroDeVersao = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch/i.test(String((e as Error)?.message ?? e))

export function recarregarUmaVez() {
  try {
    if (sessionStorage.getItem(CHAVE)) return false
    sessionStorage.setItem(CHAVE, '1')
  } catch {
    return false
  }
  location.reload()
  return true
}

type Props = { children: ReactNode; chave: string }
type Estado = { erro: Error | null }

export class Protecao extends Component<Props, Estado> {
  state: Estado = { erro: null }

  static getDerivedStateFromError(erro: Error): Estado {
    return { erro }
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    if (erroDeVersao(erro) && recarregarUmaVez()) return
    console.error('Erro na tela', erro, info.componentStack)
  }

  componentDidUpdate(anterior: Props) {
    // trocou de tela: começa limpo
    if (anterior.chave !== this.props.chave && this.state.erro) this.setState({ erro: null })
  }

  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="estado erro" role="alert">
        <strong>Esta tela não carregou.</strong>
        <span>As outras seguem funcionando pelo menu ao lado.</span>
        <button className="botao" onClick={() => this.setState({ erro: null })}>
          Tentar de novo
        </button>
      </div>
    )
  }
}
