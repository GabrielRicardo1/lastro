import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Abas, Cartao, Estado, Kpi, SeloSimulado, Segmentado } from '../componentes/base'
import { useLargura } from '../componentes/graficos/comum'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { Rico } from '../i18n/Rico'
import { MARCA, SERIES } from '../lib/cores'
import { useJson, useTabela, type Indice } from '../lib/dados'
import { data, inteiro, num, pct } from '../lib/formato'

type Aba = 'fontes' | 'linhagem' | 'metricas' | 'qualidade' | 'limites'

export default function Metodo() {
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) ?? 'fontes'
  const { t } = useI18n()
  return (
    <>
      <Cabecalho titulo={t.metodo.titulo} descricao={t.metodo.descricao} />
      <Abas
        abas={(['fontes', 'linhagem', 'metricas', 'qualidade', 'limites'] as const).map((valor) => ({ valor, rotulo: t.metodo.abas[valor] }))}
        valor={aba}
        onChange={(v) => setBusca({ aba: v }, { replace: true })}
      />
      {aba === 'fontes' && <Fontes />}
      {aba === 'linhagem' && <Linhagem />}
      {aba === 'metricas' && <Metricas />}
      {aba === 'qualidade' && <Qualidade />}
      {aba === 'limites' && <Limites />}
    </>
  )
}

