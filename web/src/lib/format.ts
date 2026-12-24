// Formatting in the active language (pt-BR or en-US). A missing value becomes "-".
// The currency is always the one in the data (R$); only punctuation changes with the language.
import { dict, locale } from '../i18n/state'

const fmtCache = new Map<string, Intl.NumberFormat>()
function fmt(min: number, max: number) {
  const k = `${locale()}|${min}-${max}`
  let f = fmtCache.get(k)
  if (!f) {
    f = new Intl.NumberFormat(locale(), { minimumFractionDigits: min, maximumFractionDigits: max })
    fmtCache.set(k, f)
  }
  return f
}

export const empty = (x: unknown): x is null | undefined => x === null || x === undefined || (typeof x === 'number' && !isFinite(x))

// avoids "-0,00" when the value rounds to zero
const noNegativeZero = (x: number, casas: number) => (Math.abs(x) < 0.5 * 10 ** -casas ? 0 : x)

export function num(x: number | null | undefined, casas = 2) {
  return empty(x) ? '-' : fmt(casas, casas).format(noNegativeZero(x, casas))
}

/** Number with up to `max` decimals, without padding zeros. */
export function plainNumber(x: number, max = 2) {
  return fmt(0, max).format(x)
}

export function pct(x: number | null | undefined, casas = 1, signal = false) {
  if (empty(x)) return '-'
  x = noNegativeZero(x, casas + 2)
  const s = fmt(casas, casas).format(x * 100)
  return (signal && x > 0 ? '+' : '') + s + '%'
}

/** percentage points (difference between two rates) */
export function pp(x: number | null | undefined, casas = 1) {
  if (empty(x)) return '-'
  return (x > 0 ? '+' : '') + fmt(casas, casas).format(x * 100) + dict().fmt.pp
}

export function compact(x: number | null | undefined, casas = 1) {
  if (empty(x)) return '-'
  const a = Math.abs(x)
  const f = dict().fmt
  if (a >= 1e12) return fmt(casas, casas).format(x / 1e12) + f.tri
  if (a >= 1e9) return fmt(casas, casas).format(x / 1e9) + f.bi
  if (a >= 1e6) return fmt(casas, casas).format(x / 1e6) + f.mi
  if (a >= 1e3) return fmt(0, 0).format(x / 1e3) + f.mil
  return fmt(0, 2).format(x)
}

export const currency = (x: number | null | undefined, casas = 2) => (empty(x) ? '-' : 'R$ ' + num(x, casas))
export const compactCurrency = (x: number | null | undefined, casas = 1) => (empty(x) ? '-' : 'R$ ' + compact(x, casas))

/** 16/12/2026 in PT, 12/16/2026 in EN. */
export function date(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return dict().fmt.formatoData.replace('dd', d).replace('MM', m).replace('yyyy', a)
}

/** numeric month/year (11/2026), the same in both languages */
export function monthNumber(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return `${m}/${a}`
}

export function monthYear(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  const f = dict().fmt
  return f.mesAno(f.meses[+m - 1], a.slice(2))
}

export function quarter(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return dict().fmt.trimestre(Math.ceil(+m / 3), a.slice(2))
}

export const classVar = (x: number | null | undefined) => (empty(x) || x === 0 ? '' : x > 0 ? 'alta' : 'baixa')

export function integer(x: number | null | undefined) {
  return empty(x) ? '-' : fmt(0, 0).format(x)
}

/** lightweight-charts localization in the active language; reapply when the language changes. */
export const currentLocation = (format: (v: number) => string) => ({ locale: locale(), priceFormatter: format, dateFormat: dict().fmt.formatoData })
