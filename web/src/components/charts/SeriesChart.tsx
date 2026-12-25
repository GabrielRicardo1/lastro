// Time series with lightweight-charts (TradingView, Apache 2.0): zoom,
// drag and crosshair. The tooltip is our own, with the values of every series.
import { useEffect, useRef, useState } from 'react'
import {
  AreaSeries,
  BaselineSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type SeriesType,
  TickMarkType,
  type Time,
} from 'lightweight-charts'
import { AXIS, GRID, TEXT2 } from '../../lib/colors'
import { useI18n } from '../../i18n/context'
import { dict } from '../../i18n/state'
import { date as fmtDate, currentLocation, plainNumber } from '../../lib/format'

export type Point = { time: string; value: number }
export type LwSeries = {
  nome: string
  cor: string
  pontos: Point[]
  tipo?: 'linha' | 'area' | 'histograma' | 'base'
  largura?: number
  tracejada?: boolean
  escala?: 'right' | 'left'
  formato?: (v: number) => string
}

// time axis ticks in the same pattern as the rest of the site (jan/25, 2025, 15/03; in EN Jan '25, 2025, 03/15)
function markTime(t: Time, kind: TickMarkType) {
  let a: number, m: number, d: number
  if (typeof t === 'string') [a, m, d] = t.split('-').map(Number)
  else if (typeof t === 'number') {
    const dt = new Date(t * 1000)
    ;[a, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]
  } else ({ year: a, month: m, day: d } = t)
  if (kind === TickMarkType.Year) return String(a)
  const f = dict().fmt
  if (kind === TickMarkType.Month) return f.mesAno(f.meses[m - 1], String(a).slice(2))
  return f.diaMes(String(d).padStart(2, '0'), String(m).padStart(2, '0'))
}

// the library draws the line across empty points; a NaN in `pontos` marks a gap
// and the two points around it become transparent, which hides the segment crossing it
function withGaps(points: Point[]) {
  const out: { time: Time; value: number; color?: string }[] = []
  let after = false
  for (const p of points) {
    if (Number.isNaN(p.value)) {
      if (out.length) out[out.length - 1].color = 'transparent'
      after = true
      continue
    }
    out.push(after ? { time: p.time as Time, value: p.value, color: 'transparent' } : { time: p.time as Time, value: p.value })
    after = false
  }
  return out
}

export const baseOptions = (format: (v: number) => string) => ({
  layout: {
    background: { type: ColorType.Solid, color: 'transparent' },
    textColor: TEXT2,
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--fonte'),
    fontSize: 11,
    attributionLogo: false,
  },
  grid: { vertLines: { visible: false }, horzLines: { color: GRID } },
  rightPriceScale: { borderColor: AXIS },
  leftPriceScale: { borderColor: AXIS },
  timeScale: { borderColor: AXIS, rightOffset: 2, minBarSpacing: 0.05, tickMarkFormatter: markTime },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#566078', labelBackgroundColor: '#2a3346' },
    horzLine: { color: '#566078', labelBackgroundColor: '#2a3346' },
  },
  localization: currentLocation(format),
  autoSize: true,
})

type Readout = { data: string; x: number; y: number; larg: number; valores: { nome: string; cor: string; v: number; f: (v: number) => string }[] }

