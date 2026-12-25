import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Tabs, Card, State, Segmented, Var } from '../components/base'
import { Scatter, HBars } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat, dividendTypes } from '../i18n/state'
import type { Dicionario } from '../i18n/pt-BR'
import { SERIES } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { compact, date, currency, num, pct } from '../lib/format'

type Tab = 'monitor' | 'screener' | 'setores' | 'proventos'

export default function Market() {
  const [search, setSearch] = useSearchParams()
  const tab = (search.get('aba') as Tab) ?? 'monitor'
  const { t } = useI18n()
  const state = useTables(['mercado/painel', 'mercado/setores', 'mercado/proventos_recentes'])
  return (
    <>
      <Header
        titulo={t.layout.titulos.mercado}
        descricao={t.mercado.descricao}
      />
      <Tabs
        abas={[
          { valor: 'monitor', rotulo: t.mercado.abas.monitor },
          { valor: 'screener', rotulo: t.mercado.abas.screener },
          { valor: 'setores', rotulo: t.mercado.abas.setores },
          { valor: 'proventos', rotulo: t.mercado.abas.proventos },
        ]}
        valor={tab}
        onChange={(v) => setSearch({ aba: v }, { replace: true })}
      />
      <State estado={state}>
        {([painel, setores, dividends]) =>
          tab === 'screener' ? <Screener painel={painel} /> : tab === 'setores' ? <Sectors painel={painel} setores={setores} /> : tab === 'proventos' ? <Dividends linhas={dividends} painel={painel} /> : <Monitor painel={painel} />
        }
      </State>
    </>
  )
}

const tk = (l: Row) => <span className="ticker">{l.ticker}</span>
const v = (k: string, casas = 1): Column => ({ chave: k, titulo: '', numero: true, render: (l) => <Var x={l[k]} casas={casas} /> })
const p = (k: string, titulo: string, casas = 1): Column => ({ chave: k, titulo, numero: true, render: (l) => pct(l[k], casas) })
const n = (k: string, titulo: string, casas = 1): Column => ({ chave: k, titulo, numero: true, render: (l) => num(l[k], casas) })

const monitorCols = (t: Dicionario): Column[] => [
  { chave: 'ticker', titulo: t.comum.ativo, render: tk },
  { chave: 'nome', titulo: t.comum.nome, render: (l) => <span className="medio">{l.nome}</span> },
  { chave: 'setor', titulo: t.comum.setor, valor: (l) => cat(l.setor), render: (l) => <span className="fraco">{cat(l.setor) ?? '-'}</span> },
  { chave: 'fechamento', titulo: t.mercado.preco, numero: true, render: (l) => num(l.fechamento, 2) },
  { ...v('retorno_dia', 2), titulo: t.mercado.dia },
  { ...v('retorno_1m'), titulo: '1M' },
  { ...v('retorno_ano'), titulo: t.mercado.ano },
  { ...v('retorno_12m'), titulo: '12M' },
  p('vol_12m', t.mercado.vol12, 0),
  n('beta_12m', t.mercado.beta, 2),
  { chave: 'max_drawdown_12m', titulo: t.mercado.drawdown, numero: true, render: (l) => <span className="baixa">{pct(l.max_drawdown_12m, 0)}</span> },
  { chave: 'ifr_14', titulo: t.mercado.ifr, numero: true, dica: t.mercado.ifrDica, render: (l) => num(l.ifr_14, 0) },
  { chave: 'volume_medio_21d', titulo: t.mercado.volumeMedio, numero: true, dica: t.mercado.volumeMedioDica, render: (l) => compact(l.volume_medio_21d) },
]

function filterRows(painel: Row[], classe: string, setor: string, texto: string) {
  const t = texto.trim().toUpperCase()
  return painel.filter(
    (l) =>
      (classe === 'todas' || l.classe === classe) &&
      (setor === 'todos' || l.setor === setor) &&
      (!t || l.ticker.includes(t) || String(l.nome ?? '').toUpperCase().includes(t)),
  )
}

