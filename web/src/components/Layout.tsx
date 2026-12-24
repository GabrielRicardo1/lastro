import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useJson, type Indice } from '../lib/dados'
import { useI18n } from '../i18n/contexto'
import type { Dicionario } from '../i18n/pt-BR'
import { SeletorIdioma } from '../i18n/SeletorIdioma'
import { data as fmtData } from '../lib/formato'
import { SeloSimulado } from './base'
import { Busca } from './Busca'
import { Icone } from './Icones'

type Tela = keyof Dicionario['layout']['telas']
const GRUPOS: { grupo: keyof Dicionario['layout']['grupos']; simulado?: boolean; links: { rota: string; tela: Tela; icone: keyof typeof Icone }[] }[] = [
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
  const [busca, setBusca] = useState(false)
  // no celular o menu lateral vira gaveta
  const [menu, setMenu] = useState(false)
  const botaoMenu = useRef<HTMLButtonElement>(null)
  const lateral = useRef<HTMLElement>(null)
  const indice = useJson<Indice>('indice')
  const loc = useLocation()
  const secao = loc.pathname.split('/')[1] ?? ''
  const { t } = useI18n()
  const titulo = t.layout.titulos[secao] ?? 'Lastro'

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
  }, [loc.pathname])

  useEffect(() => {
    document.title = `${titulo} · Lastro`
  }, [titulo])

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
          {GRUPOS.map((g) => (
            <div className="nav-grupo" key={g.grupo}>
              <div className="nav-titulo">
                {t.layout.grupos[g.grupo]} {g.simulado && <SeloSimulado />}
              </div>
              {g.links.map((l) => {
                const I = Icone[l.icone]
                return (
                  <NavLink key={l.rota} to={l.rota} end={l.rota === '/'} className={({ isActive }) => `nav-link ${isActive || (l.rota === '/mercado' && secao === 'ativo') ? 'ativo' : ''}`}>
                    <I />
                    {t.layout.telas[l.tela]}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="lateral-rodape">
          {t.layout.rodape}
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
            aria-label={menu ? t.layout.fecharMenu : t.layout.abrirMenu}
          >
            <Icone.menu />
          </button>
          <div>
            <div className="topo-titulo">{titulo}</div>
          </div>
          <div className="topo-espaco" />
          <button className="busca-botao" onClick={() => setBusca(true)} aria-label={t.layout.buscarAria}>
            <Icone.busca />
            <span className="rotulo">{t.layout.buscarRotulo}</span>
            <span className="tecla">Ctrl K</span>
          </button>
          {indice.dados && (
            <span className="chip num" title={t.layout.geradoEm(indice.dados.gerado_em.replace('T', ' '))}>
              {t.layout.base(fmtData(indice.dados.data_base))}
            </span>
          )}
          <SeletorIdioma />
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
