// Validated palette (dataviz validate_palette, dark mode, surface #121826):
// adjacent colors pass for CVD and normal vision; scatter plots use only the first 3.
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef']
export const UP = '#4cc38a'
export const DOWN = '#f0686a'
export const NEUTRAL = '#5b6577'
export const BRAND = '#c9a45c'
export const TEXT = '#e7eaf0'
export const TEXT2 = '#9aa4b5'
export const GRID = '#1d2534'
export const AXIS = '#3a4458'
export const SURFACE = '#121826'

// Fixed color per entity, not by position: filtering does not repaint the ones that stay.
export const BENCHMARK_COLOR: Record<string, string> = {
  IBOV: SERIES[0], CDI: SERIES[1], SMLL: SERIES[2], IDIV: SERIES[3], SP500_BRL: SERIES[4], OURO: SERIES[5],
  USD: '#7d8799', BOVA11: SERIES[0], IFIX_PROXY: SERIES[2], IPCA: '#7d8799',
}

function hex(h: string) {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function mix(a: string, b: string, t: number) {
  const x = hex(a), y = hex(b)
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

// Sequential: one hue (blue), from darkest (close to the surface) to lightest.
const SEQ = ['#16233a', '#1b3d6e', '#1f5aa6', '#338ced', '#84b9f3']
export function sequential(t: number) {
  const v = Math.max(0, Math.min(1, t)) * (SEQ.length - 1)
  const i = Math.min(SEQ.length - 2, Math.floor(v))
  return mix(SEQ[i], SEQ[i + 1], v - i)
}

// Diverging with gray in the middle. Returns: red <-> green (it is a change);
// correlation and similar: orange <-> blue.
const MID = '#2a3140'
export function diverging(t: number, neg = '#e76624', pos = '#338ced') {
  const v = Math.max(-1, Math.min(1, t))
  return v >= 0 ? mix(MID, pos, v) : mix(MID, neg, -v)
}
export const returnColor = (x: number, scale = 0.3) => diverging(x / scale, '#d9534f', '#3aa676')
