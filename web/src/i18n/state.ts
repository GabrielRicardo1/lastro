// Active language. It lives in a module without React so that formatting (lib/format) and
// functions outside components read the same value; the provider notifies React.
import { categoriasEn } from './categories.ts'
import { en } from './en.ts'
import { ptBR, type Dicionario } from './pt-BR.ts'

export type Language = 'pt-BR' | 'en'
export const LANGUAGES: Language[] = ['pt-BR', 'en']
const KEY = 'lang'

const DICTIONARIES: Record<Language, Dicionario> = { 'pt-BR': ptBR, en }

/** Always PT-BR, unless the person chose EN before. */
export function savedLanguage(): Language {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'pt-BR'
  } catch {
    return 'pt-BR'
  }
}

let current: Language = savedLanguage()

export const currentLanguage = () => current
export const dict = (): Dicionario => DICTIONARIES[current]
export const dictionary = (i: Language): Dicionario => DICTIONARIES[i]
/** Intl locale: numbers and dates. */
export const locale = () => (current === 'en' ? 'en-US' : 'pt-BR')

export function setLanguage(i: Language) {
  current = i
  try {
    localStorage.setItem(KEY, i)
  } catch {
    // private mode: applies to this visit only
  }
}

/** Category coming from the data (sector, profile, team...): translated when there is a match. */
export function cat(v: string): string
export function cat(v: string | null | undefined): string | null | undefined
export function cat(v: string | null | undefined) {
  if (current === 'pt-BR' || v === null || v === undefined) return v
  return categoriasEn[v] ?? v
}

/** "DIVIDENDO, JCP" becomes "dividendo, jcp" in PT and "dividend, JCP" in EN. */
export function dividendTypes(v: unknown) {
  const s = String(v ?? '')
  if (current === 'pt-BR') return s.toLowerCase()
  return s
    .split(',')
    .map((p) => categoriasEn[p.trim()] ?? p.trim().toLowerCase())
    .join(', ')
}
