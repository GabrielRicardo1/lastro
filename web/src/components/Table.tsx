import { useMemo, useState, type ReactNode } from 'react'
import { download } from '../lib/portfolio'
import { useI18n } from '../i18n/context'
import { currentLanguage, locale } from '../i18n/state'
import type { Row } from '../lib/data'
import { integer } from '../lib/format'
import { ScrollRegion } from './base'

export type Column<T extends Row = Row> = {
  chave: string
  titulo: ReactNode
  numero?: boolean
  render?: (l: T) => ReactNode
  valor?: (l: T) => unknown // used for sorting and for the CSV
  titulo_csv?: string
  dica?: string
  largura?: number
}

const isNil = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && !isFinite(v))

/** Sorts in the requested direction, always with nulls last. */
function compare(a: unknown, b: unknown, dir: number) {
  if (isNil(a) || isNil(b)) return isNil(a) === isNil(b) ? 0 : isNil(a) ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return dir * (a - b)
  return dir * String(a).localeCompare(String(b), locale())
}

export function Table<T extends Row>(props: {
  linhas: T[]
  colunas: Column<T>[]
  ordemInicial?: { chave: string; desc?: boolean }
  aoClicar?: (l: T) => void
  porPagina?: number
  nomeCsv?: string
  alturaMax?: boolean
  chaveLinha?: (l: T, i: number) => string
  /** Accessible name of the scroll area; defaults to the enclosing card title. */
  rotulo?: string
}) {
  const { t } = useI18n()
  const [ordem, setOrder] = useState(props.ordemInicial ?? null)
  const [page, setPage] = useState(0)

  const sorted = useMemo(() => {
    if (!ordem) return props.linhas
    const col = props.colunas.find((c) => c.chave === ordem.chave)
    const val = col?.valor ?? ((l: T) => l[ordem.chave])
    const dir = ordem.desc ? -1 : 1
    return [...props.linhas].sort((a, b) => compare(val(a), val(b), dir))
  }, [props.linhas, props.colunas, ordem])

  const perPage = props.porPagina ?? 0
  const pages = perPage ? Math.max(1, Math.ceil(sorted.length / perPage)) : 1
  const visible = perPage ? sorted.slice(page * perPage, (page + 1) * perPage) : sorted

  function exportCsv() {
    // PT: ; and decimal comma (Excel in Portuguese); EN: , and decimal point
    const en = currentLanguage() === 'en'
    const sep = en ? ',' : ';'
    const headers = props.colunas.map((c) => c.titulo_csv ?? (typeof c.titulo === 'string' ? c.titulo : c.chave))
    const linhas = sorted.map((l) =>
      props.colunas
        .map((c) => {
          const v = c.valor ? c.valor(l) : l[c.chave]
          if (v === null || v === undefined) return ''
          return typeof v === 'number' ? (en ? String(v) : String(v).replace('.', ',')) : `"${String(v).replace(/"/g, '""')}"`
        })
        .join(sep),
    )
    download(`${props.nomeCsv ?? 'lastro'}.csv`, [headers.join(sep), ...linhas].join('\n'))
  }

  return (
    <div>
      <ScrollRegion className={`tabela-envoltorio ${props.alturaMax ? 'alta-max' : ''}`} rotulo={props.rotulo}>
        <table className="tabela">
          <thead>
            <tr>
              {props.colunas.map((c) => (
                <th
                  key={c.chave}
                  className={`ordenavel ${c.numero ? 'direita' : ''}`}
                  title={c.dica}
                  style={c.largura ? { width: c.largura } : undefined}
                  onClick={() => {
                    setPage(0)
                    setOrder((o) => (o?.chave === c.chave ? { chave: c.chave, desc: !o.desc } : { chave: c.chave, desc: !!c.numero }))
                  }}
                  aria-sort={ordem?.chave === c.chave ? (ordem.desc ? 'descending' : 'ascending') : 'none'}
                >
                  {c.titulo}
                  {ordem?.chave === c.chave && <span className="seta">{ordem.desc ? '↓' : '↑'}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((l, i) => (
              <tr
                key={props.chaveLinha ? props.chaveLinha(l, i) : i}
                className={props.aoClicar ? 'clicavel' : ''}
                onClick={props.aoClicar ? () => props.aoClicar!(l) : undefined}
              >
                {props.colunas.map((c) => (
                  <td key={c.chave} className={c.numero ? 'direita' : ''}>
                    {c.render ? c.render(l) : String(l[c.chave] ?? '-')}
                  </td>
                ))}
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={props.colunas.length} className="fraco" style={{ textAlign: 'center', padding: 24 }}>
                  {t.tabela.nenhuma}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </ScrollRegion>
      <div className="tabela-rodape">
        <span className="num">{t.tabela.linhas(integer(sorted.length))}</span>
        {perPage > 0 && pages > 1 && (
          <span className="num">
            <button className="botao fantasma" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              {t.tabela.anterior}
            </button>{' '}
            {t.tabela.pagina(page + 1, pages)}{' '}
            <button className="botao fantasma" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
              {t.tabela.proxima}
            </button>
          </span>
        )}
        <div className="acoes">
          <button className="botao fantasma" onClick={exportCsv} title={t.tabela.exportarDica}>
            {t.tabela.exportar}
          </button>
        </div>
      </div>
    </div>
  )
}