function Filters(props: { painel: Row[]; classe: string; setClasse: (v: string) => void; setor: string; setSetor: (v: string) => void; texto: string; setTexto: (v: string) => void }) {
  const setores = useMemo(() => [...new Set(props.painel.map((l) => l.setor).filter(Boolean))].sort(), [props.painel])
  const { t } = useI18n()
  return (
    <div className="filtros">
      <Segmented
        opcoes={[
          { valor: 'todas', rotulo: t.mercado.classes.todas },
          { valor: 'acao', rotulo: t.mercado.classes.acao },
          { valor: 'fii', rotulo: t.mercado.classes.fii },
          { valor: 'etf', rotulo: t.mercado.classes.etf },
        ]}
        valor={props.classe}
        onChange={props.setClasse}
        rotulo={t.mercado.classe}
      />
      <select className="campo" value={props.setor} onChange={(e) => props.setSetor(e.target.value)} aria-label={t.comum.setor}>
        <option value="todos">{t.mercado.todosSetores}</option>
        {setores.map((s) => (
          <option key={s} value={s}>{cat(s)}</option>
        ))}
      </select>
      <input className="campo" placeholder={t.mercado.filtrar} value={props.texto} onChange={(e) => props.setTexto(e.target.value)} />
    </div>
  )
}