export function SeriesChart(props: {
  series: LwSeries[]
  altura?: number
  formato?: (v: number) => string
  logaritmica?: boolean
  legenda?: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const [readout, setReadout] = useState<Readout | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const { t, idioma } = useI18n()
  const format = props.formato ?? ((v: number) => plainNumber(v, 2))

  useEffect(() => {
    if (!container.current) return
    // the height comes from the container (autoSize); passing height as well makes the library warn
    // fixed edges: the library then pulls the first and last time labels inside the axis,
    // which keeps them whole on narrow screens (otherwise "2024" shows up as "024")
    const base = baseOptions(format)
    const g = createChart(container.current, { ...base, timeScale: { ...base.timeScale, fixLeftEdge: true, fixRightEdge: true } })
    chart.current = g
    return () => {
      g.remove()
      chart.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = chart.current
    if (!g) return
    g.applyOptions({
      rightPriceScale: { mode: props.logaritmica ? 1 : 0 },
      leftPriceScale: { visible: props.series.some((s) => s.escala === 'left') },
      localization: currentLocation(format),
    })
    const created: { s: ISeriesApi<SeriesType>; def: LwSeries }[] = []
    for (const def of props.series) {
      if (hidden.has(def.nome)) continue
      const common = { priceScaleId: def.escala ?? 'right', lastValueVisible: false, priceLineVisible: false, title: '' }
      let s: ISeriesApi<SeriesType>
      if (def.tipo === 'area') {
        s = g.addSeries(AreaSeries, { ...common, lineColor: def.cor, topColor: def.cor + '55', bottomColor: def.cor + '05', lineWidth: 2 })
      } else if (def.tipo === 'histograma') {
        s = g.addSeries(HistogramSeries, { ...common, color: def.cor })
      } else if (def.tipo === 'base') {
        s = g.addSeries(BaselineSeries, {
          ...common,
          baseValue: { type: 'price', price: 0 },
          topLineColor: '#4cc38a', bottomLineColor: '#f0686a',
          topFillColor1: 'rgba(76,195,138,0.25)', topFillColor2: 'rgba(76,195,138,0.02)',
          bottomFillColor1: 'rgba(240,104,106,0.02)', bottomFillColor2: 'rgba(240,104,106,0.25)',
          lineWidth: 2,
        })
      } else {
        s = g.addSeries(LineSeries, {
          ...common,
          color: def.cor,
          lineWidth: (def.largura ?? 2) as 1 | 2 | 3 | 4,
          lineStyle: def.tracejada ? LineStyle.Dashed : LineStyle.Solid,
        })
      }
      s.setData(withGaps(def.pontos))
      created.push({ s, def })
    }
    g.timeScale().fitContent()

    const move = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      if (!param.time || !param.point || param.point.x < 0) return setReadout(null)
      const valores = created
        .map(({ s, def }) => {
          const d = param.seriesData.get(s) as { value?: number } | undefined
          return d?.value === undefined ? null : { nome: def.nome, cor: def.cor, v: d.value, f: def.formato ?? format }
        })
        .filter((v): v is NonNullable<typeof v> => v !== null)
      setReadout({ data: String(param.time), x: param.point.x, y: param.point.y, larg: container.current?.clientWidth ?? 0, valores })
    }
    g.subscribeCrosshairMove(move)
    return () => {
      // when the screen unmounts the effect above has already destroyed the chart (cleanups run in the
      // order the effects were declared); touching it again throws
      if (chart.current !== g) return
      g.unsubscribeCrosshairMove(move)
      for (const { s } of created) g.removeSeries(s)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.series, props.altura, props.logaritmica, hidden])

  // language change: time axis, crosshair label and price format
  useEffect(() => {
    chart.current?.applyOptions({ localization: currentLocation(format), timeScale: { tickMarkFormatter: markTime } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idioma])

  const boxWidth = readout?.larg ?? 0
  return (
    <div>
      {props.legenda !== false && props.series.length > 1 && (
        <div className="legenda" style={{ marginBottom: 8 }}>
          {props.series.map((s) => (
            <button
              key={s.nome}
              className={hidden.has(s.nome) ? 'apagado' : ''}
              onClick={() =>
                setHidden((o) => {
                  const n = new Set(o)
                  if (n.has(s.nome)) n.delete(s.nome)
                  else n.add(s.nome)
                  return n
                })
              }
              title={t.comum.mostrarEsconder}
            >
              <i className={`marcador ${s.tipo === 'histograma' ? '' : 'linha'}`} style={{ background: s.cor }} />
              {s.nome}
            </button>
          ))}
        </div>
      )}
      <div className="lw-container" style={{ height: props.altura ?? 300 }}>
        <div ref={container} style={{ position: 'absolute', inset: 0 }} />
        {readout && readout.valores.length > 0 && (
          <div
            className="dica"
            style={{
              top: 6,
              left: readout.x > boxWidth - 220 ? undefined : readout.x + 16,
              right: readout.x > boxWidth - 220 ? boxWidth - readout.x + 16 : undefined,
            }}
          >
            <div className="dica-titulo">{fmtDate(readout.data)}</div>
            {readout.valores.map((v) => (
              <div className="dica-linha" key={v.nome}>
                <span className="nome">
                  <i className="marcador linha" style={{ background: v.cor }} />
                  {v.nome}
                </span>
                <span className="num">{v.f(v.v)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
