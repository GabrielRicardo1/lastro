// Idioma ativo. Fica num módulo sem React para que a formatação (lib/formato) e
// funções fora de componentes leiam o mesmo valor; o provedor avisa o React.
import { categoriasEn } from './categorias.ts'
import { en } from './en.ts'
import { ptBR, type Dicionario } from './pt-BR.ts'

export type Idioma = 'pt-BR' | 'en'
export const IDIOMAS: Idioma[] = ['pt-BR', 'en']
const CHAVE = 'lang'

const DICIONARIOS: Record<Idioma, Dicionario> = { 'pt-BR': ptBR, en }

/** PT-BR sempre, a não ser que a pessoa tenha escolhido EN antes. */
export function idiomaSalvo(): Idioma {
  try {
    return localStorage.getItem(CHAVE) === 'en' ? 'en' : 'pt-BR'
  } catch {
    return 'pt-BR'
  }
}

let atual: Idioma = idiomaSalvo()

export const idiomaAtual = () => atual
export const dic = (): Dicionario => DICIONARIOS[atual]
export const dicionario = (i: Idioma): Dicionario => DICIONARIOS[i]
/** Locale do Intl: números e datas. */
export const locale = () => (atual === 'en' ? 'en-US' : 'pt-BR')

export function definirIdioma(i: Idioma) {
  atual = i
  try {
    localStorage.setItem(CHAVE, i)
  } catch {
    // modo privado: vale só para esta visita
  }
}

/** Categoria vinda dos dados (setor, perfil, equipe...): traduz quando há correspondência. */
export function cat(v: string): string
export function cat(v: string | null | undefined): string | null | undefined
export function cat(v: string | null | undefined) {
  if (atual === 'pt-BR' || v === null || v === undefined) return v
  return categoriasEn[v] ?? v
}

/** "DIVIDENDO, JCP" vira "dividendo, jcp" em PT e "dividend, JCP" em EN. */
export function tiposProvento(v: unknown) {
  const s = String(v ?? '')
  if (atual === 'pt-BR') return s.toLowerCase()
  return s
    .split(',')
    .map((p) => categoriasEn[p.trim()] ?? p.trim().toLowerCase())
    .join(', ')
}