function Monitor({ painel }: { painel: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const [classe, setClasse] = useState('todas')
  const [setor, setSetor] = useState('todos')
  const [texto, setTexto] = useState('')
  const linhas = filterRows(painel, classe, setor, texto)
  return (
    <Card>
      <Filters {...{ painel, classe, setClasse, setor, setSetor, texto, setTexto }} />
      <Table linhas={linhas} colunas={monitorCols(t)} ordemInicial={{ chave: 'volume_medio_21d', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_monitor" alturaMax rotulo={t.mercado.abas.monitor} />
    </Card>
  )
}

// ---------------------------------------------------------------- screener
type Criteria = { plMax: string; pvpMax: string; dyMin: string; roeMin: string; divMax: string; volMax: string; mm200: boolean; liqMin: string }
const CLEAN: Criteria = { plMax: '', pvpMax: '', dyMin: '', roeMin: '', divMax: '', volMax: '', mm200: false, liqMin: '5' }

// name and description of each preset come from the dictionary, in the same order
const PRESETS: Partial<Criteria>[] = [
  { plMax: '10', pvpMax: '1.5' },
  { dyMin: '6', divMax: '2.5' },
  { roeMin: '15', divMax: '2' },
  { mm200: true },
  { volMax: '25' },
]

const screenerCols = (t: Dicionario): Column[] => [
  { chave: 'ticker', titulo: t.comum.ativo, render: tk },
  { chave: 'setor', titulo: t.comum.setor, valor: (l) => cat(l.setor), render: (l) => <span className="fraco">{cat(l.setor) ?? '-'}</span> },
  { chave: 'valor_mercado', titulo: t.comum.valorMercado, numero: true, render: (l) => compact(l.valor_mercado) },
  n('p_l', t.comum.multiplos.p_l),
  n('p_vp', t.comum.multiplos.p_vp, 2),
  n('ev_ebitda', t.comum.multiplos.ev_ebitda),
  p('dy_12m', t.mercado.dy12),
  p('roe', 'ROE'),
  p('margem_liquida', t.mercado.margemLiq),
  n('divida_liquida_ebitda', t.mercado.dividaEbitda),
  p('vol_12m', t.mercado.vol12, 0),
  { ...v('retorno_12m'), titulo: '12M' },
  { chave: 'trimestre_referencia', titulo: t.mercado.balanco, render: (l) => <span className="fraco">{date(l.trimestre_referencia)}</span> },
]

function Screener({ painel }: { painel: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const m = t.mercado
  const [c, setC] = useState<Criteria>(CLEAN)
  const [setor, setSetor] = useState('todos')
  const actions = painel.filter((l) => l.classe === 'acao')
  const lim = (x: string) => (x.trim() === '' ? null : Number(x.replace(',', '.')))
  const passes = (val: number | null, limit: number | null, kind: 'max' | 'min', scale = 1) =>
    limit === null || (val !== null && val !== undefined && (kind === 'max' ? val <= limit * scale && val > 0 : val >= limit * scale))
  const linhas = actions.filter(
    (l) =>
      (setor === 'todos' || l.setor === setor) &&
      passes(l.p_l, lim(c.plMax), 'max') &&
      passes(l.p_vp, lim(c.pvpMax), 'max') &&
      passes(l.dy_12m, lim(c.dyMin), 'min', 0.01) &&
      passes(l.roe, lim(c.roeMin), 'min', 0.01) &&
      (lim(c.divMax) === null || (l.divida_liquida_ebitda !== null && l.divida_liquida_ebitda <= lim(c.divMax)!)) &&
      passes(l.vol_12m, lim(c.volMax), 'max', 0.01) &&
      (!c.mm200 || l.fechamento > l.mm200) &&
      passes(l.volume_medio_21d, lim(c.liqMin), 'min', 1e6),
  )
  const field = (k: keyof Criteria, label: string, hint: string) => (
    <label className="rotulo-campo">
      {label}
      <input className="campo curto" inputMode="decimal" placeholder={hint} value={c[k] as string} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
    </label>
  )
  const setores = [...new Set(actions.map((l) => l.setor).filter(Boolean))].sort()
  return (
    <div className="pilha">
      <Card titulo={m.criterios} sub={m.criteriosSub}>
        <div className="filtros" style={{ marginBottom: 12 }}>
          {PRESETS.map((pr, i) => (
            <button key={i} className="botao" title={m.presets[i].descricao} onClick={() => setC({ ...CLEAN, ...pr })}>
              {m.presets[i].nome}
            </button>
          ))}
          <button className="botao fantasma" onClick={() => setC(CLEAN)}>{m.limpar}</button>
        </div>
        <div className="filtros">
          {field('plMax', m.campos.plMax, m.exemplo('12'))}
          {field('pvpMax', m.campos.pvpMax, m.exemplo('2'))}
          {field('dyMin', m.campos.dyMin, m.exemplo('5'))}
          {field('roeMin', m.campos.roeMin, m.exemplo('12'))}
          {field('divMax', m.campos.divMax, m.exemplo('2'))}
          {field('volMax', m.campos.volMax, m.exemplo('30'))}
          {field('liqMin', m.campos.liqMin, m.exemplo('5'))}
          <label className="rotulo-campo">
            {t.comum.setor}
            <select className="campo" value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="todos">{m.todos}</option>
              {setores.map((s) => (
                <option key={s} value={s}>{cat(s)}</option>
              ))}
            </select>
          </label>
          <label className="checagem">
            <input type="checkbox" checked={c.mm200} onChange={(e) => setC({ ...c, mm200: e.target.checked })} /> {m.acimaMm200}
          </label>
        </div>
      </Card>
      <Card titulo={m.passam(linhas.length, actions.length)} nota={m.screenerNota}>
        <Table linhas={linhas} colunas={screenerCols(t)} ordemInicial={{ chave: 'valor_mercado', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_screener" alturaMax />
      </Card>
    </div>
  )
}

// ----------------------------------------------------------------- sectors
function Sectors({ painel, setores }: { painel: Row[]; setores: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const m = t.mercado
  const [lookback, setLookback] = useState<'retorno_1m' | 'retorno_3m' | 'retorno_ano' | 'retorno_12m'>('retorno_12m')
  const actions = painel.filter((l) => l.classe === 'acao' && l.vol_12m !== null && l.retorno_12m !== null)
  const cols: Column[] = [
    { chave: 'setor', titulo: t.comum.setor, valor: (l) => cat(l.setor), render: (l) => cat(l.setor) },
    { chave: 'ativos', titulo: m.acoes, numero: true, render: (l) => l.ativos },
    { chave: 'valor_mercado', titulo: t.comum.valorMercado, numero: true, render: (l) => compact(l.valor_mercado) },
    { ...v('retorno_1m'), titulo: '1M' },
    { ...v('retorno_3m'), titulo: '3M' },
    { ...v('retorno_ano'), titulo: m.ano },
    { ...v('retorno_12m'), titulo: '12M', dica: m.ponderada },
    { ...v('retorno_12m_mediana'), titulo: m.mediana12 },
    n('p_l_mediano', m.plMediano),
    p('dy_mediano', m.dyMediano),
    p('vol_12m_media', m.volMedia, 0),
  ]
  return (
    <div className="grade">
      <Card
        className="c5"
        titulo={m.retornoSetor}
        sub={m.retornoSetorSub}
        acoes={
          <Segmented
            opcoes={[
              { valor: 'retorno_1m', rotulo: '1M' },
              { valor: 'retorno_3m', rotulo: '3M' },
              { valor: 'retorno_ano', rotulo: m.ano },
              { valor: 'retorno_12m', rotulo: '12M' },
            ]}
            valor={lookback}
            onChange={setLookback}
          />
        }
      >
        <HBars itens={[...setores].sort((a, b) => b[lookback] - a[lookback]).map((s) => ({ rotulo: cat(s.setor), valor: s[lookback] }))} corPorSinal formato={(x) => pct(x, 1, true)} larguraRotulo={170} />
      </Card>
      <Card className="c7" titulo={m.riscoRetorno} sub={m.riscoRetornoSub}>
        <Scatter
          pontos={actions.map((l) => ({
            x: l.vol_12m,
            y: l.retorno_12m,
            rotulo: l.ticker,
            grupo: l.fechamento > l.mm200 ? m.acima : m.abaixo,
            aoClicar: () => nav(`/ativo/${l.ticker}`),
            detalhe: <div className="fraco">{cat(l.setor)}</div>,
          }))}
          grupos={[
            { nome: m.acima, cor: SERIES[0] },
            { nome: m.abaixo, cor: SERIES[1] },
          ]}
          formatoX={(x) => pct(x, 0)}
          formatoY={(x) => pct(x, 0)}
          rotuloX={m.volAnualizada}
          rotuloY={m.retorno12}
          zeroY
          rotularTop={10}
          altura={340}
        />
        <p className="cartao-nota">{m.dispersaoNota}</p>
      </Card>
      <Card className="c12">
        <Table linhas={setores} colunas={cols} ordemInicial={{ chave: 'valor_mercado', desc: true }} nomeCsv="lastro_setores" rotulo={m.abas.setores} />
      </Card>
    </div>
  )
}

// --------------------------------------------------------------- dividends
function Dividends({ linhas, painel }: { linhas: Row[]; painel: Row[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const m = t.mercado
  const nomes = new Map(painel.map((l) => [l.ticker, l.nome]))
  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: tk },
    { chave: 'nome', titulo: t.comum.nome, valor: (l) => nomes.get(l.ticker), render: (l) => <span className="medio">{nomes.get(l.ticker) ?? '-'}</span> },
    { chave: 'tipos_provento', titulo: m.tipo, render: (l) => <span className="fraco">{dividendTypes(l.tipos_provento)}</span> },
    { chave: 'data_com', titulo: m.dataCom, render: (l) => date(l.data_com) },
    { chave: 'data_ex', titulo: m.dataEx, render: (l) => date(l.data_ex) },
    { chave: 'provento_por_acao', titulo: m.valorCota, numero: true, render: (l) => currency(l.provento_por_acao, 4) },
    { chave: 'yield_evento', titulo: m.yieldEvento, numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <Card sub={m.proventosSub}>
      <Table linhas={linhas} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={25} nomeCsv="lastro_proventos" rotulo={m.abas.proventos} />
    </Card>
  )
}
