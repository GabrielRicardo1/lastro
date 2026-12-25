import { useMemo, useState } from 'react'
import { SimulatedNotice, Card, State, Kpi, Segmented, Var, ScrollRegion } from '../components/base'
import { SeriesChart } from '../components/charts/SeriesChart'
import { Bars, HBars, Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { UP, DOWN, BRAND, SERIES, sequential } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { compact, integer, monthYear, compactCurrency, num, pct, quarter } from '../lib/format'
import { groupBy, points, sum } from '../lib/series'

export default function Advisors() {
  const { t } = useI18n()
  const state = useTables(['bi/scorecard', 'bi/assessor_mensal', 'bi/funil', 'bi/pipeline', 'bi/retencao', 'bi/equipes'])
  return (
    <>
      <Header
        titulo={t.layout.titulos.assessores}
        descricao={t.assessores.descricao}
      />
      <SimulatedNotice>{t.assessores.aviso}</SimulatedNotice>
      <State estado={state}>{([score, mensal, funil, pipe, ret, equipes]) => <Content {...{ score, mensal, funil, pipe, ret, equipes }} />}</State>
    </>
  )
}

const DIMENSIONS = ['p_captacao', 'p_receita', 'p_meta', 'p_retencao', 'p_conversao', 'p_aderencia']

function Content(p: { score: Row[]; mensal: Row[]; funil: Row[]; pipe: Row[]; ret: Row[]; equipes: Row[] }) {
  const [team, setTeam] = useState('todas')
  const { t } = useI18n()
  const s = t.assessores
  const [sel, setSel] = useState<number>(p.score.find((l) => l.ranking_geral === 1)?.id_assessor)
  const inTeam = (l: Row) => team === 'todas' || l.id_equipe === team
  const score = p.score.filter(inTeam)
  const current = p.score.find((l) => l.id_assessor === sel)

  const cols: Column[] = [
    { chave: 'ranking_geral', titulo: '#', numero: true, render: (l) => l.ranking_geral },
    { chave: 'nome', titulo: s.assessor, render: (l) => <span className={l.id_assessor === sel ? 'marca' : ''}>{l.nome}{l.janela_incompleta && <span className="fraco pequeno" title={s.janelaIncompleta}> *</span>}</span> },
    { chave: 'equipe', titulo: s.equipe, valor: (l) => cat(l.equipe), render: (l) => <span className="fraco">{cat(l.equipe)}</span> },
    { chave: 'senioridade', titulo: s.nivel, valor: (l) => cat(l.senioridade), render: (l) => <span className="fraco">{cat(l.senioridade)}</span> },
    { chave: 'auc', titulo: s.auc, numero: true, render: (l) => compact(l.auc) },
    { chave: 'clientes_ativos', titulo: s.clientes, numero: true, render: (l) => l.clientes_ativos },
    { chave: 'captacao_liquida_12m', titulo: s.captacao12, numero: true, render: (l) => <span className={l.captacao_liquida_12m < 0 ? 'baixa' : ''}>{compact(l.captacao_liquida_12m)}</span> },
    { chave: 'atingimento_meta_12m', titulo: s.meta, numero: true, render: (l) => pct(l.atingimento_meta_12m, 0) },
    { chave: 'receita_12m', titulo: s.receita12, numero: true, render: (l) => compact(l.receita_12m) },
    { chave: 'roa_12m', titulo: s.roa, numero: true, render: (l) => pct(l.roa_12m, 2) },
    { chave: 'taxa_evasao_12m', titulo: s.evasao, numero: true, dica: s.evasaoDica, render: (l) => pct(l.taxa_evasao_12m, 1) },
    { chave: 'taxa_conversao_12m', titulo: s.conversao, numero: true, render: (l) => pct(l.taxa_conversao_12m, 0) },
    { chave: 'pct_desenquadrados', titulo: s.desenq, numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'score', titulo: s.score, numero: true, dica: s.scoreDica, render: (l) => <b className="num">{num(l.score * 100, 0)}</b> },
  ]

  return (
    <>
      <div className="filtros" style={{ marginBottom: 14 }}>
        <Segmented opcoes={[{ valor: 'todas', rotulo: s.todasEquipes }, ...p.equipes.map((e) => ({ valor: e.id_equipe as string, rotulo: cat(e.equipe as string) }))]} valor={team} onChange={setTeam} />
      </div>
      <div className="grade">
        <Card
          className="c12"
          titulo={s.scorecard}
          sub={s.scorecardSub}
          nota={s.scorecardNota}
        >
          <Table linhas={score} colunas={cols} ordemInicial={{ chave: 'ranking_geral' }} aoClicar={(l) => setSel(l.id_assessor)} porPagina={15} nomeCsv="scorecard_simulado" />
        </Card>
        {current && <Detail a={current} mensal={p.mensal.filter((l) => l.id_assessor === current.id_assessor)} />}
        <Funnel funil={p.funil.filter(inTeam)} />
        <Pipeline pipe={p.pipe.filter(inTeam)} />
        <Retention ret={p.ret} />
      </div>
    </>
  )
}

function Detail({ a, mensal }: { a: Row; mensal: Row[] }) {
  const last = mensal.slice(-24)
  const { t } = useI18n()
  const s = t.assessores
  return (
    <>
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={a.nome} valor={`#${a.ranking_geral}`} detalhe={s.mesesCasa(cat(a.equipe), cat(a.senioridade), a.certificacao, a.meses_de_casa)} />
        <Kpi rotulo={s.auc} valor={compactCurrency(a.auc)} detalhe={s.clientesMedia(a.clientes_ativos, compactCurrency(a.auc_por_cliente))} />
        <Kpi rotulo={s.captacaoLiquida12} valor={compactCurrency(a.captacao_liquida_12m)} detalhe={s.metaDetalhe(compactCurrency(a.meta_12m), pct(a.atingimento_meta_12m, 0))} />
        <Kpi rotulo={s.receita12} valor={compactCurrency(a.receita_12m)} detalhe={s.roaValor(pct(a.roa_12m, 2))} />
        <Kpi rotulo={s.clientesCdi} valor={<Var x={a.excesso_cdi_12m_ponderado} />} detalhe={s.clientesCdiDetalhe} />
      </div>
      <Card className="c4" titulo={s.percentil} sub={s.percentilSub}>
        <HBars itens={DIMENSIONS.map((f) => ({ rotulo: s.frentes[f], valor: a[f] }))} cor={BRAND} formato={(v) => num(v * 100, 0)} larguraRotulo={150} alturaLinha={30} />
      </Card>
      <Card className="c8" titulo={s.decomposicao} sub={s.decomposicaoSub}>
        <Bars
          categorias={last.map((l) => l.mes)}
          series={[
            { nome: s.captacaoBruta, cor: SERIES[0], valores: last.map((l) => l.captacao_bruta) },
            { nome: s.evasao, cor: SERIES[1], valores: last.map((l) => -l.evasao) },
            { nome: s.mercado, cor: SERIES[2], valores: last.map((l) => l.efeito_mercado) },
            { nome: s.trocaAssessor, cor: SERIES[3], valores: last.map((l) => l.transferencia_interna) },
          ]}
          empilhado
          rotulo={monthYear}
          formato={(v) => compact(v)}
          altura={240}
          maxRotulos={8}
        />
      </Card>
      <Card className="c12" titulo={s.aucAssessor} sub={s.fimMes}>
        <SeriesChart series={[{ nome: s.auc, cor: SERIES[0], tipo: 'area', pontos: points(mensal, 'mes', 'auc_final') }]} altura={200} formato={(v) => compact(v)} legenda={false} />
      </Card>
    </>
  )
}

function Funnel({ funil }: { funil: Row[] }) {
  const qtr = [...new Set(funil.map((l) => l.trimestre as string))].sort().slice(-12)
  const byQuarter = groupBy(funil.filter((l) => qtr.includes(l.trimestre)), (l) => l.trimestre)
  const last4 = funil.filter((l) => qtr.slice(-5, -1).includes(l.trimestre))
  const byType = groupBy(last4, (l) => l.tipo)
  const { t } = useI18n()
  const s = t.assessores
  return (
    <>
      <Card className="c7" titulo={s.funil} sub={s.funilSub}>
        <Bars
          categorias={qtr}
          series={[
            { nome: s.ganhas, cor: UP, valores: qtr.map((q) => sum(byQuarter.get(q)!.map((l) => l.ganhas))) },
            { nome: s.perdidas, cor: DOWN, valores: qtr.map((q) => sum(byQuarter.get(q)!.map((l) => l.perdidas))) },
            { nome: s.emAberto, cor: SERIES[5], valores: qtr.map((q) => sum(byQuarter.get(q)!.map((l) => l.em_aberto))) },
          ]}
          empilhado
          rotulo={quarter}
          formato={(v) => integer(v)}
          altura={250}
        />
      </Card>
      <Card className="c5" titulo={s.conversaoTipo} sub={s.conversaoTipoSub}>
        <ScrollRegion className="rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>{s.tipo}</th>
              <th className="direita">{s.criadas}</th>
              <th className="direita">{s.conversao}</th>
              <th className="direita">{s.cicloMedio}</th>
              <th className="direita">{s.valorGanho}</th>
            </tr>
          </thead>
          <tbody>
            {[...byType].map(([kind, ls]) => {
              const g = sum(ls.map((l) => l.ganhas)), pe = sum(ls.map((l) => l.perdidas))
              const cycle = sum(ls.map((l) => (l.ciclo_medio_dias ?? 0) * l.ganhas)) / (g || 1)
              return (
                <tr key={kind}>
                  <td>{cat(kind)}</td>
                  <td className="direita">{integer(sum(ls.map((l) => l.criadas)))}</td>
                  <td className="direita">{pct(g / (g + pe || 1), 0)}</td>
                  <td className="direita">{s.dias(num(cycle, 0))}</td>
                  <td className="direita">{compactCurrency(sum(ls.map((l) => l.valor_ganho)))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </ScrollRegion>
      </Card>
    </>
  )
}

function Pipeline({ pipe }: { pipe: Row[] }) {
  const { t } = useI18n()
  const s = t.assessores
  const stage = (category: string) => {
    const g = groupBy(pipe.filter((l) => l.categoria === category), (l) => l.item)
    return [...g].map(([item, ls]) => ({ item, n: sum(ls.map((l) => l.oportunidades)), valor: sum(ls.map((l) => l.valor)) }))
  }
  const ORDER = ['prospecção', 'reunião', 'proposta'] // i18n-ignore (data keys)
  // i18n-ignore
  const openItems = stage('em aberto').sort((a, b) => ORDER.indexOf(a.item) - ORDER.indexOf(b.item))
  // i18n-ignore
  const losses = stage('motivo de perda').sort((a, b) => b.n - a.n)
  return (
    <>
      <Card className="c6" titulo={s.pipeline} sub={s.pipelineSub}>
        <HBars itens={openItems.map((e) => ({ rotulo: `${cat(e.item)} (${e.n})`, valor: e.valor }))} cor={SERIES[0]} formato={(v) => compactCurrency(v)} larguraRotulo={130} alturaLinha={32} />
      </Card>
      <Card className="c6" titulo={s.perdas} sub={s.perdasSub}>
        <HBars itens={losses.map((e) => ({ rotulo: cat(e.item), valor: e.n }))} cor={SERIES[1]} formato={(v) => integer(v)} larguraRotulo={160} alturaLinha={32} />
      </Card>
    </>
  )
}

const RETURN_MONTHS = [3, 6, 12, 18, 24, 36, 48, 60, 72]

function Retention({ ret }: { ret: Row[] }) {
  const [base, setBase] = useState<'retencao_clientes' | 'retencao_auc'>('retencao_clientes')
  const { t } = useI18n()
  const s = t.assessores
  const { anos, mapa, peso } = useMemo(() => {
    const mapa = new Map<string, { s: number; w: number }>()
    for (const l of ret) {
      if (!RETURN_MONTHS.includes(l.meses_desde_entrada) || l[base] === null) continue
      const k = `${String(l.safra).slice(0, 4)}|${l.meses_desde_entrada}`
      const a = mapa.get(k) ?? { s: 0, w: 0 }
      a.s += l[base] * l.clientes_observaveis
      a.w += l.clientes_observaveis
      mapa.set(k, a)
    }
    const peso = new Map<string, number>()
    for (const l of ret) if (l.meses_desde_entrada === 0) peso.set(String(l.safra).slice(0, 4), (peso.get(String(l.safra).slice(0, 4)) ?? 0) + l.clientes_observaveis)
    return { anos: [...new Set(ret.map((l) => String(l.safra).slice(0, 4)))].sort(), mapa, peso }
  }, [ret, base])
  return (
    <Card
      className="c12"
      titulo={s.retencao}
      sub={s.retencaoSub}
      acoes={
        <Segmented
          opcoes={[
            { valor: 'retencao_clientes', rotulo: s.clientes },
            { valor: 'retencao_auc', rotulo: s.auc },
          ]}
          valor={base}
          onChange={setBase}
        />
      }
      nota={s.retencaoNota}
    >
      <Heatmap
        linhas={anos.map((a) => `${a} (${integer(peso.get(a))})`)}
        colunas={RETURN_MONTHS.map(String)}
        valor={(i, j) => {
          const c = mapa.get(`${anos[i]}|${RETURN_MONTHS[j]}`)
          return c && c.w ? c.s / c.w : null
        }}
        cor={(v) => sequential((v - 0.6) / 0.6)}
        formato={(v) => pct(v, 0)}
        mostrarValores
        rotuloColuna={(c) => s.meses(c)}
        larguraRotulo={110}
        alturaCelula={28}
      />
    </Card>
  )
}
