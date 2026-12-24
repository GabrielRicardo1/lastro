// Gráficos categóricos em SVG próprio: barras, barras horizontais, mapa de
// calor, dispersão, cascata e linhas XY. Marcas finas, grade discreta, dica
// no hover e texto sempre na cor de texto (a cor da série fica na marca).
import { useMemo, useState, type ReactNode } from 'react'
import { dic, locale } from '../../i18n/estado'
import { ALTA, BAIXA, NEUTRO, SERIES } from '../../lib/cores'
import { Dica, escala, limites, LinhaDica, marcas, useLargura } from './comum'

type Fmt = (v: number) => string
const padrao: Fmt = (v) => v.toLocaleString(locale(), { maximumFractionDigits: 2 })

/** Retângulo com cantos arredondados só na ponta do dado (longe da linha de base). */
function barra(x: number, y0: number, y1: number, w: number, r = 3) {
  const h = Math.abs(y1 - y0)
  const rr = Math.min(r, h, w / 2)
  if (h < 0.5) return ''
  if (y1 < y0) {
    // para cima
    return `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 + rr}V${y0}Z`
  }
  return `M${x},${y0}V${y1 - rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 - rr}V${y0}Z`
}

function barraH(y: number, x0: number, x1: number, h: number, r = 3) {
  const w = Math.abs(x1 - x0)
  const rr = Math.min(r, w, h / 2)
  if (w < 0.5) return ''
  if (x1 > x0) return `M${x0},${y}H${x1 - rr}Q${x1},${y} ${x1},${y + rr}V${y + h - rr}Q${x1},${y + h} ${x1 - rr},${y + h}H${x0}Z`
  return `M${x0},${y}H${x1 + rr}Q${x1},${y} ${x1},${y + rr}V${y + h - rr}Q${x1},${y + h} ${x1 + rr},${y + h}H${x0}Z`
}

// ------------------------------------------------------------------ barras
export type SerieBarra = { nome: string; cor: string; valores: (number | null)[] }

