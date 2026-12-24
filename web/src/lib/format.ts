// Formatação no idioma ativo (pt-BR ou en-US). Valor ausente vira "-".
// A moeda é sempre a dos dados (R$); só a pontuação muda com o idioma.
import { dic, locale } from '../i18n/estado'

const cacheFmt = new Map<string, Intl.NumberFormat>()
function fmt(min: number, max: number) {
  const k = `${locale()}|${min}-${max}`
  let f = cacheFmt.get(k)
  if (!f) {
    f = new Intl.NumberFormat(locale(), { minimumFractionDigits: min, maximumFractionDigits: max })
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

/** Número com até `max` casas, sem completar com zeros. */
export function numLivre(x: number, max = 2) {
  return fmt(0, max).format(x)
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
  return (x > 0 ? '+' : '') + fmt(casas, casas).format(x * 100) + dic().fmt.pp
}

export function compacto(x: number | null | undefined, casas = 1) {
  if (vazio(x)) return '-'
  const a = Math.abs(x)
  const f = dic().fmt
  if (a >= 1e12) return fmt(casas, casas).format(x / 1e12) + f.tri
  if (a >= 1e9) return fmt(casas, casas).format(x / 1e9) + f.bi
  if (a >= 1e6) return fmt(casas, casas).format(x / 1e6) + f.mi
  if (a >= 1e3) return fmt(0, 0).format(x / 1e3) + f.mil
  return fmt(0, 2).format(x)
}

export const moeda = (x: number | null | undefined, casas = 2) => (vazio(x) ? '-' : 'R$ ' + num(x, casas))
export const moedaCompacta = (x: number | null | undefined, casas = 1) => (vazio(x) ? '-' : 'R$ ' + compacto(x, casas))

/** 16/12/2026 em PT, 12/16/2026 em EN. */
export function data(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return dic().fmt.formatoData.replace('dd', d).replace('MM', m).replace('yyyy', a)
}

/** mês/ano numérico (11/2026), igual nos dois idiomas */
export function mesNumerico(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return `${m}/${a}`
}

export function mesAno(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  const f = dic().fmt
  return f.mesAno(f.meses[+m - 1], a.slice(2))
}

export function trimestre(iso: string | null | undefined) {
  if (!iso) return '-'
  const [a, m] = iso.split('-')
  return dic().fmt.trimestre(Math.ceil(+m / 3), a.slice(2))
}

export const classeVar = (x: number | null | undefined) => (vazio(x) || x === 0 ? '' : x > 0 ? 'alta' : 'baixa')

export function inteiro(x: number | null | undefined) {
  return vazio(x) ? '-' : fmt(0, 0).format(x)
}

/** Localização do lightweight-charts no idioma ativo; reaplicar quando o idioma muda. */
export const localizacao = (formato: (v: number) => string) => ({ locale: locale(), priceFormatter: formato, dateFormat: dic().fmt.formatoData })
