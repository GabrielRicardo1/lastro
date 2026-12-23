import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ContextoI18n } from './contexto.ts'
import { definirIdioma, dicionario, idiomaAtual, type Idioma } from './estado.ts'

export function ProvedorI18n({ children }: { children: ReactNode }) {
  const [idioma, setEstado] = useState<Idioma>(idiomaAtual)
  const setIdioma = useCallback((i: Idioma) => {
    // o módulo muda antes do React renderizar, para a formatação já sair no idioma novo
    definirIdioma(i)
    setEstado(i)
  }, [])
  const t = dicionario(idioma)

  useEffect(() => {
    document.documentElement.lang = idioma
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.meta.descricao)
  }, [idioma, t])

  const valor = useMemo(() => ({ idioma, t, setIdioma }), [idioma, t, setIdioma])
  return <ContextoI18n.Provider value={valor}>{children}</ContextoI18n.Provider>
}