export function Barras(props: {
  categorias: string[]
  series: SerieBarra[]
  empilhado?: boolean
  formato?: Fmt
  altura?: number
  rotulo?: (c: string) => string
  corPorSinal?: boolean
  maxRotulos?: number
  linhaRef?: { valor: number; rotulo: string }
}) {
  const [ref, largura] = useLargura()
  const [foco, setFoco] = useState<number | null>(null)
  const f = props.formato ?? padrao
  const H = props.altura ?? 240
  const m = { t: 8, r: 8, b: 26, l: 56 }
  const n = props.categorias.length

  const [y0, y1] = useMemo(() => {
    if (props.empilhado) {
      const tot = props.categorias.map((_, i) => {
        let pos = 0, neg = 0
        for (const s of props.series) {
          const v = s.valores[i] ?? 0
          if (v >= 0) pos += v
          else neg += v
        }
        return [pos, neg]
      })
      return limites(tot.flat())
    }
    return limites(props.series.flatMap((s) => s.valores.filter((v): v is number => v !== null)))
  }, [props.series, props.categorias, props.empilhado])

  const L = Math.max(0, largura - m.l - m.r)
  const yS = escala(y0, y1, H - m.b, m.t)
  const banda = n ? L / n : 0
  const gap = Math.min(8, banda * 0.25)
  const nS = props.empilhado ? 1 : props.series.length
  const bw = Math.max(1, (banda - gap) / nS - (nS > 1 ? 2 : 0))
  const passoRotulo = Math.max(1, Math.ceil(n / (props.maxRotulos ?? Math.max(2, Math.floor(L / 60)))))
  const rot = props.rotulo ?? ((c: string) => c)

  return (
    <div className="grafico" ref={ref} onMouseLeave={() => setFoco(null)}>
      {props.series.length > 1 && !props.corPorSinal && (
        <div className="legenda" style={{ marginBottom: 6 }}>
          {props.series.map((s) => (
            <span key={s.nome}>
              <i className="marcador" style={{ background: s.cor }} />
              {s.nome}
            </span>
          ))}
        </div>
      )}
      {largura > 0 && (
        <svg width={largura} height={H} role="img">
          {marcas(y0, y1, 4).map((t) => (
            <g key={t}>
              <line className="grade-linha" x1={m.l} x2={largura - m.r} y1={yS(t)} y2={yS(t)} />
              <text x={m.l - 8} y={yS(t) + 4} textAnchor="end" className="num">{f(t)}</text>
            </g>
          ))}
          <line className="eixo-linha" x1={m.l} x2={largura - m.r} y1={yS(0)} y2={yS(0)} />
          {props.categorias.map((c, i) => {
            const x0 = m.l + i * banda + gap / 2
            let acPos = 0, acNeg = 0
            return (
              <g key={c + i} opacity={foco === null || foco === i ? 1 : 0.55}>
                {props.series.map((s, k) => {
                  const v = s.valores[i]
                  if (v === null || v === undefined) return null
                  let a: number, b: number, x: number
                  if (props.empilhado) {
                    const base = v >= 0 ? acPos : acNeg
                    a = yS(base)
                    b = yS(base + v)
                    if (v >= 0) acPos += v
                    else acNeg += v
                    x = x0
                  } else {
                    a = yS(0)
                    b = yS(v)
                    x = x0 + k * (bw + 2)
                  }
                  const cor = props.corPorSinal ? (v >= 0 ? ALTA : BAIXA) : s.cor
                  return <path key={s.nome} d={barra(x, a, b, bw, props.empilhado ? 1.5 : 3)} fill={cor} stroke={props.empilhado ? 'var(--superficie)' : 'none'} strokeWidth={props.empilhado ? 1 : 0} />
                })}
                {i % passoRotulo === 0 && (
                  <text x={m.l + i * banda + banda / 2} y={H - 8} textAnchor="middle">{rot(c)}</text>
                )}
                <rect x={m.l + i * banda} y={m.t} width={banda} height={H - m.t - m.b} fill="transparent" onMouseEnter={() => setFoco(i)} />
              </g>
            )
          })}
          {props.linhaRef && (
            <g>
              <line x1={m.l} x2={largura - m.r} y1={yS(props.linhaRef.valor)} y2={yS(props.linhaRef.valor)} stroke="#c9a45c" strokeDasharray="4 3" />
              <text x={largura - m.r} y={yS(props.linhaRef.valor) - 5} textAnchor="end">{props.linhaRef.rotulo}</text>
            </g>
          )}
        </svg>
      )}
      {foco !== null && largura > 0 && (
        <Dica x={m.l + foco * banda + banda / 2} y={m.t} largura={largura}>
          <div className="dica-titulo">{rot(props.categorias[foco])}</div>
          {props.series.map((s) => (
            <LinhaDica key={s.nome} cor={props.corPorSinal ? undefined : s.cor} nome={s.nome} valor={s.valores[foco] === null ? '-' : f(s.valores[foco]!)} />
          ))}
          {props.empilhado && props.series.length > 1 && (
            <LinhaDica nome={dic().comum.total} valor={f(props.series.reduce((a, s) => a + (s.valores[foco] ?? 0), 0))} />
          )}
        </Dica>
      )}
    </div>
  )
}

// ------------------------------------------------------- barras horizontais
export type ItemH = { rotulo: string; valor: number | null; cor?: string; detalhe?: ReactNode; aoClicar?: () => void }

// nomes de setor da B3 longos demais para a coluna de rótulos (por idioma, no dicionário)
const curto = (r: string) => { const c = dic().graficos.curtos.find(([n]) => n === r)?.[1] ?? r; return c.length > 22 ? c.slice(0, 21) + '…' : c }

