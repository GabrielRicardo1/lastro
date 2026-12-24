import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Abas, Cartao, Estado, Segmentado, Var } from '../componentes/base'
import { Dispersao, BarrasH } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat, tiposProvento } from '../i18n/estado'
import type { Dicionario } from '../i18n/pt-BR'
import { SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, data, moeda, num, pct } from '../lib/formato'

type Aba = 'monitor' | 'screener' | 'setores' | 'proventos'

export default function Mercado() {
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) ?? 'monitor'
  const { t } = useI18n()
  const estado = useTabelas(['mercado/painel', 'mercado/setores', 'mercado/proventos_recentes'])
  return (
    <>
      <Cabecalho
        titulo={t.layout.titulos.mercado}
        descricao={t.mercado.descricao}
      />
      <Abas
        abas={[
          { valor: 'monitor', rotulo: t.mercado.abas.monitor },
          { valor: 'screener', rotulo: t.mercado.abas.screener },
          { valor: 'setores', rotulo: t.mercado.abas.setores },
          { valor: 'proventos', rotulo: t.mercado.abas.proventos },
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

const colsMonitor = (t: Dicionario): Coluna[] => [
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
  { chave: 'volume_medio_21d', titulo: t.mercado.volumeMedio, numero: true, dica: t.mercado.volumeMedioDica, render: (l) => compacto(l.volume_medio_21d) },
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
  const { t } = useI18n()
  return (
    <div className="filtros">
      <Segmentado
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

function Monitor({ painel }: { painel: Linha[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const [classe, setClasse] = useState('todas')
  const [setor, setSetor] = useState('todos')
  const [texto, setTexto] = useState('')
  const linhas = filtrar(painel, classe, setor, texto)
  return (
    <Cartao>
      <Filtros {...{ painel, classe, setClasse, setor, setSetor, texto, setTexto }} />
      <Tabela linhas={linhas} colunas={colsMonitor(t)} ordemInicial={{ chave: 'volume_medio_21d', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_monitor" alturaMax />
    </Cartao>
  )
}

// ---------------------------------------------------------------- screener
type Criterios = { plMax: string; pvpMax: string; dyMin: string; roeMin: string; divMax: string; volMax: string; mm200: boolean; liqMin: string }
const LIMPO: Criterios = { plMax: '', pvpMax: '', dyMin: '', roeMin: '', divMax: '', volMax: '', mm200: false, liqMin: '5' }

// nome e descrição de cada preset vêm do dicionário, na mesma ordem
const PRESETS: Partial<Criterios>[] = [
  { plMax: '10', pvpMax: '1.5' },
  { dyMin: '6', divMax: '2.5' },
  { roeMin: '15', divMax: '2' },
  { mm200: true },
  { volMax: '25' },
]

const colsScreener = (t: Dicionario): Coluna[] => [
  { chave: 'ticker', titulo: t.comum.ativo, render: tk },
  { chave: 'setor', titulo: t.comum.setor, valor: (l) => cat(l.setor), render: (l) => <span className="fraco">{cat(l.setor) ?? '-'}</span> },
  { chave: 'valor_mercado', titulo: t.comum.valorMercado, numero: true, render: (l) => compacto(l.valor_mercado) },
  n('p_l', t.comum.multiplos.p_l),
  n('p_vp', t.comum.multiplos.p_vp, 2),
  n('ev_ebitda', t.comum.multiplos.ev_ebitda),
  p('dy_12m', t.mercado.dy12),
  p('roe', 'ROE'),
  p('margem_liquida', t.mercado.margemLiq),
  n('divida_liquida_ebitda', t.mercado.dividaEbitda),
  p('vol_12m', t.mercado.vol12, 0),
  { ...v('retorno_12m'), titulo: '12M' },
  { chave: 'trimestre_referencia', titulo: t.mercado.balanco, render: (l) => <span className="fraco">{data(l.trimestre_referencia)}</span> },
]

function Screener({ painel }: { painel: Linha[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const m = t.mercado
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
      <Cartao titulo={m.criterios} sub={m.criteriosSub}>
        <div className="filtros" style={{ marginBottom: 12 }}>
          {PRESETS.map((pr, i) => (
            <button key={i} className="botao" title={m.presets[i].descricao} onClick={() => setC({ ...LIMPO, ...pr })}>
              {m.presets[i].nome}
            </button>
          ))}
          <button className="botao fantasma" onClick={() => setC(LIMPO)}>{m.limpar}</button>
        </div>
        <div className="filtros">
          {campo('plMax', m.campos.plMax, m.exemplo('12'))}
          {campo('pvpMax', m.campos.pvpMax, m.exemplo('2'))}
          {campo('dyMin', m.campos.dyMin, m.exemplo('5'))}
          {campo('roeMin', m.campos.roeMin, m.exemplo('12'))}
          {campo('divMax', m.campos.divMax, m.exemplo('2'))}
          {campo('volMax', m.campos.volMax, m.exemplo('30'))}
          {campo('liqMin', m.campos.liqMin, m.exemplo('5'))}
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
      </Cartao>
      <Cartao titulo={m.passam(linhas.length, acoes.length)} nota={m.screenerNota}>
        <Tabela linhas={linhas} colunas={colsScreener(t)} ordemInicial={{ chave: 'valor_mercado', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} nomeCsv="lastro_screener" alturaMax />
      </Cartao>
    </div>
  )
}

// ----------------------------------------------------------------- setores
function Setores({ painel, setores }: { painel: Linha[]; setores: Linha[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const m = t.mercado
  const [janela, setJanela] = useState<'retorno_1m' | 'retorno_3m' | 'retorno_ano' | 'retorno_12m'>('retorno_12m')
  const acoes = painel.filter((l) => l.classe === 'acao' && l.vol_12m !== null && l.retorno_12m !== null)
  const cols: Coluna[] = [
    { chave: 'setor', titulo: t.comum.setor, valor: (l) => cat(l.setor), render: (l) => cat(l.setor) },
    { chave: 'ativos', titulo: m.acoes, numero: true, render: (l) => l.ativos },
    { chave: 'valor_mercado', titulo: t.comum.valorMercado, numero: true, render: (l) => compacto(l.valor_mercado) },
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
      <Cartao
        className="c5"
        titulo={m.retornoSetor}
        sub={m.retornoSetorSub}
        acoes={
          <Segmentado
            opcoes={[
              { valor: 'retorno_1m', rotulo: '1M' },
              { valor: 'retorno_3m', rotulo: '3M' },
              { valor: 'retorno_ano', rotulo: m.ano },
              { valor: 'retorno_12m', rotulo: '12M' },
            ]}
            valor={janela}
            onChange={setJanela}
          />
        }
      >
        <BarrasH itens={[...setores].sort((a, b) => b[janela] - a[janela]).map((s) => ({ rotulo: cat(s.setor), valor: s[janela] }))} corPorSinal formato={(x) => pct(x, 1, true)} larguraRotulo={170} />
      </Cartao>
      <Cartao className="c7" titulo={m.riscoRetorno} sub={m.riscoRetornoSub}>
        <Dispersao
          pontos={acoes.map((l) => ({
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
  const { t } = useI18n()
  const m = t.mercado
  const nomes = new Map(painel.map((l) => [l.ticker, l.nome]))
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: tk },
    { chave: 'nome', titulo: t.comum.nome, valor: (l) => nomes.get(l.ticker), render: (l) => <span className="medio">{nomes.get(l.ticker) ?? '-'}</span> },
    { chave: 'tipos_provento', titulo: m.tipo, render: (l) => <span className="fraco">{tiposProvento(l.tipos_provento)}</span> },
    { chave: 'data_com', titulo: m.dataCom, render: (l) => data(l.data_com) },
    { chave: 'data_ex', titulo: m.dataEx, render: (l) => data(l.data_ex) },
    { chave: 'provento_por_acao', titulo: m.valorCota, numero: true, render: (l) => moeda(l.provento_por_acao, 4) },
    { chave: 'yield_evento', titulo: m.yieldEvento, numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <Cartao sub={m.proventosSub}>
      <Tabela linhas={linhas} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={25} nomeCsv="lastro_proventos" />
    </Cartao>
  )
}
