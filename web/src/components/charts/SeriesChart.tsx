// Séries temporais com lightweight-charts (TradingView, Apache 2.0): zoom,
// arraste e cruz do cursor. A dica é nossa, com os valores de todas as séries.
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
import { EIXO, GRADE, TEXTO2 } from '../../lib/cores'
import { useI18n } from '../../i18n/contexto'
import { dic } from '../../i18n/estado'
import { data as fmtData, localizacao, numLivre } from '../../lib/formato'

export type Ponto = { time: string; value: number }
export type SerieLW = {
  nome: string
  cor: string
  pontos: Ponto[]
  tipo?: 'linha' | 'area' | 'histograma' | 'base'
  largura?: number
  tracejada?: boolean
  escala?: 'right' | 'left'
  formato?: (v: number) => string
}

// marcas do eixo de tempo no mesmo padrão do resto do site (jan/25, 2025, 15/03; em EN Jan '25, 2025, 03/15)
function marcaTempo(t: Time, tipo: TickMarkType) {
  let a: number, m: number, d: number
  if (typeof t === 'string') [a, m, d] = t.split('-').map(Number)
  else if (typeof t === 'number') {
    const dt = new Date(t * 1000)
    ;[a, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]
  } else ({ year: a, month: m, day: d } = t)
  if (tipo === TickMarkType.Year) return String(a)
  const f = dic().fmt
  if (tipo === TickMarkType.Month) return f.mesAno(f.meses[m - 1], String(a).slice(2))
  return f.diaMes(String(d).padStart(2, '0'), String(m).padStart(2, '0'))
}

// a biblioteca liga a linha por cima de pontos vazios; um NaN em `pontos` marca buraco
// e os dois pontos em volta ficam transparentes, o que some com o trecho que o atravessa
function comBuracos(pontos: Ponto[]) {
  const out: { time: Time; value: number; color?: string }[] = []
  let depois = false
  for (const p of pontos) {
    if (Number.isNaN(p.value)) {
      if (out.length) out[out.length - 1].color = 'transparent'
      depois = true
      continue
    }
    out.push(depois ? { time: p.time as Time, value: p.value, color: 'transparent' } : { time: p.time as Time, value: p.value })
    depois = false
  }
  return out
}

export const opcoesBase = (formato: (v: number) => string) => ({
  layout: {
    background: { type: ColorType.Solid, color: 'transparent' },
    textColor: TEXTO2,
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--fonte'),
    fontSize: 11,
    attributionLogo: false,
  },
  grid: { vertLines: { visible: false }, horzLines: { color: GRADE } },
  rightPriceScale: { borderColor: EIXO },
  leftPriceScale: { borderColor: EIXO },
  timeScale: { borderColor: EIXO, rightOffset: 2, minBarSpacing: 0.05, tickMarkFormatter: marcaTempo },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#566078', labelBackgroundColor: '#2a3346' },
    horzLine: { color: '#566078', labelBackgroundColor: '#2a3346' },
  },
  localization: localizacao(formato),
  autoSize: true,
})

type Leitura = { data: string; x: number; y: number; larg: number; valores: { nome: string; cor: string; v: number; f: (v: number) => string }[] }

