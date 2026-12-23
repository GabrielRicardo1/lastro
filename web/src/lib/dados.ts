// Acesso aos dados. Por padrão lê os JSON estáticos gerados pelo exportador
// (web/public/data); com VITE_API=1 lê os mesmos pacotes da API.
import { useEffect, useMemo, useState } from 'react'
import { dic } from '../i18n/estado'

export type Tabela = { colunas: string[]; dados: unknown[][] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Linha = Record<string, any>

const usarApi = import.meta.env.VITE_API === '1'
const cache = new Map<string, Promise<unknown>>()

export function url(nome: string) {
  return usarApi ? `/api/${nome}` : `${import.meta.env.BASE_URL}data/${nome}.json`
}

export function carregar<T = unknown>(nome: string): Promise<T> {
  let p = cache.get(nome)
  if (!p) {
    p = fetch(url(nome)).then((r) => {
      if (!r.ok) throw new Error(r.status === 404 ? dic().comum.naoEncontrado(nome) : dic().comum.erroHttp(r.status, nome))
      return r.json()
    })
    p.catch(() => cache.delete(nome))
    cache.set(nome, p)
  }
  return p as Promise<T>
}

export function paraObjetos<T = Linha>(t: Tabela | null | undefined): T[] {
  if (!t) return []
  return t.dados.map((l) => {
    const o: Linha = {}
    t.colunas.forEach((c, i) => (o[c] = l[i]))
    return o as T
  })
}

export type Estado<T> = { dados: T | null; erro: string | null; carregando: boolean }

export function useJson<T = unknown>(nome: string | null): Estado<T> {
  const [estado, setEstado] = useState<Estado<T>>({ dados: null, erro: null, carregando: !!nome })
  useEffect(() => {
    if (!nome) return
    let vivo = true
    setEstado({ dados: null, erro: null, carregando: true })
    carregar<T>(nome)
      .then((d) => vivo && setEstado({ dados: d, erro: null, carregando: false }))
      .catch((e: Error) => vivo && setEstado({ dados: null, erro: e.message, carregando: false }))
    return () => {
      vivo = false
    }
  }, [nome])
  return estado
}

export function useTabela<T = Linha>(nome: string | null): Estado<T[]> {
  const e = useJson<Tabela>(nome)
  const linhas = useMemo(() => (e.dados ? paraObjetos<T>(e.dados) : null), [e.dados])
  return { dados: linhas, erro: e.erro, carregando: e.carregando }
}

/** Vários conjuntos de uma vez; só fica pronto quando todos chegam. */
export function useTabelas(nomes: string[]): Estado<Linha[][]> {
  const chave = nomes.join('|')
  const [estado, setEstado] = useState<Estado<Linha[][]>>({ dados: null, erro: null, carregando: true })
  useEffect(() => {
    let vivo = true
    setEstado({ dados: null, erro: null, carregando: true })
    Promise.all(chave.split('|').map((n) => carregar<Tabela>(n)))
      .then((ts) => vivo && setEstado({ dados: ts.map((t) => paraObjetos(t)), erro: null, carregando: false }))
      .catch((e: Error) => vivo && setEstado({ dados: null, erro: e.message, carregando: false }))
    return () => {
      vivo = false
    }
  }, [chave])
  return estado
}

export type Indice = {
  gerado_em: string
  data_base: string
  conjuntos: { nome: string; descricao: string; simulado: boolean }[]
  ativos: string[]
}
