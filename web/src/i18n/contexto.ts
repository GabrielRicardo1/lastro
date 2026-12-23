// Contexto e hook do idioma. O provedor fica em Provedor.tsx.
import { createContext, useContext } from 'react'
import { dicionario, idiomaAtual, type Idioma } from './estado.ts'
import type { Dicionario } from './pt-BR.ts'

export type ValorI18n = { idioma: Idioma; t: Dicionario; setIdioma: (i: Idioma) => void }

export const ContextoI18n = createContext<ValorI18n>({
  idioma: idiomaAtual(),
  t: dicionario(idiomaAtual()),
  setIdioma: () => {},
})

/** Idioma ativo e dicionário. Quem chama volta a renderizar quando o idioma muda. */
export const useI18n = () => useContext(ContextoI18n)
