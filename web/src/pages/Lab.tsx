import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Tabs, Card, State, Kpi, Segmented, Var, ScrollRegion } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { Bars, HBars, Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat, dict } from '../i18n/state'
import { RichText } from '../i18n/RichText'
import { diverging, BRAND, NEUTRAL, SERIES } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { date, integer, num, pct } from '../lib/format'
import { groupBy, points, sum } from '../lib/series'

type Tab = 'notebook' | 'meta' | 'backtest' | 'risco' | 'fatores' | 'sinais'

export default function Lab() {
  const [search, setSearch] = useSearchParams()
  const tab = (search.get('aba') as Tab) ?? 'notebook'
  const { t } = useI18n()
  const state = useTables([
    'quant/estrategias', 'quant/curvas', 'quant/grade_cruzamento', 'quant/validacao', 'quant/importancia', 'quant/var_backtest',
    'quant/fatores_mensal', 'quant/fatores_resumo', 'quant/fatores_exposicao', 'quant/fatores_correlacao', 'quant/sinais',
  ])
  return (
    <>
      <Header
        titulo={t.layout.titulos.laboratorio}
        descricao={t.lab.descricao}
      />
      <Tabs
        abas={(['notebook', 'meta', 'backtest', 'risco', 'fatores', 'sinais'] as const).map((valor) => ({ valor, rotulo: t.lab.abas[valor] }))}
        valor={tab}
        onChange={(v) => setSearch({ aba: v }, { replace: true })}
      />
      <State estado={state}>
        {([estr, curvas, grade, valid, imp, vb, fm, fr, fe, fc, sinais]) => (
          <>
            {tab === 'notebook' && <Notebook valid={valid} />}
            {tab === 'meta' && <Meta valid={valid} imp={imp} />}
            {tab === 'backtest' && <Backtest estr={estr} curvas={curvas} grade={grade} />}
            {tab === 'risco' && <Risk vb={vb} />}
            {tab === 'fatores' && <Factors fm={fm} fr={fr} fe={fe} fc={fc} />}
            {tab === 'sinais' && <Signals sinais={sinais} />}
          </>
        )}
      </State>
    </>
  )
}

/** mean across folds weighted by the number of samples */
function averages(valid: Row[], exp: string) {
  const m = new Map<string, number>()
  const g = groupBy(valid.filter((l) => l.experimento === exp), (l) => `${l.modelo}|${l.validacao}|${l.metrica}`)
  for (const [k, ls] of g) m.set(k, sum(ls.map((l) => l.valor * l.amostras)) / sum(ls.map((l) => l.amostras)))
  return m
}

const MODELS = ['arvore', 'lda', 'random_forest', 'regressao_logistica']

