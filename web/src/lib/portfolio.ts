// User portfolio: it stays in the browser only (localStorage). Nothing is sent.
import { useEffect, useState } from 'react'
import { dict } from '../i18n/state'

export type Position = { ticker: string; quantidade: number; precoMedio?: number | null }

const KEY = 'lastro.carteira.v1'

export const EXAMPLE: Position[] = [
  { ticker: 'ITUB4', quantidade: 600, precoMedio: 28.5 },
  { ticker: 'PETR4', quantidade: 400, precoMedio: 33.1 },
  { ticker: 'WEGE3', quantidade: 250, precoMedio: 41.2 },
  { ticker: 'TAEE11', quantidade: 500, precoMedio: 34.8 },
  { ticker: 'BBSE3', quantidade: 450, precoMedio: 31.0 },
  { ticker: 'KNRI11', quantidade: 60, precoMedio: 152.0 },
  { ticker: 'IVVB11', quantidade: 40, precoMedio: 280.0 },
]

function read(): Position[] {
  try {
    // the first visit opens with the example portfolio; after that, what was saved applies
    const t = localStorage.getItem(KEY)
    return t === null ? EXAMPLE : (JSON.parse(t) as Position[])
  } catch {
    return []
  }
}

export function usePortfolio() {
  const [itens, setItens] = useState<Position[]>(read)
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(itens))
  }, [itens])
  return [itens, setItens] as const
}

/** Accepts "ticker;quantidade;preco_medio" with ; or , and an optional header. */
export function readCsv(texto: string): { itens: Position[]; erros: string[] } {
  const itens: Position[] = []
  const erros: string[] = []
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  for (const [n, row] of linhas.entries()) {
    const sep = row.includes(';') ? ';' : row.includes('\t') ? '\t' : ','
    const [tk, qt, pm] = row.split(sep).map((c) => c.trim())
    if (n === 0 && /ticker|ativo|c[oó]digo/i.test(tk)) continue
    const quantidade = Number(String(qt ?? '').replace(/\./g, '').replace(',', '.'))
    const price = pm ? Number(String(pm).replace(/\./g, '').replace(',', '.')) : null
    if (!tk || !isFinite(quantidade) || quantidade <= 0) {
      erros.push(dict().carteira.linhaCsv(n + 1, row))
      continue
    }
    itens.push({ ticker: tk.toUpperCase(), quantidade, precoMedio: price && isFinite(price) ? price : null })
  }
  return { itens, erros }
}

export function toCsv(itens: Position[]) {
  const linhas = ['ticker;quantidade;preco_medio']
  for (const p of itens) linhas.push(`${p.ticker};${p.quantidade};${p.precoMedio ?? ''}`.replace(/\./g, ','))
  return linhas.join('\n')
}

export function download(name: string, conteudo: string, kind = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + conteudo], { type: kind })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
