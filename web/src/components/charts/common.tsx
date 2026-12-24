import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function useLargura<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null)
  const [largura, setLargura] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    // mede já na montagem; o observer cuida das mudanças depois
    setLargura(Math.floor(ref.current.getBoundingClientRect().width))
    const ro = new ResizeObserver(([e]) => setLargura(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, largura] as const
}

export function escala(d0: number, d1: number, r0: number, r1: number) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  return (v: number) => r0 + (v - d0) * k
}

/** Marcas "redondas" para um eixo numérico. */
export function marcas(min: number, max: number, n = 5) {
  if (!isFinite(min) || !isFinite(max)) return [0]
  if (min === max) return [min]
  const bruto = (max - min) / n
  const pot = 10 ** Math.floor(Math.log10(bruto))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? bruto
  const ini = Math.ceil(min / passo) * passo
  const out: number[] = []
  for (let v = ini; v <= max + passo * 1e-9; v += passo) out.push(+v.toFixed(12))
  return out
}

export function limites(valores: number[], incluirZero = true, folga = 0.06) {
  const v = valores.filter((x) => isFinite(x))
  let min = Math.min(...v), max = Math.max(...v)
  if (incluirZero) {
    min = Math.min(min, 0)
    max = Math.max(max, 0)
  }
  if (!v.length) return [0, 1]
  const d = (max - min) * folga || Math.abs(max) * 0.1 || 1
  return [min < 0 || !incluirZero ? min - d : min, max + d]
}

/** Dica posicionada perto do cursor, sem sair do contêiner. */
export function Dica(props: { x: number; y: number; largura: number; children: ReactNode }) {
  const direita = props.x > props.largura - 200
  return (
    <div
      className="dica"
      style={{ left: direita ? undefined : props.x + 14, right: direita ? props.largura - props.x + 14 : undefined, top: Math.max(0, props.y - 10) }}
    >
      {props.children}
    </div>
  )
}

export function LinhaDica(props: { cor?: string; nome: ReactNode; valor: ReactNode; linha?: boolean }) {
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