export function GraficoSerie(props: {
  series: SerieLW[]
  altura?: number
  formato?: (v: number) => string
  logaritmica?: boolean
  legenda?: boolean
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const grafico = useRef<IChartApi | null>(null)
  const [leitura, setLeitura] = useState<Leitura | null>(null)
  const [ocultas, setOcultas] = useState<Set<string>>(new Set())
  const { t, idioma } = useI18n()
  const formato = props.formato ?? ((v: number) => numLivre(v, 2))

  useEffect(() => {
    if (!caixa.current) return
    // a altura vem do contêiner (autoSize); passar height junto gera aviso da biblioteca
    const g = createChart(caixa.current, opcoesBase(formato))
    grafico.current = g
    return () => {
      g.remove()
      grafico.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = grafico.current
    if (!g) return
    g.applyOptions({
      rightPriceScale: { mode: props.logaritmica ? 1 : 0 },
      leftPriceScale: { visible: props.series.some((s) => s.escala === 'left') },
      localization: localizacao(formato),
    })
    const criadas: { s: ISeriesApi<SeriesType>; def: SerieLW }[] = []
    for (const def of props.series) {
      if (ocultas.has(def.nome)) continue
      const comum = { priceScaleId: def.escala ?? 'right', lastValueVisible: false, priceLineVisible: false, title: '' }
      let s: ISeriesApi<SeriesType>
      if (def.tipo === 'area') {
        s = g.addSeries(AreaSeries, { ...comum, lineColor: def.cor, topColor: def.cor + '55', bottomColor: def.cor + '05', lineWidth: 2 })
      } else if (def.tipo === 'histograma') {
        s = g.addSeries(HistogramSeries, { ...comum, color: def.cor })
      } else if (def.tipo === 'base') {
        s = g.addSeries(BaselineSeries, {
          ...comum,
          baseValue: { type: 'price', price: 0 },
          topLineColor: '#4cc38a', bottomLineColor: '#f0686a',
          topFillColor1: 'rgba(76,195,138,0.25)', topFillColor2: 'rgba(76,195,138,0.02)',
          bottomFillColor1: 'rgba(240,104,106,0.02)', bottomFillColor2: 'rgba(240,104,106,0.25)',
          lineWidth: 2,
        })
      } else {
        s = g.addSeries(LineSeries, {
          ...comum,
          color: def.cor,
          lineWidth: (def.largura ?? 2) as 1 | 2 | 3 | 4,
          lineStyle: def.tracejada ? LineStyle.Dashed : LineStyle.Solid,
        })
      }
      s.setData(comBuracos(def.pontos))
      criadas.push({ s, def })
    }
    g.timeScale().fitContent()

    const mover = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      if (!param.time || !param.point || param.point.x < 0) return setLeitura(null)
      const valores = criadas
        .map(({ s, def }) => {
          const d = param.seriesData.get(s) as { value?: number } | undefined
          return d?.value === undefined ? null : { nome: def.nome, cor: def.cor, v: d.value, f: def.formato ?? formato }
        })
        .filter((v): v is NonNullable<typeof v> => v !== null)
      setLeitura({ data: String(param.time), x: param.point.x, y: param.point.y, larg: caixa.current?.clientWidth ?? 0, valores })
    }
    g.subscribeCrosshairMove(mover)
    return () => {
      // ao sair da tela o efeito de cima já destruiu o gráfico (as limpezas rodam na
      // ordem em que os efeitos foram declarados); mexer nele de novo lança erro
      if (grafico.current !== g) return
      g.unsubscribeCrosshairMove(mover)
      for (const { s } of criadas) g.removeSeries(s)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.series, props.altura, props.logaritmica, ocultas])

  // troca de idioma: eixo de tempo, rótulo do cursor e formato dos preços
  useEffect(() => {
    grafico.current?.applyOptions({ localization: localizacao(formato), timeScale: { tickMarkFormatter: marcaTempo } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idioma])

  const larg = leitura?.larg ?? 0
  return (
    <div>
      {props.legenda !== false && props.series.length > 1 && (
        <div className="legenda" style={{ marginBottom: 8 }}>
          {props.series.map((s) => (
            <button
              key={s.nome}
              className={ocultas.has(s.nome) ? 'apagado' : ''}
              onClick={() =>
                setOcultas((o) => {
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
        <div ref={caixa} style={{ position: 'absolute', inset: 0 }} />
        {leitura && leitura.valores.length > 0 && (
          <div
            className="dica"
            style={{
              top: 6,
              left: leitura.x > larg - 220 ? undefined : leitura.x + 16,
              right: leitura.x > larg - 220 ? larg - leitura.x + 16 : undefined,
            }}
          >
            <div className="dica-titulo">{fmtData(leitura.data)}</div>
            {leitura.valores.map((v) => (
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