export function BarrasH(props: { itens: ItemH[]; formato?: Fmt; corPorSinal?: boolean; larguraRotulo?: number; alturaLinha?: number; cor?: string }) {
  const [ref, largura] = useLargura()
  const [foco, setFoco] = useState<number | null>(null)
  const f = props.formato ?? padrao
  const lr = props.larguraRotulo ?? 120
  const al = props.alturaLinha ?? 24
  const H = props.itens.length * al + 6
  const valores = props.itens.map((i) => i.valor ?? 0)
  const [x0, x1] = limites(valores, true, 0.02)
  const xS = escala(x0, x1, lr + 6, largura - 64)
  return (
    <div className="grafico" ref={ref} onMouseLeave={() => setFoco(null)}>
      {largura > 0 && (
        <svg width={largura} height={H} role="img">
          <line className="eixo-linha" x1={xS(0)} x2={xS(0)} y1={0} y2={H - 4} />
          {props.itens.map((it, i) => {
            const y = i * al + 4
            const v = it.valor
            const cor = it.cor ?? (props.corPorSinal && v !== null ? (v >= 0 ? ALTA : BAIXA) : props.cor ?? SERIES[0])
            return (
              <g key={it.rotulo + i} onMouseEnter={() => setFoco(i)} onClick={it.aoClicar} style={{ cursor: it.aoClicar ? 'pointer' : undefined }} opacity={foco === null || foco === i ? 1 : 0.6}>
                <rect x={0} y={y - 2} width={largura} height={al} fill="transparent" />
                <text x={lr} y={y + al / 2} textAnchor="end" style={{ fill: 'var(--texto)' }}>{curto(it.rotulo)}</text>
                {v !== null && <path d={barraH(y + 3, xS(0), xS(v), al - 10)} fill={cor} />}
                <text x={v !== null && v < 0 ? xS(0) + 6 : xS(v ?? 0) + 6} y={y + al / 2} className="num">{v === null ? '-' : f(v)}</text>
              </g>
            )
          })}
        </svg>
      )}
      {foco !== null && props.itens[foco]?.detalhe && largura > 0 && (
        <Dica x={xS(props.itens[foco].valor ?? 0)} y={foco * al + al} largura={largura}>{props.itens[foco].detalhe}</Dica>
      )}
    </div>
  )
}

