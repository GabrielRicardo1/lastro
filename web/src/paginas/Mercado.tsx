import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Abas, Cartao, Estado, Segmentado, Var } from '../componentes/base'
import { Dispersao, BarrasH } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, data, num, pct } from '../lib/formato'

type Aba = 'monitor' | 'screener' | 'setores' | 'proventos'

export default function Mercado() {
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) ?? 'monitor'
  const estado = useTabelas(['mercado/painel', 'mercado/setores', 'mercado/proventos_recentes'])
  return (
    <>
      <Cabecalho
        titulo="Equity desk"
        descricao="Ações, FIIs e ETFs do universo acompanhado: preço, retorno, risco e múltiplos calculados a partir do COTAHIST da B3 e dos demonstrativos da CVM."
      />
      <Abas
        abas={[
          { valor: 'monitor', rotulo: 'Monitor' },
          { valor: 'screener', rotulo: 'Screener' },
          { valor: 'setores', rotulo: 'Setores' },
          { valor: 'proventos', rotulo: 'Proventos' },
        ]}
        valor={aba}
        onChange={(v) => setBusca({ aba: v }, { replace: true })}
      />
      <Estado estado={estado}>
        {([painel, setores, proventos]) =>
          aba === 'screener' ? <Screener painel={painel} /> : aba === 'setores' ? <Setores painel={painel} setores={setores} /> : aba === 'proventos' ? <Proventos linhas={proventos} painel={painel} /> : <Monitor painel={painel} />
        }
      </Estado>
    </>
  )
}

const tk = (l: Linha) => <span className="ticker">{l.ticker}</span>
const v = (k: string, casas = 1): Coluna => ({ chave: k, titulo: '', numero: true, render: (l) => <Var x={l[k]} casas={casas} /> })
const p = (k: string, titulo: string, casas = 1): Coluna => ({ chave: k, titulo, numero: true, render: (l) => pct(l[k], casas) })
const n = (k: string, titulo: string, casas = 1): Coluna => ({ chave: k, titulo, numero: true, render: (l) => num(l[k], casas) })

const COLS_MONITOR: Coluna[] = [
  { chave: 'ticker', titulo: 'Ativo', render: tk },
  { chave: 'nome', titulo: 'Nome', render: (l) => <span className="medio">{l.nome}</span> },
  { chave: 'setor', titulo: 'Setor', render: (l) => <span className="fraco">{l.setor ?? '-'}</span> },
  { chave: 'fechamento', titulo: 'Preço', numero: true, render: (l) => num(l.fechamento, 2) },
  { ...v('retorno_dia', 2), titulo: 'Dia' },
  { ...v('retorno_1m'), titulo: '1M' },
  { ...v('retorno_ano'), titulo: 'Ano' },
  { ...v('retorno_12m'), titulo: '12M' },
  p('vol_12m', 'Vol 12M', 0),
  n('beta_12m', 'Beta', 2),
  { chave: 'max_drawdown_12m', titulo: 'Drawdown', numero: true, render: (l) => <span className="baixa">{pct(l.max_drawdown_12m, 0)}</span> },
  { chave: 'ifr_14', titulo: 'IFR', numero: true, dica: 'Índice de força relativa de 14 pregões', render: (l) => num(l.ifr_14, 0) },
  { chave: 'volume_medio_21d', titulo: 'Volume méd.', numero: true, dica: 'Volume financeiro médio de 21 pregões', render: (l) => compacto(l.volume_medio_21d) },
]

function filtrar(painel: Linha[], classe: string, setor: string, texto: string) {
  const t = texto.trim().toUpperCase()
  return painel.filter(
    (l) =>
      (classe === 'todas' || l.classe === classe) &&
      (setor === 'todos' || l.setor === setor) &&
      (!t || l.ticker.includes(t) || String(l.nome ?? '').toUpperCase().includes(t)),
  )
}

