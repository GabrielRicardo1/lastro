import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Card, State, Kpi, SourceBadge, SimulatedBadge, Segmented, Var } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { HBars, XYLines } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { BENCHMARK_COLOR, SERIES } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { compact, date, integer, monthYear, compactCurrency, num, pct } from '../lib/format'
import { base100, periodStart, PERIODS, points, sum, type Period } from '../lib/series'

const BENCHMARKS = ['IBOV', 'CDI', 'SMLL', 'IDIV', 'SP500_BRL', 'OURO']

export default function Overview() {
  const { t } = useI18n()
  const state = useTables([
    'mercado/painel', 'mercado/benchmarks', 'mercado/setores', 'mercado/curva', 'wealth/auc_mensal', 'quant/estrategias',
  ])
  return (
    <>
      <Header
        titulo={t.visao.titulo}
        descricao={t.visao.descricao}
      />
      <State estado={state}>{([painel, bench, setores, curva, auc, estr]) => <Content {...{ painel, bench, setores, curva, auc, estr }} />}</State>
    </>
  )
}

function Content(p: { painel: Row[]; bench: Row[]; setores: Row[]; curva: Row[]; auc: Row[]; estr: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const v = t.visao
  const [period, setPeriod] = useState<Period>('3a')
  const last = p.bench[p.bench.length - 1]
  const base = last.data as string

  const latest = (col: string, since?: string) => {
    const linhas = p.bench.filter((l) => l[col] !== null && (!since || l.data <= since))
    return linhas[linhas.length - 1]?.[col] as number | undefined
  }
  const ibov = latest('IBOV')!
  const ibovPrev = p.bench.filter((l) => l.IBOV !== null).slice(-2)[0].IBOV as number
  const one = periodStart(base, '1a')
  const ibov12 = ibov / latest('IBOV', one)! - 1
  const cdi12 = latest('CDI')! / latest('CDI', one)! - 1
  const usd = latest('USD')!
  const usd12 = usd / latest('USD', one)! - 1

  const universe = p.painel.filter((l) => l.classe === 'acao')
  const actions = universe.filter((l) => l.negociado_na_data_base)
  // same base for the share and for the count shown under it
  const withMa200 = actions.filter((l) => l.mm200 !== null)
  const aboveCount = withMa200.filter((l) => l.fechamento > l.mm200).length

  const series = useMemo<LwSeries[]>(() => {
    const since = periodStart(base, period)
    return BENCHMARKS.map((k) => ({
      nome: v.nomes[k],
      cor: BENCHMARK_COLOR[k],
      pontos: base100(points(p.bench, 'data', k), since),
    }))
  }, [p.bench, period, base, v])

  const movers = [...actions].sort((a, b) => b.retorno_dia - a.retorno_dia)
  const moverItem = (l: Row) => ({
    rotulo: l.ticker,
    valor: l.retorno_dia,
    aoClicar: () => nav(`/ativo/${l.ticker}`),
    detalhe: (
      <>
        <div className="dica-titulo">{l.nome}</div>
        <div>{v.fechamento(num(l.fechamento))}</div>
      </>
    ),
  })

  const labels = ['data-base', '6 meses', '12 meses'] // i18n-ignore (data keys)
  const curvas = labels.map((r, i) => {
    const linhas = p.curva.filter((l) => l.rotulo === r && l.taxa_nominal !== null)
    return {
      nome: r === 'data-base' ? t.comum.hoje(date(linhas[0]?.data)) : t.comum.atras[r] ?? r,
      cor: SERIES[i],
      tracejada: i > 0,
      pontos: linhas.map((l) => ({ x: l.prazo_anos, y: l.taxa_nominal })),
    }
  })
  const di1 = p.curva.find((l) => l.rotulo === 'data-base' && l.prazo_anos === 2)?.taxa_nominal

  const total = p.auc.filter((l) => l.id_equipe === 'TOTAL')
  const t12 = total.slice(-12)
  const endAuc = t12[t12.length - 1]
  const main = p.estr.find((l) => l.principal)
  const ibovStrategy = p.estr.find((l) => l.estrategia === 'ibovespa')
  const best = [...p.estr].filter((l) => l.estrategia.startsWith('meta') || l.estrategia.startsWith('primario')).sort((a, b) => b.sharpe - a.sharpe)[0]

  return (
    <>
      <div className="linha-kpis">
        <Kpi rotulo={v.ibovespa} valor={num(ibov, 0)} detalhe={<><Var x={ibov / ibovPrev - 1} /> {t.comum.noDia}, <Var x={ibov12} /> {t.comum.em12m}</>} />
        <Kpi rotulo={v.cdi12} valor={pct(cdi12, 2)} detalhe={v.cdi12Detalhe} />
        <Kpi rotulo={v.pre2} valor={pct(di1, 2)} detalhe={v.pre2Detalhe} />
        <Kpi rotulo={v.dolar} valor={'R$ ' + num(usd, 3)} detalhe={<><Var x={usd12} /> {t.comum.em12m}</>} />
        <Kpi rotulo={v.acimaMm200} valor={pct(aboveCount / withMa200.length, 0)} detalhe={v.acimaMm200Detalhe(aboveCount, withMa200.length, universe.length)} />
      </div>

      <div className="grade">
        <Card
          className="c8"
          titulo={v.classes}
          sub={v.classesSub}
          acoes={<Segmented opcoes={PERIODS} valor={period} onChange={setPeriod} rotulo={t.comum.periodo} />}
          nota={<>{v.classesNota} <SourceBadge fonte={t.comum.dadosReais} /></>}
        >
          <SeriesChart series={series} altura={330} formato={(v) => num(v, 1)} />
        </Card>

        <Card className="c4" titulo={v.movers} sub={v.moversSub(date(base))}>
          <HBars itens={[...movers.slice(0, 6), ...movers.slice(-6)].map(moverItem)} corPorSinal formato={(v) => pct(v, 1, true)} larguraRotulo={56} alturaLinha={26} />
        </Card>

        <Card className="c6" titulo={v.setores} sub={v.setoresSub}>
          <HBars
            itens={[...p.setores]
              .sort((a, b) => b.retorno_12m_mediana - a.retorno_12m_mediana)
              .map((s) => ({
                rotulo: cat(s.setor),
                valor: s.retorno_12m_mediana,
                detalhe: (
                  <>
                    <div className="dica-titulo">{cat(s.setor)}</div>
                    <div>{v.setorAcoes(s.ativos, compact(s.valor_mercado))}</div>
                    <div>{v.setorMultiplos(num(s.p_l_mediano, 1), pct(s.dy_mediano))}</div>
                  </>
                ),
              }))}
            corPorSinal
            formato={(v) => pct(v, 1, true)}
            larguraRotulo={170}
          />
        </Card>

        <Card className="c6" titulo={v.curva} sub={v.curvaSub} acoes={<Link className="botao fantasma" to="/macro">{t.layout.telas.macro}</Link>}>
          <XYLines series={curvas} formatoX={(x) => num(x, Number.isInteger(x) ? 0 : 1) + t.comum.sufixoAnos} formatoY={(x) => pct(x, 1)} rotuloX={t.comum.prazoAnos} altura={250} />
        </Card>

        <Card
          className="c6"
          titulo={<>{v.assessoria} <SimulatedBadge /></>}
          sub={v.assessoriaSub(monthYear(endAuc.mes))}
          acoes={<Link className="botao fantasma" to="/wealth">{t.comum.abrir}</Link>}
        >
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">{v.auc}</div><div className="destaque-numero num">{compactCurrency(endAuc.auc_final, 2)}</div></div>
            <div><div className="kpi-rotulo">{v.captacao12}</div><div className="destaque-numero num">{compactCurrency(sum(t12.map((l) => l.captacao_liquida)))}</div></div>
            <div><div className="kpi-rotulo">{v.clientesAtivos}</div><div className="destaque-numero num">{integer(endAuc.clientes_ativos)}</div></div>
          </div>
        </Card>

        <Card className="c6" titulo={v.lab} sub={v.labSub} acoes={<Link className="botao fantasma" to="/laboratorio">{t.comum.abrir}</Link>}>
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">{v.sharpePrincipal}</div><div className="destaque-numero num">{num(main?.sharpe, 2)}</div></div>
            <div><div className="kpi-rotulo">{v.sharpeMelhor}</div><div className="destaque-numero num">{num(best?.sharpe, 2)} <span className="fraco" style={{ fontSize: 14 }}>DSR {pct(best?.dsr, 0)}</span></div></div>
            <div><div className="kpi-rotulo">{v.ibovPeriodo}</div><div className="destaque-numero num">{num(ibovStrategy?.sharpe, 2)}</div></div>
          </div>
          <p className="cartao-nota">{v.labNota}</p>
        </Card>
      </div>
    </>
  )
}
