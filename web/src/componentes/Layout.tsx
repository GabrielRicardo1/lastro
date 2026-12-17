import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useJson, type Indice } from '../lib/dados'
import { data as fmtData } from '../lib/formato'
import { SeloSimulado } from './base'
import { Busca } from './Busca'
import { Icone } from './Icones'

const GRUPOS: { titulo: string; simulado?: boolean; links: { rota: string; nome: string; icone: keyof typeof Icone }[] }[] = [
  {
    titulo: 'Mercado',
    links: [
      { rota: '/', nome: 'Visão geral', icone: 'visao' },
      { rota: '/mercado', nome: 'Equity desk', icone: 'desk' },
      { rota: '/comparar', nome: 'Comparador', icone: 'comparar' },
      { rota: '/carteira', nome: 'Minha carteira', icone: 'carteira' },
    ],
  },
  {
    titulo: 'Assessoria',
    simulado: true,
    links: [
      { rota: '/wealth', nome: 'Wealth management', icone: 'wealth' },
      { rota: '/assessores', nome: 'Advisor BI', icone: 'assessores' },
    ],
  },
  {
    titulo: 'Inteligência',
    links: [
      { rota: '/macro', nome: 'Macro e juros', icone: 'macro' },
      { rota: '/laboratorio', nome: 'Laboratório quant', icone: 'laboratorio' },
      { rota: '/metodo', nome: 'Método e fontes', icone: 'metodo' },
    ],
  },
]

const TITULOS: Record<string, string> = {
  '': 'Visão geral', mercado: 'Equity desk', ativo: 'Ativo', comparar: 'Comparador de ativos', carteira: 'Minha carteira',
  wealth: 'Wealth management', assessores: 'Advisor BI', macro: 'Macro e juros', laboratorio: 'Laboratório quant', metodo: 'Método e fontes',
}

export function Layout({ children }: { children: ReactNode }) {
  const [busca, setBusca] = useState(false)
  // no celular o menu lateral vira gaveta
  const [menu, setMenu] = useState(false)
  const botaoMenu = useRef<HTMLButtonElement>(null)
  const lateral = useRef<HTMLElement>(null)
  const indice = useJson<Indice>('indice')
  const loc = useLocation()
  const secao = loc.pathname.split('/')[1] ?? ''

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const digitando = ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !digitando)) {
        e.preventDefault()
        setBusca(true)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${TITULOS[secao] ?? 'Lastro'} · Lastro`
  }, [loc.pathname, secao])

  // voltar ou avançar no navegador também fecha a gaveta (os links fecham no clique;
  // amarrar isso à troca de rota fecharia a gaveta reaberta enquanto a tela carrega)
  useEffect(() => {
    const fechar = () => setMenu(false)
    window.addEventListener('popstate', fechar)
    return () => window.removeEventListener('popstate', fechar)
  }, [])

  useEffect(() => {
    if (!menu) return
    lateral.current?.querySelector<HTMLElement>('.nav-link.ativo, .nav-link')?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenu(false)
      botaoMenu.current?.focus()
    }
    window.addEventListener('keydown', tecla)
    document.body.classList.add('sem-rolagem')
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.classList.remove('sem-rolagem')
    }
  }, [menu])

  return (
    <div className="app">
      <aside
        className={`lateral ${menu ? 'aberta' : ''}`}
        id="lateral"
        ref={lateral}
        // qualquer link fecha a gaveta, inclusive o da tela em que já se está
        onClick={(e) => (e.target as HTMLElement).closest('a') && setMenu(false)}
      >
        <NavLink to="/" className="logo" aria-label="Lastro, início">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="7" fill="#171f30" />
            <path d="M8 23h16" stroke="#c9a45c" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M10 19V9m6 10V12m6 7v-4" stroke="#e7eaf0" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <div className="logo-nome">Lastro</div>
            <div className="logo-sub">Investment intelligence</div>
          </div>
        </NavLink>
        <nav aria-label="Principal">
          {GRUPOS.map((g) => (
            <div className="nav-grupo" key={g.titulo}>
              <div className="nav-titulo">
                {g.titulo} {g.simulado && <SeloSimulado />}
              </div>
              {g.links.map((l) => {
                const I = Icone[l.icone]
                return (
                  <NavLink key={l.rota} to={l.rota} end={l.rota === '/'} className={({ isActive }) => `nav-link ${isActive || (l.rota === '/mercado' && secao === 'ativo') ? 'ativo' : ''}`}>
                    <I />
                    {l.nome}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="lateral-rodape">
          Dados públicos de B3, CVM, BCB e Tesouro Nacional. A operação de assessoria é simulada. Nada aqui é recomendação de
          investimento.
        </div>
      </aside>
      <div className={`veu ${menu ? 'aberta' : ''}`} onClick={() => setMenu(false)} aria-hidden />
      <div className="principal">
        <header className="topo">
          <button
            ref={botaoMenu}
            className="topo-menu"
            onClick={() => setMenu((m) => !m)}
            aria-expanded={menu}
            aria-controls="lateral"
            aria-label={menu ? 'Fechar menu' : 'Abrir menu'}
          >
            <Icone.menu />
          </button>
          <div>
            <div className="topo-titulo">{TITULOS[secao] ?? 'Lastro'}</div>
          </div>
          <div className="topo-espaco" />
          <button className="busca-botao" onClick={() => setBusca(true)} aria-label="Buscar (Ctrl+K)">
            <Icone.busca />
            <span className="rotulo">Buscar ativo ou tela</span>
            <span className="tecla">Ctrl K</span>
          </button>
          {indice.dados && (
            <span className="chip num" title={`Gerado em ${indice.dados.gerado_em.replace('T', ' ')}`}>
              Base {fmtData(indice.dados.data_base)}
            </span>
          )}
        </header>
        <main className="conteudo">{children}</main>
      </div>
      <Busca aberta={busca} fechar={() => setBusca(false)} />
    </div>
  )
}

export function Cabecalho(props: { titulo: ReactNode; descricao?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="pagina-cabecalho">
      <div>
        <h1>{props.titulo}</h1>
        {props.descricao && <p>{props.descricao}</p>}
      </div>
      {props.acoes && <div className="acoes">{props.acoes}</div>}
    </div>
  )
}
