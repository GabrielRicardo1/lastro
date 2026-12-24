import { useMemo, useState } from 'react'
import { Card, State, Kpi, Segmented, Var } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { XYLines, Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { returnColor, NEUTRAL, SERIES } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { date, monthNumber, currency, num, pct, pp } from '../lib/format'
import { groupBy, base100, periodStart, PERIODS, points, breakGaps, type Period } from '../lib/series'

type Rate = 'taxa_nominal' | 'taxa_real' | 'inflacao_implicita'
const RATES: Rate[] = ['taxa_nominal', 'taxa_real', 'inflacao_implicita']

export default function Macro() {
  const { t } = useI18n()
  const state = useTables(['mercado/curva', 'mercado/curva_historico', 'mercado/focus', 'mercado/macro_mensal', 'mercado/classes_por_ano', 'mercado/globais'])
  return (
    <>
      <Header
        titulo={t.layout.titulos.macro}
        descricao={t.macro.descricao}
      />
      <State estado={state}>{([curva, hist, focus, macro, classes, globais]) => <Content {...{ curva, hist, focus, macro, classes, globais }} />}</State>
    </>
  )
}

function Content(p: { curva: Row[]; hist: Row[]; focus: Row[]; macro: Row[]; classes: Row[]; globais: Row[] }) {
  const [rate, setRate] = useState<Rate>('taxa_nominal')
  const [rateHist, setRateHist] = useState<Rate>('taxa_nominal')
  const { t } = useI18n()
  const m = t.macro
  const rates = RATES.map((valor) => ({ valor, rotulo: m.taxas[valor] }))

  const LABELS = ['data-base', '1 mês', '6 meses', '12 meses', '24 meses'] // i18n-ignore (data keys)
  const curvas = LABELS.map((r, i) => {
    const ls = p.curva.filter((l) => l.rotulo === r && l[rate] !== null)
    return {
      nome: r === 'data-base' ? t.comum.hoje(date(ls[0]?.data)) : t.comum.atras[r] ?? r,
      cor: SERIES[i],
      tracejada: i > 0,
      pontos: ls.map((l) => ({ x: l.prazo_anos, y: l[rate] })),
    }
  }).filter((c) => c.pontos.length)

  const byTenor = groupBy(p.hist, (l) => String(l.prazo_anos))
  const tenors = [...byTenor.keys()].sort((a, b) => +a - +b)
  const histSeries: LwSeries[] = tenors.map((pz, i) => ({ nome: m.anos(pz), cor: SERIES[i], pontos: breakGaps(points(byTenor.get(pz)!, 'data', rateHist)) }))
  // the 10-year vertex only exists when Tesouro Direto offers a fixed-rate bond that long (half
  // of the history); the slope uses the longest vertex with at least 90% coverage
  const coverage = (pz: string) => points(byTenor.get(pz) ?? [], 'data', 'taxa_nominal').length
  const long = [...tenors].reverse().find((pz) => coverage(pz) >= 0.9 * coverage(tenors[0])) ?? tenors[tenors.length - 1]
  const slope = useMemo(() => {
    const short = new Map(points(byTenor.get(tenors[0]) ?? [], 'data', 'taxa_nominal').map((x) => [x.time, x.value]))
    return points(byTenor.get(long) ?? [], 'data', 'taxa_nominal')
      .filter((x) => short.has(x.time))
      .map((x) => ({ time: x.time, value: x.value - short.get(x.time)! }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.hist])

  const today = (pz: number, k: Rate) => p.curva.find((l) => l.rotulo === 'data-base' && l.prazo_anos === pz)?.[k] as number | undefined
  const lastMacro = p.macro[p.macro.length - 1]

  return (
    <>
      <div className="linha-kpis">
        <Kpi rotulo={m.selicMeta} valor={num(lastMacro.selic_meta_fim, 2) + '%'} detalhe={m.fimDe(monthNumber(lastMacro.mes))} />
        <Kpi rotulo={m.ipca12} valor={pct(lastMacro.ipca_12m, 2)} detalhe={m.noMes(pct(lastMacro.ipca, 2))} />
        <Kpi rotulo={m.pre2} valor={pct(today(2, 'taxa_nominal'), 2)} detalhe={m.real(pct(today(2, 'taxa_real'), 2))} />
        <Kpi rotulo={m.pre10} valor={pct(today(10, 'taxa_nominal'), 2)} detalhe={m.real(pct(today(10, 'taxa_real'), 2))} />
        <Kpi rotulo={m.implicita5} valor={pct(today(5, 'inflacao_implicita'), 2)} detalhe={m.implicitaDetalhe} />
      </div>
      <div className="grade">
        <Card
          className="c6"
          titulo={m.estrutura}
          sub={m.estruturaSub}
          acoes={<Segmented opcoes={rates} valor={rate} onChange={setRate} />}
          nota={m.estruturaNota}
        >
          <XYLines series={curvas} formatoX={(v) => num(v, Number.isInteger(v) ? 0 : 1) + t.comum.sufixoAnos} formatoY={(v) => pct(v, 1)} rotuloX={t.comum.prazoAnos} altura={300} />
        </Card>
        <Card className="c6" titulo={m.vertices} acoes={<Segmented opcoes={rates} valor={rateHist} onChange={setRateHist} />}>
          <SeriesChart series={histSeries} altura={300} formato={(v) => pct(v, 2)} />
        </Card>
        <Card className="c12" titulo={m.inclinacao(long, tenors[0])} sub={m.inclinacaoSub}>
          <SeriesChart series={[{ nome: m.inclinacaoSerie, cor: SERIES[0], tipo: 'base', pontos: slope }]} altura={200} formato={(v) => pp(v, 2)} legenda={false} />
        </Card>

        <Focus focus={p.focus} />
        <MonthlyMacro macro={p.macro} />
        <Classes classes={p.classes} />
        <GlobalMarkets globais={p.globais} />
      </div>
    </>
  )
}

const INDICATORS = ['Selic', 'IPCA', 'Câmbio', 'PIB Total'] // i18n-ignore (data keys)

function Focus({ focus }: { focus: Row[] }) {
  const [ind, setInd] = useState('Selic')
  const { t } = useI18n()
  const m = t.macro
  const linhas = focus.filter((l) => l.indicador === ind)
  const anos = [...new Set(linhas.map((l) => l.ano_referencia as number))].sort()
  const fmt = ind === 'Câmbio' ? (v: number) => currency(v, 2) : (v: number) => num(v, 2) + '%' // i18n-ignore (data key)
  const series: LwSeries[] = anos.map((a, i) => ({ nome: String(a), cor: SERIES[i], pontos: points(linhas.filter((l) => l.ano_referencia === a), 'data', 'mediana') }))
  const last = anos.map((a) => linhas.filter((l) => l.ano_referencia === a).pop())
  return (
    <Card
      className="c7"
      titulo={m.focus}
      sub={m.focusSub}
      acoes={<Segmented opcoes={INDICATORS.map((i) => ({ valor: i, rotulo: m.indicadores[i] ?? i }))} valor={ind} onChange={setInd} />}
      nota={
        <>
          {m.focusNota}{' '}
          {last.map((u, i) => u && <span key={i}>{m.focusLeitura(String(u.ano_referencia), fmt(u.mediana), String(u.respondentes))}{i < last.length - 1 ? '; ' : '.'}</span>)}
        </>
      }
    >
      <SeriesChart series={series} altura={280} formato={fmt} />
    </Card>
  )
}

function MonthlyMacro({ macro }: { macro: Row[] }) {
  const { t } = useI18n()
  const m = t.macro
  const series = useMemo<LwSeries[]>(() => {
    const real: { time: string; value: number }[] = []
    for (let i = 11; i < macro.length; i++) {
      const lookback = macro.slice(i - 11, i + 1)
      if (lookback.some((l) => l.cdi_mes === null)) continue
      const cdi12 = lookback.reduce((a, l) => a * (1 + l.cdi_mes), 1) - 1
      if (macro[i].ipca_12m !== null) real.push({ time: macro[i].mes, value: (1 + cdi12) / (1 + macro[i].ipca_12m) - 1 })
    }
    return [
      { nome: m.selicMeta, cor: SERIES[0], pontos: points(macro, 'mes', 'selic_meta_fim').map((x) => ({ ...x, value: x.value / 100 })) },
      { nome: m.ipca12m, cor: SERIES[1], pontos: points(macro, 'mes', 'ipca_12m') },
      { nome: m.juroReal, cor: SERIES[2], pontos: real },
    ]
  }, [macro, m])
  return (
    <Card className="c5" titulo={m.politica} sub={m.politicaSub} nota={m.politicaNota}>
      <SeriesChart series={series} altura={280} formato={(v) => pct(v, 1)} />
    </Card>
  )
}

function Classes({ classes }: { classes: Row[] }) {
  const { t } = useI18n()
  const m = t.macro
  const bms = [...new Set(classes.map((l) => l.benchmark as string))]
  const anos = [...new Set(classes.map((l) => l.ano as number))].sort()
  const idx = new Map(classes.map((l) => [`${l.benchmark}|${l.ano}`, l]))
  const partial = classes.find((l) => l.ano_parcial)?.ano
  // sort by cumulative return over the period
  const cum = (b: string) => anos.reduce((a, y) => a * (1 + (idx.get(`${b}|${y}`)?.retorno ?? 0)), 1)
  const ordem = [...bms].sort((a, b) => cum(b) - cum(a))
  return (
    <Card
      className="c12"
      titulo={m.classes}
      sub={m.classesSub}
      nota={(partial ? m.parcial(partial) : '') + m.classesNota}
    >
      <Heatmap
        linhas={ordem.map((b) => m.nomesClasse[b] ?? b)}
        colunas={anos.map(String)}
        valor={(i, j) => idx.get(`${ordem[i]}|${anos[j]}`)?.retorno ?? null}
        cor={(v) => returnColor(v, 0.4)}
        formato={(v) => pct(v, 0)}
        mostrarValores
        rotuloColuna={(c) => (+c === partial ? c + '*' : c)}
        larguraRotulo={120}
        alturaCelula={28}
      />
    </Card>
  )
}

function GlobalMarkets({ globais }: { globais: Row[] }) {
  const byCode = useMemo(() => groupBy(globais, (l) => l.codigo), [globais])
  const meta = [...byCode].map(([codigo, ls]) => ({ codigo, nome: ls[0].nome as string, grupo: ls[0].grupo as string, moeda: ls[0].moeda as string }))
  const prices = meta.filter((m) => m.grupo !== 'volatilidade' && m.grupo !== 'juros_global')
  const [sel, setSel] = useState<string[]>(['^BVSP', '^GSPC', '^IXIC', '^STOXX50E', 'GC=F'])
  const [period, setPeriod] = useState<Period>('3a')
  const { t } = useI18n()
  const m = t.macro
  const latestRow = globais.reduce((a, l) => (l.data > a ? l.data : a), '')
  const since = periodStart(latestRow, period)
  const series: LwSeries[] = sel.map((c, i) => ({ nome: cat(meta.find((x) => x.codigo === c)?.nome) ?? c, cor: SERIES[i], pontos: base100(points(byCode.get(c) ?? [], 'data', 'fechamento'), since) }))
  const nivel = (c: string, cor: string, f: (v: number) => string): LwSeries[] => [{ nome: c, cor, pontos: points(byCode.get(c) ?? [], 'data', 'fechamento').filter((x) => x.time >= since), formato: f }]
  const table = prices.map((m) => {
    const pts = points(byCode.get(m.codigo) ?? [], 'data', 'fechamento')
    const last = pts[pts.length - 1]
    const before = (d: string) => pts.filter((x) => x.time <= d).pop()?.value
    return { ...m, ult: last?.value, r1a: last && before(periodStart(last.time, '1a')) ? last.value / before(periodStart(last.time, '1a'))! - 1 : null }
  })
  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : s.length >= SERIES.length ? s : [...s, c]))
  return (
    <>
      <Card
        className="c8"
        titulo={m.globais}
        sub={m.globaisSub}
        acoes={<Segmented opcoes={PERIODS} valor={period} onChange={setPeriod} />}
        nota={m.globaisNota}
      >
        <SeriesChart series={series} altura={300} formato={(v) => num(v, 1)} />
      </Card>
      <Card className="c4" titulo={m.em12}>
        <table className="tabela">
          <tbody>
            {table.map((g) => (
              <tr key={g.codigo} className="clicavel" onClick={() => toggle(g.codigo)}>
                <td>
                  <span className="com-marcador">
                    <i className="marcador" style={{ background: sel.includes(g.codigo) ? SERIES[sel.indexOf(g.codigo)] : 'transparent', border: `1px solid ${sel.includes(g.codigo) ? 'transparent' : NEUTRAL}` }} />
                    {cat(g.nome)}
                  </span>
                </td>
                <td className="direita fraco">{cat(g.moeda)}</td>
                <td className="direita"><Var x={g.r1a} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="c6" titulo={m.vix} sub={m.vixSub}>
        <SeriesChart series={nivel('^VIX', SERIES[4], (v) => num(v, 1))} altura={200} legenda={false} formato={(v) => num(v, 1)} />
      </Card>
      <Card className="c6" titulo={m.treasury} sub={m.treasurySub}>
        <SeriesChart series={nivel('^TNX', SERIES[5], (v) => num(v, 2) + '%')} altura={200} legenda={false} formato={(v) => num(v, 2) + '%'} />
      </Card>
    </>
  )
}
