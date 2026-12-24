// Candles with volume and moving averages. "Adjusted" multiplies OHLC by the factor
// fechamento_ajustado / fechamento of the day (dividends and corporate actions included),
// so the series stays continuous across splits and ex-dates.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type Time,
} from 'lightweight-charts'
import { UP, DOWN, SERIES } from '../../lib/colors'
import { useI18n } from '../../i18n/context'
import { compact, date as fmtDate, currentLocation, num } from '../../lib/format'
import type { Row } from '../../lib/data'
import { baseOptions } from './SeriesChart'

const priceFormat = (v: number) => (Math.abs(v) >= 1e5 ? compact(v) : num(v, 2))

type Candle = { time: string; open: number; high: number; low: number; close: number; volume: number }

function movingAverage(v: Candle[], n: number) {
  const out: { time: string; value: number }[] = []
  let sum = 0
  for (let i = 0; i < v.length; i++) {
    sum += v[i].close
    if (i >= n) sum -= v[i - n].close
    if (i >= n - 1) out.push({ time: v[i].time, value: sum / n })
  }
  return out
}

export function CandleChart(props: {
  cotacoes: Row[]
  ajustado: boolean
  medias?: number[]
  proventos?: Row[]
  eventos?: Row[]
  altura?: number
}) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const [readout, setReadout] = useState<{ v: Candle; ant?: Candle; x: number } | null>(null)
  const { t, idioma } = useI18n()

  const candles = useMemo<Candle[]>(
    () =>
      props.cotacoes
        .filter((c) => c.fechamento && c.abertura)
        .map((c) => {
          const f = props.ajustado && c.fechamento_ajustado ? c.fechamento_ajustado / c.fechamento : 1
          return {
            time: c.data,
            open: c.abertura * f, high: c.maxima * f, low: c.minima * f, close: c.fechamento * f,
            volume: c.volume_financeiro ?? 0,
          }
        }),
    [props.cotacoes, props.ajustado],
  )

  useEffect(() => {
    if (!container.current) return
    // the locale formatter applies to both scales; price never exceeds 100 thousand, volume does
    const g = createChart(container.current, baseOptions(priceFormat))
    chart.current = g
    return () => {
      g.remove()
      chart.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = chart.current
    if (!g || !candles.length) return
    const c = g.addSeries(CandlestickSeries, {
      upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN,
      priceLineVisible: false,
    })
    c.setData(candles.map((v) => ({ time: v.time as Time, open: v.open, high: v.high, low: v.low, close: v.close })))
    const vol = g.addSeries(
      HistogramSeries,
      { priceFormat: { type: 'custom', formatter: (v: number) => compact(v), minMove: 1 }, priceLineVisible: false, lastValueVisible: false },
      1,
    )
    vol.setData(
      candles.map((v) => ({ time: v.time as Time, value: v.volume, color: v.close >= v.open ? 'rgba(76,195,138,0.45)' : 'rgba(240,104,106,0.45)' })),
    )
    const painel = g.panes()[1]
    painel?.setHeight(Math.round((props.altura ?? 420) * 0.2))
    const linhas = (props.medias ?? []).map((n, i) => {
      const s = g.addSeries(LineSeries, { color: [SERIES[0], SERIES[3]][i % 2], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
      s.setData(movingAverage(candles, n).map((p) => ({ time: p.time as Time, value: p.value })))
      return s
    })
    const marks = [
      ...(props.proventos ?? []).map((p) => ({ time: p.data_ex as Time, position: 'belowBar' as const, color: '#c9a45c', shape: 'circle' as const, text: '' })),
      ...(props.eventos ?? []).map((e) => ({ time: e.data as Time, position: 'aboveBar' as const, color: '#9887ef', shape: 'arrowDown' as const, text: e.multiplicador_evento > 1 ? t.graficos.desdobramento : t.graficos.grupamento })),
    ].filter((m) => candles.some((v) => v.time === m.time)).sort((a, b) => String(a.time).localeCompare(String(b.time)))
    const markers = createSeriesMarkers(c, marks)
    const n = candles.length
    g.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 2 })

    const move = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      if (!param.time || !param.point) return setReadout(null)
      const i = candles.findIndex((v) => v.time === param.time)
      if (i < 0) return setReadout(null)
      setReadout({ v: candles[i], ant: candles[i - 1], x: param.point.x })
    }
    g.subscribeCrosshairMove(move)
    return () => {
      // chart already destroyed by the effect above when the screen unmounts: nothing to clean up
      if (chart.current !== g) return
      g.unsubscribeCrosshairMove(move)
      markers.detach()
      for (const s of [c, vol, ...linhas]) g.removeSeries(s)
    }
  }, [candles, props.medias, props.proventos, props.eventos, props.altura, t])

  // language change: axis and crosshair format
  useEffect(() => {
    chart.current?.applyOptions({ localization: currentLocation(priceFormat) })
  }, [idioma])

  const v = readout?.v ?? candles[candles.length - 1]
  const prev = readout ? readout.ant : candles[candles.length - 2]
  const varDay = v && prev ? v.close / prev.close - 1 : null
  return (
    <div>
      {v && (
        <div className="legenda num" style={{ marginBottom: 8, gap: '4px 16px' }}>
          <span className="fraco">{fmtDate(v.time)}</span>
          <span>{t.graficos.abertura} {num(v.open)}</span>
          <span>{t.graficos.maxima} {num(v.high)}</span>
          <span>{t.graficos.minima} {num(v.low)}</span>
          <span>{t.graficos.fechamento} {num(v.close)}</span>
          {varDay !== null && <span className={varDay >= 0 ? 'alta' : 'baixa'}>{(varDay >= 0 ? '+' : '') + num(varDay * 100)}%</span>}
          <span className="fraco">{t.graficos.volume} R$ {compact(v.volume)}</span>
          {(props.medias ?? []).map((m, i) => (
            <span key={m}>
              <i className="marcador linha" style={{ background: [SERIES[0], SERIES[3]][i % 2] }} /> {t.graficos.mm}{m}
            </span>
          ))}
        </div>
      )}
      <div className="lw-container" style={{ height: props.altura ?? 420 }}>
        <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      </div>
    </div>
  )
}
