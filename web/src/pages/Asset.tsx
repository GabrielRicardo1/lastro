import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Tabs, Card, Loading, Kpi, Segmented, Var, Empty } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { CandleChart } from '../components/charts/Candles'
import { Bars, HBars } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat, dividendTypes } from '../i18n/state'
import { DOWN, BRAND, NEUTRAL, SERIES } from '../lib/colors'
import { useTable, type Row } from '../lib/data'
import { drawdownSeries, quantile } from '../lib/stats'
import { compact, date, integer, currency, compactCurrency, num, pct, quarter } from '../lib/format'
import { groupBy, base100, loadAsset, periodStart, PERIODS, points, sum, type AssetPackage, type Period } from '../lib/series'

type Tab = 'grafico' | 'desempenho' | 'fundamentos' | 'multiplos' | 'proventos' | 'risco' | 'sinal'

export default function Asset() {
  const { ticker = '' } = useParams()
  const [pkg, setPkg] = useState<AssetPackage | null>(null)
  const [erro, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('grafico')
  const { t } = useI18n()
  const a = t.ativo

  useEffect(() => {
    let alive = true
    setPkg(null)
    setError(null)
    loadAsset(ticker.toUpperCase())
      .then((p) => alive && setPkg(p))
      .catch((e: Error) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [ticker])

  if (erro)
    return (
      <div className="estado erro" role="alert">
        <strong>{a.naoAcompanhado(ticker.toUpperCase())}</strong>
        <span>{a.cobertura}</span>
        <Link className="botao" to="/mercado">
          {a.abrirDesk}
        </Link>
      </div>
    )
  if (!pkg) return <Loading />
  const pn = pkg.painel
  const stock = pn.classe === 'acao'
  const tabs: { valor: Tab; rotulo: string }[] = [
    { valor: 'grafico', rotulo: a.abas.grafico },
    { valor: 'desempenho', rotulo: a.abas.desempenho },
    ...(stock
      ? [
          { valor: 'fundamentos' as const, rotulo: a.abas.fundamentos },
          { valor: 'multiplos' as const, rotulo: a.abas.multiplos },
        ]
      : []),
    { valor: 'proventos', rotulo: a.abas.proventos },
    { valor: 'risco', rotulo: a.abas.risco },
    { valor: 'sinal', rotulo: a.abas.sinal },
  ]
  const currentTab = tabs.some((a) => a.valor === tab) ? tab : 'grafico'

  return (
    <>
      <Header
        titulo={
          <span className="titulo-ativo">
            <span className="ticker-grande">{pn.ticker}</span>
            <span className="medio">{pn.nome}</span>
          </span>
        }
        descricao={
          <>
            {[a.classes[pn.classe as string], cat(pn.setor), cat(pn.subsetor), pn.segmento_listagem].filter(Boolean).join(' · ')}
          </>
        }
        acoes={
          <>
            <div className="preco-topo">
              <span className="num">{currency(pn.fechamento, 2)}</span>
              <Var x={pn.retorno_dia} casas={2} />
              <span className="fraco">{date(pn.ultimo_pregao)}</span>
            </div>
            <Link className="botao" to={`/comparar?t=${pn.ticker}`}>{a.comparar}</Link>
          </>
        }
      />
      <div className="linha-kpis">
        <Kpi rotulo={a.retorno12} valor={<Var x={pn.retorno_12m} />} detalhe={<>{a.noAno} <Var x={pn.retorno_ano} /></>} />
        <Kpi rotulo={a.vol12} valor={pct(pn.vol_12m, 1)} detalhe={a.vol3(pct(pn.vol_3m, 1))} />
        <Kpi rotulo={a.betaIbov} valor={num(pn.beta_12m, 2)} detalhe={a.correlacao(num(pn.correlacao_ibov_12m, 2))} />
        <Kpi rotulo={a.drawdown12} valor={pct(pn.max_drawdown_12m, 1)} classe="baixa" detalhe={a.faixa52(num(pn.minima_52s, 2), num(pn.maxima_52s, 2))} />
        {stock ? (
          <>
            <Kpi rotulo={t.comum.valorMercado} valor={compactCurrency(pn.valor_mercado)} detalhe={a.plPvp(num(pn.p_l, 1), num(pn.p_vp, 2))} />
            <Kpi rotulo={a.dy12} valor={pct(pn.dy_12m, 1)} detalhe={a.roe(pct(pn.roe, 1))} />
          </>
        ) : (
          <>
            <Kpi rotulo={a.volume21} valor={'R$ ' + compact(pn.volume_medio_21d)} detalhe={a.presenca(pct(pn.presenca_pregoes_3m, 0))} />
            <Kpi rotulo={a.yield12} valor={pct(pn.dy_12m, 1)} detalhe={a.yieldDetalhe} />
          </>
        )}
      </div>
      <Tabs abas={tabs} valor={currentTab} onChange={setTab} />
      {currentTab === 'grafico' && <ChartTab p={pkg} />}
      {currentTab === 'desempenho' && <PerformanceTab p={pkg} />}
      {currentTab === 'fundamentos' && <FundamentalsTab p={pkg} />}
      {currentTab === 'multiplos' && <MultiplesTab p={pkg} />}
      {currentTab === 'proventos' && <DividendsTab p={pkg} />}
      {currentTab === 'risco' && <RiskTab p={pkg} />}
      {currentTab === 'sinal' && <SignalTab p={pkg} />}
    </>
  )
}

// -------------------------------------------------------------------- chart
function ChartTab({ p }: { p: AssetPackage }) {
  const [adjusted, setAdjusted] = useState(true)
  const [averages, setAverages] = useState('50,200')
  const list = useMemo(() => (averages ? averages.split(',').map(Number) : []), [averages])
  const { t } = useI18n()
  const a = t.ativo
  return (
    <Card
      acoes={
        <>
          <Segmented
            opcoes={[
              { valor: '', rotulo: a.semMedias },
              { valor: '21,63', rotulo: a.mm2163 },
              { valor: '50,200', rotulo: a.mm50200 },
            ]}
            valor={averages}
            onChange={setAverages}
            rotulo={a.mediasMoveis}
          />
          <Segmented
            opcoes={[
              { valor: 'ajustado', rotulo: a.ajustado },
              { valor: 'nominal', rotulo: a.nominal },
            ]}
            valor={adjusted ? 'ajustado' : 'nominal'}
            onChange={(v) => setAdjusted(v === 'ajustado')}
            rotulo={a.preco}
          />
        </>
      }
      nota={a.graficoNota}
    >
      <CandleChart cotacoes={p.cotacoes} ajustado={adjusted} medias={list} proventos={p.proventos} eventos={p.eventos} altura={460} />
    </Card>
  )
}

// -------------------------------------------------------------- performance
function PerformanceTab({ p }: { p: AssetPackage }) {
  const bench = useTable('mercado/benchmarks')
  const [period, setPeriod] = useState<Period>('3a')
  const { t } = useI18n()
  const a = t.ativo
  const base = p.cotacoes[p.cotacoes.length - 1]?.data as string
  const since = periodStart(base, period)
  const price = useMemo(() => points(p.cotacoes, 'data', 'fechamento_ajustado'), [p.cotacoes])

  const series = useMemo<LwSeries[]>(() => {
    const s: LwSeries[] = [{ nome: p.ticker, cor: SERIES[0], pontos: base100(price, since), largura: 2 }]
    if (bench.dados) {
      s.push({ nome: 'Ibovespa', cor: SERIES[1], pontos: base100(points(bench.dados, 'data', 'IBOV'), since) })
      s.push({ nome: 'CDI', cor: SERIES[2], pontos: base100(points(bench.dados, 'data', 'CDI'), since), tracejada: true })
    }
    return s
  }, [price, bench.dados, since, p.ticker])

  const dd = useMemo(() => {
    const f = price.filter((x) => x.time >= since)
    const d = drawdownSeries(f.map((x) => x.value))
    return [{ nome: a.drawdown, cor: DOWN, tipo: 'area' as const, pontos: f.map((x, i) => ({ time: x.time, value: d[i] })) }]
  }, [price, since, a])

  // return by calendar year, asset against Ibovespa
  const annual = useMemo(() => {
    const end = (pts: { time: string; value: number }[]) => {
      const m = new Map<string, number>()
      for (const x of pts) m.set(x.time.slice(0, 4), x.value)
      return m
    }
    const a = end(price)
    const ib = bench.dados ? end(points(bench.dados, 'data', 'IBOV')) : new Map<string, number>()
    const anos = [...a.keys()].sort()
    const ret = (m: Map<string, number>, i: number) => {
      const v = m.get(anos[i]), prev = m.get(anos[i - 1])
      return v !== undefined && prev !== undefined ? v / prev - 1 : null
    }
    const cats = anos.slice(1)
    return { cats, ativo: cats.map((_, i) => ret(a, i + 1)), ibov: cats.map((_, i) => ret(ib, i + 1)) }
  }, [price, bench.dados])

  return (
    <div className="grade">
      <Card className="c8" titulo={a.retornoTotal} sub={a.retornoTotalSub} acoes={<Segmented opcoes={PERIODS} valor={period} onChange={setPeriod} />}>
        <SeriesChart series={series} altura={320} formato={(v) => num(v, 1)} />
      </Card>
      <Card className="c4" titulo={t.comum.distanciaTopo} sub={a.distanciaSub}>
        <SeriesChart series={dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
      </Card>
      <Card className="c12" titulo={a.anoCivil} sub={a.anoCivilSub(p.ticker)}>
        <Bars
          categorias={annual.cats}
          series={[
            { nome: p.ticker, cor: SERIES[0], valores: annual.ativo },
            { nome: 'Ibovespa', cor: SERIES[1], valores: annual.ibov },
          ]}
          formato={(v) => pct(v, 0)}
          altura={240}
        />
      </Card>
    </div>
  )
}

// ------------------------------------------------------------ fundamentals
function FundamentalsTab({ p }: { p: AssetPackage }) {
  const { t } = useI18n()
  const a = t.ativo
  const f = p.fundamentos
  if (!f.length) return <Empty texto={a.semDemonstrativos} />
  const last = f.slice(-16)
  const tradedValue = p.painel.modelo_contabil === 'financeiro'
  const margins: LwSeries[] = [
    { nome: a.margemBruta, cor: SERIES[0], pontos: points(f, 'trimestre', 'margem_bruta') },
    { nome: a.margemEbitda, cor: SERIES[1], pontos: points(f, 'trimestre', 'margem_ebitda') },
    { nome: a.margemLiquida, cor: SERIES[2], pontos: points(f, 'trimestre', 'margem_liquida') },
    { nome: 'ROE', cor: SERIES[3], pontos: points(f, 'trimestre', 'roe') },
  ].filter((s) => s.pontos.length > 0)
  const cols: Column[] = [
    { chave: 'trimestre', titulo: a.trimestre, render: (l) => quarter(l.trimestre) },
    { chave: 'data_divulgacao', titulo: a.divulgacao, render: (l) => <span className={l.divulgacao_estimada ? 'fraco' : ''} title={l.divulgacao_estimada ? a.dataEstimada : undefined}>{date(l.data_divulgacao)}</span> },
    { chave: 'receita_ttm', titulo: a.receita12, numero: true, render: (l) => compact(l.receita_ttm) },
    { chave: 'ebitda_ttm', titulo: a.ebitda12, numero: true, render: (l) => compact(l.ebitda_ttm) },
    { chave: 'lucro_controladores_ttm', titulo: a.lucro12, numero: true, render: (l) => compact(l.lucro_controladores_ttm) },
    { chave: 'patrimonio_liquido', titulo: a.patrimonio, numero: true, render: (l) => compact(l.patrimonio_liquido) },
    { chave: 'divida_liquida', titulo: a.dividaLiquida, numero: true, render: (l) => compact(l.divida_liquida) },
    { chave: 'margem_ebitda', titulo: a.mgEbitda, numero: true, render: (l) => pct(l.margem_ebitda) },
    { chave: 'margem_liquida', titulo: a.mgLiquida, numero: true, render: (l) => pct(l.margem_liquida) },
    { chave: 'roe', titulo: 'ROE', numero: true, render: (l) => pct(l.roe) },
    { chave: 'divida_liquida_ebitda', titulo: a.divEbitda, numero: true, render: (l) => num(l.divida_liquida_ebitda, 2) },
  ]
  return (
    <div className="grade">
      <Card className="c7" titulo={a.receitaLucro} sub={a.receitaLucroSub}>
        <Bars
          categorias={last.map((l) => quarter(l.trimestre))}
          series={[
            { nome: a.receita, cor: SERIES[0], valores: last.map((l) => l.receita_ttm) },
            { nome: a.lucro, cor: SERIES[2], valores: last.map((l) => l.lucro_controladores_ttm) },
          ]}
          formato={(v) => compact(v)}
          altura={260}
          maxRotulos={8}
        />
      </Card>
      <Card className="c5" titulo={a.margens} sub={a.margensSub}>
        <SeriesChart series={margins} altura={260} formato={(v) => pct(v, 1)} />
      </Card>
      <Card
        className="c12"
        nota={
          tradedValue ? a.notaFinanceiro : a.notaGeral
        }
      >
        <Table linhas={[...f].reverse()} colunas={cols} porPagina={12} nomeCsv={`lastro_${p.ticker}_fundamentos`} rotulo={a.abas.fundamentos} />
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- multiples
// the label of each multiple comes from t.comum.multiplos
const MULTIPLES = [
  { valor: 'p_l', f: (v: number) => num(v, 1) },
  { valor: 'p_vp', f: (v: number) => num(v, 2) },
  { valor: 'ev_ebitda', f: (v: number) => num(v, 1) },
  { valor: 'dy_12m', f: (v: number) => pct(v, 1) },
] as const

function MultiplesTab({ p }: { p: AssetPackage }) {
  const [m, setM] = useState<(typeof MULTIPLES)[number]['valor']>('p_l')
  const [anos, setYears] = useState<Period>('5a')
  const { t } = useI18n()
  const a = t.ativo
  const def = MULTIPLES.find((x) => x.valor === m)!
  const label = t.comum.multiplos[m]
  const base = p.multiplos[p.multiplos.length - 1]?.data as string
  const pts = points(p.multiplos, 'data', m).filter((x) => x.time >= periodStart(base, anos) && (m === 'dy_12m' || x.value > 0))
  const vals = pts.map((x) => x.value)
  const med = quantile(vals, 0.5), q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75)
  const current = vals[vals.length - 1]
  const pctil = vals.length ? vals.filter((v) => v <= current).length / vals.length : NaN
  const row = (v: number) => pts.map((x) => ({ time: x.time, value: v }))
  const series: LwSeries[] = pts.length
    ? [
        { nome: label, cor: SERIES[0], pontos: pts, formato: def.f },
        { nome: a.mediana, cor: BRAND, pontos: row(med), largura: 1, formato: def.f },
        { nome: a.quartil1, cor: NEUTRAL, pontos: row(q1), largura: 1, tracejada: true, formato: def.f },
        { nome: a.quartil3, cor: NEUTRAL, pontos: row(q3), largura: 1, tracejada: true, formato: def.f },
      ]
    : []
  return (
    <div className="grade">
      <div className="c3 pilha">
        <Kpi rotulo={a.atual(label)} valor={def.f(current)} />
        <Kpi rotulo={a.medianaPeriodo} valor={def.f(med)} detalhe={a.quartis(def.f(q1), def.f(q3))} />
        <Kpi rotulo={a.percentil} valor={pct(pctil, 0)} detalhe={a.percentilDetalhe} />
      </div>
      <Card
        className="c9"
        titulo={a.historicoMultiplo}
        sub={a.historicoMultiploSub}
        acoes={
          <>
            <Segmented opcoes={MULTIPLES.map((x) => ({ valor: x.valor, rotulo: t.comum.multiplos[x.valor] }))} valor={m} onChange={setM} />
            <Segmented opcoes={PERIODS.filter((x) => x.valor !== '6m')} valor={anos} onChange={setYears} />
          </>
        }
        nota={a.multiplosNota}
      >
        {pts.length ? <SeriesChart series={series} altura={330} formato={def.f} /> : <Empty texto={a.semMultiplo} />}
      </Card>
    </div>
  )
}

// --------------------------------------------------------------- dividends
function DividendsTab({ p }: { p: AssetPackage }) {
  const { t } = useI18n()
  const a = t.ativo
  if (!p.proventos.length) return <Empty texto={a.semProventos} />
  const byYear = groupBy(p.proventos, (l) => String(l.data_ex).slice(0, 4))
  const anos = [...byYear.keys()].sort()
  const cols: Column[] = [
    { chave: 'data_com', titulo: t.mercado.dataCom, render: (l) => date(l.data_com) },
    { chave: 'data_ex', titulo: t.mercado.dataEx, render: (l) => date(l.data_ex) },
    { chave: 'tipos_provento', titulo: t.mercado.tipo, render: (l) => <span className="medio">{dividendTypes(l.tipos_provento)}</span> },
    { chave: 'provento_por_acao', titulo: a.valorBruto, numero: true, render: (l) => currency(l.provento_por_acao, 4) },
    { chave: 'jcp_por_acao', titulo: a.dosQuaisJcp, numero: true, render: (l) => (l.jcp_por_acao ? currency(l.jcp_por_acao, 4) : '-') },
    { chave: 'yield_evento', titulo: a.yield, numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <div className="grade">
      <Card className="c6" titulo={a.proventosAno} sub={a.proventosAnoSub}>
        <Bars categorias={anos} series={[{ nome: a.rsPorAcao, cor: BRAND, valores: anos.map((a) => sum(byYear.get(a)!.map((l) => l.provento_por_acao))) }]} formato={(v) => num(v, 2)} altura={240} />
      </Card>
      <Card className="c6" titulo={a.yieldAno} sub={a.yieldAnoSub}>
        <Bars categorias={anos} series={[{ nome: a.yield, cor: SERIES[0], valores: anos.map((a) => sum(byYear.get(a)!.map((l) => l.yield_evento))) }]} formato={(v) => pct(v, 1)} altura={240} />
      </Card>
      <Card className="c12">
        <Table linhas={p.proventos} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} porPagina={15} nomeCsv={`lastro_${p.ticker}_proventos`} rotulo={a.abas.proventos} />
      </Card>
    </div>
  )
}

// -------------------------------------------------------------------- risk
function RiskTab({ p }: { p: AssetPackage }) {
  const { t } = useI18n()
  const a = t.ativo
  const r = p.risco
  const last = r[r.length - 1] ?? {}
  const series: LwSeries[] = [
    { nome: a.retornoDiario, cor: NEUTRAL, tipo: 'histograma', pontos: points(r, 'data', 'retorno') },
    { nome: a.var99Hist, cor: SERIES[0], pontos: points(r, 'data', 'var99_historico').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: a.var99Ewma, cor: SERIES[1], pontos: points(r, 'data', 'var99_ewma').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: a.var99Fhs, cor: SERIES[2], pontos: points(r, 'data', 'var99_fhs').map((x) => ({ ...x, value: -x.value })), largura: 1 },
  ]
  const cols: Column[] = [
    { chave: 'metodo', titulo: a.metodo, render: (l) => a.metodos[l.metodo] ?? l.metodo },
    { chave: 'nivel', titulo: a.nivel, numero: true, render: (l) => pct(l.nivel, 0) },
    { chave: 'observacoes', titulo: a.dias, numero: true, render: (l) => integer(l.observacoes) },
    { chave: 'excecoes', titulo: a.excecoes, numero: true, render: (l) => l.excecoes },
    { chave: 'esperadas', titulo: a.esperadas, numero: true, render: (l) => num(l.esperadas, 0) },
    { chave: 'p_kupiec', titulo: 'p Kupiec', numero: true, dica: a.kupiecDica, render: (l) => <span className={l.p_kupiec < 0.05 ? 'baixa' : ''}>{num(l.p_kupiec, 3)}</span> },
    { chave: 'p_christoffersen', titulo: 'p Christoffersen', numero: true, dica: a.christoffersenDica, render: (l) => <span className={l.p_christoffersen < 0.05 ? 'baixa' : ''}>{num(l.p_christoffersen, 3)}</span> },
    { chave: 'excecoes_250d', titulo: a.exc250, numero: true, render: (l) => l.excecoes_250d ?? '-' },
    { chave: 'zona_basileia_250d', titulo: a.zonaBasileia, render: (l) => (l.zona_basileia_250d ? <span className={`selo selo-${{ verde: 'ok', amarela: 'alerta', vermelha: 'erro' }[l.zona_basileia_250d as string]}`}>{cat(l.zona_basileia_250d)}</span> : <span className="fraco">{a.so99}</span>) },
  ]
  const fac = p.fatores[0]
  const betas = fac
    ? [
        { rotulo: a.fatores.mkt, valor: fac.beta_mkt, t: fac.t_mkt },
        { rotulo: a.fatores.smb, valor: fac.beta_smb, t: fac.t_smb },
        { rotulo: a.fatores.hml, valor: fac.beta_hml, t: fac.t_hml },
        { rotulo: a.fatores.wml, valor: fac.beta_wml, t: fac.t_wml },
      ]
    : []
  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={a.varHist} valor={pct(last.var99_historico, 2)} detalhe={a.varHistDetalhe} />
        <Kpi rotulo={a.varEwma} valor={pct(last.var99_ewma, 2)} detalhe={a.varEwmaDetalhe} />
        <Kpi rotulo={a.varFhs} valor={pct(last.var99_fhs, 2)} detalhe={a.varFhsDetalhe} />
        <Kpi rotulo={a.es975} valor={pct(last.es975_historico, 2)} detalhe={a.es975Detalhe} />
      </div>
      <Card className="c12" titulo={a.retornosVar} sub={a.retornosVarSub} nota={a.retornosVarNota}>
        <SeriesChart series={series} altura={300} formato={(v) => pct(v, 2)} />
      </Card>
      <Card className="c7" titulo={a.backtest} sub={a.backtestSub}>
        {p.var_backtest.length ? <Table linhas={p.var_backtest} colunas={cols} /> : <Empty texto={a.historicoCurto} />}
      </Card>
      <Card
        className="c5"
        titulo={a.exposicao}
        sub={fac ? a.exposicaoSub(String(fac.meses), num(fac.r2, 2), pct(fac.alfa_anual, 1), num(fac.t_alfa, 1)) : undefined}
        nota={a.exposicaoNota}
      >
        {fac ? (
          <HBars
            itens={betas.map((b) => ({ rotulo: `${b.rotulo} (${num(b.t, 1)})`, valor: b.valor, cor: Math.abs(b.t) >= 2 ? SERIES[0] : NEUTRAL }))}
            formato={(v) => num(v, 2)}
            larguraRotulo={150}
            alturaLinha={30}
          />
        ) : (
          <Empty texto={a.sem36} />
        )}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ signal
function SignalTab({ p }: { p: AssetPackage }) {
  const { t } = useI18n()
  const a = t.ativo
  const s: Row | undefined = p.sinal[0]
  if (!s) return <Empty texto={a.semSinal} />
  const rsiText = s.rsi14 >= 70 ? a.ifr.sobrecomprado : s.rsi14 <= 30 ? a.ifr.sobrevendido : a.ifr.neutro
  return (
    <div className="grade">
      <Card className="c6" titulo={a.regraNotebook} sub={t.comum.leituraDe(date(s.data))}>
        <div className="sinal-grande">
          <span className={`selo ${s.comprado ? 'selo-ok' : 'selo-erro'}`}>{s.comprado ? a.curtaAcima : a.curtaAbaixo}</span>
          <span className="fraco">{a.ha(s.pregoes_desde_cruzamento)}</span>
        </div>
        <div className="pares">
          <div><span>SMA 10</span><b className="num">{num(s.sma10, 2)}</b></div>
          <div><span>SMA 60</span><b className="num">{num(s.sma60, 2)}</b></div>
          <div><span>{a.precoAjustado}</span><b className="num">{num(s.fechamento_ajustado, 2)}</b></div>
          <div><span>{a.probMeta}</span><b className="num">{s.prob_meta === null ? a.semEvento : pct(s.prob_meta, 0)}</b></div>
        </div>
        <p className="cartao-nota">{a.sinalNota}</p>
      </Card>
      <Card className="c6" titulo={a.osciladores}>
        <div className="pares">
          <div><span>{a.ifr14}</span><b className="num">{num(s.rsi14, 1)} <span className="fraco">{rsiText}</span></b></div>
          <div><span>{a.estocastico}</span><b className="num">{num(s.estocastico_k14, 1)}</b></div>
          <div><span>{a.roc20}</span><b><Var x={s.roc20} /></b></div>
          <div><span>{a.vol20}</span><b className="num">{pct(s.vol20, 1)}</b></div>
          <div><span>{a.distMax}</span><b><Var x={s.dist_max252} /></b></div>
          <div><span>{a.cusum10}</span><b>{s.evento_recente ? t.comum.sim : t.comum.nao}</b></div>
        </div>
        <p className="cartao-nota">{a.cusumNota}</p>
      </Card>
      <div className="c12">
        <Link className="botao" to="/laboratorio">{a.verValidacao}</Link>
      </div>
    </div>
  )
}