function Fontes() {
  const exec = useTabela('metodo/execucoes')
  const indice = useJson<Indice>('indice')
  const { t } = useI18n()
  const M = t.metodo
  const cols: Coluna[] = [
    { chave: 'tarefa', titulo: M.tarefa, render: (l) => <code className="pequeno">{l.tarefa}</code> },
    { chave: 'fonte', titulo: M.fonte, valor: (l) => cat(l.fonte), render: (l) => cat(l.fonte) },
    { chave: 'destino', titulo: M.destino, render: (l) => <code className="pequeno">{l.destino}</code> },
    { chave: 'fim', titulo: M.concluida, render: (l) => <span className="fraco">{String(l.fim).replace('T', ' ').slice(0, 16)}</span> },
    { chave: 'linhas', titulo: M.linhas, numero: true, render: (l) => inteiro(l.linhas) },
  ]
  return (
    <div className="grade">
      <Cartao className="c6" titulo={M.fontesTitulo} sub={M.fontesSub}>
        <table className="tabela">
          <tbody>
            {M.fontes.map((f, i) => (
              <tr key={f.fonte}>
                <td style={{ whiteSpace: 'normal', width: 170 }}>
                  <b>{f.fonte}</b> {i === M.fontes.length - 1 && <SeloSimulado />}
                </td>
                <td className="medio" style={{ whiteSpace: 'normal' }}>{f.uso}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <Cartao className="c6" titulo={M.comoChegam}>
        <ol className="lista-simples">
          {M.etapas.map((e) => (
            <li key={e}><Rico texto={e} /></li>
          ))}
        </ol>
        {indice.dados && (
          <div className="linha-kpis espaco-acima" style={{ marginBottom: 0 }}>
            <Kpi rotulo={M.dataBase} valor={data(indice.dados.data_base)} />
            <Kpi rotulo={M.ativos} valor={indice.dados.ativos.length} />
            <Kpi rotulo={M.conjuntos} valor={indice.dados.conjuntos.length} />
          </div>
        )}
      </Cartao>
      <Cartao className="c12" titulo={M.ultimaExecucao} sub={M.ultimaExecucaoSub}>
        <Estado estado={exec}>{(ls) => <Tabela linhas={ls} colunas={cols} />}</Estado>
      </Cartao>
    </div>
  )
}

// -------------------------------------------------------------- linhagem
type No = { id: string; nome: string; tipo: string; camada: string; descricao: string; tags: string[]; materializacao: string | null; testes: number }
type Grafo = { nos: No[]; arestas: { de: string; para: string }[]; total_testes: number }

const COLUNAS = ['fonte', 'staging', 'intermediate', 'core', 'consumo']

function dominio(n: No) {
  if (n.nome.startsWith('quant.')) return 'quant'
  if (n.nome.startsWith('simulado.') || n.tags.includes('pos_simulacao') || n.nome === 'alocacao_perfil') return 'simulado'
  return 'mercado'
}

function Linhagem() {
  const g = useJson<Grafo>('metodo/linhagem_dbt')
  return <Estado estado={g}>{(d) => <GrafoLinhagem g={d} />}</Estado>
}

function GrafoLinhagem({ g }: { g: Grafo }) {
  const [ref, largura] = useLargura()
  const [dom, setDom] = useState('mercado')
  const [foco, setFoco] = useState<string | null>(null)
  const { t } = useI18n()
  const M = t.metodo

  const { pos, nos, arestas, altura } = useMemo(() => {
    const nos = g.nos.filter((n) => dom === 'tudo' || dominio(n) === dom)
    const ids = new Set(nos.map((n) => n.id))
    const arestas = g.arestas.filter((a) => ids.has(a.de) && ids.has(a.para))
    const pais = new Map<string, string[]>()
    for (const a of arestas) pais.set(a.para, [...(pais.get(a.para) ?? []), a.de])
    const col = (n: No) => Math.max(0, COLUNAS.indexOf(n.camada === 'referencia' ? 'fonte' : n.camada))
    const pos = new Map<string, { c: number; i: number }>()
    for (let c = 0; c < COLUNAS.length; c++) {
      const daCol = nos.filter((n) => col(n) === c)
      // baricentro dos pais já posicionados, para cruzar menos arestas
      const bari = (n: No) => {
        const ps = (pais.get(n.id) ?? []).map((p) => pos.get(p)).filter(Boolean) as { c: number; i: number }[]
        return ps.length ? ps.reduce((a, p) => a + p.i, 0) / ps.length : c === 0 ? (n.tipo === 'seed' ? 1000 : 0) : 999
      }
      daCol.sort((a, b) => bari(a) - bari(b) || a.nome.localeCompare(b.nome)).forEach((n, i) => pos.set(n.id, { c, i }))
    }
    const maxLinhas = Math.max(...COLUNAS.map((_, c) => nos.filter((n) => col(n) === c).length))
    return { pos, nos, arestas, altura: maxLinhas * 19 + 40 }
  }, [g, dom])

  const relacionados = useMemo(() => {
    if (!foco) return null
    const s = new Set([foco])
    const andar = (dir: 'de' | 'para') => {
      let fronteira = [foco]
      while (fronteira.length) {
        const prox: string[] = []
        for (const a of arestas) {
          const [orig, dest] = dir === 'para' ? [a.de, a.para] : [a.para, a.de]
          if (fronteira.includes(orig) && !s.has(dest)) {
            s.add(dest)
            prox.push(dest)
          }
        }
        fronteira = prox
      }
    }
    andar('para')
    andar('de')
    return s
  }, [foco, arestas])

  const lc = largura / COLUNAS.length
  const larguraNo = Math.min(200, lc - 26)
  const xy = (id: string) => {
    const p = pos.get(id)!
    return { x: p.c * lc + 4, y: 30 + p.i * 19 }
  }
  const noFoco = nos.find((n) => n.id === foco)
  const totalTestes = nos.reduce((a, n) => a + n.testes, 0)

  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={M.modelosDbt} valor={g.nos.filter((n) => n.tipo === 'model').length} />
        <Kpi rotulo={M.fontesKpi} valor={g.nos.filter((n) => n.tipo === 'source').length} detalhe={M.seeds(g.nos.filter((n) => n.tipo === 'seed').length)} />
        <Kpi rotulo={M.testesDados} valor={g.total_testes} detalhe={M.testesDetalhe} />
      </div>
      <Cartao
        className="c12"
        titulo={M.grafo}
        sub={M.grafoSub}
        acoes={
          <Segmentado
            opcoes={(['mercado', 'simulado', 'quant', 'tudo'] as const).map((valor) => ({ valor, rotulo: M.dominios[valor] }))}
            valor={dom}
            onChange={(v) => {
              setDom(v)
              setFoco(null)
            }}
          />
        }
        nota={
          noFoco ? (
            <>
              <b>{noFoco.nome}</b> · {noFoco.tipo}
              {noFoco.materializacao ? `, ${noFoco.materializacao}` : ''} · {M.testes(noFoco.testes)}{noFoco.descricao ? ` · ${noFoco.descricao}` : ''}
            </>
          ) : (
            M.resumoGrafo(nos.length, arestas.length, totalTestes)
          )
        }
      >
        <div ref={ref} className="grafico">
          {largura > 0 && (
            <svg width={largura} height={altura} onMouseLeave={() => setFoco(null)}>
              {COLUNAS.map((c, i) => (
                <text key={c} x={i * lc + 4} y={12} style={{ fill: 'var(--texto-3)', fontSize: 11, letterSpacing: '0.04em' }}>
                  {M.colunas[c].toUpperCase()}
                </text>
              ))}
              {arestas.map((a, k) => {
                const o = xy(a.de), d = xy(a.para)
                const x1 = o.x + larguraNo, y1 = o.y + 7, x2 = d.x, y2 = d.y + 7
                const ativa = relacionados ? relacionados.has(a.de) && relacionados.has(a.para) : false
                const meio = (x1 + x2) / 2
                return (
                  <path
                    key={k}
                    d={`M${x1},${y1} C${meio},${y1} ${meio},${y2} ${x2},${y2}`}
                    fill="none"
                    stroke={ativa ? MARCA : 'var(--borda-forte)'}
                    strokeWidth={ativa ? 1.4 : 1}
                    opacity={relacionados && !ativa ? 0.15 : 0.8}
                  />
                )
              })}
              {nos.map((n) => {
                const { x, y } = xy(n.id)
                const apagado = relacionados && !relacionados.has(n.id)
                const cor = n.tipo === 'source' ? SERIES[0] : n.tipo === 'seed' ? SERIES[3] : n.testes > 0 ? SERIES[2] : 'var(--texto-3)'
                return (
                  <g key={n.id} onMouseEnter={() => setFoco(n.id)} opacity={apagado ? 0.25 : 1} style={{ cursor: 'default' }}>
                    <rect x={x} y={y} width={larguraNo} height={15} rx={4} fill="var(--superficie-2)" stroke={foco === n.id ? MARCA : 'var(--borda)'} />
                    <circle cx={x + 8} cy={y + 7.5} r={3} fill={cor} />
                    <text x={x + 16} y={y + 11} style={{ fontSize: 10.5, fill: 'var(--texto)' }}>
                      {n.nome.length > larguraNo / 6.2 ? n.nome.slice(0, Math.floor(larguraNo / 6.2) - 1) + '…' : n.nome}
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
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- métricas
function Metricas() {
  const { t } = useI18n()
  return (
    <div className="grade">
      {t.metodo.metricas.map((g) => (
        <Cartao key={g.grupo} className="c6" titulo={g.grupo}>
          <dl className="dicionario">
            {g.itens.map(([nome, d]) => (
              <div key={nome}>
                <dt>{nome}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </Cartao>
      ))}
    </div>
  )
}

// ------------------------------------------------------------- conciliação
function Qualidade() {
  const q = useTabela('mercado/qualidade')
  const { t } = useI18n()
  const M = t.metodo
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'status', titulo: M.status, valor: (l) => cat(l.status), render: (l) => <span className={`selo ${l.status === 'conciliado' ? 'selo-ok' : l.status === 'divergente' ? 'selo-alerta' : 'selo-real'}`}>{cat(l.status)}</span> },
    { chave: 'pregoes', titulo: M.pregoes, numero: true, render: (l) => inteiro(l.pregoes) },
    { chave: 'cagr_b3', titulo: M.cagrB3, numero: true, render: (l) => pct(l.cagr_b3, 2) },
    { chave: 'cagr_yahoo', titulo: M.cagrYahoo, numero: true, render: (l) => pct(l.cagr_yahoo, 2) },
    { chave: 'diferenca_cagr', titulo: M.diferenca, numero: true, render: (l) => pct(l.diferenca_cagr, 2) },
    { chave: 'correlacao_diaria', titulo: M.correlDiaria, numero: true, render: (l) => num(l.correlacao_diaria, 3) },
    { chave: 'dias_divergentes', titulo: M.diasDivergentes, numero: true, render: (l) => l.dias_divergentes },
    { chave: 'explicacao', titulo: M.explicacao, render: (l) => <span className="medio" style={{ whiteSpace: 'normal', display: 'block', minWidth: 320 }}>{cat(l.explicacao) ?? '-'}</span> },
  ]
  return (
    <Cartao
      titulo={M.conciliacao}
      sub={M.conciliacaoSub}
    >
      <Estado estado={q}>
        {(ls) => (
          <>
            <p className="cartao-nota" style={{ marginTop: 0 }}>
              {M.batem(ls.filter((l) => l.status === 'conciliado').length, ls.length)}
            </p>
            <Tabela linhas={ls} colunas={cols} ordemInicial={{ chave: 'diferenca_cagr', desc: true }} porPagina={20} nomeCsv="lastro_conciliacao" />
          </>
        )}
      </Estado>
    </Cartao>
  )
}

// -------------------------------------------------------------- limitações
function Limites() {
  const { t } = useI18n()
  const M = t.metodo
  return (
    <div className="grade">
      <Cartao className="c6" titulo={M.limitacoes}>
        <ul className="lista-simples">
          {M.limites.map((l) => (
            <li key={l}>
              <Rico texto={l} pecas={{ selo: <SeloSimulado /> }} />
            </li>
          ))}
        </ul>
      </Cartao>
      <Cartao className="c6" titulo={M.creditos}>
        <div className="texto">
          {M.creditosTexto.map((p) => (
            <p key={p}>
              <Rico texto={p} />
            </p>
          ))}
        </div>
      </Cartao>
    </div>
  )
}
