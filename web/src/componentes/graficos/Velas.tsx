// Candles com volume e médias móveis. "Ajustado" multiplica OHLC pelo fator
// fechamento_ajustado / fechamento do dia (proventos e eventos incorporados),
// então a série fica contínua em desdobramentos e datas ex.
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
import { ALTA, BAIXA, SERIES } from '../../lib/cores'
import { useI18n } from '../../i18n/contexto'
import { compacto, data as fmtData, localizacao, num } from '../../lib/formato'
import type { Linha } from '../../lib/dados'
import { opcoesBase } from './Serie'

const formatoPreco = (v: number) => (Math.abs(v) >= 1e5 ? compacto(v) : num(v, 2))

type Vela = { time: string; open: number; high: number; low: number; close: number; volume: number }

function mediaMovel(v: Vela[], n: number) {
  const out: { time: string; value: number }[] = []
  let soma = 0
  for (let i = 0; i < v.length; i++) {
    soma += v[i].close
    if (i >= n) soma -= v[i - n].close
    if (i >= n - 1) out.push({ time: v[i].time, value: soma / n })
  }
  return out
}

export function GraficoVelas(props: {
  cotacoes: Linha[]
  ajustado: boolean
  medias?: number[]
  proventos?: Linha[]
  eventos?: Linha[]
  altura?: number
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const grafico = useRef<IChartApi | null>(null)
  const [leitura, setLeitura] = useState<{ v: Vela; ant?: Vela; x: number } | null>(null)
  const { t, idioma } = useI18n()

  const velas = useMemo<Vela[]>(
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
    if (!caixa.current) return
    // o formatador da localização vale para as duas escalas; preço nunca passa de 100 mil, volume sim
    const g = createChart(caixa.current, opcoesBase(formatoPreco))
    grafico.current = g
    return () => {
      g.remove()
      grafico.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = grafico.current
    if (!g || !velas.length) return
    const c = g.addSeries(CandlestickSeries, {
      upColor: ALTA, downColor: BAIXA, borderVisible: false, wickUpColor: ALTA, wickDownColor: BAIXA,
      priceLineVisible: false,
    })
    c.setData(velas.map((v) => ({ time: v.time as Time, open: v.open, high: v.high, low: v.low, close: v.close })))
    const vol = g.addSeries(
      HistogramSeries,
      { priceFormat: { type: 'custom', formatter: (v: number) => compacto(v), minMove: 1 }, priceLineVisible: false, lastValueVisible: false },
      1,
    )
    vol.setData(
      velas.map((v) => ({ time: v.time as Time, value: v.volume, color: v.close >= v.open ? 'rgba(76,195,138,0.45)' : 'rgba(240,104,106,0.45)' })),
    )
    const painel = g.panes()[1]
    painel?.setHeight(Math.round((props.altura ?? 420) * 0.2))
    const linhas = (props.medias ?? []).map((n, i) => {
      const s = g.addSeries(LineSeries, { color: [SERIES[0], SERIES[3]][i % 2], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
      s.setData(mediaMovel(velas, n).map((p) => ({ time: p.time as Time, value: p.value })))
      return s
    })
    const marcas = [
      ...(props.proventos ?? []).map((p) => ({ time: p.data_ex as Time, position: 'belowBar' as const, color: '#c9a45c', shape: 'circle' as const, text: '' })),
      ...(props.eventos ?? []).map((e) => ({ time: e.data as Time, position: 'aboveBar' as const, color: '#9887ef', shape: 'arrowDown' as const, text: e.multiplicador_evento > 1 ? t.graficos.desdobramento : t.graficos.grupamento })),
    ].filter((m) => velas.some((v) => v.time === m.time)).sort((a, b) => String(a.time).localeCompare(String(b.time)))
    const marcadores = createSeriesMarkers(c, marcas)
    const n = velas.length
    g.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 260), to: n + 2 })

    const mover = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      if (!param.time || !param.point) return setLeitura(null)
      const i = velas.findIndex((v) => v.time === param.time)
      if (i < 0) return setLeitura(null)
      setLeitura({ v: velas[i], ant: velas[i - 1], x: param.point.x })
    }
    g.subscribeCrosshairMove(mover)
    return () => {
      // gráfico já destruído pelo efeito de cima quando a tela sai: nada a limpar
      if (grafico.current !== g) return
      g.unsubscribeCrosshairMove(mover)
      marcadores.detach()
      for (const s of [c, vol, ...linhas]) g.removeSeries(s)
    }
  }, [velas, props.medias, props.proventos, props.eventos, props.altura, t])

  // troca de idioma: formato dos eixos e do cursor
  useEffect(() => {
    grafico.current?.applyOptions({ localization: localizacao(formatoPreco) })
  }, [idioma])

  const v = leitura?.v ?? velas[velas.length - 1]
  const ant = leitura ? leitura.ant : velas[velas.length - 2]
  const varDia = v && ant ? v.close / ant.close - 1 : null
  return (
    <div>
      {v && (
        <div className="legenda num" style={{ marginBottom: 8, gap: '4px 16px' }}>
          <span className="fraco">{fmtData(v.time)}</span>
          <span>{t.graficos.abertura} {num(v.open)}</span>
          <span>{t.graficos.maxima} {num(v.high)}</span>
          <span>{t.graficos.minima} {num(v.low)}</span>
          <span>{t.graficos.fechamento} {num(v.close)}</span>
          {varDia !== null && <span className={varDia >= 0 ? 'alta' : 'baixa'}>{(varDia >= 0 ? '+' : '') + num(varDia * 100)}%</span>}
          <span className="fraco">{t.graficos.volume} R$ {compacto(v.volume)}</span>
          {(props.medias ?? []).map((m, i) => (
            <span key={m}>
              <i className="marcador linha" style={{ background: [SERIES[0], SERIES[3]][i % 2] }} /> {t.graficos.mm}{m}
            </span>
          ))}
        </div>
      )}
      <div className="lw-container" style={{ height: props.altura ?? 420 }}>
        <div ref={caixa} style={{ position: 'absolute', inset: 0 }} />
      </div>
    </div>
  )
}
