import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useJson, type Index } from '../lib/data'
import { useI18n } from '../i18n/context'
import type { Dicionario } from '../i18n/pt-BR'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { date as fmtDate } from '../lib/format'
import { SimulatedBadge } from './base'
import { Search } from './Search'
import { Icon } from './Icons'

type Screen = keyof Dicionario['layout']['telas']
const PORTFOLIO_URL = 'https://gabrielricardo1.github.io/projetos/lastro/'
const CODE_URL = 'https://github.com/GabrielRicardo1/lastro' // i18n-ignore: an address, not UI text

const GROUPS: { grupo: keyof Dicionario['layout']['grupos']; simulado?: boolean; links: { rota: string; tela: Screen; icone: keyof typeof Icon }[] }[] = [
  {
    grupo: 'mercado',
    links: [
      { rota: '/', tela: 'visao', icone: 'visao' },
      { rota: '/mercado', tela: 'desk', icone: 'desk' },
      { rota: '/comparar', tela: 'comparar', icone: 'comparar' },
      { rota: '/carteira', tela: 'carteira', icone: 'carteira' },
    ],
  },
  {
    grupo: 'assessoria',
    simulado: true,
    links: [
      { rota: '/wealth', tela: 'wealth', icone: 'wealth' },
      { rota: '/assessores', tela: 'assessores', icone: 'assessores' },
    ],
  },
  {
    grupo: 'inteligencia',
    links: [
      { rota: '/macro', tela: 'macro', icone: 'macro' },
      { rota: '/laboratorio', tela: 'laboratorio', icone: 'laboratorio' },
      { rota: '/metodo', tela: 'metodo', icone: 'metodo' },
    ],
  },
]

export function Layout({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState(false)
  // on mobile the side menu becomes a drawer
  const [menu, setMenu] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  const index = useJson<Index>('indice')
  const loc = useLocation()
  const section = loc.pathname.split('/')[1] ?? ''
  const { t } = useI18n()
  const titulo = t.layout.titulos[section] ?? 'Lastro'

  useEffect(() => {
    const pressedKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', pressedKey)
    return () => window.removeEventListener('keydown', pressedKey)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])

  useEffect(() => {
    document.title = `${titulo} · Lastro`
  }, [titulo])

  // going back or forward in the browser also closes the drawer (links close it on click;
  // tying this to the route change would close a drawer reopened while the screen loads)
  useEffect(() => {
    const fechar = () => setMenu(false)
    window.addEventListener('popstate', fechar)
    return () => window.removeEventListener('popstate', fechar)
  }, [])

  useEffect(() => {
    if (!menu) return
    sidebar.current?.querySelector<HTMLElement>('.nav-link.ativo, .nav-link')?.focus()
    const pressedKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenu(false)
      menuButton.current?.focus()
    }
    window.addEventListener('keydown', pressedKey)
    document.body.classList.add('sem-rolagem')
    return () => {
      window.removeEventListener('keydown', pressedKey)
      document.body.classList.remove('sem-rolagem')
    }
  }, [menu])

  return (
    <div className="app">
      <aside
        className={`lateral ${menu ? 'aberta' : ''}`}
        id="lateral"
        ref={sidebar}
        // any link closes the drawer, including the one for the current screen
        onClick={(e) => (e.target as HTMLElement).closest('a') && setMenu(false)}
      >
        <NavLink to="/" className="logo" aria-label={t.layout.logoAria}>
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="7" fill="#171f30" />
            <path d="M8 23h16" stroke="#c9a45c" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M10 19V9m6 10V12m6 7v-4" stroke="#e7eaf0" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <div className="logo-nome">Lastro</div>
            <div className="logo-sub">{t.layout.logoSub}</div>
          </div>
        </NavLink>
        <nav aria-label={t.layout.navAria}>
          {GROUPS.map((g) => (
            <div className="nav-grupo" key={g.grupo}>
              <div className="nav-titulo">
                {t.layout.grupos[g.grupo]} {g.simulado && <SimulatedBadge />}
              </div>
              {g.links.map((l) => {
                const I = Icon[l.icone]
                return (
                  <NavLink key={l.rota} to={l.rota} end={l.rota === '/'} className={({ isActive }) => `nav-link ${isActive || (l.rota === '/mercado' && section === 'ativo') ? 'ativo' : ''}`}>
                    <I />
                    {t.layout.telas[l.tela]}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="lateral-rodape">
          <div className="lateral-autor">
            <div className="autor-nome">{t.layout.autor}</div>
            <div className="autor-links">
              <a href={PORTFOLIO_URL} title={t.layout.portfolioTitulo}>{t.layout.portfolio}</a>
              <span aria-hidden="true">·</span>
              <a href={CODE_URL} title={t.layout.codigoTitulo}>{t.layout.codigo}</a>
            </div>
          </div>
          {t.layout.rodape}
        </div>
      </aside>
      <div className={`veu ${menu ? 'aberta' : ''}`} onClick={() => setMenu(false)} aria-hidden />
      <div className="principal">
        <header className="topo">
          <button
            ref={menuButton}
            className="topo-menu"
            onClick={() => setMenu((m) => !m)}
            aria-expanded={menu}
            aria-controls="lateral"
            aria-label={menu ? t.layout.fecharMenu : t.layout.abrirMenu}
          >
            <Icon.menu />
          </button>
          <div>
            <div className="topo-titulo">{titulo}</div>
          </div>
          <div className="topo-espaco" />
          <button className="busca-botao" onClick={() => setSearch(true)} aria-label={t.layout.buscarAria}>
            <Icon.busca />
            <span className="rotulo">{t.layout.buscarRotulo}</span>
            <span className="tecla">Ctrl K</span>
          </button>
          {index.dados && (
            <span className="chip num" title={t.layout.geradoEm(index.dados.gerado_em.replace('T', ' '))}>
              {t.layout.base(fmtDate(index.dados.data_base))}
            </span>
          )}
          <LanguageSwitcher />
          <a className="mono-gr" href={PORTFOLIO_URL} title={t.layout.portfolioTitulo}>
            <span aria-hidden="true">G<i>R</i></span>
            <span className="sr">{t.layout.portfolioTitulo}</span>
          </a>
        </header>
        <main className="conteudo">{children}</main>
      </div>
      <Search aberta={search} fechar={() => setSearch(false)} />
    </div>
  )
}

export function Header(props: { titulo: ReactNode; descricao?: ReactNode; acoes?: ReactNode }) {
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
