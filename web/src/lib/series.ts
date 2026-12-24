// Series utilities used by several screens.
import { useEffect, useState } from 'react'
import type { Point } from '../components/charts/SeriesChart'
import { load, toObjects, type Row, type Table } from './data'
import { dict } from '../i18n/state'
import { minusYears, minusMonths, type DatedSeries } from './stats'

export type Period = '6m' | '1a' | '3a' | '5a' | 'max'
// the label is read at render time, so it follows the language
export const PERIODS: { valor: Period; rotulo: string }[] = (['6m', '1a', '3a', '5a', 'max'] as Period[]).map((valor) => ({
  valor,
  get rotulo() {
    return dict().periodos[valor]
  },
}))

export function periodStart(base: string, p: Period) {
  if (p === 'max') return '0000-00-00'
  if (p === '6m') return minusMonths(base, 6)
  return minusYears(base, +p[0])
}

export function points(linhas: Row[], x: string, y: string): Point[] {
  const out: Point[] = []
  for (const l of linhas) {
    const v = l[y]
    if (v !== null && v !== undefined && isFinite(v)) out.push({ time: String(l[x]).slice(0, 10), value: v })
  }
  return out
}

// empty point (NaN) after a gap longer than `days`, so the line does not join the ends
export function breakGaps(p: Point[], days = 15): Point[] {
  const out: Point[] = []
  for (let i = 0; i < p.length; i++) {
    out.push(p[i])
    const next = p[i + 1]
    if (!next) break
    const t0 = Date.parse(p[i].time)
    if (Date.parse(next.time) - t0 > days * 864e5) {
      out.push({ time: new Date(t0 + 864e5).toISOString().slice(0, 10), value: NaN })
    }
  }
  return out
}

/** Rebase to 100 at the first point from `since` on. */
export function base100(p: Point[], since = '0000') {
  const f = p.filter((x) => x.time >= since)
  if (!f.length) return []
  const b = f[0].value
  return f.map((x) => ({ time: x.time, value: (x.value / b) * 100 }))
}

export const toMap = (p: Point[]): DatedSeries => new Map(p.map((x) => [x.time, x.value]))

export type AssetPackage = {
  ticker: string
  painel: Row
  cotacoes: Row[]
  proventos: Row[]
  eventos: Row[]
  multiplos: Row[]
  fundamentos: Row[]
  risco: Row[]
  var_backtest: Row[]
  fatores: Row[]
  sinal: Row[]
}

type Raw = Record<string, unknown>

export function unpack(b: Raw): AssetPackage {
  const t = (k: string) => toObjects(b[k] as Table | undefined)
  return {
    ticker: String(b.ticker),
    painel: (b.painel ?? {}) as Row,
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

const memo = new Map<string, Promise<AssetPackage>>()
export function loadAsset(ticker: string) {
  let p = memo.get(ticker)
  if (!p) {
    p = load<Raw>(`ativos/${ticker}`).then(unpack)
    p.catch(() => memo.delete(ticker))
    memo.set(ticker, p)
  }
  return p
}

/** Loads several assets; the ones that fail go to `faltando`. */
export function useAssets(tickers: string[]) {
  const key = tickers.join(',')
  const [state, setCurrent] = useState<{ pacotes: AssetPackage[]; faltando: string[]; carregando: boolean }>({
    pacotes: [],
    faltando: [],
    carregando: tickers.length > 0,
  })
  useEffect(() => {
    let alive = true
    const list = key ? key.split(',') : []
    setCurrent((e) => ({ ...e, carregando: list.length > 0 }))
    Promise.allSettled(list.map(loadAsset)).then((rs) => {
      if (!alive) return
      const pacotes: AssetPackage[] = []
      const faltando: string[] = []
      rs.forEach((r, i) => (r.status === 'fulfilled' ? pacotes.push(r.value) : faltando.push(list[i])))
      setCurrent({ pacotes, faltando, carregando: false })
    })
    return () => {
      alive = false
    }
  }, [key])
  return state
}

/** Adjusted price series from a package. */
export const adjustedPrice = (p: AssetPackage) => toMap(points(p.cotacoes, 'data', 'fechamento_ajustado'))

/** Groups rows by a key, preserving arrival order. */
export function groupBy<T extends Row>(linhas: T[], key: (l: T) => string) {
  const m = new Map<string, T[]>()
  for (const l of linhas) {
    const k = key(l)
    const g = m.get(k)
    if (g) g.push(l)
    else m.set(k, [l])
  }
  return m
}

export const sum = (x: (number | null | undefined)[]) => x.reduce<number>((a, b) => a + (b ?? 0), 0)
