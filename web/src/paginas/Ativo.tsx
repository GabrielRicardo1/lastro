import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Abas, Cartao, Carregando, Kpi, Segmentado, Var, Vazio } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { GraficoVelas } from '../componentes/graficos/Velas'
import { Barras, BarrasH } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { BAIXA, MARCA, NEUTRO, SERIES } from '../lib/cores'
import { useTabela, type Linha } from '../lib/dados'
import { serieDrawdown, quantil } from '../lib/estatistica'
import { compacto, data, moedaCompacta, num, pct, trimestre } from '../lib/formato'
import { agrupar, base100, carregarAtivo, inicioPeriodo, PERIODOS, pontos, soma, type PacoteAtivo, type Periodo } from '../lib/series'

type Aba = 'grafico' | 'desempenho' | 'fundamentos' | 'multiplos' | 'proventos' | 'risco' | 'sinal'

export default function Ativo() {
  const { ticker = '' } = useParams()
  const [pacote, setPacote] = useState<PacoteAtivo | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('grafico')

  useEffect(() => {
    let vivo = true
    setPacote(null)
    setErro(null)
    carregarAtivo(ticker.toUpperCase())
      .then((p) => vivo && setPacote(p))
      .catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [ticker])

  if (erro)
    return (
      <div className="estado erro" role="alert">
        <strong>{ticker.toUpperCase()} não está entre os ativos acompanhados.</strong>
        <span>O Lastro cobre as ações e fundos listados no Equity desk.</span>
        <Link className="botao" to="/mercado">
          Abrir o Equity desk
        </Link>
      </div>
    )
  if (!pacote) return <Carregando />
  const pn = pacote.painel
  const acao = pn.classe === 'acao'
  const abas: { valor: Aba; rotulo: string }[] = [
    { valor: 'grafico', rotulo: 'Gráfico' },
    { valor: 'desempenho', rotulo: 'Desempenho' },
    ...(acao
      ? ([
          { valor: 'fundamentos', rotulo: 'Fundamentos' },
          { valor: 'multiplos', rotulo: 'Múltiplos' },
        ] as const)
      : []),
    { valor: 'proventos', rotulo: 'Proventos' },
    { valor: 'risco', rotulo: 'Risco e fatores' },
    { valor: 'sinal', rotulo: 'Sinal técnico' },
  ]
  const abaAtual = abas.some((a) => a.valor === aba) ? aba : 'grafico'

  return (
    <>
      <Cabecalho
        titulo={
          <span className="titulo-ativo">
            <span className="ticker-grande">{pn.ticker}</span>
            <span className="medio">{pn.nome}</span>
          </span>
        }
        descricao={
          <>
            {[{ acao: 'Ação', fii: 'Fundo imobiliário', etf: 'ETF' }[pn.classe as string], pn.setor, pn.subsetor, pn.segmento_listagem].filter(Boolean).join(' · ')}
          </>
        }
        acoes={
          <>
            <div className="preco-topo">
              <span className="num">R$ {num(pn.fechamento, 2)}</span>
              <Var x={pn.retorno_dia} casas={2} />
              <span className="fraco">{data(pn.ultimo_pregao)}</span>
            </div>
            <Link className="botao" to={`/comparar?t=${pn.ticker}`}>Comparar</Link>
          </>
        }
      />
      <div className="linha-kpis">
        <Kpi rotulo="Retorno 12m" valor={<Var x={pn.retorno_12m} />} detalhe={<>no ano <Var x={pn.retorno_ano} /></>} />
        <Kpi rotulo="Volatilidade 12m" valor={pct(pn.vol_12m, 1)} detalhe={`3m: ${pct(pn.vol_3m, 1)}`} />
        <Kpi rotulo="Beta vs Ibovespa" valor={num(pn.beta_12m, 2)} detalhe={`correlação ${num(pn.correlacao_ibov_12m, 2)}`} />
        <Kpi rotulo="Drawdown máx. 12m" valor={pct(pn.max_drawdown_12m, 1)} classe="baixa" detalhe={`faixa 52s: ${num(pn.minima_52s, 2)} a ${num(pn.maxima_52s, 2)}`} />
        {acao ? (
          <>
            <Kpi rotulo="Valor de mercado" valor={moedaCompacta(pn.valor_mercado)} detalhe={`P/L ${num(pn.p_l, 1)} · P/VP ${num(pn.p_vp, 2)}`} />
            <Kpi rotulo="Dividend yield 12m" valor={pct(pn.dy_12m, 1)} detalhe={`ROE ${pct(pn.roe, 1)}`} />
          </>
        ) : (
          <>
            <Kpi rotulo="Volume médio 21d" valor={'R$ ' + compacto(pn.volume_medio_21d)} detalhe={`presença ${pct(pn.presenca_pregoes_3m, 0)} dos pregões`} />
            <Kpi rotulo="Yield 12m" valor={pct(pn.dy_12m, 1)} detalhe="proventos / preço" />
          </>
        )}
      </div>
      <Abas abas={abas} valor={abaAtual} onChange={setAba} />
      {abaAtual === 'grafico' && <AbaGrafico p={pacote} />}
      {abaAtual === 'desempenho' && <AbaDesempenho p={pacote} />}
      {abaAtual === 'fundamentos' && <AbaFundamentos p={pacote} />}
      {abaAtual === 'multiplos' && <AbaMultiplos p={pacote} />}
      {abaAtual === 'proventos' && <AbaProventos p={pacote} />}
      {abaAtual === 'risco' && <AbaRisco p={pacote} />}
      {abaAtual === 'sinal' && <AbaSinal p={pacote} />}
    </>
  )
}

// ------------------------------------------------------------------ gráfico
function AbaGrafico({ p }: { p: PacoteAtivo }) {
  const [ajustado, setAjustado] = useState(true)
  const [medias, setMedias] = useState('50,200')
  const lista = useMemo(() => (medias ? medias.split(',').map(Number) : []), [medias])
  return (
    <Cartao
      acoes={
        <>
          <Segmentado
            opcoes={[
              { valor: '', rotulo: 'Sem médias' },
              { valor: '21,63', rotulo: 'MM21 / MM63' },
              { valor: '50,200', rotulo: 'MM50 / MM200' },
            ]}
            valor={medias}
            onChange={setMedias}
            rotulo="Médias móveis"
          />
          <Segmentado
            opcoes={[
              { valor: 'ajustado', rotulo: 'Ajustado' },
              { valor: 'nominal', rotulo: 'Nominal' },
            ]}
            valor={ajustado ? 'ajustado' : 'nominal'}
            onChange={(v) => setAjustado(v === 'ajustado')}
            rotulo="Preço"
          />
        </>
      }
      nota={
        <>
          Velas diárias do COTAHIST. No modo ajustado os preços são corrigidos por proventos e eventos (retorno total). Círculos dourados marcam data ex de
          proventos; setas violeta marcam desdobramentos (D) e grupamentos (G). Arraste para navegar e use a roda do mouse para zoom.
        </>
      }
    >
      <GraficoVelas cotacoes={p.cotacoes} ajustado={ajustado} medias={lista} proventos={p.proventos} eventos={p.eventos} altura={460} />
    </Cartao>
  )
}

// --------------------------------------------------------------- desempenho
function AbaDesempenho({ p }: { p: PacoteAtivo }) {
  const bench = useTabela('mercado/benchmarks')
  const [periodo, setPeriodo] = useState<Periodo>('3a')
  const base = p.cotacoes[p.cotacoes.length - 1]?.data as string
  const desde = inicioPeriodo(base, periodo)
  const preco = useMemo(() => pontos(p.cotacoes, 'data', 'fechamento_ajustado'), [p.cotacoes])

  const series = useMemo<SerieLW[]>(() => {
    const s: SerieLW[] = [{ nome: p.ticker, cor: SERIES[0], pontos: base100(preco, desde), largura: 2 }]
    if (bench.dados) {
      s.push({ nome: 'Ibovespa', cor: SERIES[1], pontos: base100(pontos(bench.dados, 'data', 'IBOV'), desde) })
      s.push({ nome: 'CDI', cor: SERIES[2], pontos: base100(pontos(bench.dados, 'data', 'CDI'), desde), tracejada: true })
    }
    return s
  }, [preco, bench.dados, desde, p.ticker])

  const dd = useMemo(() => {
    const f = preco.filter((x) => x.time >= desde)
    const d = serieDrawdown(f.map((x) => x.value))
    return [{ nome: 'Drawdown', cor: BAIXA, tipo: 'area' as const, pontos: f.map((x, i) => ({ time: x.time, value: d[i] })) }]
  }, [preco, desde])

  // retorno por ano civil, ativo contra Ibovespa
  const anual = useMemo(() => {
    const fim = (pts: { time: string; value: number }[]) => {
      const m = new Map<string, number>()
      for (const x of pts) m.set(x.time.slice(0, 4), x.value)
      return m
    }
    const a = fim(preco)
    const ib = bench.dados ? fim(pontos(bench.dados, 'data', 'IBOV')) : new Map<string, number>()
    const anos = [...a.keys()].sort()
    const ret = (m: Map<string, number>, i: number) => {
      const v = m.get(anos[i]), ant = m.get(anos[i - 1])
      return v !== undefined && ant !== undefined ? v / ant - 1 : null
    }
    const cats = anos.slice(1)
    return { cats, ativo: cats.map((_, i) => ret(a, i + 1)), ibov: cats.map((_, i) => ret(ib, i + 1)) }
  }, [preco, bench.dados])

  return (
    <div className="grade">
      <Cartao className="c8" titulo="Retorno total" sub="Base 100, preço ajustado por proventos" acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}>
        <GraficoSerie series={series} altura={320} formato={(v) => num(v, 1)} />
      </Cartao>
      <Cartao className="c4" titulo="Distância do topo" sub="Queda em relação ao pico anterior do período">
        <GraficoSerie series={dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
      </Cartao>
      <Cartao className="c12" titulo="Retorno por ano civil" sub={`${p.ticker} contra o Ibovespa; o ano corrente é parcial`}>
        <Barras
          categorias={anual.cats}
          series={[
            { nome: p.ticker, cor: SERIES[0], valores: anual.ativo },
            { nome: 'Ibovespa', cor: SERIES[1], valores: anual.ibov },
          ]}
          formato={(v) => pct(v, 0)}
          altura={240}
        />
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------- fundamentos
function AbaFundamentos({ p }: { p: PacoteAtivo }) {
  const f = p.fundamentos
  if (!f.length) return <Vazio texto="Sem demonstrativos da CVM para este ativo." />
  const ult = f.slice(-16)
  const financeiro = p.painel.modelo_contabil === 'financeiro'
  const margens: SerieLW[] = [
    { nome: 'Margem bruta', cor: SERIES[0], pontos: pontos(f, 'trimestre', 'margem_bruta') },
    { nome: 'Margem EBITDA', cor: SERIES[1], pontos: pontos(f, 'trimestre', 'margem_ebitda') },
    { nome: 'Margem líquida', cor: SERIES[2], pontos: pontos(f, 'trimestre', 'margem_liquida') },
    { nome: 'ROE', cor: SERIES[3], pontos: pontos(f, 'trimestre', 'roe') },
  ].filter((s) => s.pontos.length > 0)
  const cols: Coluna[] = [
    { chave: 'trimestre', titulo: 'Trimestre', render: (l) => trimestre(l.trimestre) },
    { chave: 'data_divulgacao', titulo: 'Divulgação', render: (l) => <span className={l.divulgacao_estimada ? 'fraco' : ''} title={l.divulgacao_estimada ? 'data estimada' : undefined}>{data(l.data_divulgacao)}</span> },
    { chave: 'receita_ttm', titulo: 'Receita 12m', numero: true, render: (l) => compacto(l.receita_ttm) },
    { chave: 'ebitda_ttm', titulo: 'EBITDA 12m', numero: true, render: (l) => compacto(l.ebitda_ttm) },
    { chave: 'lucro_controladores_ttm', titulo: 'Lucro 12m', numero: true, render: (l) => compacto(l.lucro_controladores_ttm) },
    { chave: 'patrimonio_liquido', titulo: 'Patrimônio', numero: true, render: (l) => compacto(l.patrimonio_liquido) },
    { chave: 'divida_liquida', titulo: 'Dívida líquida', numero: true, render: (l) => compacto(l.divida_liquida) },
    { chave: 'margem_ebitda', titulo: 'Mg. EBITDA', numero: true, render: (l) => pct(l.margem_ebitda) },
    { chave: 'margem_liquida', titulo: 'Mg. líquida', numero: true, render: (l) => pct(l.margem_liquida) },
    { chave: 'roe', titulo: 'ROE', numero: true, render: (l) => pct(l.roe) },
    { chave: 'divida_liquida_ebitda', titulo: 'Dív./EBITDA', numero: true, render: (l) => num(l.divida_liquida_ebitda, 2) },
  ]
  return (
    <div className="grade">
      <Cartao className="c7" titulo="Receita e lucro em 12 meses" sub="Soma dos últimos quatro trimestres, lucro atribuído aos controladores">
        <Barras
          categorias={ult.map((l) => trimestre(l.trimestre))}
          series={[
            { nome: 'Receita', cor: SERIES[0], valores: ult.map((l) => l.receita_ttm) },
            { nome: 'Lucro', cor: SERIES[2], valores: ult.map((l) => l.lucro_controladores_ttm) },
          ]}
          formato={(v) => compacto(v)}
          altura={260}
          maxRotulos={8}
        />
      </Cartao>
      <Cartao className="c5" titulo="Margens e retorno" sub="Sobre números de 12 meses">
        <GraficoSerie series={margens} altura={260} formato={(v) => pct(v, 1)} />
      </Cartao>
      <Cartao
        className="c12"
        nota={
          financeiro
            ? 'Instituição financeira: os demonstrativos seguem o plano de contas de bancos, então EBITDA e dívida líquida não se aplicam.'
            : 'Fonte: CVM, DFP e ITR consolidados. O quarto trimestre sai da DFP anual menos os nove meses do ITR. Data de divulgação em cinza é estimada.'
        }
      >
        <Tabela linhas={[...f].reverse()} colunas={cols} porPagina={12} nomeCsv={`lastro_${p.ticker}_fundamentos`} />
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- múltiplos
const MULTIPLOS = [
  { valor: 'p_l', rotulo: 'P/L', f: (v: number) => num(v, 1) },
  { valor: 'p_vp', rotulo: 'P/VP', f: (v: number) => num(v, 2) },
  { valor: 'ev_ebitda', rotulo: 'EV/EBITDA', f: (v: number) => num(v, 1) },
  { valor: 'dy_12m', rotulo: 'DY 12m', f: (v: number) => pct(v, 1) },
] as const

function AbaMultiplos({ p }: { p: PacoteAtivo }) {
  const [m, setM] = useState<(typeof MULTIPLOS)[number]['valor']>('p_l')
  const [anos, setAnos] = useState<Periodo>('5a')
  const def = MULTIPLOS.find((x) => x.valor === m)!
  const base = p.multiplos[p.multiplos.length - 1]?.data as string
  const pts = pontos(p.multiplos, 'data', m).filter((x) => x.time >= inicioPeriodo(base, anos) && (m === 'dy_12m' || x.value > 0))
  const vals = pts.map((x) => x.value)
  const med = quantil(vals, 0.5), q1 = quantil(vals, 0.25), q3 = quantil(vals, 0.75)
  const atual = vals[vals.length - 1]
  const pctil = vals.length ? vals.filter((v) => v <= atual).length / vals.length : NaN
  const linha = (v: number) => pts.map((x) => ({ time: x.time, value: v }))
  const series: SerieLW[] = pts.length
    ? [
        { nome: def.rotulo, cor: SERIES[0], pontos: pts, formato: def.f },
        { nome: 'Mediana', cor: MARCA, pontos: linha(med), largura: 1, formato: def.f },
        { nome: '1º quartil', cor: NEUTRO, pontos: linha(q1), largura: 1, tracejada: true, formato: def.f },
        { nome: '3º quartil', cor: NEUTRO, pontos: linha(q3), largura: 1, tracejada: true, formato: def.f },
      ]
    : []
  return (
    <div className="grade">
      <div className="c3 pilha">
        <Kpi rotulo={`${def.rotulo} atual`} valor={def.f(atual)} />
        <Kpi rotulo="Mediana do período" valor={def.f(med)} detalhe={`quartis ${def.f(q1)} a ${def.f(q3)}`} />
        <Kpi rotulo="Percentil atual" valor={pct(pctil, 0)} detalhe="posição do valor atual na própria história" />
      </div>
      <Cartao
        className="c9"
        titulo="Histórico do múltiplo"
        sub="Semanal; preço de fechamento sobre o último balanço já divulgado em cada data"
        acoes={
          <>
            <Segmentado opcoes={MULTIPLOS.map((x) => ({ valor: x.valor, rotulo: x.rotulo }))} valor={m} onChange={setM} />
            <Segmentado opcoes={PERIODOS.filter((x) => x.valor !== '6m')} valor={anos} onChange={setAnos} />
          </>
        }
        nota="Antes de 2020 o número de ações vem da composição de capital mais antiga corrigida por desdobramentos e grupamentos. Valores negativos de P/L e EV/EBITDA ficam fora do gráfico."
      >
        {pts.length ? <GraficoSerie series={series} altura={330} formato={def.f} /> : <Vazio texto="Sem dados para este múltiplo." />}
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- proventos
function AbaProventos({ p }: { p: PacoteAtivo }) {
  if (!p.proventos.length) return <Vazio texto="Nenhum provento registrado no período." />
  const porAno = agrupar(p.proventos, (l) => String(l.data_ex).slice(0, 4))
  const anos = [...porAno.keys()].sort()
  const cols: Coluna[] = [
    { chave: 'data_com', titulo: 'Data com', render: (l) => data(l.data_com) },
    { chave: 'data_ex', titulo: 'Data ex', render: (l) => data(l.data_ex) },
    { chave: 'tipos_provento', titulo: 'Tipo', render: (l) => <span className="medio">{String(l.tipos_provento).toLowerCase()}</span> },
    { chave: 'provento_por_acao', titulo: 'Valor bruto', numero: true, render: (l) => 'R$ ' + num(l.provento_por_acao, 4) },
    { chave: 'jcp_por_acao', titulo: 'dos quais JCP', numero: true, render: (l) => (l.jcp_por_acao ? 'R$ ' + num(l.jcp_por_acao, 4) : '-') },
    { chave: 'yield_evento', titulo: 'Yield', numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <div className="grade">
      <Cartao className="c6" titulo="Proventos por ano" sub="Soma dos valores brutos por ação, pela data ex">
        <Barras categorias={anos} series={[{ nome: 'R$ por ação', cor: MARCA, valores: anos.map((a) => soma(porAno.get(a)!.map((l) => l.provento_por_acao))) }]} formato={(v) => num(v, 2)} altura={240} />
      </Cartao>
      <Cartao className="c6" titulo="Yield por ano" sub="Soma do yield de cada evento sobre o fechamento da data com">
        <Barras categorias={anos} series={[{ nome: 'Yield', cor: SERIES[0], valores: anos.map((a) => soma(porAno.get(a)!.map((l) => l.yield_evento))) }]} formato={(v) => pct(v, 1)} altura={240} />
      </Cartao>
      <Cartao className="c12">
        <Tabela linhas={p.proventos} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} porPagina={15} nomeCsv={`lastro_${p.ticker}_proventos`} />
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------- risco
const METODOS: Record<string, string> = { historico: 'Histórico 250d', ewma: 'EWMA (λ 0,94)', fhs: 'Simulação histórica filtrada' }

function AbaRisco({ p }: { p: PacoteAtivo }) {
  const r = p.risco
  const ult = r[r.length - 1] ?? {}
  const series: SerieLW[] = [
    { nome: 'Retorno diário', cor: NEUTRO, tipo: 'histograma', pontos: pontos(r, 'data', 'retorno') },
    { nome: 'VaR 99% histórico', cor: SERIES[0], pontos: pontos(r, 'data', 'var99_historico').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: 'VaR 99% EWMA', cor: SERIES[1], pontos: pontos(r, 'data', 'var99_ewma').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: 'VaR 99% FHS', cor: SERIES[2], pontos: pontos(r, 'data', 'var99_fhs').map((x) => ({ ...x, value: -x.value })), largura: 1 },
  ]
  const cols: Coluna[] = [
    { chave: 'metodo', titulo: 'Método', render: (l) => METODOS[l.metodo] ?? l.metodo },
    { chave: 'nivel', titulo: 'Nível', numero: true, render: (l) => pct(l.nivel, 0) },
    { chave: 'observacoes', titulo: 'Dias', numero: true, render: (l) => l.observacoes.toLocaleString('pt-BR') },
    { chave: 'excecoes', titulo: 'Exceções', numero: true, render: (l) => l.excecoes },
    { chave: 'esperadas', titulo: 'Esperadas', numero: true, render: (l) => num(l.esperadas, 0) },
    { chave: 'p_kupiec', titulo: 'p Kupiec', numero: true, dica: 'Cobertura incondicional: a taxa de exceções bate com o nível?', render: (l) => <span className={l.p_kupiec < 0.05 ? 'baixa' : ''}>{num(l.p_kupiec, 3)}</span> },
    { chave: 'p_christoffersen', titulo: 'p Christoffersen', numero: true, dica: 'Independência: as exceções vêm agrupadas?', render: (l) => <span className={l.p_christoffersen < 0.05 ? 'baixa' : ''}>{num(l.p_christoffersen, 3)}</span> },
    { chave: 'excecoes_250d', titulo: 'Exc. 250d', numero: true, render: (l) => l.excecoes_250d ?? '-' },
    { chave: 'zona_basileia_250d', titulo: 'Zona Basileia', render: (l) => (l.zona_basileia_250d ? <span className={`selo selo-${{ verde: 'ok', amarela: 'alerta', vermelha: 'erro' }[l.zona_basileia_250d as string]}`}>{l.zona_basileia_250d}</span> : <span className="fraco">só 99%</span>) },
  ]
  const fat = p.fatores[0]
  const betas = fat
    ? [
        { rotulo: 'Mercado (MKT)', valor: fat.beta_mkt, t: fat.t_mkt },
        { rotulo: 'Tamanho (SMB)', valor: fat.beta_smb, t: fat.t_smb },
        { rotulo: 'Valor (HML)', valor: fat.beta_hml, t: fat.t_hml },
        { rotulo: 'Momento (WML)', valor: fat.beta_wml, t: fat.t_wml },
      ]
    : []
  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo="VaR 99% 1 dia, histórico" valor={pct(ult.var99_historico, 2)} detalhe="perda que só é superada em 1% dos dias" />
        <Kpi rotulo="VaR 99% 1 dia, EWMA" valor={pct(ult.var99_ewma, 2)} detalhe="reage rápido à volatilidade recente" />
        <Kpi rotulo="VaR 99% 1 dia, FHS" valor={pct(ult.var99_fhs, 2)} detalhe="cauda histórica, escala atual" />
        <Kpi rotulo="Expected shortfall 97,5%" valor={pct(ult.es975_historico, 2)} detalhe="perda média além do quantil" />
      </div>
      <Cartao className="c12" titulo="Retornos diários e VaR de 99%" sub="Últimos três anos; cada barra que fura a linha é uma exceção" nota="O VaR de cada dia usa só informação até a véspera.">
        <GraficoSerie series={series} altura={300} formato={(v) => pct(v, 2)} />
      </Cartao>
      <Cartao className="c7" titulo="Backtest do VaR" sub="Desde 2014, uma previsão por pregão">
        {p.var_backtest.length ? <Tabela linhas={p.var_backtest} colunas={cols} /> : <Vazio texto="Histórico curto demais para o backtest." />}
      </Cartao>
      <Cartao
        className="c5"
        titulo="Exposição a fatores"
        sub={fat ? `Carhart, ${fat.meses} meses; R² ${num(fat.r2, 2)}, alfa ${pct(fat.alfa_anual, 1)} ao ano (t ${num(fat.t_alfa, 1)})` : undefined}
        nota="Fatores construídos no próprio universo da B3 (Laboratório). Estatística t entre parênteses; |t| acima de 2 é o corte usual."
      >
        {fat ? (
          <BarrasH
            itens={betas.map((b) => ({ rotulo: `${b.rotulo} (${num(b.t, 1)})`, valor: b.valor, cor: Math.abs(b.t) >= 2 ? SERIES[0] : NEUTRO }))}
            formato={(v) => num(v, 2)}
            larguraRotulo={150}
            alturaLinha={30}
          />
        ) : (
          <Vazio texto="Sem 36 meses de histórico para a regressão." />
        )}
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------- sinal
function AbaSinal({ p }: { p: PacoteAtivo }) {
  const s: Linha | undefined = p.sinal[0]
  if (!s) return <Vazio texto="Sem sinal calculado para este ativo." />
  const ifrTexto = s.rsi14 >= 70 ? 'sobrecomprado' : s.rsi14 <= 30 ? 'sobrevendido' : 'neutro'
  return (
    <div className="grade">
      <Cartao className="c6" titulo="Regra do notebook (SMA10 contra SMA60)" sub={`Leitura de ${data(s.data)}`}>
        <div className="sinal-grande">
          <span className={`selo ${s.comprado ? 'selo-ok' : 'selo-erro'}`}>{s.comprado ? 'média curta acima' : 'média curta abaixo'}</span>
          <span className="fraco">há {s.pregoes_desde_cruzamento} pregões</span>
        </div>
        <div className="pares">
          <div><span>SMA 10</span><b className="num">{num(s.sma10, 2)}</b></div>
          <div><span>SMA 60</span><b className="num">{num(s.sma60, 2)}</b></div>
          <div><span>Preço ajustado</span><b className="num">{num(s.fechamento_ajustado, 2)}</b></div>
          <div><span>Probabilidade do meta-modelo</span><b className="num">{s.prob_meta === null ? 'sem evento recente' : pct(s.prob_meta, 0)}</b></div>
        </div>
        <p className="cartao-nota">
          É o alvo do notebook de origem, que o Laboratório mostra ser quase todo explicado pelo próprio preço passado. Fica aqui como leitura técnica, não como
          sinal de compra ou venda.
        </p>
      </Cartao>
      <Cartao className="c6" titulo="Osciladores e contexto">
        <div className="pares">
          <div><span>IFR 14</span><b className="num">{num(s.rsi14, 1)} <span className="fraco">{ifrTexto}</span></b></div>
          <div><span>Estocástico %K 14</span><b className="num">{num(s.estocastico_k14, 1)}</b></div>
          <div><span>Taxa de variação 20d</span><b><Var x={s.roc20} /></b></div>
          <div><span>Volatilidade 20d anualizada</span><b className="num">{pct(s.vol20, 1)}</b></div>
          <div><span>Distância da máxima de 252d</span><b><Var x={s.dist_max252} /></b></div>
          <div><span>Evento CUSUM nos últimos 10 pregões</span><b>{s.evento_recente ? 'sim' : 'não'}</b></div>
        </div>
        <p className="cartao-nota">O filtro CUSUM dispara quando o retorno acumulado desde o último evento passa de duas volatilidades diárias. É o gatilho do meta-modelo.</p>
      </Cartao>
      <div className="c12">
        <Link className="botao" to="/laboratorio">Ver a validação no Laboratório</Link>
      </div>
    </div>
  )
}

