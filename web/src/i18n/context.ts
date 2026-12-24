// Language context and hook. The provider lives in Provider.tsx.
import { createContext, useContext } from 'react'
import { dictionary, currentLanguage, type Language } from './state.ts'
import type { Dicionario } from './pt-BR.ts'

export type ValorI18n = { idioma: Language; t: Dicionario; setIdioma: (i: Language) => void }

export const I18nContext = createContext<ValorI18n>({
  idioma: currentLanguage(),
  t: dictionary(currentLanguage()),
  setIdioma: () => {},
})

/** Active language and dictionary. Callers render again when the language changes. */
export const useI18n = () => useContext(I18nContext)
