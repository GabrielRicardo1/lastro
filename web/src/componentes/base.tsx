import type { ReactNode } from 'react'

export function Cartao(props: {
  titulo?: ReactNode
  sub?: ReactNode
  acoes?: ReactNode
  nota?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <section className={`cartao ${props.className ?? ''}`}>
      {(props.titulo || props.acoes) && (
        <div className="cartao-cabecalho">
          <div>
            {props.titulo && <h3 className="cartao-titulo">{props.titulo}</h3>}
            {props.sub && <p className="cartao-sub">{props.sub}</p>}
          </div>
          {props.acoes && <div className="acoes">{props.acoes}</div>}
        </div>
      )}
      {props.children}
      {props.nota && <div className="cartao-nota">{props.nota}</div>}
    </section>
  )
}

export function Kpi(props: { rotulo: ReactNode; valor: ReactNode; detalhe?: ReactNode; classe?: string }) {
  return (
    <div className="cartao kpi">
      <div className="kpi-rotulo">{props.rotulo}</div>
      <div className={`kpi-valor num ${props.classe ?? ''}`}>{props.valor}</div>
      {props.detalhe && <div className="kpi-detalhe">{props.detalhe}</div>}
    </div>
  )
}

export const SeloSimulado = () => (
  <span className="selo selo-simulado" title="Dados gerados por simulação, não são de clientes reais">
    Simulado
  </span>
)

export const SeloFonte = ({ fonte }: { fonte: string }) => <span className="selo selo-real">{fonte}</span>

export function AvisoSimulado({ children }: { children?: ReactNode }) {
  return (
    <div className="aviso-simulado" role="note">
      <SeloSimulado />
      <span>
        {children ??
          'Operação de assessoria simulada: clientes, assessores, fluxos e receitas são fictícios, gerados com semente fixa. Os produtos rendem o retorno real de mercado de cada mês; só multimercado, fundo de ações e previdência usam séries sintéticas.'}
      </span>
    </div>
  )
}

export function Carregando({ texto = 'Carregando' }: { texto?: string }) {
  return (
    <div className="estado" role="status">
      <div className="carregando-barra" />
      <span>{texto}</span>
    </div>
  )
}

export function Erro({ mensagem }: { mensagem: string }) {
  return (
    <div className="estado erro" role="alert">
      Não foi possível carregar os dados ({mensagem}).
    </div>
  )
}

export function Vazio({ texto }: { texto: string }) {
  return <div className="estado">{texto}</div>
}

/** Renderiza conforme o estado de carregamento de um ou mais conjuntos. */
export function Estado<T>(props: {
  estado: { dados: T | null; erro: string | null; carregando: boolean }
  children: (dados: T) => ReactNode
}) {
  if (props.estado.erro) return <Erro mensagem={props.estado.erro} />
  if (props.estado.carregando || !props.estado.dados) return <Carregando />
  return <>{props.children(props.estado.dados)}</>
}

export function Segmentado<T extends string | number>(props: {
  opcoes: { valor: T; rotulo: string }[]
  valor: T
  onChange: (v: T) => void
  rotulo?: string
}) {
  return (
    <div className="segmentado" role="group" aria-label={props.rotulo}>
      {props.opcoes.map((o) => (
        <button
          key={String(o.valor)}
          type="button"
          className={o.valor === props.valor ? 'ativo' : ''}
          aria-pressed={o.valor === props.valor}
          onClick={() => props.onChange(o.valor)}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}

export function Abas<T extends string>(props: { abas: { valor: T; rotulo: string }[]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className="abas" role="tablist">
      {props.abas.map((a) => (
        <button
          key={a.valor}
          role="tab"
          aria-selected={a.valor === props.valor}
          className={a.valor === props.valor ? 'ativo' : ''}
          onClick={() => props.onChange(a.valor)}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  )
}

export function Var({ x, casas = 1, children }: { x: number | null | undefined; casas?: number; children?: ReactNode }) {
  const cls = x === null || x === undefined || !isFinite(x) || x === 0 ? 'fraco' : x > 0 ? 'alta' : 'baixa'
  return (
    <span className={`num ${cls}`}>
      {children ??
        (x === null || x === undefined || !isFinite(x)
          ? '-'
          : (x > 0 ? '+' : '') + (x * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%')}
    </span>
  )
}

export function Legenda(props: { itens: { nome: string; cor: string; linha?: boolean }[] }) {
  return (
    <div className="legenda">
      {props.itens.map((i) => (
        <span key={i.nome}>
          <i className={`marcador ${i.linha ? 'linha' : ''}`} style={{ background: i.cor }} />
          {i.nome}
        </span>
      ))}
    </div>
  )
}
