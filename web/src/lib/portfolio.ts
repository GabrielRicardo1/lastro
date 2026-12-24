// Carteira do usuário: fica só no navegador (localStorage). Nada é enviado.
import { useEffect, useState } from 'react'
import { dic } from '../i18n/estado'

export type Posicao = { ticker: string; quantidade: number; precoMedio?: number | null }

const CHAVE = 'lastro.carteira.v1'

export const EXEMPLO: Posicao[] = [
  { ticker: 'ITUB4', quantidade: 600, precoMedio: 28.5 },
  { ticker: 'PETR4', quantidade: 400, precoMedio: 33.1 },
  { ticker: 'WEGE3', quantidade: 250, precoMedio: 41.2 },
  { ticker: 'TAEE11', quantidade: 500, precoMedio: 34.8 },
  { ticker: 'BBSE3', quantidade: 450, precoMedio: 31.0 },
  { ticker: 'KNRI11', quantidade: 60, precoMedio: 152.0 },
  { ticker: 'IVVB11', quantidade: 40, precoMedio: 280.0 },
]

function ler(): Posicao[] {
  try {
    // primeira visita abre com a carteira de exemplo; depois vale o que foi salvo
    const t = localStorage.getItem(CHAVE)
    return t === null ? EXEMPLO : (JSON.parse(t) as Posicao[])
  } catch {
    return []
  }
}

export function useCarteira() {
  const [itens, setItens] = useState<Posicao[]>(ler)
  useEffect(() => {
    localStorage.setItem(CHAVE, JSON.stringify(itens))
  }, [itens])
  return [itens, setItens] as const
}

/** Aceita "ticker;quantidade;preco_medio" com ; ou , e cabeçalho opcional. */
export function lerCsv(texto: string): { itens: Posicao[]; erros: string[] } {
  const itens: Posicao[] = []
  const erros: string[] = []
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  for (const [n, linha] of linhas.entries()) {
    const sep = linha.includes(';') ? ';' : linha.includes('\t') ? '\t' : ','
    const [tk, qt, pm] = linha.split(sep).map((c) => c.trim())
    if (n === 0 && /ticker|ativo|c[oó]digo/i.test(tk)) continue
    const quantidade = Number(String(qt ?? '').replace(/\./g, '').replace(',', '.'))
    const preco = pm ? Number(String(pm).replace(/\./g, '').replace(',', '.')) : null
    if (!tk || !isFinite(quantidade) || quantidade <= 0) {
      erros.push(dic().carteira.linhaCsv(n + 1, linha))
      continue
    }
    itens.push({ ticker: tk.toUpperCase(), quantidade, precoMedio: preco && isFinite(preco) ? preco : null })
  }
  return { itens, erros }
}

export function paraCsv(itens: Posicao[]) {
  const linhas = ['ticker;quantidade;preco_medio']
  for (const p of itens) linhas.push(`${p.ticker};${p.quantidade};${p.precoMedio ?? ''}`.replace(/\./g, ','))
  return linhas.join('\n')
}

export function baixar(nome: string, conteudo: string, tipo = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + conteudo], { type: tipo })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  a.click()
  URL.revokeObjectURL(a.href)
}
