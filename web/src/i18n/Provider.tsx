import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext } from './context.ts'
import { setLanguage, dictionary, currentLanguage, type Language } from './state.ts'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [idioma, setCurrent] = useState<Language>(currentLanguage)
  const setIdioma = useCallback((i: Language) => {
    // the module changes before React renders, so formatting already comes out in the new language
    setLanguage(i)
    setCurrent(i)
  }, [])
  const t = dictionary(idioma)

  useEffect(() => {
    document.documentElement.lang = idioma
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.meta.descricao)
  }, [idioma, t])

  const valor = useMemo(() => ({ idioma, t, setIdioma }), [idioma, t, setIdioma])
  return <I18nContext.Provider value={valor}>{children}</I18nContext.Provider>
}
