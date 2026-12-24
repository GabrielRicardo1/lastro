// Texto do dicionário com marcação mínima: **forte**, __negrito__, //itálico//,
// `código` e {peça} (um componente passado em `pecas`).
import { Fragment, type ReactNode } from 'react'

const TOKEN = /(\*\*[^*]+\*\*|__[^_]+__|\/\/[^/]+\/\/|`[^`]+`|\{[a-z]+\})/g

export function Rico({ texto, pecas }: { texto: string; pecas?: Record<string, ReactNode> }) {
  return (
    <>
      {texto.split(TOKEN).map((p, i) => {
        if (!p) return null
        const miolo = p.slice(2, -2)
        if (p.startsWith('**')) return <strong key={i}>{miolo}</strong>
        if (p.startsWith('__')) return <b key={i}>{miolo}</b>
        if (p.startsWith('//')) return <i key={i}>{miolo}</i>
        if (p.startsWith('`')) return <code key={i}>{p.slice(1, -1)}</code>
        if (p.startsWith('{') && pecas?.[p.slice(1, -1)] !== undefined) return <Fragment key={i}>{pecas[p.slice(1, -1)]}</Fragment>
        return <Fragment key={i}>{p}</Fragment>
      })}
    </>
  )
}
