// Estatística no navegador para o comparador e a carteira do usuário.
// Convenções iguais às do pipeline: 252 pregões no ano, retornos simples.

export type SerieData = Map<string, number> // data ISO -> valor

export const media = (x: number[]) => x.reduce((a, b) => a + b, 0) / (x.length || 1)

export function desvio(x: number[]) {
  if (x.length < 2) return NaN
  const m = media(x)
  return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1))
}

export function quantil(x: number[], p: number) {
  if (!x.length) return NaN
  const s = [...x].sort((a, b) => a - b)
  const pos = (s.length - 1) * p
  const i = Math.floor(pos)
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (pos - i)
}

export function correlacao(a: number[], b: number[]) {
  const ma = media(a), mb = media(b)
  let num = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return num / Math.sqrt(da * db)
}

export function covariancia(a: number[], b: number[]) {
  const ma = media(a), mb = media(b)
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb)
  return s / (a.length - 1)
}

/** retornos diários a partir de níveis (preço ajustado, índice) */
export function retornos(niveis: number[]) {
  const r: number[] = []
  for (let i = 1; i < niveis.length; i++) r.push(niveis[i] / niveis[i - 1] - 1)
  return r
}

export function acumular(r: number[], base = 1) {
  const out = [base]
  for (const x of r) out.push(out[out.length - 1] * (1 + x))
  return out
}

export function maxDrawdown(niveis: number[]) {
  let pico = -Infinity, pior = 0
  for (const v of niveis) {
    pico = Math.max(pico, v)
    pior = Math.min(pior, v / pico - 1)
  }
  return pior
}

export function serieDrawdown(niveis: number[]) {
  let pico = -Infinity
  return niveis.map((v) => {
    pico = Math.max(pico, v)
    return v / pico - 1
  })
}

export const volAnual = (r: number[]) => desvio(r) * Math.sqrt(252)

export function cagr(niveis: number[], pregoes: number) {
  if (niveis.length < 2 || pregoes <= 0) return NaN
  return (niveis[niveis.length - 1] / niveis[0]) ** (252 / pregoes) - 1
}

export function sharpe(r: number[], rf: number[]) {
  const ex = r.map((x, i) => x - (rf[i] ?? 0))
  return (media(ex) / desvio(ex)) * Math.sqrt(252)
}

export const varHistorico = (r: number[], nivel = 0.99) => -quantil(r, 1 - nivel)

export function esHistorico(r: number[], nivel = 0.975) {
  const q = quantil(r, 1 - nivel)
  const cauda = r.filter((x) => x <= q)
  return -media(cauda)
}

export const beta = (r: number[], m: number[]) => covariancia(r, m) / covariancia(m, m)

/** Interseção de datas entre várias séries, em ordem. */
export function alinhar(series: SerieData[], desde?: string) {
  if (!series.length) return { datas: [] as string[], valores: [] as number[][] }
  let datas = [...series[0].keys()]
  for (const s of series.slice(1)) datas = datas.filter((d) => s.has(d))
  if (desde) datas = datas.filter((d) => d >= desde)
  datas.sort()
  return { datas, valores: series.map((s) => datas.map((d) => s.get(d)!)) }
}

/** Matriz de covariância anualizada. */
export function matrizCov(R: number[][]) {
  return R.map((a) => R.map((b) => covariancia(a, b) * 252))
}

/**
 * Contribuição de cada ativo para o risco da carteira (soma = vol da carteira):
 * CR_i = w_i (Σw)_i / σ_p
 */
export function contribuicaoRisco(pesos: number[], cov: number[][]) {
  const sw = cov.map((linha) => linha.reduce((a, c, j) => a + c * pesos[j], 0))
  const varP = pesos.reduce((a, w, i) => a + w * sw[i], 0)
  const vol = Math.sqrt(varP)
  return { vol, contrib: pesos.map((w, i) => (w * sw[i]) / vol) }
}

export function dataMenosAnos(iso: string, anos: number) {
  const d = new Date(iso + 'T00:00:00')
  d.setFullYear(d.getFullYear() - anos)
  return d.toISOString().slice(0, 10)
}

export function dataMenosMeses(iso: string, meses: number) {
  const d = new Date(iso + 'T00:00:00')
  d.setMonth(d.getMonth() - meses)
  return d.toISOString().slice(0, 10)
}
