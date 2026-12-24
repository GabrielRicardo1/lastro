import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Abas, Cartao, Carregando, Kpi, Segmentado, Var, Vazio } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { GraficoVelas } from '../componentes/graficos/Velas'
import { Barras, BarrasH } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat, tiposProvento } from '../i18n/estado'
import { BAIXA, MARCA, NEUTRO, SERIES } from '../lib/cores'
import { useTabela, type Linha } from '../lib/dados'
import { serieDrawdown, quantil } from '../lib/estatistica'
import { compacto, data, inteiro, moeda, moedaCompacta, num, pct, trimestre } from '../lib/formato'
import { agrupar, base100, carregarAtivo, inicioPeriodo, PERIODOS, pontos, soma, type PacoteAtivo, type Periodo } from '../lib/series'

type Aba = 'grafico' | 'desempenho' | 'fundamentos' | 'multiplos' | 'proventos' | 'risco' | 'sinal'

export default function Ativo() {
  const { ticker = '' } = useParams()
  const [pacote, setPacote] = useState<PacoteAtivo | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('grafico')
  const { t } = useI18n()
  const a = t.ativo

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
        <strong>{a.naoAcompanhado(ticker.toUpperCase())}</strong>
        <span>{a.cobertura}</span>
        <Link className="botao" to="/mercado">
          {a.abrirDesk}
        </Link>
      </div>
    )
  if (!pacote) return <Carregando />
  const pn = pacote.painel
  const acao = pn.classe === 'acao'
  const abas: { valor: Aba; rotulo: string }[] = [
    { valor: 'grafico', rotulo: a.abas.grafico },
    { valor: 'desempenho', rotulo: a.abas.desempenho },
    ...(acao
      ? [
          { valor: 'fundamentos' as const, rotulo: a.abas.fundamentos },
          { valor: 'multiplos' as const, rotulo: a.abas.multiplos },
        ]
      : []),
    { valor: 'proventos', rotulo: a.abas.proventos },
    { valor: 'risco', rotulo: a.abas.risco },
    { valor: 'sinal', rotulo: a.abas.sinal },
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
            {[a.classes[pn.classe as string], cat(pn.setor), cat(pn.subsetor), pn.segmento_listagem].filter(Boolean).join(' · ')}
          </>
        }
        acoes={
          <>
            <div className="preco-topo">
              <span className="num">{moeda(pn.fechamento, 2)}</span>
              <Var x={pn.retorno_dia} casas={2} />
              <span className="fraco">{data(pn.ultimo_pregao)}</span>
            </div>
            <Link className="botao" to={`/comparar?t=${pn.ticker}`}>{a.comparar}</Link>
          </>
        }
      />
      <div className="linha-kpis">
        <Kpi rotulo={a.retorno12} valor={<Var x={pn.retorno_12m} />} detalhe={<>{a.noAno} <Var x={pn.retorno_ano} /></>} />
        <Kpi rotulo={a.vol12} valor={pct(pn.vol_12m, 1)} detalhe={a.vol3(pct(pn.vol_3m, 1))} />
        <Kpi rotulo={a.betaIbov} valor={num(pn.beta_12m, 2)} detalhe={a.correlacao(num(pn.correlacao_ibov_12m, 2))} />
        <Kpi rotulo={a.drawdown12} valor={pct(pn.max_drawdown_12m, 1)} classe="baixa" detalhe={a.faixa52(num(pn.minima_52s, 2), num(pn.maxima_52s, 2))} />
        {acao ? (
          <>
            <Kpi rotulo={t.comum.valorMercado} valor={moedaCompacta(pn.valor_mercado)} detalhe={a.plPvp(num(pn.p_l, 1), num(pn.p_vp, 2))} />
            <Kpi rotulo={a.dy12} valor={pct(pn.dy_12m, 1)} detalhe={a.roe(pct(pn.roe, 1))} />
          </>
        ) : (
          <>
            <Kpi rotulo={a.volume21} valor={'R$ ' + compacto(pn.volume_medio_21d)} detalhe={a.presenca(pct(pn.presenca_pregoes_3m, 0))} />
            <Kpi rotulo={a.yield12} valor={pct(pn.dy_12m, 1)} detalhe={a.yieldDetalhe} />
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
  const { t } = useI18n()
  const a = t.ativo
  return (
    <Cartao
      acoes={
        <>
          <Segmentado
            opcoes={[
              { valor: '', rotulo: a.semMedias },
              { valor: '21,63', rotulo: a.mm2163 },
              { valor: '50,200', rotulo: a.mm50200 },
            ]}
            valor={medias}
            onChange={setMedias}
            rotulo={a.mediasMoveis}
          />
          <Segmentado
            opcoes={[
              { valor: 'ajustado', rotulo: a.ajustado },
              { valor: 'nominal', rotulo: a.nominal },
            ]}
            valor={ajustado ? 'ajustado' : 'nominal'}
            onChange={(v) => setAjustado(v === 'ajustado')}
            rotulo={a.preco}
          />
        </>
      }
      nota={a.graficoNota}
    >
      <GraficoVelas cotacoes={p.cotacoes} ajustado={ajustado} medias={lista} proventos={p.proventos} eventos={p.eventos} altura={460} />
    </Cartao>
  )
}

// --------------------------------------------------------------- desempenho
function AbaDesempenho({ p }: { p: PacoteAtivo }) {
  const bench = useTabela('mercado/benchmarks')
  const [periodo, setPeriodo] = useState<Periodo>('3a')
  const { t } = useI18n()
  const a = t.ativo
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
    return [{ nome: a.drawdown, cor: BAIXA, tipo: 'area' as const, pontos: f.map((x, i) => ({ time: x.time, value: d[i] })) }]
  }, [preco, desde, a])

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
      <Cartao className="c8" titulo={a.retornoTotal} sub={a.retornoTotalSub} acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}>
        <GraficoSerie series={series} altura={320} formato={(v) => num(v, 1)} />
      </Cartao>
      <Cartao className="c4" titulo={t.comum.distanciaTopo} sub={a.distanciaSub}>
        <GraficoSerie series={dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
      </Cartao>
      <Cartao className="c12" titulo={a.anoCivil} sub={a.anoCivilSub(p.ticker)}>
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
  const { t } = useI18n()
  const a = t.ativo
  const f = p.fundamentos
  if (!f.length) return <Vazio texto={a.semDemonstrativos} />
  const ult = f.slice(-16)
  const financeiro = p.painel.modelo_contabil === 'financeiro'
  const margens: SerieLW[] = [
    { nome: a.margemBruta, cor: SERIES[0], pontos: pontos(f, 'trimestre', 'margem_bruta') },
    { nome: a.margemEbitda, cor: SERIES[1], pontos: pontos(f, 'trimestre', 'margem_ebitda') },
    { nome: a.margemLiquida, cor: SERIES[2], pontos: pontos(f, 'trimestre', 'margem_liquida') },
    { nome: 'ROE', cor: SERIES[3], pontos: pontos(f, 'trimestre', 'roe') },
  ].filter((s) => s.pontos.length > 0)
  const cols: Coluna[] = [
    { chave: 'trimestre', titulo: a.trimestre, render: (l) => trimestre(l.trimestre) },
    { chave: 'data_divulgacao', titulo: a.divulgacao, render: (l) => <span className={l.divulgacao_estimada ? 'fraco' : ''} title={l.divulgacao_estimada ? a.dataEstimada : undefined}>{data(l.data_divulgacao)}</span> },
    { chave: 'receita_ttm', titulo: a.receita12, numero: true, render: (l) => compacto(l.receita_ttm) },
    { chave: 'ebitda_ttm', titulo: a.ebitda12, numero: true, render: (l) => compacto(l.ebitda_ttm) },
    { chave: 'lucro_controladores_ttm', titulo: a.lucro12, numero: true, render: (l) => compacto(l.lucro_controladores_ttm) },
    { chave: 'patrimonio_liquido', titulo: a.patrimonio, numero: true, render: (l) => compacto(l.patrimonio_liquido) },
    { chave: 'divida_liquida', titulo: a.dividaLiquida, numero: true, render: (l) => compacto(l.divida_liquida) },
    { chave: 'margem_ebitda', titulo: a.mgEbitda, numero: true, render: (l) => pct(l.margem_ebitda) },
    { chave: 'margem_liquida', titulo: a.mgLiquida, numero: true, render: (l) => pct(l.margem_liquida) },
    { chave: 'roe', titulo: 'ROE', numero: true, render: (l) => pct(l.roe) },
    { chave: 'divida_liquida_ebitda', titulo: a.divEbitda, numero: true, render: (l) => num(l.divida_liquida_ebitda, 2) },
  ]
  return (
    <div className="grade">
      <Cartao className="c7" titulo={a.receitaLucro} sub={a.receitaLucroSub}>
        <Barras
          categorias={ult.map((l) => trimestre(l.trimestre))}
          series={[
            { nome: a.receita, cor: SERIES[0], valores: ult.map((l) => l.receita_ttm) },
            { nome: a.lucro, cor: SERIES[2], valores: ult.map((l) => l.lucro_controladores_ttm) },
          ]}
          formato={(v) => compacto(v)}
          altura={260}
          maxRotulos={8}
        />
      </Cartao>
      <Cartao className="c5" titulo={a.margens} sub={a.margensSub}>
        <GraficoSerie series={margens} altura={260} formato={(v) => pct(v, 1)} />
      </Cartao>
      <Cartao
        className="c12"
        nota={
          financeiro ? a.notaFinanceiro : a.notaGeral
        }
      >
        <Tabela linhas={[...f].reverse()} colunas={cols} porPagina={12} nomeCsv={`lastro_${p.ticker}_fundamentos`} />
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- múltiplos
// o rótulo de cada múltiplo vem de t.comum.multiplos
const MULTIPLOS = [
  { valor: 'p_l', f: (v: number) => num(v, 1) },
  { valor: 'p_vp', f: (v: number) => num(v, 2) },
  { valor: 'ev_ebitda', f: (v: number) => num(v, 1) },
  { valor: 'dy_12m', f: (v: number) => pct(v, 1) },
] as const

function AbaMultiplos({ p }: { p: PacoteAtivo }) {
  const [m, setM] = useState<(typeof MULTIPLOS)[number]['valor']>('p_l')
  const [anos, setAnos] = useState<Periodo>('5a')
  const { t } = useI18n()
  const a = t.ativo
  const def = MULTIPLOS.find((x) => x.valor === m)!
  const rotulo = t.comum.multiplos[m]
  const base = p.multiplos[p.multiplos.length - 1]?.data as string
  const pts = pontos(p.multiplos, 'data', m).filter((x) => x.time >= inicioPeriodo(base, anos) && (m === 'dy_12m' || x.value > 0))
  const vals = pts.map((x) => x.value)
  const med = quantil(vals, 0.5), q1 = quantil(vals, 0.25), q3 = quantil(vals, 0.75)
  const atual = vals[vals.length - 1]
  const pctil = vals.length ? vals.filter((v) => v <= atual).length / vals.length : NaN
  const linha = (v: number) => pts.map((x) => ({ time: x.time, value: v }))
  const series: SerieLW[] = pts.length
    ? [
        { nome: rotulo, cor: SERIES[0], pontos: pts, formato: def.f },
        { nome: a.mediana, cor: MARCA, pontos: linha(med), largura: 1, formato: def.f },
        { nome: a.quartil1, cor: NEUTRO, pontos: linha(q1), largura: 1, tracejada: true, formato: def.f },
        { nome: a.quartil3, cor: NEUTRO, pontos: linha(q3), largura: 1, tracejada: true, formato: def.f },
      ]
    : []
  return (
    <div className="grade">
      <div className="c3 pilha">
        <Kpi rotulo={a.atual(rotulo)} valor={def.f(atual)} />
        <Kpi rotulo={a.medianaPeriodo} valor={def.f(med)} detalhe={a.quartis(def.f(q1), def.f(q3))} />
        <Kpi rotulo={a.percentil} valor={pct(pctil, 0)} detalhe={a.percentilDetalhe} />
      </div>
      <Cartao
        className="c9"
        titulo={a.historicoMultiplo}
        sub={a.historicoMultiploSub}
        acoes={
          <>
            <Segmentado opcoes={MULTIPLOS.map((x) => ({ valor: x.valor, rotulo: t.comum.multiplos[x.valor] }))} valor={m} onChange={setM} />
            <Segmentado opcoes={PERIODOS.filter((x) => x.valor !== '6m')} valor={anos} onChange={setAnos} />
          </>
        }
        nota={a.multiplosNota}
      >
        {pts.length ? <GraficoSerie series={series} altura={330} formato={def.f} /> : <Vazio texto={a.semMultiplo} />}
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- proventos
function AbaProventos({ p }: { p: PacoteAtivo }) {
  const { t } = useI18n()
  const a = t.ativo
  if (!p.proventos.length) return <Vazio texto={a.semProventos} />
  const porAno = agrupar(p.proventos, (l) => String(l.data_ex).slice(0, 4))
  const anos = [...porAno.keys()].sort()
  const cols: Coluna[] = [
    { chave: 'data_com', titulo: t.mercado.dataCom, render: (l) => data(l.data_com) },
    { chave: 'data_ex', titulo: t.mercado.dataEx, render: (l) => data(l.data_ex) },
    { chave: 'tipos_provento', titulo: t.mercado.tipo, render: (l) => <span className="medio">{tiposProvento(l.tipos_provento)}</span> },
    { chave: 'provento_por_acao', titulo: a.valorBruto, numero: true, render: (l) => moeda(l.provento_por_acao, 4) },
    { chave: 'jcp_por_acao', titulo: a.dosQuaisJcp, numero: true, render: (l) => (l.jcp_por_acao ? moeda(l.jcp_por_acao, 4) : '-') },
    { chave: 'yield_evento', titulo: a.yield, numero: true, render: (l) => pct(l.yield_evento, 2) },
  ]
  return (
    <div className="grade">
      <Cartao className="c6" titulo={a.proventosAno} sub={a.proventosAnoSub}>
        <Barras categorias={anos} series={[{ nome: a.rsPorAcao, cor: MARCA, valores: anos.map((a) => soma(porAno.get(a)!.map((l) => l.provento_por_acao))) }]} formato={(v) => num(v, 2)} altura={240} />
      </Cartao>
      <Cartao className="c6" titulo={a.yieldAno} sub={a.yieldAnoSub}>
        <Barras categorias={anos} series={[{ nome: a.yield, cor: SERIES[0], valores: anos.map((a) => soma(porAno.get(a)!.map((l) => l.yield_evento))) }]} formato={(v) => pct(v, 1)} altura={240} />
      </Cartao>
      <Cartao className="c12">
        <Tabela linhas={p.proventos} colunas={cols} ordemInicial={{ chave: 'data_ex', desc: true }} porPagina={15} nomeCsv={`lastro_${p.ticker}_proventos`} />
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------- risco
function AbaRisco({ p }: { p: PacoteAtivo }) {
  const { t } = useI18n()
  const a = t.ativo
  const r = p.risco
  const ult = r[r.length - 1] ?? {}
  const series: SerieLW[] = [
    { nome: a.retornoDiario, cor: NEUTRO, tipo: 'histograma', pontos: pontos(r, 'data', 'retorno') },
    { nome: a.var99Hist, cor: SERIES[0], pontos: pontos(r, 'data', 'var99_historico').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: a.var99Ewma, cor: SERIES[1], pontos: pontos(r, 'data', 'var99_ewma').map((x) => ({ ...x, value: -x.value })), largura: 1 },
    { nome: a.var99Fhs, cor: SERIES[2], pontos: pontos(r, 'data', 'var99_fhs').map((x) => ({ ...x, value: -x.value })), largura: 1 },
  ]
  const cols: Coluna[] = [
    { chave: 'metodo', titulo: a.metodo, render: (l) => a.metodos[l.metodo] ?? l.metodo },
    { chave: 'nivel', titulo: a.nivel, numero: true, render: (l) => pct(l.nivel, 0) },
    { chave: 'observacoes', titulo: a.dias, numero: true, render: (l) => inteiro(l.observacoes) },
    { chave: 'excecoes', titulo: a.excecoes, numero: true, render: (l) => l.excecoes },
    { chave: 'esperadas', titulo: a.esperadas, numero: true, render: (l) => num(l.esperadas, 0) },
    { chave: 'p_kupiec', titulo: 'p Kupiec', numero: true, dica: a.kupiecDica, render: (l) => <span className={l.p_kupiec < 0.05 ? 'baixa' : ''}>{num(l.p_kupiec, 3)}</span> },
    { chave: 'p_christoffersen', titulo: 'p Christoffersen', numero: true, dica: a.christoffersenDica, render: (l) => <span className={l.p_christoffersen < 0.05 ? 'baixa' : ''}>{num(l.p_christoffersen, 3)}</span> },
    { chave: 'excecoes_250d', titulo: a.exc250, numero: true, render: (l) => l.excecoes_250d ?? '-' },
    { chave: 'zona_basileia_250d', titulo: a.zonaBasileia, render: (l) => (l.zona_basileia_250d ? <span className={`selo selo-${{ verde: 'ok', amarela: 'alerta', vermelha: 'erro' }[l.zona_basileia_250d as string]}`}>{cat(l.zona_basileia_250d)}</span> : <span className="fraco">{a.so99}</span>) },
  ]
  const fat = p.fatores[0]
  const betas = fat
    ? [
        { rotulo: a.fatores.mkt, valor: fat.beta_mkt, t: fat.t_mkt },
        { rotulo: a.fatores.smb, valor: fat.beta_smb, t: fat.t_smb },
        { rotulo: a.fatores.hml, valor: fat.beta_hml, t: fat.t_hml },
        { rotulo: a.fatores.wml, valor: fat.beta_wml, t: fat.t_wml },
      ]
    : []
  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={a.varHist} valor={pct(ult.var99_historico, 2)} detalhe={a.varHistDetalhe} />
        <Kpi rotulo={a.varEwma} valor={pct(ult.var99_ewma, 2)} detalhe={a.varEwmaDetalhe} />
        <Kpi rotulo={a.varFhs} valor={pct(ult.var99_fhs, 2)} detalhe={a.varFhsDetalhe} />
        <Kpi rotulo={a.es975} valor={pct(ult.es975_historico, 2)} detalhe={a.es975Detalhe} />
      </div>
      <Cartao className="c12" titulo={a.retornosVar} sub={a.retornosVarSub} nota={a.retornosVarNota}>
        <GraficoSerie series={series} altura={300} formato={(v) => pct(v, 2)} />
      </Cartao>
      <Cartao className="c7" titulo={a.backtest} sub={a.backtestSub}>
        {p.var_backtest.length ? <Tabela linhas={p.var_backtest} colunas={cols} /> : <Vazio texto={a.historicoCurto} />}
      </Cartao>
      <Cartao
        className="c5"
        titulo={a.exposicao}
        sub={fat ? a.exposicaoSub(String(fat.meses), num(fat.r2, 2), pct(fat.alfa_anual, 1), num(fat.t_alfa, 1)) : undefined}
        nota={a.exposicaoNota}
      >
        {fat ? (
          <BarrasH
            itens={betas.map((b) => ({ rotulo: `${b.rotulo} (${num(b.t, 1)})`, valor: b.valor, cor: Math.abs(b.t) >= 2 ? SERIES[0] : NEUTRO }))}
            formato={(v) => num(v, 2)}
            larguraRotulo={150}
            alturaLinha={30}
          />
        ) : (
          <Vazio texto={a.sem36} />
        )}
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------- sinal
function AbaSinal({ p }: { p: PacoteAtivo }) {
  const { t } = useI18n()
  const a = t.ativo
  const s: Linha | undefined = p.sinal[0]
  if (!s) return <Vazio texto={a.semSinal} />
  const ifrTexto = s.rsi14 >= 70 ? a.ifr.sobrecomprado : s.rsi14 <= 30 ? a.ifr.sobrevendido : a.ifr.neutro
  return (
    <div className="grade">
      <Cartao className="c6" titulo={a.regraNotebook} sub={t.comum.leituraDe(data(s.data))}>
        <div className="sinal-grande">
          <span className={`selo ${s.comprado ? 'selo-ok' : 'selo-erro'}`}>{s.comprado ? a.curtaAcima : a.curtaAbaixo}</span>
          <span className="fraco">{a.ha(s.pregoes_desde_cruzamento)}</span>
        </div>
        <div className="pares">
          <div><span>SMA 10</span><b className="num">{num(s.sma10, 2)}</b></div>
          <div><span>SMA 60</span><b className="num">{num(s.sma60, 2)}</b></div>
          <div><span>{a.precoAjustado}</span><b className="num">{num(s.fechamento_ajustado, 2)}</b></div>
          <div><span>{a.probMeta}</span><b className="num">{s.prob_meta === null ? a.semEvento : pct(s.prob_meta, 0)}</b></div>
        </div>
        <p className="cartao-nota">{a.sinalNota}</p>
      </Cartao>
      <Cartao className="c6" titulo={a.osciladores}>
        <div className="pares">
          <div><span>{a.ifr14}</span><b className="num">{num(s.rsi14, 1)} <span className="fraco">{ifrTexto}</span></b></div>
          <div><span>{a.estocastico}</span><b className="num">{num(s.estocastico_k14, 1)}</b></div>
          <div><span>{a.roc20}</span><b><Var x={s.roc20} /></b></div>
          <div><span>{a.vol20}</span><b className="num">{pct(s.vol20, 1)}</b></div>
          <div><span>{a.distMax}</span><b><Var x={s.dist_max252} /></b></div>
          <div><span>{a.cusum10}</span><b>{s.evento_recente ? t.comum.sim : t.comum.nao}</b></div>
        </div>
        <p className="cartao-nota">{a.cusumNota}</p>
      </Cartao>
      <div className="c12">
        <Link className="botao" to="/laboratorio">{a.verValidacao}</Link>
      </div>
    </div>
  )
}

