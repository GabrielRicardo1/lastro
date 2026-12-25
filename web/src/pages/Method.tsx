import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Tabs, Card, State, Kpi, SimulatedBadge, Segmented } from '../components/base'
import { useWidth } from '../components/charts/common'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { RichText } from '../i18n/RichText'
import { BRAND, SERIES } from '../lib/colors'
import { useJson, useTable, type Index } from '../lib/data'
import { date, integer, num, pct } from '../lib/format'

type Tab = 'fontes' | 'linhagem' | 'metricas' | 'qualidade' | 'limites'

export default function Method() {
  const [search, setSearch] = useSearchParams()
  const tab = (search.get('aba') as Tab) ?? 'fontes'
  const { t } = useI18n()
  return (
    <>
      <Header titulo={t.metodo.titulo} descricao={t.metodo.descricao} />
      <Tabs
        abas={(['fontes', 'linhagem', 'metricas', 'qualidade', 'limites'] as const).map((valor) => ({ valor, rotulo: t.metodo.abas[valor] }))}
        valor={tab}
        onChange={(v) => setSearch({ aba: v }, { replace: true })}
      />
      {tab === 'fontes' && <Sources />}
      {tab === 'linhagem' && <Lineage />}
      {tab === 'metricas' && <Metrics />}
      {tab === 'qualidade' && <Quality />}
      {tab === 'limites' && <Limitations />}
    </>
  )
}

