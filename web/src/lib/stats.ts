// In-browser statistics for the comparison screen and the user portfolio.
// Same conventions as the pipeline: 252 sessions a year, simple returns.

export type DatedSeries = Map<string, number> // ISO date -> value

export const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / (x.length || 1)

export function deviation(x: number[]) {
  if (x.length < 2) return NaN
  const m = mean(x)
  return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1))
}

export function quantile(x: number[], p: number) {
  if (!x.length) return NaN
  const s = [...x].sort((a, b) => a - b)
  const pos = (s.length - 1) * p
  const i = Math.floor(pos)
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (pos - i)
}

export function correlation(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b)
  let num = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return num / Math.sqrt(da * db)
}

export function covariance(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b)
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb)
  return s / (a.length - 1)
}

/** daily returns from levels (adjusted price, index) */
export function returns(levels: number[]) {
  const r: number[] = []
  for (let i = 1; i < levels.length; i++) r.push(levels[i] / levels[i - 1] - 1)
  return r
}

export function accumulate(r: number[], base = 1) {
  const out = [base]
  for (const x of r) out.push(out[out.length - 1] * (1 + x))
  return out
}

export function maxDrawdown(levels: number[]) {
  let peak = -Infinity, worst = 0
  for (const v of levels) {
    peak = Math.max(peak, v)
    worst = Math.min(worst, v / peak - 1)
  }
  return worst
}

export function drawdownSeries(levels: number[]) {
  let peak = -Infinity
  return levels.map((v) => {
    peak = Math.max(peak, v)
    return v / peak - 1
  })
}

export const annualVol = (r: number[]) => deviation(r) * Math.sqrt(252)

export function cagr(levels: number[], sessions: number) {
  if (levels.length < 2 || sessions <= 0) return NaN
  return (levels[levels.length - 1] / levels[0]) ** (252 / sessions) - 1
}

export function sharpe(r: number[], rf: number[]) {
  const ex = r.map((x, i) => x - (rf[i] ?? 0))
  return (mean(ex) / deviation(ex)) * Math.sqrt(252)
}

export const historicalVar = (r: number[], nivel = 0.99) => -quantile(r, 1 - nivel)

export function historicalEs(r: number[], nivel = 0.975) {
  const q = quantile(r, 1 - nivel)
  const tail = r.filter((x) => x <= q)
  return -mean(tail)
}

export const beta = (r: number[], m: number[]) => covariance(r, m) / covariance(m, m)

/** Intersection of dates across several series, in order. */
export function align(series: DatedSeries[], since?: string) {
  if (!series.length) return { datas: [] as string[], valores: [] as number[][] }
  let datas = [...series[0].keys()]
  for (const s of series.slice(1)) datas = datas.filter((d) => s.has(d))
  if (since) datas = datas.filter((d) => d >= since)
  datas.sort()
  return { datas, valores: series.map((s) => datas.map((d) => s.get(d)!)) }
}

/** Annualized covariance matrix. */
export function covMatrix(R: number[][]) {
  return R.map((a) => R.map((b) => covariance(a, b) * 252))
}

/**
 * Contribution of each asset to portfolio risk (sum = portfolio vol):
 * CR_i = w_i (Σw)_i / σ_p
 */
export function riskContribution(weights: number[], cov: number[][]) {
  const sw = cov.map((row) => row.reduce((a, c, j) => a + c * weights[j], 0))
  const varP = weights.reduce((a, w, i) => a + w * sw[i], 0)
  const vol = Math.sqrt(varP)
  return { vol, contrib: weights.map((w, i) => (w * sw[i]) / vol) }
}

export function minusYears(iso: string, anos: number) {
  const d = new Date(iso + 'T00:00:00')
  d.setFullYear(d.getFullYear() - anos)
  return d.toISOString().slice(0, 10)
}

export function minusMonths(iso: string, months: number) {
  const d = new Date(iso + 'T00:00:00')
  d.setMonth(d.getMonth() - months)
  return d.toISOString().slice(0, 10)
}
