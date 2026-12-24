// Paleta validada (dataviz validate_palette, modo escuro, superfície #121826):
// adjacentes passam em CVD e visão normal; em dispersão só as 3 primeiras.
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef']
export const ALTA = '#4cc38a'
export const BAIXA = '#f0686a'
export const NEUTRO = '#5b6577'
export const MARCA = '#c9a45c'
export const TEXTO = '#e7eaf0'
export const TEXTO2 = '#9aa4b5'
export const GRADE = '#1d2534'
export const EIXO = '#3a4458'
export const SUPERFICIE = '#121826'

// Cor fixa por entidade, não pela posição: filtrar não repinta quem fica.
export const COR_BENCHMARK: Record<string, string> = {
  IBOV: SERIES[0], CDI: SERIES[1], SMLL: SERIES[2], IDIV: SERIES[3], SP500_BRL: SERIES[4], OURO: SERIES[5],
  USD: '#7d8799', BOVA11: SERIES[0], IFIX_PROXY: SERIES[2], IPCA: '#7d8799',
}

function hex(h: string) {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function mistura(a: string, b: string, t: number) {
  const x = hex(a), y = hex(b)
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

// Sequencial: um matiz (azul), do mais escuro (perto da superfície) ao mais claro.
const SEQ = ['#16233a', '#1b3d6e', '#1f5aa6', '#338ced', '#84b9f3']
export function sequencial(t: number) {
  const v = Math.max(0, Math.min(1, t)) * (SEQ.length - 1)
  const i = Math.min(SEQ.length - 2, Math.floor(v))
  return mistura(SEQ[i], SEQ[i + 1], v - i)
}

// Divergente com cinza no meio. Retornos: vermelho <-> verde (é variação);
// correlação e afins: laranja <-> azul.
const MEIO = '#2a3140'
export function divergente(t: number, neg = '#e76624', pos = '#338ced') {
  const v = Math.max(-1, Math.min(1, t))
  return v >= 0 ? mistura(MEIO, pos, v) : mistura(MEIO, neg, -v)
}
export const corRetorno = (x: number, escala = 0.3) => divergente(x / escala, '#d9534f', '#3aa676')
