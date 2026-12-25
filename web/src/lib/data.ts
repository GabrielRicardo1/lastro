// Data access. By default it reads the static JSON written by the exporter
// (web/public/data); with VITE_API=1 it reads the same packages from the API.
import { useEffect, useMemo, useState } from 'react'
import { dict } from '../i18n/state'

export type Table = { colunas: string[]; dados: unknown[][] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>

const apiMode = import.meta.env.VITE_API === '1'
const cache = new Map<string, Promise<unknown>>()

export function url(name: string) {
  return apiMode ? `/api/${name}` : `${import.meta.env.BASE_URL}data/${name}.json`
}

export function load<T = unknown>(name: string): Promise<T> {
  let p = cache.get(name)
  if (!p) {
    p = fetch(url(name)).then(
      (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? dict().comum.naoEncontrado(name) : dict().comum.erroHttp(r.status, name))
        return r.json()
      },
      // fetch only rejects on network failure ("Failed to fetch"): say it in the reader's language
      () => {
        throw new Error(dict().comum.semConexao)
      },
    )
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return p as Promise<T>
}

export function toObjects<T = Row>(t: Table | null | undefined): T[] {
  if (!t) return []
  return t.dados.map((l) => {
    const o: Row = {}
    t.colunas.forEach((c, i) => (o[c] = l[i]))
    return o as T
  })
}

export type State<T> = { dados: T | null; erro: string | null; carregando: boolean; tentarDeNovo?: () => void }

export function useJson<T = unknown>(name: string | null): State<T> {
  const [state, setCurrent] = useState<State<T>>({ dados: null, erro: null, carregando: !!name })
  // failed loads leave the cache, so a new attempt fetches again
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!name) return
    let alive = true
    setCurrent({ dados: null, erro: null, carregando: true })
    load<T>(name)
      .then((d) => alive && setCurrent({ dados: d, erro: null, carregando: false }))
      .catch((e: Error) => alive && setCurrent({ dados: null, erro: e.message, carregando: false }))
    return () => {
      alive = false
    }
  }, [name, attempt])
  return { ...state, tentarDeNovo: () => setAttempt((a) => a + 1) }
}

export function useTable<T = Row>(name: string | null): State<T[]> {
  const e = useJson<Table>(name)
  const linhas = useMemo(() => (e.dados ? toObjects<T>(e.dados) : null), [e.dados])
  return { dados: linhas, erro: e.erro, carregando: e.carregando, tentarDeNovo: e.tentarDeNovo }
}

/** Several datasets at once; ready only when all of them arrive. */
export function useTables(nomes: string[]): State<Row[][]> {
  const key = nomes.join('|')
  const [state, setCurrent] = useState<State<Row[][]>>({ dados: null, erro: null, carregando: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setCurrent({ dados: null, erro: null, carregando: true })
    Promise.all(key.split('|').map((n) => load<Table>(n)))
      .then((ts) => alive && setCurrent({ dados: ts.map((t) => toObjects(t)), erro: null, carregando: false }))
      .catch((e: Error) => alive && setCurrent({ dados: null, erro: e.message, carregando: false }))
    return () => {
      alive = false
    }
  }, [key, attempt])
  return { ...state, tentarDeNovo: () => setAttempt((a) => a + 1) }
}

export type Index = {
  gerado_em: string
  data_base: string
  conjuntos: { nome: string; descricao: string; simulado: boolean }[]
  ativos: string[]
}