function Sources() {
  const exec = useTable('metodo/execucoes')
  const index = useJson<Index>('indice')
  const { t } = useI18n()
  const M = t.metodo
  const cols: Column[] = [
    { chave: 'tarefa', titulo: M.tarefa, render: (l) => <code className="pequeno">{l.tarefa}</code> },
    { chave: 'fonte', titulo: M.fonte, valor: (l) => cat(l.fonte), render: (l) => cat(l.fonte) },
    { chave: 'destino', titulo: M.destino, render: (l) => <code className="pequeno">{l.destino}</code> },
    { chave: 'fim', titulo: M.concluida, render: (l) => <span className="fraco">{String(l.fim).replace('T', ' ').slice(0, 16)}</span> },
    { chave: 'linhas', titulo: M.linhas, numero: true, render: (l) => integer(l.linhas) },
  ]
  return (
    <div className="grade">
      <Card className="c6" titulo={M.fontesTitulo} sub={M.fontesSub}>
        <table className="tabela">
          <tbody>
            {M.fontes.map((f, i) => (
              <tr key={f.fonte}>
                <td style={{ whiteSpace: 'normal', width: 170 }}>
                  <b>{f.fonte}</b> {i === M.fontes.length - 1 && <SimulatedBadge />}
                </td>
                <td className="medio" style={{ whiteSpace: 'normal' }}>{f.uso}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="c6" titulo={M.comoChegam}>
        <ol className="lista-simples">
          {M.etapas.map((e) => (
            <li key={e}><RichText texto={e} /></li>
          ))}
        </ol>
        {index.dados && (
          <div className="linha-kpis espaco-acima" style={{ marginBottom: 0 }}>
            <Kpi rotulo={M.dataBase} valor={date(index.dados.data_base)} />
            <Kpi rotulo={M.ativos} valor={index.dados.ativos.length} />
            <Kpi rotulo={M.conjuntos} valor={index.dados.conjuntos.length} />
          </div>
        )}
      </Card>
      <Card className="c12" titulo={M.ultimaExecucao} sub={M.ultimaExecucaoSub}>
        <State estado={exec}>{(ls) => <Table linhas={ls} colunas={cols} />}</State>
      </Card>
    </div>
  )
}

// --------------------------------------------------------------- lineage
type TreeNode = { id: string; nome: string; tipo: string; camada: string; descricao: string; tags: string[]; materializacao: string | null; testes: number }
type Graph = { nos: TreeNode[]; arestas: { de: string; para: string }[]; total_testes: number }

const COLUMNS = ['fonte', 'staging', 'intermediate', 'core', 'consumo']

function domain(n: TreeNode) {
  if (n.nome.startsWith('quant.')) return 'quant'
  if (n.nome.startsWith('simulado.') || n.tags.includes('pos_simulacao') || n.nome === 'alocacao_perfil') return 'simulado'
  return 'mercado'
}

function Lineage() {
  const g = useJson<Graph>('metodo/linhagem_dbt')
  return <State estado={g}>{(d) => <LineageGraph g={d} />}</State>
}

function LineageGraph({ g }: { g: Graph }) {
  const [ref, width] = useWidth()
  const [dom, setDom] = useState('mercado')
  const [focused, setFocused] = useState<string | null>(null)
  const { t } = useI18n()
  const M = t.metodo

  const { pos, nos, arestas, altura } = useMemo(() => {
    const nos = g.nos.filter((n) => dom === 'tudo' || domain(n) === dom)
    const ids = new Set(nos.map((n) => n.id))
    const arestas = g.arestas.filter((a) => ids.has(a.de) && ids.has(a.para))
    const parents = new Map<string, string[]>()
    for (const a of arestas) parents.set(a.para, [...(parents.get(a.para) ?? []), a.de])
    const col = (n: TreeNode) => Math.max(0, COLUMNS.indexOf(n.camada === 'referencia' ? 'fonte' : n.camada))
    const pos = new Map<string, { c: number; i: number }>()
    for (let c = 0; c < COLUMNS.length; c++) {
      const inCol = nos.filter((n) => col(n) === c)
      // barycenter of the parents already placed, so fewer edges cross
      const bari = (n: TreeNode) => {
        const ps = (parents.get(n.id) ?? []).map((p) => pos.get(p)).filter(Boolean) as { c: number; i: number }[]
        return ps.length ? ps.reduce((a, p) => a + p.i, 0) / ps.length : c === 0 ? (n.tipo === 'seed' ? 1000 : 0) : 999
      }
      inCol.sort((a, b) => bari(a) - bari(b) || a.nome.localeCompare(b.nome)).forEach((n, i) => pos.set(n.id, { c, i }))
    }
    const maxRows = Math.max(...COLUMNS.map((_, c) => nos.filter((n) => col(n) === c).length))
    return { pos, nos, arestas, altura: maxRows * 19 + 40 }
  }, [g, dom])

  const related = useMemo(() => {
    if (!focused) return null
    const s = new Set([focused])
    const walk = (dir: 'de' | 'para') => {
      let frontier = [focused]
      while (frontier.length) {
        const next: string[] = []
        for (const a of arestas) {
          const [orig, dest] = dir === 'para' ? [a.de, a.para] : [a.para, a.de]
          if (frontier.includes(orig) && !s.has(dest)) {
            s.add(dest)
            next.push(dest)
          }
        }
        frontier = next
      }
    }
    walk('para')
    walk('de')
    return s
  }, [focused, arestas])

  const lc = width / COLUMNS.length
  const nodeWidth = Math.min(200, lc - 26)
  const xy = (id: string) => {
    const p = pos.get(id)!
    return { x: p.c * lc + 4, y: 30 + p.i * 19 }
  }
  const focusNode = nos.find((n) => n.id === focused)
  const totalTests = nos.reduce((a, n) => a + n.testes, 0)

  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={M.modelosDbt} valor={g.nos.filter((n) => n.tipo === 'model').length} />
        <Kpi rotulo={M.fontesKpi} valor={g.nos.filter((n) => n.tipo === 'source').length} detalhe={M.seeds(g.nos.filter((n) => n.tipo === 'seed').length)} />
        <Kpi rotulo={M.testesDados} valor={g.total_testes} detalhe={M.testesDetalhe} />
      </div>
      <Card
        className="c12"
        titulo={M.grafo}
        sub={M.grafoSub}
        acoes={
          <Segmented
            opcoes={(['mercado', 'simulado', 'quant', 'tudo'] as const).map((valor) => ({ valor, rotulo: M.dominios[valor] }))}
            valor={dom}
            onChange={(v) => {
              setDom(v)
              setFocused(null)
            }}
          />
        }
        nota={
          focusNode ? (
            <>
              <b>{focusNode.nome}</b> · {focusNode.tipo}
              {focusNode.materializacao ? `, ${focusNode.materializacao}` : ''} · {M.testes(focusNode.testes)}{focusNode.descricao ? ` · ${focusNode.descricao}` : ''}
            </>
          ) : (
            M.resumoGrafo(nos.length, arestas.length, totalTests)
          )
        }
      >
        <div ref={ref} className="grafico">
          {width > 0 && (
            <svg width={width} height={altura} onMouseLeave={() => setFocused(null)}>
              <title>{M.resumoGrafo(nos.length, arestas.length, totalTests)}</title>
              {COLUMNS.map((c, i) => (
                <text key={c} x={i * lc + 4} y={12} style={{ fill: 'var(--texto-3)', fontSize: 11, letterSpacing: '0.04em' }}>
                  {M.colunas[c].toUpperCase()}
                </text>
              ))}
              {arestas.map((a, k) => {
                const o = xy(a.de), d = xy(a.para)
                const x1 = o.x + nodeWidth, y1 = o.y + 7, x2 = d.x, y2 = d.y + 7
                const active = related ? related.has(a.de) && related.has(a.para) : false
                const mid = (x1 + x2) / 2
                return (
                  <path
                    key={k}
                    d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                    fill="none"
                    stroke={active ? BRAND : 'var(--borda-forte)'}
                    strokeWidth={active ? 1.4 : 1}
                    opacity={related && !active ? 0.15 : 0.8}
                  />
                )
              })}
              {nos.map((n) => {
                const { x, y } = xy(n.id)
                const faded = related && !related.has(n.id)
                const cor = n.tipo === 'source' ? SERIES[0] : n.tipo === 'seed' ? SERIES[3] : n.testes > 0 ? SERIES[2] : 'var(--texto-3)'
                return (
                  <g key={n.id} onMouseEnter={() => setFocused(n.id)} opacity={faded ? 0.25 : 1} style={{ cursor: 'default' }}>
                    <rect x={x} y={y} width={nodeWidth} height={15} rx={4} fill="var(--superficie-2)" stroke={focused === n.id ? BRAND : 'var(--borda)'} />
                    <circle cx={x + 8} cy={y + 7.5} r={3} fill={cor} />
                    <text x={x + 16} y={y + 11} style={{ fontSize: 10.5, fill: 'var(--texto)' }}>
                      {n.nome.length > nodeWidth / 6.2 ? n.nome.slice(0, Math.floor(nodeWidth / 6.2) - 1) + '…' : n.nome}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
        </div>
        <div className="legenda espaco-acima">
          <span><i className="marcador" style={{ background: SERIES[0], borderRadius: 4 }} /> {M.legendaFonte}</span>
          <span><i className="marcador" style={{ background: SERIES[3], borderRadius: 4 }} /> {M.legendaSeed}</span>
          <span><i className="marcador" style={{ background: SERIES[2], borderRadius: 4 }} /> {M.legendaComTestes}</span>
          <span><i className="marcador" style={{ background: 'var(--texto-3)', borderRadius: 4 }} /> {M.legendaSemTeste}</span>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ metrics
function Metrics() {
  const { t } = useI18n()
  return (
    <div className="grade">
      {t.metodo.metricas.map((g) => (
        <Card key={g.grupo} className="c6" titulo={g.grupo}>
          <dl className="dicionario">
            {g.itens.map(([name, d]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
    </div>
  )
}

// ----------------------------------------------------------- reconciliation
function Quality() {
  const q = useTable('mercado/qualidade')
  const { t } = useI18n()
  const M = t.metodo
  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'status', titulo: M.status, valor: (l) => cat(l.status), render: (l) => <span className={`selo ${l.status === 'conciliado' ? 'selo-ok' : l.status === 'divergente' ? 'selo-alerta' : 'selo-real'}`}>{cat(l.status)}</span> },
    { chave: 'pregoes', titulo: M.pregoes, numero: true, render: (l) => integer(l.pregoes) },
    { chave: 'cagr_b3', titulo: M.cagrB3, numero: true, render: (l) => pct(l.cagr_b3, 2) },
    { chave: 'cagr_yahoo', titulo: M.cagrYahoo, numero: true, render: (l) => pct(l.cagr_yahoo, 2) },
    { chave: 'diferenca_cagr', titulo: M.diferenca, numero: true, render: (l) => pct(l.diferenca_cagr, 2) },
    { chave: 'correlacao_diaria', titulo: M.correlDiaria, numero: true, render: (l) => num(l.correlacao_diaria, 3) },
    { chave: 'dias_divergentes', titulo: M.diasDivergentes, numero: true, render: (l) => l.dias_divergentes },
    { chave: 'explicacao', titulo: M.explicacao, render: (l) => <span className="medio" style={{ whiteSpace: 'normal', display: 'block', minWidth: 320 }}>{cat(l.explicacao) ?? '-'}</span> },
  ]
  return (
    <Card
      titulo={M.conciliacao}
      sub={M.conciliacaoSub}
    >
      <State estado={q}>
        {(ls) => (
          <>
            <p className="cartao-nota" style={{ marginTop: 0 }}>
              {M.batem(ls.filter((l) => l.status === 'conciliado').length, ls.length)}
            </p>
            <Table linhas={ls} colunas={cols} ordemInicial={{ chave: 'diferenca_cagr', desc: true }} porPagina={20} nomeCsv="lastro_conciliacao" />
          </>
        )}
      </State>
    </Card>
  )
}

// -------------------------------------------------------------- limitations
function Limitations() {
  const { t } = useI18n()
  const M = t.metodo
  return (
    <div className="grade">
      <Card className="c6" titulo={M.limitacoes}>
        <ul className="lista-simples">
          {M.limites.map((l) => (
            <li key={l}>
              <RichText texto={l} pecas={{ selo: <SimulatedBadge /> }} />
            </li>
          ))}
        </ul>
      </Card>
      <Card className="c6" titulo={M.creditos}>
        <div className="texto">
          {M.creditosTexto.map((p) => (
            <p key={p}>
              <RichText texto={p} />
            </p>
          ))}
        </div>
      </Card>
    </div>
  )
}
