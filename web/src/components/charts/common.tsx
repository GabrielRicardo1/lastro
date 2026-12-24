import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function useWidth<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    // measure on mount; the observer handles later changes
    setWidth(Math.floor(ref.current.getBoundingClientRect().width))
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export function scale(d0: number, d1: number, r0: number, r1: number) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  return (v: number) => r0 + (v - d0) * k
}

/** "Round" ticks for a numeric axis. */
export function marks(min: number, max: number, n = 5) {
  if (!isFinite(min) || !isFinite(max)) return [0]
  if (min === max) return [min]
  const raw = (max - min) / n
  const pot = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= raw) ?? raw
  const start = Math.ceil(min / step) * step
  const out: number[] = []
  for (let v = start; v <= max + step * 1e-9; v += step) out.push(+v.toFixed(12))
  return out
}

export function limits(valores: number[], includeZero = true, slack = 0.06) {
  const v = valores.filter((x) => isFinite(x))
  let min = Math.min(...v), max = Math.max(...v)
  if (includeZero) {
    min = Math.min(min, 0)
    max = Math.max(max, 0)
  }
  if (!v.length) return [0, 1]
  const d = (max - min) * slack || Math.abs(max) * 0.1 || 1
  return [min < 0 || !includeZero ? min - d : min, max + d]
}

/** Tooltip placed near the cursor without leaving the container. */
export function Tooltip(props: { x: number; y: number; largura: number; children: ReactNode }) {
  const right = props.x > props.largura - 200
  return (
    <div
      className="dica"
      style={{ left: right ? undefined : props.x + 14, right: right ? props.largura - props.x + 14 : undefined, top: Math.max(0, props.y - 10) }}
    >
      {props.children}
    </div>
  )
}

export function TooltipRow(props: { cor?: string; nome: ReactNode; valor: ReactNode; linha?: boolean }) {
  return (
    <div className="dica-linha">
      <span className="nome">
        {props.cor && <i className={`marcador ${props.linha ? 'linha' : ''}`} style={{ background: props.cor }} />}
        {props.nome}
      </span>
      <span className="num">{props.valor}</span>
    </div>
  )
}
