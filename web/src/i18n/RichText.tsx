// Dictionary text with minimal markup: **strong**, __bold__, //italic//,
// `code` and {piece} (a component passed in `pecas`).
import { Fragment, type ReactNode } from 'react'

const TOKEN = /(\*\*[^*]+\*\*|__[^_]+__|\/\/[^/]+\/\/|`[^`]+`|\{[a-z]+\})/g

export function RichText({ texto, pecas }: { texto: string; pecas?: Record<string, ReactNode> }) {
  return (
    <>
      {texto.split(TOKEN).map((p, i) => {
        if (!p) return null
        const inner = p.slice(2, -2)
        if (p.startsWith('**')) return <strong key={i}>{inner}</strong>
        if (p.startsWith('__')) return <b key={i}>{inner}</b>
        if (p.startsWith('//')) return <i key={i}>{inner}</i>
        if (p.startsWith('`')) return <code key={i}>{p.slice(1, -1)}</code>
        if (p.startsWith('{') && pecas?.[p.slice(1, -1)] !== undefined) return <Fragment key={i}>{pecas[p.slice(1, -1)]}</Fragment>
        return <Fragment key={i}>{p}</Fragment>
      })}
    </>
  )
}
