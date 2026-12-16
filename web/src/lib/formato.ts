// Formatação pt-BR. Valor ausente vira "-".
const cacheFmt = new Map<string, Intl.NumberFormat>()
function fmt(min: number, max: number) {
  const k = `${min}-${max}`
  let f = cacheFmt.get(k)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })
    cacheFmt.set(k, f)
  }
  return f
}

export const vazio = (x: unknown): x is null | undefined => x === null || x === undefined || (typeof x === 'number' && !isFinite(x))

// evita "-0,00" quando o valor arredonda para zero
const semMenosZero = (x: number, casas: number) => (Math.abs(x) < 0.5 * 10 ** -casas ? 0 : x)

export function num(x: number | null | undefined, casas = 2) {
  return vazio(x) ? '-' : fmt(casas, casas).format(semMenosZero(x, casas))
}

export function pct(x: number | null | undefined, casas = 1, sinal = false) {
  if (vazio(x)) return '-'
  x = semMenosZero(x, casas + 2)
  const s = fmt(casas, casas).format(x * 100)
  return (sinal && x > 0 ? '+' : '') + s + '%'
}

/** pontos percentuais (diferença entre duas taxas) */
export function pp(x: number | null | undefined, casas = 1) {
  if (vazio(x)) return '-'
  return (x > 0 ? '+' : '') + fmt(casas, casas).format(x * 100) + ' p.p.'
}

export function compacto(x: number | null | undefined, casas = 1) {
  if (vazio(x)) return '-'
  const a = Math.abs(x)
  if (a >= 1e12) return fmt(casas, casas).format(x / 1e12) + ' tri'
  if (a >= 1e9) return fmt(casas, casas).format(x / 1e9) + ' bi'
  if (a >= 1e6) return fmt(casas, casas).format(x / 1e6) + ' mi'
  if (a >= 1e3) return fmt(0, 0).format(x / 1e3) + ' mil'
  return fmt(0, 2).format(x)
}

export const moeda = (x: number | null | undefined, casas = 2) => (vazio(x) ? '-' : 'R$ ' + num(x, casas))
export const moedaCompacta = (x: number | null | undefined, casas = 1) => (vazio(x) ? '-' : 'R$ ' + compacto(x, casas))

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function data(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function mesAno(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return `${MESES[+m - 1]}/${a.slice(2)}`
}

export function trimestre(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return `${Math.ceil(+m / 3)}T${a.slice(2)}`
}

export const classeVar = (x: number | null | undefined) => (vazio(x) || x === 0 ? '' : x > 0 ? 'alta' : 'baixa')

export function inteiro(x: number | null | undefined) {
  return vazio(x) ? '-' : fmt(0, 0).format(x)
}