// ------------------------------------------------------------ mapa de calor
export function MapaCalor(props: {
  linhas: string[]
  colunas: string[]
  valor: (i: number, j: number) => number | null
  cor: (v: number) => string
  formato?: Fmt
  larguraRotulo?: number
  alturaCelula?: number
  mostrarValores?: boolean
  rotuloColuna?: (c: string) => string
  dica?: (i: number, j: number, v: number | null) => ReactNode
}) {
  const [ref, largura] = useLargura()
  const [foco, setFoco] = useState<[number, number] | null>(null)
  const f = props.formato ?? padrao
  const lr = props.larguraRotulo ?? 110
  const ac = props.alturaCelula ?? 26
  const topo = 22
  const cw = props.colunas.length ? (largura - lr) / props.colunas.length : 0
  const H = topo + props.linhas.length * ac
  const passo = Math.max(1, Math.ceil(props.colunas.length / Math.max(1, Math.floor((largura - lr) / 44))))
  const rc = props.rotuloColuna ?? ((c: string) => c)
  return (
    <div className="grafico" ref={ref} onMouseLeave={() => setFoco(null)}>
      {largura > 0 && (
        <svg width={largura} height={H} role="img">
          {props.colunas.map((c, j) =>
            j % passo === 0 ? (
              <text key={c} x={lr + j * cw + cw / 2} y={14} textAnchor="middle">{rc(c)}</text>
            ) : null,
          )}
          {props.linhas.map((l, i) => (
            <g key={l}>
              <text x={lr - 8} y={topo + i * ac + ac / 2 + 4} textAnchor="end" style={{ fill: 'var(--texto)' }}>{l}</text>
              {props.colunas.map((c, j) => {
                const v = props.valor(i, j)
                return (
                  <g key={c} onMouseEnter={() => setFoco([i, j])}>
                    <rect
                      x={lr + j * cw + 1} y={topo + i * ac + 1} width={Math.max(0, cw - 2)} height={ac - 2} rx={3}
                      fill={v === null ? 'var(--superficie-2)' : props.cor(v)}
                      stroke={foco && foco[0] === i && foco[1] === j ? 'var(--texto)' : 'none'}
                    />
                    {props.mostrarValores && v !== null && cw > 38 && (
                      <text x={lr + j * cw + cw / 2} y={topo + i * ac + ac / 2 + 4} textAnchor="middle" className="num" style={{ fill: '#f2f4f8', fontSize: 10.5 }}>
                        {f(v)}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
      )}
      {foco && largura > 0 && (
        <Dica x={lr + foco[1] * cw + cw / 2} y={topo + foco[0] * ac + ac} largura={largura}>
          {props.dica ? (
            props.dica(foco[0], foco[1], props.valor(foco[0], foco[1]))
          ) : (
            <>
              <div className="dica-titulo">{props.linhas[foco[0]]} · {rc(props.colunas[foco[1]])}</div>
              <LinhaDica nome={dic().comum.valor} valor={props.valor(foco[0], foco[1]) === null ? '-' : f(props.valor(foco[0], foco[1])!)} />
            </>
          )}
        </Dica>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- dispersão
export type PontoXY = { x: number; y: number; rotulo: string; grupo?: string; raio?: number; aoClicar?: () => void; detalhe?: ReactNode }

export function Dispersao(props: {
  pontos: PontoXY[]
  grupos?: { nome: string; cor: string }[]
  formatoX?: Fmt
  formatoY?: Fmt
  rotuloX: string
  rotuloY: string
  altura?: number
  rotularTop?: number
  zeroX?: boolean
  zeroY?: boolean
  diagonal?: boolean
}) {
  const [ref, largura] = useLargura()
  const [foco, setFoco] = useState<number | null>(null)
  const fx = props.formatoX ?? padrao
  const fy = props.formatoY ?? padrao
  const H = props.altura ?? 320
  const m = { t: 10, r: 14, b: 38, l: 58 }
  const xs = props.pontos.map((p) => p.x).filter(isFinite)
  const ys = props.pontos.map((p) => p.y).filter(isFinite)
  const [x0, x1] = limites(xs, !!props.zeroX)
  const [y0, y1] = limites(ys, !!props.zeroY)
  const xS = escala(x0, x1, m.l, largura - m.r)
  const yS = escala(y0, y1, H - m.b, m.t)
  const corDe = (g?: string) => props.grupos?.find((x) => x.nome === g)?.cor ?? SERIES[0]
  const destaques = useMemo(() => {
    if (!props.rotularTop) return new Set<number>()
    const ord = props.pontos.map((p, i) => [Math.abs(p.y) + Math.abs(p.x) * 0.0001, i]).sort((a, b) => b[0] - a[0])
    return new Set(ord.slice(0, props.rotularTop).map((o) => o[1]))
  }, [props.pontos, props.rotularTop])

  function mover(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - r.left, my = e.clientY - r.top
    let melhor = -1, dist = 400
    props.pontos.forEach((p, i) => {
      const d = (xS(p.x) - mx) ** 2 + (yS(p.y) - my) ** 2
      if (d < dist) {
        dist = d
        melhor = i
      }
    })
    setFoco(melhor >= 0 ? melhor : null)
  }

  const pf = foco !== null ? props.pontos[foco] : null
  return (
    <div className="grafico" ref={ref}>
      {props.grupos && props.grupos.length > 1 && (
        <div className="legenda" style={{ marginBottom: 6 }}>
          {props.grupos.map((g) => (
            <span key={g.nome}><i className="marcador" style={{ background: g.cor, borderRadius: 4 }} />{g.nome}</span>
          ))}
        </div>
      )}
      {largura > 0 && (
        <svg width={largura} height={H} onMouseMove={mover} onMouseLeave={() => setFoco(null)} onClick={() => pf?.aoClicar?.()} style={{ cursor: pf?.aoClicar ? 'pointer' : undefined }} role="img">
          {marcas(y0, y1, 5).map((t) => (
            <g key={'y' + t}>
              <line className="grade-linha" x1={m.l} x2={largura - m.r} y1={yS(t)} y2={yS(t)} />
              <text x={m.l - 8} y={yS(t) + 4} textAnchor="end" className="num">{fy(t)}</text>
            </g>
          ))}
          {marcas(x0, x1, 6).map((t) => (
            <text key={'x' + t} x={xS(t)} y={H - m.b + 16} textAnchor="middle" className="num">{fx(t)}</text>
          ))}
          {x0 < 0 && x1 > 0 && <line className="eixo-linha" x1={xS(0)} x2={xS(0)} y1={m.t} y2={H - m.b} />}
          {y0 < 0 && y1 > 0 && <line className="eixo-linha" x1={m.l} x2={largura - m.r} y1={yS(0)} y2={yS(0)} />}
          {props.diagonal && (
            <line x1={xS(Math.max(x0, y0))} y1={yS(Math.max(x0, y0))} x2={xS(Math.min(x1, y1))} y2={yS(Math.min(x1, y1))} stroke={NEUTRO} strokeDasharray="4 4" />
          )}
          <text x={(m.l + largura - m.r) / 2} y={H - 4} textAnchor="middle">{props.rotuloX}</text>
          <text transform={`translate(12 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle">{props.rotuloY}</text>
          {props.pontos.map((p, i) =>
            isFinite(p.x) && isFinite(p.y) ? (
              <circle
                key={i} cx={xS(p.x)} cy={yS(p.y)} r={p.raio ?? 4.5}
                fill={corDe(p.grupo)} fillOpacity={foco === null || foco === i ? 0.85 : 0.35}
                stroke="var(--superficie)" strokeWidth={1.5}
              />
            ) : null,
          )}
          {[...destaques].map((i) => {
            const p = props.pontos[i]
            return isFinite(p.x) && isFinite(p.y) ? (
              <text key={'r' + i} x={xS(p.x) + 7} y={yS(p.y) - 6} style={{ fontSize: 10.5 }}>{p.rotulo}</text>
            ) : null
          })}
          {pf && <circle cx={xS(pf.x)} cy={yS(pf.y)} r={(pf.raio ?? 4.5) + 3} fill="none" stroke="var(--texto)" strokeWidth={1.5} />}
        </svg>
      )}
      {pf && largura > 0 && (
        <Dica x={xS(pf.x)} y={yS(pf.y)} largura={largura}>
          <div className="dica-titulo">{pf.rotulo}</div>
          {pf.detalhe ?? (
            <>
              <LinhaDica nome={props.rotuloX} valor={fx(pf.x)} />
              <LinhaDica nome={props.rotuloY} valor={fy(pf.y)} />
            </>
          )}
        </Dica>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ cascata
export type Passo = { rotulo: string; valor: number; total?: boolean }

export function Cascata(props: { passos: Passo[]; formato?: Fmt; altura?: number }) {
  const [ref, largura] = useLargura()
  const [foco, setFoco] = useState<number | null>(null)
  const f = props.formato ?? padrao
  const H = props.altura ?? 260
  const m = { t: 18, r: 8, b: 28, l: 64 }
  const barras = useMemo(() => {
    let ac = 0
    return props.passos.map((p) => {
      if (p.total) {
        ac = p.valor
        return { ...p, de: 0, ate: p.valor }
      }
      const de = ac
      ac += p.valor
      return { ...p, de, ate: ac }
    })
  }, [props.passos])
  const [y0, y1] = limites(barras.flatMap((b) => [b.de, b.ate]))
  const yS = escala(y0, y1, H - m.b, m.t)
  const banda = (largura - m.l - m.r) / Math.max(1, barras.length)
  const bw = Math.min(64, banda * 0.62)
  return (
    <div className="grafico" ref={ref} onMouseLeave={() => setFoco(null)}>
      {largura > 0 && (
        <svg width={largura} height={H} role="img">
          {marcas(y0, y1, 4).map((t) => (
            <g key={t}>
              <line className="grade-linha" x1={m.l} x2={largura - m.r} y1={yS(t)} y2={yS(t)} />
              <text x={m.l - 8} y={yS(t) + 4} textAnchor="end" className="num">{f(t)}</text>
            </g>
          ))}
          {barras.map((b, i) => {
            const x = m.l + i * banda + (banda - bw) / 2
            const cor = b.total ? SERIES[0] : b.valor >= 0 ? ALTA : BAIXA
            const topo = Math.min(yS(b.de), yS(b.ate))
            const alt = Math.max(1, Math.abs(yS(b.ate) - yS(b.de)))
            return (
              <g key={b.rotulo} onMouseEnter={() => setFoco(i)}>
                <rect x={x} y={topo} width={bw} height={alt} rx={2} fill={cor} opacity={foco === null || foco === i ? 1 : 0.6} />
                {i < barras.length - 1 && (
                  <line x1={x + bw} x2={x + banda} y1={yS(b.ate)} y2={yS(b.ate)} stroke={NEUTRO} strokeDasharray="2 3" />
                )}
                <text x={x + bw / 2} y={topo - 5} textAnchor="middle" className="num" style={{ fill: 'var(--texto)' }}>
                  {b.total ? f(b.valor) : (b.valor >= 0 ? '+' : '') + f(b.valor)}
                </text>
                <text x={x + bw / 2} y={H - 9} textAnchor="middle">{b.rotulo}</text>
                <rect x={m.l + i * banda} y={m.t} width={banda} height={H - m.t - m.b} fill="transparent" />
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

// ----------------------------------------------------------------- linhas XY
export type SerieXY = { nome: string; cor: string; pontos: { x: number; y: number }[]; tracejada?: boolean }

export function LinhasXY(props: { series: SerieXY[]; formatoX?: Fmt; formatoY?: Fmt; rotuloX?: string; altura?: number; zeroY?: boolean }) {
  const [ref, largura] = useLargura()
  const [fx, setFx] = useState<number | null>(null)
  const fX = props.formatoX ?? padrao
  const fY = props.formatoY ?? padrao
  const H = props.altura ?? 260
  const m = { t: 10, r: 14, b: props.rotuloX ? 38 : 26, l: 56 }
  const todos = props.series.flatMap((s) => s.pontos)
  const [x0, x1] = [Math.min(...todos.map((p) => p.x)), Math.max(...todos.map((p) => p.x))]
  const [y0, y1] = limites(todos.map((p) => p.y), !!props.zeroY)
  const xS = escala(x0, x1, m.l, largura - m.r)
  const yS = escala(y0, y1, H - m.b, m.t)
  const xsUnicos = [...new Set(todos.map((p) => p.x))].sort((a, b) => a - b)
  return (
    <div className="grafico" ref={ref}>
      {props.series.length > 1 && (
        <div className="legenda" style={{ marginBottom: 6 }}>
          {props.series.map((s) => (
            <span key={s.nome}><i className="marcador linha" style={{ background: s.cor }} />{s.nome}</span>
          ))}
        </div>
      )}
      {largura > 0 && todos.length > 0 && (
        <svg
          width={largura} height={H} role="img"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const mx = e.clientX - r.left
            let melhor = xsUnicos[0]
            for (const x of xsUnicos) if (Math.abs(xS(x) - mx) < Math.abs(xS(melhor) - mx)) melhor = x
            setFx(melhor)
          }}
          onMouseLeave={() => setFx(null)}
        >
          {marcas(y0, y1, 5).map((t) => (
            <g key={t}>
              <line className="grade-linha" x1={m.l} x2={largura - m.r} y1={yS(t)} y2={yS(t)} />
              <text x={m.l - 8} y={yS(t) + 4} textAnchor="end" className="num">{fY(t)}</text>
            </g>
          ))}
          {xsUnicos.map((x) => (
            <text key={x} x={xS(x)} y={H - m.b + 16} textAnchor="middle" className="num">{fX(x)}</text>
          ))}
          {props.rotuloX && <text x={(m.l + largura - m.r) / 2} y={H - 4} textAnchor="middle">{props.rotuloX}</text>}
          {fx !== null && <line x1={xS(fx)} x2={xS(fx)} y1={m.t} y2={H - m.b} stroke="#566078" />}
          {props.series.map((s) => (
            <g key={s.nome}>
              <path
                d={s.pontos.map((p, i) => `${i ? 'L' : 'M'}${xS(p.x)},${yS(p.y)}`).join('')}
                fill="none" stroke={s.cor} strokeWidth={2} strokeDasharray={s.tracejada ? '5 4' : undefined}
              />
              {s.pontos.map((p) => (
                <circle key={p.x} cx={xS(p.x)} cy={yS(p.y)} r={fx === p.x ? 4.5 : 3} fill={s.cor} stroke="var(--superficie)" strokeWidth={1.5} />
              ))}
            </g>
          ))}
        </svg>
      )}
      {fx !== null && largura > 0 && (
        <Dica x={xS(fx)} y={m.t} largura={largura}>
          <div className="dica-titulo">{props.rotuloX ? `${props.rotuloX}: ` : ''}{fX(fx)}</div>
          {props.series.map((s) => {
            const p = s.pontos.find((q) => q.x === fx)
            return <LinhaDica key={s.nome} cor={s.cor} linha nome={s.nome} valor={p ? fY(p.y) : '-'} />
          })}
        </Dica>
      )}
    </div>
  )
}
