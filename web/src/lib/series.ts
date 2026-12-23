// Utilitários de séries usados por várias telas.
import { useEffect, useState } from 'react'
import type { Ponto } from '../componentes/graficos/Serie'
import { carregar, paraObjetos, type Linha, type Tabela } from './dados'
import { dic } from '../i18n/estado'
import { dataMenosAnos, dataMenosMeses, type SerieData } from './estatistica'

export type Periodo = '6m' | '1a' | '3a' | '5a' | 'max'
// o rótulo é lido na hora de renderizar, então acompanha o idioma
export const PERIODOS: { valor: Periodo; rotulo: string }[] = (['6m', '1a', '3a', '5a', 'max'] as Periodo[]).map((valor) => ({
  valor,
  get rotulo() {
    return dic().periodos[valor]
  },
}))

export function inicioPeriodo(base: string, p: Periodo) {
  if (p === 'max') return '0000-00-00'
  if (p === '6m') return dataMenosMeses(base, 6)
  return dataMenosAnos(base, +p[0])
}

export function pontos(linhas: Linha[], x: string, y: string): Ponto[] {
  const out: Ponto[] = []
  for (const l of linhas) {
    const v = l[y]
    if (v !== null && v !== undefined && isFinite(v)) out.push({ time: String(l[x]).slice(0, 10), value: v })
  }
  return out
}

// ponto vazio (NaN) depois de um buraco maior que `dias`, para a linha não ligar as pontas
export function quebrarBuracos(p: Ponto[], dias = 15): Ponto[] {
  const out: Ponto[] = []
  for (let i = 0; i < p.length; i++) {
    out.push(p[i])
    const prox = p[i + 1]
    if (!prox) break
    const t0 = Date.parse(p[i].time)
    if (Date.parse(prox.time) - t0 > dias * 864e5) {
      out.push({ time: new Date(t0 + 864e5).toISOString().slice(0, 10), value: NaN })
    }
  }
  return out
}

/** Rebase para 100 no primeiro ponto a partir de `desde`. */
export function base100(p: Ponto[], desde = '0000') {
  const f = p.filter((x) => x.time >= desde)
  if (!f.length) return []
  const b = f[0].value
  return f.map((x) => ({ time: x.time, value: (x.value / b) * 100 }))
}

export const paraMapa = (p: Ponto[]): SerieData => new Map(p.map((x) => [x.time, x.value]))

export type PacoteAtivo = {
  ticker: string
  painel: Linha
  cotacoes: Linha[]
  proventos: Linha[]
  eventos: Linha[]
  multiplos: Linha[]
  fundamentos: Linha[]
  risco: Linha[]
  var_backtest: Linha[]
  fatores: Linha[]
  sinal: Linha[]
}

type Bruto = Record<string, unknown>

export function abrirPacote(b: Bruto): PacoteAtivo {
  const t = (k: string) => paraObjetos(b[k] as Tabela | undefined)
  return {
    ticker: String(b.ticker),
    painel: (b.painel ?? {}) as Linha,
    cotacoes: t('cotacoes'),
    proventos: t('proventos'),
    eventos: t('eventos'),
    multiplos: t('multiplos'),
    fundamentos: t('fundamentos'),
    risco: t('risco'),
    var_backtest: t('var_backtest'),
    fatores: t('fatores'),
    sinal: t('sinal'),
  }
}

const memo = new Map<string, Promise<PacoteAtivo>>()
export function carregarAtivo(ticker: string) {
  let p = memo.get(ticker)
  if (!p) {
    p = carregar<Bruto>(`ativos/${ticker}`).then(abrirPacote)
    p.catch(() => memo.delete(ticker))
    memo.set(ticker, p)
  }
  return p
}

/** Carrega vários ativos; os que falharem vão para `faltando`. */
export function useAtivos(tickers: string[]) {
  const chave = tickers.join(',')
  const [estado, setEstado] = useState<{ pacotes: PacoteAtivo[]; faltando: string[]; carregando: boolean }>({
    pacotes: [],
    faltando: [],
    carregando: tickers.length > 0,
  })
  useEffect(() => {
    let vivo = true
    const lista = chave ? chave.split(',') : []
    setEstado((e) => ({ ...e, carregando: lista.length > 0 }))
    Promise.allSettled(lista.map(carregarAtivo)).then((rs) => {
      if (!vivo) return
      const pacotes: PacoteAtivo[] = []
      const faltando: string[] = []
      rs.forEach((r, i) => (r.status === 'fulfilled' ? pacotes.push(r.value) : faltando.push(lista[i])))
      setEstado({ pacotes, faltando, carregando: false })
    })
    return () => {
      vivo = false
    }
  }, [chave])
  return estado
}

/** Série de preço ajustado de um pacote. */
export const precoAjustado = (p: PacoteAtivo) => paraMapa(pontos(p.cotacoes, 'data', 'fechamento_ajustado'))

/** Agrupa linhas por uma chave preservando a ordem de chegada. */
export function agrupar<T extends Linha>(linhas: T[], chave: (l: T) => string) {
  const m = new Map<string, T[]>()
  for (const l of linhas) {
    const k = chave(l)
    const g = m.get(k)
    if (g) g.push(l)
    else m.set(k, [l])
  }
  return m
}

export const soma = (x: (number | null | undefined)[]) => x.reduce<number>((a, b) => a + (b ?? 0), 0)
