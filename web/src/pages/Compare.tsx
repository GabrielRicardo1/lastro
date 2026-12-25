import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, Loading, State, Segmented, Var, Empty, ScrollRegion } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { diverging, NEUTRAL, SERIES } from '../lib/colors'
import { useTable, useTables, type Row } from '../lib/data'
import {
  accumulate, align, beta, cagr, correlation, historicalEs, maxDrawdown, returns, drawdownSeries, sharpe, historicalVar, annualVol,
} from '../lib/stats'
import { compact, num, pct } from '../lib/format'
import { periodStart, PERIODS, points, toMap, adjustedPrice, useAssets, type Period } from '../lib/series'

const MAX = 5
const REFERENCE = '#8b95a7'

export default function Compare() {
  const [params, setParams] = useSearchParams()
  const tickers = (params.get('t') ?? '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean).slice(0, MAX)
  const painel = useTable('mercado/painel')
  const { t } = useI18n()
  const select = (list: string[]) => setParams(list.length ? { t: list.join(',') } : {}, { replace: true })

  return (
    <>
      <Header
        titulo={t.layout.titulos.comparar}
        descricao={t.comparador.descricao}
      />
      <State estado={painel}>
        {(pn) => <Selector painel={pn} tickers={tickers} definir={select} />}
      </State>
      {tickers.length === 0 ? (
        <Card>
          <Empty texto={t.comparador.escolha} />
          <div className="filtros" style={{ justifyContent: 'center' }}>
            {[['PETR4', 'PRIO3', 'VALE3'], ['ITUB4', 'BBDC4', 'BBAS3', 'BPAC11'], ['WEGE3', 'RAIL3', 'SUZB3'], ['HGLG11', 'KNRI11', 'XPLG11'], ['BOVA11', 'IVVB11', 'GOLD11']].map((g) => (
              <button key={g.join()} className="botao" onClick={() => select(g)}>
                {g.join(' · ')}
              </button>
            ))}
          </div>
        </Card>
      ) : (
        painel.dados && <Comparison tickers={tickers} painel={painel.dados} />
      )}
    </>
  )
}

function Selector(props: { painel: Row[]; tickers: string[]; definir: (l: string[]) => void }) {
  const [texto, setTexto] = useState('')
  const { t } = useI18n()
  const validItems = new Set(props.painel.map((l) => l.ticker))
  const add = () => {
    const t = texto.trim().toUpperCase()
    if (validItems.has(t) && !props.tickers.includes(t) && props.tickers.length < MAX) props.definir([...props.tickers, t])
    setTexto('')
  }
  return (
    <div className="filtros" style={{ marginBottom: 16 }}>
      {props.tickers.map((tk, i) => (
        <span key={tk} className="ficha">
          <i className="marcador" style={{ background: SERIES[i] }} />
          <Link to={`/ativo/${tk}`} className="ticker">{tk}</Link>
          <button aria-label={t.comum.remover(tk)} onClick={() => props.definir(props.tickers.filter((x) => x !== tk))}>×</button>
        </span>
      ))}
      {props.tickers.length < MAX && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
          className="filtros"
        >
          <input className="campo" list="lista-tickers" placeholder={t.comparador.adicionarAtivo} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <datalist id="lista-tickers">
            {props.painel.map((l) => (
              <option key={l.ticker} value={l.ticker}>{l.nome}</option>
            ))}
          </datalist>
          <button className="botao" type="submit">{t.comparador.adicionar}</button>
        </form>
      )}
    </div>
  )
}