function Filtros(props: { painel: Linha[]; classe: string; setClasse: (v: string) => void; setor: string; setSetor: (v: string) => void; texto: string; setTexto: (v: string) => void }) {
  const setores = useMemo(() => [...new Set(props.painel.map((l) => l.setor).filter(Boolean))].sort(), [props.painel])
  return (
    <div className="filtros">
      <Segmentado
        opcoes={[
          { valor: 'todas', rotulo: 'Todos' },
          { valor: 'acao', rotulo: 'Ações' },
          { valor: 'fii', rotulo: 'FIIs' },
          { valor: 'etf', rotulo: 'ETFs' },
        ]}
        valor={props.classe}
        onChange={props.setClasse}
        rotulo="Classe"
      />
      <select className="campo" value={props.setor} onChange={(e) => props.setSetor(e.target.value)} aria-label="Setor">
        <option value="todos">Todos os setores</option>
        {setores.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <input className="campo" placeholder="Filtrar por código ou nome" value={props.texto} onChange={(e) => props.setTexto(e.target.value)} />
    </div>
  )
}

function Monitor({ painel }: { painel: Linha[] }) {
  const nav = useNavigate()
  const [classe, setClasse] = useState('todas')
  const [setor, setSetor] = useState('todos')
  const [texto, setTexto] = useState('')
  const linhas = filtrar(painel, classe, setor, texto)
  return (
    <Cartao>
      <Filtros {...{ painel, classe, setClasse, setor, setSetor, texto, setTexto }} />
      <Tabela linhas={linhas} colunas={COLS_MONITOR} ordemInicial={{ chave: 'volume_medio_21d', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_monitor" alturaMax />
    </Cartao>
  )
}

// ---------------------------------------------------------------- screener
type Criterios = { plMax: string; pvpMax: string; dyMin: string; roeMin: string; divMax: string; volMax: string; mm200: boolean; liqMin: string }
const LIMPO: Criterios = { plMax: '', pvpMax: '', dyMin: '', roeMin: '', divMax: '', volMax: '', mm200: false, liqMin: '5' }

const PRESETS: { nome: string; descricao: string; c: Partial<Criterios> }[] = [
  { nome: 'Valor', descricao: 'P/L até 10 e P/VP até 1,5', c: { plMax: '10', pvpMax: '1.5' } },
  { nome: 'Dividendos', descricao: 'DY 12m acima de 6% e dívida até 2,5x EBITDA', c: { dyMin: '6', divMax: '2.5' } },
  { nome: 'Qualidade', descricao: 'ROE acima de 15% e dívida até 2x EBITDA', c: { roeMin: '15', divMax: '2' } },
  { nome: 'Tendência', descricao: 'Preço acima da média de 200 pregões', c: { mm200: true } },
  { nome: 'Baixa volatilidade', descricao: 'Vol 12m até 25% ao ano', c: { volMax: '25' } },
]

const COLS_SCREENER: Coluna[] = [
  { chave: 'ticker', titulo: 'Ativo', render: tk },
  { chave: 'setor', titulo: 'Setor', render: (l) => <span className="fraco">{l.setor ?? '-'}</span> },
  { chave: 'valor_mercado', titulo: 'Valor de mercado', numero: true, render: (l) => compacto(l.valor_mercado) },
  n('p_l', 'P/L'),
  n('p_vp', 'P/VP', 2),
  n('ev_ebitda', 'EV/EBITDA'),
  p('dy_12m', 'DY 12M'),
  p('roe', 'ROE'),
  p('margem_liquida', 'Margem líq.'),
  n('divida_liquida_ebitda', 'Dív. líq./EBITDA'),
  p('vol_12m', 'Vol 12M', 0),
  { ...v('retorno_12m'), titulo: '12M' },
  { chave: 'trimestre_referencia', titulo: 'Balanço', render: (l) => <span className="fraco">{data(l.trimestre_referencia)}</span> },
]

function Screener({ painel }: { painel: Linha[] }) {
  const nav = useNavigate()
  const [c, setC] = useState<Criterios>(LIMPO)
  const [setor, setSetor] = useState('todos')
  const acoes = painel.filter((l) => l.classe === 'acao')
  const lim = (x: string) => (x.trim() === '' ? null : Number(x.replace(',', '.')))
  const passa = (val: number | null, limite: number | null, tipo: 'max' | 'min', escala = 1) =>
    limite === null || (val !== null && val !== undefined && (tipo === 'max' ? val <= limite * escala && val > 0 : val >= limite * escala))
  const linhas = acoes.filter(
    (l) =>
      (setor === 'todos' || l.setor === setor) &&
      passa(l.p_l, lim(c.plMax), 'max') &&
      passa(l.p_vp, lim(c.pvpMax), 'max') &&
      passa(l.dy_12m, lim(c.dyMin), 'min', 0.01) &&
      passa(l.roe, lim(c.roeMin), 'min', 0.01) &&
      (lim(c.divMax) === null || (l.divida_liquida_ebitda !== null && l.divida_liquida_ebitda <= lim(c.divMax)!)) &&
      passa(l.vol_12m, lim(c.volMax), 'max', 0.01) &&
      (!c.mm200 || l.fechamento > l.mm200) &&
      passa(l.volume_medio_21d, lim(c.liqMin), 'min', 1e6),
  )
  const campo = (k: keyof Criterios, rotulo: string, dica: string) => (
    <label className="rotulo-campo">
      {rotulo}
      <input className="campo curto" inputMode="decimal" placeholder={dica} value={c[k] as string} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
    </label>
  )
  const setores = [...new Set(acoes.map((l) => l.setor).filter(Boolean))].sort()
  return (
    <div className="pilha">
      <Cartao titulo="Critérios" sub="Filtros sobre o último balanço divulgado até a data-base; campos vazios não filtram">
        <div className="filtros" style={{ marginBottom: 12 }}>
          {PRESETS.map((pr) => (
            <button key={pr.nome} className="botao" title={pr.descricao} onClick={() => setC({ ...LIMPO, ...pr.c })}>
              {pr.nome}
            </button>
          ))}
          <button className="botao fantasma" onClick={() => setC(LIMPO)}>Limpar</button>
        </div>
        <div className="filtros">
          {campo('plMax', 'P/L máximo', 'ex.: 12')}
          {campo('pvpMax', 'P/VP máximo', 'ex.: 2')}
          {campo('dyMin', 'DY mínimo (%)', 'ex.: 5')}
          {campo('roeMin', 'ROE mínimo (%)', 'ex.: 12')}
          {campo('divMax', 'Dív./EBITDA máx.', 'ex.: 2')}
          {campo('volMax', 'Vol 12m máx. (%)', 'ex.: 30')}
          {campo('liqMin', 'Volume mín. (R$ mi/dia)', 'ex.: 5')}
          <label className="rotulo-campo">
            Setor
            <select className="campo" value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="todos">Todos</option>
              {setores.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="checagem">
            <input type="checkbox" checked={c.mm200} onChange={(e) => setC({ ...c, mm200: e.target.checked })} /> acima da MM200
          </label>
        </div>
      </Cartao>
      <Cartao titulo={`${linhas.length} de ${acoes.length} ações passam`} nota="Bancos e seguradoras não têm EBITDA nem dívida líquida no sentido usual: esses campos ficam vazios e não passam em filtros de dívida.">
        <Tabela linhas={linhas} colunas={COLS_SCREENER} ordemInicial={{ chave: 'valor_mercado', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_screener" alturaMax />
      </Cartao>
    </div>
  )
}

// ----------------------------------------------------------------- setores
function Setores({ painel, setores }: { painel: Linha[]; setores: Linha[] }) {
  const nav = useNavigate()
  const [janela, setJanela] = useState<'retorno_1m' | 'retorno_3m' | 'retorno_ano' | 'retorno_12m'>('retorno_12m')
  const acoes = painel.filter((l) => l.classe === 'acao' && l.vol_12m !== null && l.retorno_12m !== null)
  const cols: Coluna[] = [
    { chave: 'setor', titulo: 'Setor' },
    { chave: 'ativos', titulo: 'Ações', numero: true, render: (l) => l.ativos },
    { chave: 'valor_mercado', titulo: 'Valor de mercado', numero: true, render: (l) => compacto(l.valor_mercado) },
    { ...v('retorno_1m'), titulo: '1M' },
    { ...v('retorno_3m'), titulo: '3M' },
    { ...v('retorno_ano'), titulo: 'Ano' },
    { ...v('retorno_12m'), titulo: '12M', dica: 'Média ponderada por valor de mercado' },
    { ...v('retorno_12m_mediana'), titulo: '12M mediana' },
    n('p_l_mediano', 'P/L mediano'),
    p('dy_mediano', 'DY mediano'),
    p('vol_12m_media', 'Vol média', 0),
  ]
  return (
    <div className="grade">
      <Cartao
        className="c5"
        titulo="Retorno por setor"
        sub="Ponderado por valor de mercado"
        acoes={
          <Segmentado
            opcoes={[
              { valor: 'retorno_1m', rotulo: '1M' },
              { valor: 'retorno_3m', rotulo: '3M' },
              { valor: 'retorno_ano', rotulo: 'Ano' },
              { valor: 'retorno_12m', rotulo: '12M' },
            ]}
            valor={janela}
            onChange={setJanela}
          />
        }
      >
        <BarrasH itens={[...setores].sort((a, b) => b[janela] - a[janela]).map((s) => ({ rotulo: s.setor, valor: s[janela] }))} corPorSinal formato={(x) => pct(x, 1, true)} larguraRotulo={170} />
      </Cartao>
      <Cartao className="c7" titulo="Risco e retorno em 12 meses" sub="Cada ponto é uma ação; clique para abrir">
        <Dispersao
          pontos={acoes.map((l) => ({
            x: l.vol_12m,
            y: l.retorno_12m,
            rotulo: l.ticker,
            grupo: l.fechamento > l.mm200 ? 'acima' : 'abaixo',
            aoClicar: () => nav(`/ativo/${l.ticker}`),
            detalhe: <div className="fraco">{l.setor}</div>,
          }))}
          grupos={[
            { nome: 'acima', cor: SERIES[0] },
            { nome: 'abaixo', cor: SERIES[1] },
          ]}
          formatoX={(x) => pct(x, 0)}
          formatoY={(x) => pct(x, 0)}
          rotuloX="volatilidade anualizada"
          rotuloY="retorno 12m"
          zeroY
          rotularTop={10}
          altura={340}
        />
        <p className="cartao-nota">Azul: preço acima da média de 200 pregões. Laranja: abaixo.</p>
      </Cartao>
      <Cartao className="c12">
        <Tabela linhas={setores} colunas={cols} ordemInicial={{ chave: 'valor_mercado', desc: true }} nomeCsv="lastro_setores" />
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- proventos
function Proventos({ linhas, painel }: { linhas: Linha[]; painel: Linha[] }) {
  const nav = useNavigate()
  const nomes = new Map(painel.map((l) => [l.ticker, l.nome]))
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: tk },
    { chave: 'nome', titulo: 'Nome', valor: (l) => nomes.get(l.ticker), render: (l) => <span className="medio">{nomes.get(l.ticker) ?? '-'}</span> },
    { chave: 'tipos_provento', titulo: 'Tipo', render: (l) => <span className="fraco">{String(l.tipos_provento).toLowerCase()}</span> },
    { chave: 'data_com', titulo: 'Data com', render: (l) => data(l.data_com) },
    { chave: 'data_ex', titulo: 'Data ex', render: (l) => data(l.data_ex) },
    { chave: 'provento_por_acao', titulo: 'Valor por cota/ação', numero: true, render: (l) => 'R$ ' + num(l.provento_por_acao, 4) },
    { chave: 'yield_evento', titulo: 'Yield do evento', numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <Cartao sub="Proventos com data ex nos últimos 12 meses, valores brutos por ação conforme divulgado à B3">
      <Tabela linhas={linhas} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={25} nomeCsv="lastro_proventos" />
    </Cartao>
  )
}
