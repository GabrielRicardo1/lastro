import { useMemo, useState, type ReactNode } from 'react'
import { baixar } from '../lib/carteira'
import { useI18n } from '../i18n/contexto'
import { idiomaAtual, locale } from '../i18n/estado'
import type { Linha } from '../lib/dados'
import { inteiro } from '../lib/formato'

export type Coluna<T extends Linha = Linha> = {
  chave: string
  titulo: ReactNode
  numero?: boolean
  render?: (l: T) => ReactNode
  valor?: (l: T) => unknown // usado para ordenar e para o CSV
  titulo_csv?: string
  dica?: string
  largura?: number
}

const nulo = (v: unknown) => v === null || v === undefined || (typeof v === 'number' && !isFinite(v))

/** Ordena na direção pedida, sempre com os nulos no fim. */
function comparar(a: unknown, b: unknown, dir: number) {
  if (nulo(a) || nulo(b)) return nulo(a) === nulo(b) ? 0 : nulo(a) ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return dir * (a - b)
  return dir * String(a).localeCompare(String(b), locale())
}

export function Tabela<T extends Linha>(props: {
  linhas: T[]
  colunas: Coluna<T>[]
  ordemInicial?: { chave: string; desc?: boolean }
  aoClicar?: (l: T) => void
  porPagina?: number
  nomeCsv?: string
  alturaMax?: boolean
  chaveLinha?: (l: T, i: number) => string
}) {
  const { t } = useI18n()
  const [ordem, setOrdem] = useState(props.ordemInicial ?? null)
  const [pagina, setPagina] = useState(0)

  const ordenadas = useMemo(() => {
    if (!ordem) return props.linhas
    const col = props.colunas.find((c) => c.chave === ordem.chave)
    const val = col?.valor ?? ((l: T) => l[ordem.chave])
    const dir = ordem.desc ? -1 : 1
    return [...props.linhas].sort((a, b) => comparar(val(a), val(b), dir))
  }, [props.linhas, props.colunas, ordem])

  const porPagina = props.porPagina ?? 0
  const paginas = porPagina ? Math.max(1, Math.ceil(ordenadas.length / porPagina)) : 1
  const visiveis = porPagina ? ordenadas.slice(pagina * porPagina, (pagina + 1) * porPagina) : ordenadas

  function exportar() {
    // PT: ; e vírgula decimal (Excel em português); EN: , e ponto
    const en = idiomaAtual() === 'en'
    const sep = en ? ',' : ';'
    const cab = props.colunas.map((c) => c.titulo_csv ?? (typeof c.titulo === 'string' ? c.titulo : c.chave))
    const linhas = ordenadas.map((l) =>
      props.colunas
        .map((c) => {
          const v = c.valor ? c.valor(l) : l[c.chave]
          if (v === null || v === undefined) return ''
          return typeof v === 'number' ? (en ? String(v) : String(v).replace('.', ',')) : `"${String(v).replace(/"/g, '""')}"`
        })
        .join(sep),
    )
    baixar(`${props.nomeCsv ?? 'lastro'}.csv`, [cab.join(sep), ...linhas].join('\n'))
  }

  return (
    <div>
      <div className={`tabela-envoltorio ${props.alturaMax ? 'alta-max' : ''}`}>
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
                    setPagina(0)
                    setOrdem((o) => (o?.chave === c.chave ? { chave: c.chave, desc: !o.desc } : { chave: c.chave, desc: !!c.numero }))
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
            {visiveis.map((l, i) => (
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
            {!visiveis.length && (
              <tr>
                <td colSpan={props.colunas.length} className="fraco" style={{ textAlign: 'center', padding: 24 }}>
                  {t.tabela.nenhuma}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="tabela-rodape">
        <span className="num">{t.tabela.linhas(inteiro(ordenadas.length))}</span>
        {porPagina > 0 && paginas > 1 && (
          <span className="num">
            <button className="botao fantasma" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>
              {t.tabela.anterior}
            </button>{' '}
            {t.tabela.pagina(pagina + 1, paginas)}{' '}
            <button className="botao fantasma" disabled={pagina >= paginas - 1} onClick={() => setPagina((p) => p + 1)}>
              {t.tabela.proxima}
            </button>
          </span>
        )}
        <div className="acoes">
          <button className="botao fantasma" onClick={exportar} title={t.tabela.exportarDica}>
            {t.tabela.exportar}
          </button>
        </div>
      </div>
    </div>
  )
}