function Comparison({ tickers, painel }: { tickers: string[]; painel: Row[] }) {
  const { pacotes, faltando, carregando } = useAssets(tickers)
  const bench = useTables(['mercado/benchmarks'])
  const [period, setPeriod] = useState<Period>('3a')
  const { t } = useI18n()
  const c = t.comparador

  const calc = useMemo(() => {
    if (!bench.dados || !pacotes.length) return null
    const b = bench.dados[0]
    const ordem = tickers.filter((t) => pacotes.some((p) => p.ticker === t))
    const prices = ordem.map((t) => adjustedPrice(pacotes.find((p) => p.ticker === t)!))
    const ibov = toMap(points(b, 'data', 'IBOV'))
    const cdi = toMap(points(b, 'data', 'CDI'))
    const latestRow = [...prices[0].keys()].sort().pop()!
    const { datas, valores } = align([...prices, ibov, cdi], periodStart(latestRow, period))
    if (datas.length < 30) return { ordem, curto: true as const }
    const rets = valores.map(returns)
    const rIbov = rets[ordem.length], rCdi = rets[ordem.length + 1]
    const metricas = ordem.map((t, i) => {
      const lvl = valores[i], r = rets[i]
      return {
        ticker: t,
        cor: SERIES[tickers.indexOf(t)],
        retorno: lvl[lvl.length - 1] / lvl[0] - 1,
        cagr: cagr(lvl, r.length),
        vol: annualVol(r),
        sharpe: sharpe(r, rCdi),
        mdd: maxDrawdown(lvl),
        beta: beta(r, rIbov),
        corr: correlation(r, rIbov),
        var99: historicalVar(r, 0.99),
        es975: historicalEs(r, 0.975),
      }
    })
    const ib = valores[ordem.length]
    metricas.push({
      ticker: 'Ibovespa', cor: REFERENCE, retorno: ib[ib.length - 1] / ib[0] - 1, cagr: cagr(ib, rIbov.length), vol: annualVol(rIbov),
      sharpe: sharpe(rIbov, rCdi), mdd: maxDrawdown(ib), beta: 1, corr: 1, var99: historicalVar(rIbov, 0.99), es975: historicalEs(rIbov, 0.975),
    })
    const nomes = [...ordem, 'Ibovespa']
    const corr = nomes.map((_, i) => nomes.map((_, j) => correlation(rets[i], rets[j])))
    const seriesData = (i: number, transf: (n: number[]) => number[]) => {
      const v = transf(valores[i])
      return datas.map((d, k) => ({ time: d, value: v[k] }))
    }
    const norm: LwSeries[] = [
      ...ordem.map((t, i) => ({ nome: t, cor: SERIES[tickers.indexOf(t)], pontos: seriesData(i, (n) => n.map((x) => (x / n[0]) * 100)) })),
      { nome: 'Ibovespa', cor: REFERENCE, pontos: seriesData(ordem.length, (n) => n.map((x) => (x / n[0]) * 100)), tracejada: true, largura: 1 },
      { nome: 'CDI', cor: NEUTRAL, pontos: seriesData(ordem.length + 1, (n) => accumulate(returns(n), 100)), largura: 1 },
    ]
    const dd: LwSeries[] = ordem.map((t, i) => ({ nome: t, cor: SERIES[tickers.indexOf(t)], pontos: seriesData(i, drawdownSeries), largura: 1 }))
    return { ordem, curto: false as const, metricas, nomes, corr, norm, dd, dias: datas.length, desde: datas[0] }
  }, [bench.dados, pacotes, tickers, period])

  if (carregando || !bench.dados) return <Loading />
  if (!calc) return <Empty texto={c.nenhum} />
  if (calc.curto) return <Empty texto={c.curto} />

  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <span className="com-marcador"><i className="marcador" style={{ background: l.cor }} /><span className="ticker">{l.ticker}</span></span> },
    { chave: 'retorno', titulo: c.retorno, numero: true, render: (l) => <Var x={l.retorno} /> },
    { chave: 'cagr', titulo: c.aoAno, numero: true, render: (l) => <Var x={l.cagr} /> },
    { chave: 'vol', titulo: c.volatilidade, numero: true, render: (l) => pct(l.vol) },
    { chave: 'sharpe', titulo: 'Sharpe', numero: true, dica: t.comum.excessoCdi, render: (l) => num(l.sharpe, 2) },
    { chave: 'mdd', titulo: c.drawdownMax, numero: true, render: (l) => <span className="baixa">{pct(l.mdd)}</span> },
    { chave: 'beta', titulo: t.mercado.beta, numero: true, render: (l) => num(l.beta, 2) },
    { chave: 'corr', titulo: c.correlIbov, numero: true, render: (l) => num(l.corr, 2) },
    { chave: 'var99', titulo: c.var99, numero: true, dica: c.var99Dica, render: (l) => pct(l.var99, 2) },
    { chave: 'es975', titulo: c.es975, numero: true, render: (l) => pct(l.es975, 2) },
  ]
  const fund = calc.ordem.map((t) => painel.find((l) => l.ticker === t)!).filter(Boolean)
  const fundRows: { nome: string; f: (l: Row) => string }[] = [
    { nome: t.comum.setor, f: (l) => cat(l.setor) ?? '-' },
    { nome: t.comum.valorMercado, f: (l) => compact(l.valor_mercado) },
    { nome: t.comum.multiplos.p_l, f: (l) => num(l.p_l, 1) },
    { nome: t.comum.multiplos.p_vp, f: (l) => num(l.p_vp, 2) },
    { nome: t.comum.multiplos.ev_ebitda, f: (l) => num(l.ev_ebitda, 1) },
    { nome: c.dy12, f: (l) => pct(l.dy_12m) },
    { nome: 'ROE', f: (l) => pct(l.roe) },
    { nome: c.margemLiquida, f: (l) => pct(l.margem_liquida) },
    { nome: c.dividaEbitda, f: (l) => num(l.divida_liquida_ebitda, 2) },
    { nome: c.volume21, f: (l) => 'R$ ' + compact(l.volume_medio_21d) },
  ]

  return (
    <div className="grade">
      {faltando.length > 0 && <div className="c12 aviso-simulado">{c.naoEncontrados(faltando.join(', '))}</div>}
      <Card
        className="c12"
        titulo={c.retornoTotal}
        sub={c.retornoTotalSub(calc.dias)}
        acoes={<Segmented opcoes={PERIODS} valor={period} onChange={setPeriod} />}
        nota={c.retornoTotalNota}
      >
        <SeriesChart series={calc.norm} altura={340} formato={(v) => num(v, 1)} />
      </Card>
      <Card className="c12" titulo={c.metricas}>
        <Table linhas={calc.metricas} colunas={cols} />
      </Card>
      <Card className="c7" titulo={t.comum.distanciaTopo} sub={c.drawdownSub}>
        <SeriesChart series={calc.dd} altura={260} formato={(v) => pct(v, 1)} />
      </Card>
      <Card className="c5" titulo={t.comum.correlacaoDiaria}>
        <Heatmap
          linhas={calc.nomes}
          colunas={calc.nomes}
          valor={(i, j) => calc.corr[i][j]}
          cor={(v) => diverging(v)}
          formato={(v) => num(v, 2)}
          mostrarValores
          larguraRotulo={70}
          alturaCelula={34}
        />
      </Card>
      {fund.some((l) => l.classe === 'acao') && (
        <Card className="c12" titulo={c.fundamentos}>
          <ScrollRegion className="tabela-envoltorio">
            <table className="tabela">
              <thead>
                <tr>
                  <th><span className="sr">{c.indicador}</span></th>
                  {fund.map((l) => (
                    <th key={l.ticker} className="direita">{l.ticker}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fundRows.map((lf) => (
                  <tr key={lf.nome}>
                    <td className="medio">{lf.nome}</td>
                    {fund.map((l) => (
                      <td key={l.ticker} className="direita">{lf.f(l)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </Card>
      )}
    </div>
  )
}
