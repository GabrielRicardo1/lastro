import { createContext, useContext, useId, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../i18n/context'
import { locale } from '../i18n/state'

export function Card(props: {
  titulo?: ReactNode
  sub?: ReactNode
  acoes?: ReactNode
  nota?: ReactNode
  className?: string
  children?: ReactNode
}) {
  const id = useId()
  const headingId = props.titulo ? id : undefined
  return (
    <section className={`cartao ${props.className ?? ''}`}>
      {(props.titulo || props.acoes) && (
        <div className="cartao-cabecalho">
          <div>
            {props.titulo && <h2 className="cartao-titulo" id={headingId}>{props.titulo}</h2>}
            {props.sub && <p className="cartao-sub">{props.sub}</p>}
          </div>
          {props.acoes && <div className="acoes">{props.acoes}</div>}
        </div>
      )}
      <CardHeading.Provider value={headingId}>{props.children}</CardHeading.Provider>
      {props.nota && <div className="cartao-nota">{props.nota}</div>}
    </section>
  )
}

/** Id of the enclosing card title, so scrollable content can be named after it. */
const CardHeading = createContext<string | undefined>(undefined)

/**
 * Container with its own scroll (wide tables on narrow screens). It is focusable so the
 * keyboard can scroll it, and it is named after `rotulo` or, failing that, the card title.
 */
export function ScrollRegion(props: { rotulo?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const { t } = useI18n()
  const headingId = useContext(CardHeading)
  const label = props.rotulo ?? (headingId ? undefined : t.tabela.regiao)
  return (
    <div
      className={props.className}
      style={props.style}
      tabIndex={0}
      role="region"
      aria-label={label}
      aria-labelledby={label ? undefined : headingId}
    >
      {props.children}
    </div>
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

export function SimulatedBadge() {
  const { t } = useI18n()
  return (
    <span className="selo selo-simulado" title={t.comum.simuladoDica}>
      {t.comum.simulado}
    </span>
  )
}

export const SourceBadge = ({ fonte }: { fonte: string }) => <span className="selo selo-real">{fonte}</span>

export function SimulatedNotice({ children }: { children?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="aviso-simulado" role="note">
      <SimulatedBadge />
      <span>
        {children ?? t.comum.avisoSimulado}
      </span>
    </div>
  )
}

export function Loading({ texto }: { texto?: string }) {
  const { t } = useI18n()
  return (
    <div className="estado" role="status">
      <div className="carregando-barra" />
      <span>{texto ?? t.comum.carregando}</span>
    </div>
  )
}

export function ErrorNotice({ mensagem, tentarDeNovo }: { mensagem: string; tentarDeNovo?: () => void }) {
  const { t } = useI18n()
  return (
    <div className="estado erro" role="alert">
      {t.comum.erroCarregar(mensagem)}
      {tentarDeNovo && (
        <button type="button" className="botao" onClick={tentarDeNovo}>
          {t.protecao.tentar}
        </button>
      )}
    </div>
  )
}

export function Empty({ texto }: { texto: string }) {
  return <div className="estado">{texto}</div>
}

/** Renders according to the loading state of one or more datasets. */
export function State<T>(props: {
  estado: { dados: T | null; erro: string | null; carregando: boolean; tentarDeNovo?: () => void }
  children: (data: T) => ReactNode
}) {
  if (props.estado.erro) return <ErrorNotice mensagem={props.estado.erro} tentarDeNovo={props.estado.tentarDeNovo} />
  if (props.estado.carregando || !props.estado.dados) return <Loading />
  return <>{props.children(props.estado.dados)}</>
}

export function Segmented<T extends string | number>(props: {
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

export function Tabs<T extends string>(props: { abas: { valor: T; rotulo: string }[]; valor: T; onChange: (v: T) => void }) {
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
          : (x > 0 ? '+' : '') + (x * 100).toLocaleString(locale(), { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%')}
    </span>
  )
}

export function Legend(props: { itens: { nome: string; cor: string; linha?: boolean }[] }) {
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
