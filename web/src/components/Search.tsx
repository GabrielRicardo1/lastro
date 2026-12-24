// Busca de ativos e telas (Ctrl+K ou "/").
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import type { Dicionario } from '../i18n/pt-BR'
import { useTabela } from '../lib/dados'

type Item = { tipo: 'ativo' | 'tela'; chave: string; titulo: string; detalhe: string; rota: string }

const ROTAS = ['/', '/mercado', '/comparar', '/carteira', '/wealth', '/assessores', '/macro', '/laboratorio', '/metodo']
const telas = (t: Dicionario): Item[] =>
  ROTAS.map((r) => ({ tipo: 'tela' as const, chave: r, titulo: t.layout.titulos[r.slice(1)], detalhe: t.busca.tela, rota: r }))

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function Busca({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const nav = useNavigate()
  const { t: tr } = useI18n()
  const painel = useTabela('mercado/painel')
  const [termo, setTermo] = useState('')
  const [i, setI] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)

  const itens = useMemo<Item[]>(() => {
    const ativos: Item[] = (painel.dados ?? []).map((a) => ({
      tipo: 'ativo', chave: a.ticker, titulo: a.ticker, detalhe: `${a.nome ?? ''} · ${cat(a.setor) ?? a.classe}`, rota: `/ativo/${a.ticker}`,
    }))
    const t = sem(termo.trim())
    const TELAS = telas(tr)
    const todos = [...ativos, ...TELAS]
    if (!t) return [...TELAS, ...ativos.slice(0, 8)]
    return todos
      .map((x) => {
        const tk = sem(x.titulo), dt = sem(x.detalhe)
        const nota = tk.startsWith(t) ? 0 : tk.includes(t) ? 1 : dt.includes(t) ? 2 : 9
        return [nota, x] as const
      })
      .filter(([n]) => n < 9)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 12)
      .map(([, x]) => x)
  }, [painel.dados, termo, tr])

  useEffect(() => {
    if (aberta) {
      setTermo('')
      setI(0)
      setTimeout(() => entrada.current?.focus(), 0)
    }
  }, [aberta])

  if (!aberta) return null
  const ir = (x: Item) => {
    nav(x.rota)
    fechar()
  }
  return (
    <div className="busca-fundo" onMouseDown={fechar}>
      <div className="busca-caixa" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={tr.busca.dialogo}>
        <input
          ref={entrada}
          value={termo}
          placeholder={tr.busca.placeholder}
          onChange={(e) => {
            setTermo(e.target.value)
            setI(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setI((v) => Math.min(itens.length - 1, v + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setI((v) => Math.max(0, v - 1))
            } else if (e.key === 'Enter' && itens[i]) ir(itens[i])
            else if (e.key === 'Escape') fechar()
          }}
        />
        <div className="busca-lista">
          {itens.map((x, k) => (
            <div key={x.tipo + x.chave} className={`busca-item ${k === i ? 'ativo' : ''}`} onMouseEnter={() => setI(k)} onClick={() => ir(x)}>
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
