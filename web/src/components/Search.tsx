// Search for assets and screens (Ctrl+K or "/").
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import type { Dicionario } from '../i18n/pt-BR'
import { useTable } from '../lib/data'

type Item = { tipo: 'ativo' | 'tela'; chave: string; titulo: string; detalhe: string; rota: string }

const ROUTES = ['/', '/mercado', '/comparar', '/carteira', '/wealth', '/assessores', '/macro', '/laboratorio', '/metodo']
const screens = (t: Dicionario): Item[] =>
  ROUTES.map((r) => ({ tipo: 'tela' as const, chave: r, titulo: t.layout.titulos[r.slice(1)], detalhe: t.busca.tela, rota: r }))

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function Search({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const nav = useNavigate()
  const { t: tr } = useI18n()
  const painel = useTable('mercado/painel')
  const [term, setTerm] = useState('')
  const [i, setI] = useState(0)
  const entry = useRef<HTMLInputElement>(null)

  const itens = useMemo<Item[]>(() => {
    const assets: Item[] = (painel.dados ?? []).map((a) => ({
      tipo: 'ativo', chave: a.ticker, titulo: a.ticker, detalhe: `${a.nome ?? ''} · ${cat(a.setor) ?? a.classe}`, rota: `/ativo/${a.ticker}`,
    }))
    const t = stripAccents(term.trim())
    const SCREENS = screens(tr)
    const all = [...assets, ...SCREENS]
    if (!t) return [...SCREENS, ...assets.slice(0, 8)]
    return all
      .map((x) => {
        const tk = stripAccents(x.titulo), dt = stripAccents(x.detalhe)
        const note = tk.startsWith(t) ? 0 : tk.includes(t) ? 1 : dt.includes(t) ? 2 : 9
        return [note, x] as const
      })
      .filter(([n]) => n < 9)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 12)
      .map(([, x]) => x)
  }, [painel.dados, term, tr])

  useEffect(() => {
    if (aberta) {
      setTerm('')
      setI(0)
      setTimeout(() => entry.current?.focus(), 0)
    }
  }, [aberta])

  if (!aberta) return null
  const goTo = (x: Item) => {
    nav(x.rota)
    fechar()
  }
  return (
    <div className="busca-fundo" onMouseDown={fechar}>
      <div className="busca-caixa" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={tr.busca.dialogo}>
        <input
          ref={entry}
          value={term}
          placeholder={tr.busca.placeholder}
          onChange={(e) => {
            setTerm(e.target.value)
            setI(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setI((v) => Math.min(itens.length - 1, v + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setI((v) => Math.max(0, v - 1))
            } else if (e.key === 'Enter' && itens[i]) goTo(itens[i])
            else if (e.key === 'Escape') fechar()
          }}
        />
        <div className="busca-lista">
          {itens.map((x, k) => (
            <div key={x.tipo + x.chave} className={`busca-item ${k === i ? 'ativo' : ''}`} onMouseEnter={() => setI(k)} onClick={() => goTo(x)}>
              <span className="ticker">{x.tipo === 'ativo' ? x.titulo : ''}</span>
              <span className="nome">{x.tipo === 'ativo' ? x.detalhe : x.titulo}</span>
              <span className="tipo">{x.tipo === 'ativo' ? tr.busca.ativo : tr.busca.tela}</span>
            </div>
          ))}
          {!itens.length && <div className="estado" style={{ minHeight: 60 }}>{tr.busca.nada}</div>}
        </div>
      </div>
    </div>
  )
}