// --------------------------------------------------------------- notebook
function Notebook({ valid }: { valid: Row[] }) {
  const m = averages(valid, 'A_notebook')
  const models = MODELS
  const { t } = useI18n()
  const L = t.lab
  const v = (mod: string, val: string, met: string) => m.get(`${mod}|${val}|${met}`) ?? null
  const acWf = v('random_forest', 'walk_forward', 'acuracia_alvo')
  const dirWf = v('random_forest', 'walk_forward', 'acerto_direcao_20d')
  const base = v('random_forest', 'walk_forward', 'taxa_alta_20d')
  return (
    <div className="grade">
      <Card className="c5" titulo={L.oQueFaz}>
        <div className="texto">
          {L.notebookTexto.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </Card>
      <div className="c7 pilha">
        <div className="linha-kpis" style={{ marginBottom: 0 }}>
          <Kpi rotulo={L.acuraciaWf} valor={pct(acWf, 1)} detalhe={L.randomForest} />
          <Kpi rotulo={L.acertoDirecao} valor={pct(dirWf, 1)} detalhe={L.mesmoModelo} />
          <Kpi rotulo={L.taxaAlta} valor={pct(base, 1)} detalhe={L.chutar} />
        </div>
        <Card titulo={L.acertoAlvo} sub={L.acertoAlvoSub}>
          <Bars
            categorias={models}
            rotulo={(c) => L.modelos[c]}
            series={[
              { nome: L.alvoKfold, cor: SERIES[0], valores: models.map((x) => v(x, 'kfold_embaralhado', 'acuracia_alvo')) },
              { nome: L.alvoWf, cor: SERIES[1], valores: models.map((x) => v(x, 'walk_forward', 'acuracia_alvo')) },
              { nome: L.direcaoWf, cor: SERIES[2], valores: models.map((x) => v(x, 'walk_forward', 'acerto_direcao_20d')) },
            ]}
            linhaRef={base !== null ? { valor: base, rotulo: L.taxaAltaRef } : undefined}
            formato={(x) => pct(x, 0)}
            altura={260}
          />
        </Card>
      </div>
      <Card className="c12" titulo={L.conclusao} nota={L.conclusaoNota}>
        <div className="texto">
          <p>{L.conclusaoTexto(pct(dirWf, 0), pct(base, 0))}</p>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------- meta
const VALIDACOES = ['kfold_embaralhado', 'kfold_purgado_embargo', 'walk_forward']

function Meta({ valid, imp }: { valid: Row[]; imp: Row[] }) {
  const m = averages(valid, 'B_meta_rotulagem')
  const vals = VALIDACOES
  const v = (val: string, met: string) => m.get(`random_forest|${val}|${met}`) ?? null
  const ordem = [...imp].sort((a, b) => b.importancia_permutacao_auc - a.importancia_permutacao_auc)
  const { t } = useI18n()
  const L = t.lab
  return (
    <div className="grade">
      <Card className="c6" titulo={L.reformulado}>
        <ol className="lista-simples">
          {L.passos.map((p) => (
            <li key={p}><RichText texto={p} /></li>
          ))}
        </ol>
      </Card>
      <Card className="c6" titulo={L.aucValidacao} sub={L.aucValidacaoSub}>
        <Bars
          categorias={vals}
          rotulo={(c) => L.validacoes[c]}
          series={[{ nome: 'AUC', cor: SERIES[0], valores: vals.map((x) => v(x, 'auc')) }]}
          linhaRef={{ valor: 0.5, rotulo: L.acaso }}
          formato={(x) => num(x, 3)}
          altura={220}
        />
        <table className="tabela espaco-acima">
          <thead>
            <tr>
              <th>{L.validacao}</th>
              <th className="direita">AUC</th>
              <th className="direita">{L.precisao}</th>
              <th className="direita">{L.taxaBase}</th>
              <th className="direita">{L.ganho}</th>
            </tr>
          </thead>
          <tbody>
            {vals.map((x) => (
              <tr key={x}>
                <td>{L.validacoes[x]}</td>
                <td className="direita">{num(v(x, 'auc'), 3)}</td>
                <td className="direita">{pct(v(x, 'precisao'), 1)}</td>
                <td className="direita">{pct(v(x, 'taxa_base'), 1)}</td>
                <td className="direita"><Var x={(v(x, 'precisao') ?? 0) - (v(x, 'taxa_base') ?? 0)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card
        className="c12"
        titulo={L.importancia}
        sub={L.importanciaSub}
        nota={L.importanciaNota}
      >
        <HBars
          itens={ordem.map((l) => ({
            rotulo: l.feature,
            valor: l.importancia_permutacao_auc,
            cor: l.origem === 'extra' ? SERIES[1] : SERIES[0],
            detalhe: (
              <>
                <div className="dica-titulo">{l.feature}</div>
                <div>{L.permutacao(num(l.importancia_permutacao_auc, 4), num(l.desvio_permutacao, 4))}</div>
                <div>{L.mdi(num(l.importancia_mdi, 4))}</div>
              </>
            ),
          }))}
          formato={(x) => num(x, 4)}
          larguraRotulo={130}
          alturaLinha={22}
        />
      </Card>
    </div>
  )
}

// --------------------------------------------------------------- backtest
/** meta_h10_p055 -> Meta h10 p0,55 */
function strategyName(id: string) {
  const L = dict().lab
  if (L.estrategias[id]) return L.estrategias[id]
  const m = id.match(/^(meta|primario)_h(\d+)(?:_p(\d)(\d+))?$/)
  if (!m) return id
  return `${m[1] === 'meta' ? 'Meta' : L.primario} h${m[2]}${m[3] ? ` p${num(+`${m[3]}.${m[4]}`, m[4].length)}` : ''}`
}
const STRATEGY_COLOR: Record<string, string> = {
  meta_h20_p050: SERIES[0], primario_h20: SERIES[1], cruzamento_10_60: SERIES[2], cruzamento_5_60_melhor: SERIES[3], igual_ponderada: SERIES[4], ibovespa: SERIES[5],
  ibovespa_cdi_mesma_vol: SERIES[5], cdi: NEUTRAL,
}
/** dashed: cash and the Ibovespa + CDI mix with the main configuration's volatility */
const DASHED = new Set(['cdi', 'ibovespa_cdi_mesma_vol'])

function Backtest({ estr, curvas, grade }: { estr: Row[]; curvas: Row[]; grade: Row[] }) {
  const [log, setLog] = useState(true)
  const { t } = useI18n()
  const L = t.lab
  const series = useMemo<LwSeries[]>(() => {
    const g = groupBy(curvas, (l) => l.estrategia)
    return Object.keys(STRATEGY_COLOR)
      .filter((k) => g.has(k))
      .map((k) => ({ nome: strategyName(k), cor: STRATEGY_COLOR[k], pontos: points(g.get(k)!, 'data', 'indice'), tracejada: DASHED.has(k), largura: k === 'meta_h20_p050' ? 2 : 1 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curvas, t])
  const shortWindows = [...new Set(grade.map((l) => l.curto as number))].sort((a, b) => a - b)
  const longWindows = [...new Set(grade.map((l) => l.longo as number))].sort((a, b) => a - b)
  const cell = new Map(grade.map((l) => [`${l.curto}|${l.longo}`, l]))
  const cols: Column[] = [
    { chave: 'estrategia', titulo: L.estrategia, valor: (l) => strategyName(l.estrategia), render: (l) => <span className={l.principal ? 'marca' : ''} title={cat(l.descricao)}>{strategyName(l.estrategia)}</span> },
    { chave: 'cagr', titulo: 'CAGR', numero: true, render: (l) => <Var x={l.cagr} /> },
    { chave: 'volatilidade', titulo: L.vol, numero: true, render: (l) => pct(l.volatilidade) },
    { chave: 'sharpe', titulo: 'Sharpe', numero: true, dica: t.comum.excessoCdi, render: (l) => num(l.sharpe, 2) },
    { chave: 'sortino', titulo: 'Sortino', numero: true, render: (l) => num(l.sortino, 2) },
    { chave: 'max_drawdown', titulo: L.drawdown, numero: true, render: (l) => <span className="baixa">{pct(l.max_drawdown)}</span> },
    { chave: 'calmar', titulo: 'Calmar', numero: true, render: (l) => num(l.calmar, 2) },
    { chave: 'giro_anual', titulo: L.giro, numero: true, render: (l) => (l.giro_anual === null ? '-' : num(l.giro_anual, 1) + 'x') },
    { chave: 'psr', titulo: 'PSR', numero: true, dica: L.psrDica, render: (l) => pct(l.psr, 0) },
    { chave: 'tentativas', titulo: L.tentativas, numero: true, render: (l) => l.tentativas ?? '-' },
    { chave: 'dsr', titulo: 'DSR', numero: true, dica: L.dsrDica, render: (l) => (l.dsr === null ? '-' : <b className={l.dsr >= 0.95 ? 'alta' : ''}>{pct(l.dsr, 0)}</b>) },
  ]
  const main = estr.find((l) => l.principal)
  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={L.foraAmostra} valor={L.intervalo(date(main?.inicio).slice(6), date(main?.fim).slice(6))} detalhe={L.pregoesRetreino(integer(main?.pregoes))} />
        <Kpi rotulo={L.custo} valor={pct(0.001, 2)} detalhe={L.custoDetalhe} />
        <Kpi rotulo={L.configuracao} valor={`h20, p ≥ ${num(0.5, 2)}`} detalhe={L.configuracaoDetalhe} />
        <Kpi rotulo={L.dsrAlto} valor={pct(Math.max(...estr.map((l) => l.dsr ?? 0)), 0)} detalhe={L.dsrAltoDetalhe} />
      </div>
      <Card className="c12" titulo={L.curvas} sub={L.curvasSub} acoes={<Segmented opcoes={[{ valor: 'log', rotulo: L.log }, { valor: 'linear', rotulo: L.linear }]} valor={log ? 'log' : 'linear'} onChange={(v) => setLog(v === 'log')} />}>
        <SeriesChart series={series} altura={360} logaritmica={log} formato={(v) => num(v, 2)} />
      </Card>
      <Card className="c12" titulo={L.metricas} nota={L.metricasNota}>
        <Table linhas={estr} colunas={cols} ordemInicial={{ chave: 'sharpe', desc: true }} nomeCsv="lastro_estrategias" />
      </Card>
      <Card className="c7" titulo={L.pares} sub={L.paresSub}>
        <Heatmap
          linhas={shortWindows.map((c) => `SMA ${c}`)}
          colunas={longWindows.map(String)}
          valor={(i, j) => cell.get(`${shortWindows[i]}|${longWindows[j]}`)?.sharpe ?? null}
          cor={(v) => diverging(v / 0.3)}
          formato={(v) => num(v, 2)}
          mostrarValores
          rotuloColuna={(c) => `SMA ${c}`}
          larguraRotulo={70}
          alturaCelula={34}
          dica={(i, j) => {
            const c = cell.get(`${shortWindows[i]}|${longWindows[j]}`)
            return c ? (
              <>
                <div className="dica-titulo">SMA {c.curto} / SMA {c.longo}{c.notebook ? L.doNotebook : ''}{c.escolhida ? L.melhor : ''}</div>
                <div>{L.cagrVol(pct(c.cagr), pct(c.volatilidade))}</div>
                <div>{L.drawdownPsr(pct(c.max_drawdown), pct(c.psr, 0))}</div>
              </>
            ) : null
          }}
        />
      </Card>
      <Card className="c5" titulo={L.deflacionar}>
        <div className="texto">
          <p>
            <RichText texto={L.deflacionarTexto} />
          </p>
          <p>{L.resultado(pct(estr.find((l) => l.estrategia === 'cruzamento_5_60_melhor')?.dsr, 0), pct(estr.find((l) => l.estrategia === 'cruzamento_10_60')?.dsr, 0))}</p>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------- risk
const METHODS = ['historico', 'ewma', 'fhs']

function Risk({ vb }: { vb: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const L = t.lab
  const groups = groupBy(vb, (l) => `${l.metodo}|${l.nivel}`)
  const summary = [...groups].map(([k, ls]) => {
    const [metodo, nivel] = k.split('|')
    const z = (zone: string) => ls.filter((l) => l.zona_basileia_250d === zone).length
    return {
      metodo, nivel: +nivel, ativos: ls.length,
      taxa: sum(ls.map((l) => l.excecoes)) / sum(ls.map((l) => l.observacoes)),
      kupiec: ls.filter((l) => l.p_kupiec < 0.05).length / ls.length,
      christ: ls.filter((l) => l.p_christoffersen < 0.05).length / ls.length,
      verde: z('verde'), amarela: z('amarela'), vermelha: z('vermelha'),
    }
  })
  const methodOrder = METHODS
  summary.sort((a, b) => methodOrder.indexOf(a.metodo) - methodOrder.indexOf(b.metodo) || b.nivel - a.nivel)
  const r99 = summary.filter((r) => r.nivel === 0.99)
  const det = vb.filter((l) => l.nivel === 0.99 && l.metodo === 'fhs')
  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'observacoes', titulo: L.dias, numero: true, render: (l) => integer(l.observacoes) },
    { chave: 'excecoes', titulo: L.excecoes, numero: true, render: (l) => l.excecoes },
    { chave: 'taxa_excecao', titulo: L.taxa, numero: true, render: (l) => pct(l.taxa_excecao, 2) },
    { chave: 'p_kupiec', titulo: 'p Kupiec', numero: true, render: (l) => <span className={l.p_kupiec < 0.05 ? 'baixa' : ''}>{num(l.p_kupiec, 3)}</span> },
    { chave: 'p_christoffersen', titulo: 'p Christoffersen', numero: true, render: (l) => <span className={l.p_christoffersen < 0.05 ? 'baixa' : ''}>{num(l.p_christoffersen, 3)}</span> },
    { chave: 'excecoes_250d', titulo: t.ativo.exc250, numero: true, render: (l) => l.excecoes_250d },
    { chave: 'zona_basileia_250d', titulo: L.zona, valor: (l) => cat(l.zona_basileia_250d), render: (l) => <span className={`selo selo-${{ verde: 'ok', amarela: 'alerta', vermelha: 'erro' }[l.zona_basileia_250d as string] ?? 'real'}`}>{cat(l.zona_basileia_250d) ?? '-'}</span> },
  ]
  return (
    <div className="grade">
      <Card className="c7" titulo={L.varUniverso} sub={L.varUniversoSub}>
        <table className="tabela">
          <thead>
            <tr>
              <th>{L.metodo}</th>
              <th className="direita">{L.nivel}</th>
              <th className="direita">{L.taxaExcecao}</th>
              <th className="direita">{L.rejeitaKupiec}</th>
              <th className="direita">{L.rejeitaChristoffersen}</th>
              <th className="direita">{L.zonas}</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((r) => (
              <tr key={r.metodo + r.nivel}>
                <td>{L.metodos[r.metodo]}</td>
                <td className="direita">{pct(r.nivel, 0)}</td>
                <td className="direita">{pct(r.taxa, 2)} <span className="fraco">/ {pct(1 - r.nivel, 0)}</span></td>
                <td className="direita">{pct(r.kupiec, 0)}</td>
                <td className="direita">{pct(r.christ, 0)}</td>
                <td className="direita">{r.nivel === 0.99 ? <span><span className="alta">{r.verde}</span> · <span style={{ color: 'var(--alerta)' }}>{r.amarela}</span> · <span className="baixa">{r.vermelha}</span></span> : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="cartao-nota">{L.varNota}</p>
      </Card>
      <Card className="c5" titulo={L.rejeitados} sub={L.rejeitadosSub}>
        <HBars itens={r99.map((r) => ({ rotulo: L.metodosCurtos[r.metodo] ?? r.metodo, valor: r.kupiec }))} cor={BRAND} formato={(v) => pct(v, 0)} larguraRotulo={90} alturaLinha={34} />
        <div className="texto espaco-acima">
          <p>{L.rejeitadosTexto}</p>
        </div>
      </Card>
      <Card className="c12" titulo={L.detalheFhs}>
        <Table linhas={det} colunas={cols} ordemInicial={{ chave: 'p_kupiec' }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={15} nomeCsv="lastro_var_backtest" />
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- factors
const FACTORS = ['MKT', 'SMB', 'HML', 'WML', 'IML']

function Factors({ fm, fr, fe, fc }: { fm: Row[]; fr: Row[]; fe: Row[]; fc: Row[] }) {
  const nav = useNavigate()
  const nomes = FACTORS
  const { t: tr } = useI18n()
  const L = tr.lab
  const series = useMemo<LwSeries[]>(
    () =>
      nomes.map((f, i) => {
        let ac = 1
        return { nome: f, cor: SERIES[i], pontos: fm.filter((l) => l[f] !== null).map((l) => ({ time: l.mes, value: (ac *= 1 + l[f]) })) }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fm],
  )
  const corr = new Map(fc.map((l) => [`${l.fator_a}|${l.fator_b}`, l.correlacao as number]))
  const t = (x: number) => <span className={Math.abs(x) >= 2 ? '' : 'fraco'}>{num(x, 1)}</span>
  const cols: Column[] = [
    { chave: 'ticker', titulo: tr.comum.ativo, render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'beta_capm', titulo: L.betaCapm, numero: true, render: (l) => num(l.beta_capm, 2) },
    { chave: 'alfa_anual', titulo: L.alfaAno, numero: true, render: (l) => <Var x={l.alfa_anual} /> },
    { chave: 't_alfa', titulo: 't', numero: true, render: (l) => t(l.t_alfa) },
    { chave: 'beta_mkt', titulo: 'MKT', numero: true, render: (l) => num(l.beta_mkt, 2) },
    { chave: 'beta_smb', titulo: 'SMB', numero: true, render: (l) => num(l.beta_smb, 2) },
    { chave: 't_smb', titulo: 't', numero: true, render: (l) => t(l.t_smb) },
    { chave: 'beta_hml', titulo: 'HML', numero: true, render: (l) => num(l.beta_hml, 2) },
    { chave: 't_hml', titulo: 't', numero: true, render: (l) => t(l.t_hml) },
    { chave: 'beta_wml', titulo: 'WML', numero: true, render: (l) => num(l.beta_wml, 2) },
    { chave: 't_wml', titulo: 't', numero: true, render: (l) => t(l.t_wml) },
    { chave: 'r2', titulo: 'R²', numero: true, render: (l) => num(l.r2, 2) },
  ]
  return (
    <div className="grade">
      <Card className="c8" titulo={L.acumuladoFatores} sub={L.acumuladoFatoresSub} nota={L.acumuladoFatoresNota}>
        <SeriesChart series={series} altura={320} logaritmica formato={(v) => num(v, 2)} />
      </Card>
      <Card className="c4" titulo={L.correlacaoFatores} nota={L.correlacaoFatoresNota}>
        <Heatmap linhas={nomes} colunas={nomes} valor={(i, j) => corr.get(`${nomes[i]}|${nomes[j]}`) ?? null} cor={(v) => diverging(v)} formato={(v) => num(v, 2)} mostrarValores larguraRotulo={44} alturaCelula={34} />
      </Card>
      <Card className="c12" titulo={L.resumo}>
        <ScrollRegion className="rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>{L.fator}</th>
              <th><span className="sr">{L.fatorNome}</span></th>
              <th className="direita">{L.meses}</th>
              <th className="direita">{L.mediaAnual}</th>
              <th className="direita">{L.volAnual}</th>
              <th className="direita">Sharpe</th>
              <th className="direita">{L.tMedia}</th>
              <th className="direita">{L.acumulado}</th>
            </tr>
          </thead>
          <tbody>
            {fr.map((l) => (
              <tr key={l.fator}>
                <td><b>{l.fator}</b></td>
                <td className="medio">{L.fatores[l.fator]}</td>
                <td className="direita">{l.meses}</td>
                <td className="direita"><Var x={l.media_anual} /></td>
                <td className="direita">{pct(l.vol_anual)}</td>
                <td className="direita">{num(l.sharpe, 2)}</td>
                <td className="direita">{t(l.t_media)}</td>
                <td className="direita"><Var x={l.retorno_acumulado} casas={0} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        </ScrollRegion>
      </Card>
      <Card className="c12" titulo={L.exposicao} sub={L.exposicaoSub}>
        <Table linhas={fe} colunas={cols} ordemInicial={{ chave: 'beta_capm', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={20} nomeCsv="lastro_exposicao_fatores" />
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- signals
function Signals({ sinais }: { sinais: Row[] }) {
  const nav = useNavigate()
  const longs = sinais.filter((l) => l.comprado).length
  const { t } = useI18n()
  const L = t.lab
  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'comprado', titulo: 'SMA10 > SMA60', render: (l) => <span className={`selo ${l.comprado ? 'selo-ok' : 'selo-erro'}`}>{l.comprado ? t.comum.sim : t.comum.nao}</span> },
    { chave: 'pregoes_desde_cruzamento', titulo: L.desdeCruzamento, numero: true, render: (l) => t.comum.pregoes(String(l.pregoes_desde_cruzamento)) },
    { chave: 'rsi14', titulo: L.ifr14, numero: true, render: (l) => num(l.rsi14, 0) },
    { chave: 'estocastico_k14', titulo: '%K 14', numero: true, render: (l) => num(l.estocastico_k14, 0) },
    { chave: 'roc20', titulo: 'ROC 20', numero: true, render: (l) => <Var x={l.roc20} /> },
    { chave: 'vol20', titulo: `${L.vol} 20d`, numero: true, render: (l) => pct(l.vol20, 0) },
    { chave: 'dist_max252', titulo: L.daMaxima, numero: true, render: (l) => <Var x={l.dist_max252} /> },
    { chave: 'evento_recente', titulo: L.eventoCusum, render: (l) => (l.evento_recente ? t.comum.sim : <span className="fraco">{t.comum.nao}</span>) },
    { chave: 'prob_meta', titulo: L.probMeta, numero: true, dica: L.probMetaDica, render: (l) => (l.prob_meta === null ? <span className="fraco">-</span> : <b>{pct(l.prob_meta, 0)}</b>) },
  ]
  return (
    <Card
      titulo={L.comprados(longs, sinais.length)}
      sub={t.comum.leituraDe(date(sinais[0]?.data))}
      nota={L.sinaisNota}
    >
      <Table linhas={sinais} colunas={cols} ordemInicial={{ chave: 'prob_meta', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={20} nomeCsv="lastro_sinais" />
    </Card>
  )
}
