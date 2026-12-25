import { useMemo, useState } from 'react'
import { SimulatedNotice, Card, State, Kpi, Segmented, Var, ScrollRegion } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { Bars, Waterfall, Scatter, Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { NEUTRAL, SERIES, sequential } from '../lib/colors'
import { useTables, type Row } from '../lib/data'
import { compact, integer, monthYear, compactCurrency, num, pct } from '../lib/format'
import { groupBy, points, sum } from '../lib/series'

const PROFILES = ['Conservador', 'Moderado', 'Arrojado', 'Agressivo'] // i18n-ignore (data keys; the label goes through cat)

export default function Wealth() {
  const { t } = useI18n()
  const state = useTables([
    'wealth/auc_mensal', 'wealth/alocacao_classe', 'wealth/rentabilidade_perfil', 'wealth/segmento', 'wealth/clientes', 'bi/equipes', 'bi/assessores',
  ])
  return (
    <>
      <Header
        titulo={t.layout.titulos.wealth}
        descricao={t.wealth.descricao}
      />
      <SimulatedNotice />
      <State estado={state}>
        {([auc, aloc, rent, seg, cli, equipes, assessores]) => <Content {...{ auc, aloc, rent, seg, cli, equipes, assessores }} />}
      </State>
    </>
  )
}

function Content(p: { auc: Row[]; aloc: Row[]; rent: Row[]; seg: Row[]; cli: Row[]; equipes: Row[]; assessores: Row[] }) {
  const [team, setTeam] = useState('TOTAL')
  const { t } = useI18n()
  const w = t.wealth
  const ids = p.equipes.map((e) => e.id_equipe as string)
  const teamColor = (id: string) => SERIES[ids.indexOf(id)] ?? NEUTRAL
  const teamName = new Map(p.equipes.map((e) => [e.id_equipe, cat(e.equipe as string)]))
  const nomeAssessor = new Map(p.assessores.map((a) => [a.id_assessor, a.nome]))

  const seriesData = p.auc.filter((l) => l.id_equipe === team)
  const last12 = seriesData.slice(-12)
  const last = last12[last12.length - 1]
  const revenue12 = sum(last12.map((l) => l.receita))
  const avgAuc = sum(last12.map((l) => (l.auc_inicial + l.auc_final) / 2)) / last12.length

  const steps = [
    { rotulo: w.aucMes(monthYear(seriesData[seriesData.length - 13]?.mes ?? last12[0].mes)), valor: last12[0].auc_inicial, total: true },
    { rotulo: w.aportes, valor: sum(last12.map((l) => l.aportes)) },
    { rotulo: w.transfEntrada, valor: sum(last12.map((l) => l.transferencias_entrada)) },
    { rotulo: w.resgates, valor: -sum(last12.map((l) => l.resgates)) },
    { rotulo: w.transfSaida, valor: -sum(last12.map((l) => l.transferencias_saida)) },
    ...(team === 'TOTAL' ? [] : [{ rotulo: w.trocaEquipe, valor: sum(last12.map((l) => l.transferencia_interna)) }]),
    { rotulo: w.mercado, valor: sum(last12.map((l) => l.efeito_mercado)) },
    { rotulo: w.aucMes(monthYear(last.mes)), valor: last.auc_final, total: true },
  ]

  const months = useMemo(() => [...new Set(p.auc.map((l) => l.mes as string))].sort(), [p.auc])
  const byTeam = useMemo(() => {
    const idx = new Map(p.auc.filter((l) => l.id_equipe !== 'TOTAL').map((l) => [`${l.id_equipe}|${l.mes}`, l.auc_final as number]))
    return ids.map((id) => ({ nome: teamName.get(id) ?? id, cor: teamColor(id), valores: months.map((m) => idx.get(`${id}|${m}`) ?? null) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.auc, months, t])

  const last24 = seriesData.slice(-24)
  const returnSeries: LwSeries[] = [
    ...PROFILES.map((pf, i) => ({ nome: cat(pf), cor: SERIES[i], pontos: points(p.rent.filter((l) => l.perfil === pf), 'mes', 'retorno_acumulado') })),
    { nome: 'CDI', cor: NEUTRAL, tracejada: true, pontos: points(p.rent.filter((l) => l.perfil === PROFILES[0]), 'mes', 'cdi_acumulado') },
  ]

  const lastMonth = p.aloc.reduce((a, l) => (l.mes > a ? l.mes : a), '')
  const lastAlloc = p.aloc.filter((l) => l.mes === lastMonth)
  const classes = [...new Set(lastAlloc.map((l) => l.classe as string))].sort()
  const allocWeight = new Map(lastAlloc.map((l) => [`${l.perfil}|${l.classe}`, l.peso as number]))

  const total = p.seg.find((l) => l.dimensao === 'total')

  return (
    <>
      <div className="filtros" style={{ marginBottom: 14 }}>
        <Segmented
          opcoes={[{ valor: 'TOTAL', rotulo: w.todaOperacao }, ...ids.map((id) => ({ valor: id, rotulo: teamName.get(id) ?? id }))]}
          valor={team}
          onChange={setTeam}
          rotulo={w.equipe}
        />
      </div>
      <div className="linha-kpis">
        <Kpi rotulo={w.aucExtenso} valor={compactCurrency(last.auc_final, 2)} detalhe={<>{t.comum.em12m} <Var x={last.auc_final / last12[0].auc_inicial - 1} /></>} />
        <Kpi rotulo={w.captacao12} valor={compactCurrency(sum(last12.map((l) => l.captacao_liquida)))} detalhe={w.bruta(compactCurrency(sum(last12.map((l) => l.captacao_bruta))))} />
        <Kpi rotulo={w.efeito12} valor={compactCurrency(sum(last12.map((l) => l.efeito_mercado)))} detalhe={w.efeitoDetalhe} />
        <Kpi rotulo={w.receita12} valor={compactCurrency(revenue12)} detalhe={w.roaDetalhe(pct(revenue12 / avgAuc, 2))} />
        <Kpi rotulo={w.clientesAtivos} valor={integer(last.clientes_ativos)} detalhe={w.clientesDetalhe(integer(sum(last12.map((l) => l.novos_clientes))), integer(sum(last12.map((l) => l.clientes_perdidos))))} />
      </div>

      <div className="grade">
        <Card className="c7" titulo={w.ponte} sub={w.ponteSub} nota={w.ponteNota}>
          <Waterfall passos={steps} formato={(v) => compact(v)} altura={280} />
        </Card>
        <Card className="c5" titulo={w.captacaoMercado} sub={w.ultimos24}>
          <Bars
            categorias={last24.map((l) => l.mes)}
            series={[
              { nome: w.captacaoLiquida, cor: SERIES[0], valores: last24.map((l) => l.captacao_liquida) },
              { nome: w.efeitoMercado, cor: SERIES[1], valores: last24.map((l) => l.efeito_mercado) },
            ]}
            rotulo={monthYear}
            formato={(v) => compact(v)}
            altura={280}
            maxRotulos={8}
          />
        </Card>

        <Card className="c12" titulo={w.aucEquipe} sub={w.fimMes}>
          <Bars categorias={months} series={byTeam} empilhado rotulo={monthYear} formato={(v) => compact(v)} altura={280} maxRotulos={12} />
        </Card>

        <Card className="c7" titulo={w.rentabilidade} sub={w.rentabilidadeSub} nota={w.rentabilidadeNota}>
          <SeriesChart series={returnSeries} altura={300} formato={(v) => pct(v, 1)} />
        </Card>
        <Card className="c5" titulo={w.alocacao} sub={w.alocacaoSub(monthYear(lastMonth))}>
          <Heatmap
            linhas={classes.map((x) => cat(x))}
            colunas={PROFILES.map((x) => cat(x))}
            valor={(i, j) => allocWeight.get(`${PROFILES[j]}|${classes[i]}`) ?? null}
            cor={(v) => sequential(v / 0.5)}
            formato={(v) => pct(v, 0)}
            mostrarValores
            larguraRotulo={140}
            alturaCelula={30}
          />
        </Card>

        <Card className="c12" titulo={w.segmentos} sub={w.segmentosSub}>
          <SegmentTable linhas={p.seg} />
        </Card>

        <ClientsToReview cli={p.cli} nomeAssessor={nomeAssessor} total={total} />
      </div>
    </>
  )
}

function SegmentTable({ linhas }: { linhas: Row[] }) {
  const { t } = useI18n()
  const w = t.wealth
  const cols: Column[] = [
    { chave: 'grupo', titulo: w.grupo, valor: (l) => cat(l.grupo), render: (l) => (l.dimensao === 'total' ? <b>{t.comum.total}</b> : <span>{cat(l.grupo)} <span className="fraco pequeno">{cat(l.dimensao)}</span></span>) },
    { chave: 'clientes', titulo: w.clientes, numero: true, render: (l) => integer(l.clientes) },
    { chave: 'auc', titulo: w.auc, numero: true, render: (l) => compactCurrency(l.auc) },
    { chave: 'auc_medio', titulo: w.aucMedio, numero: true, render: (l) => compactCurrency(l.auc_medio) },
    { chave: 'auc_mediano', titulo: w.aucMediano, numero: true, render: (l) => compactCurrency(l.auc_mediano) },
    { chave: 'participacao_patrimonio', titulo: w.shareWallet, numero: true, dica: w.shareWalletDica, render: (l) => pct(l.participacao_patrimonio, 0) },
    { chave: 'receita_sobre_auc', titulo: w.roa12, numero: true, render: (l) => pct(l.receita_sobre_auc, 2) },
    { chave: 'n_efetivo_produtos_medio', titulo: w.produtosEfetivos, numero: true, dica: w.produtosEfetivosDica, render: (l) => num(l.n_efetivo_produtos_medio, 1) },
    { chave: 'distancia_modelo_media', titulo: w.distanciaModelo, numero: true, dica: w.distanciaModeloDica, render: (l) => pct(l.distancia_modelo_media, 0) },
    { chave: 'pct_desenquadrados', titulo: w.desenquadrados, numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'pct_acima_cdi_12m', titulo: w.acimaCdi, numero: true, render: (l) => pct(l.pct_acima_cdi_12m, 0) },
  ]
  const ordem = (l: Row) => (l.dimensao === 'total' ? 99 : l.dimensao === 'perfil' ? PROFILES.indexOf(l.grupo) : 10 + String(l.grupo).charCodeAt(0) / 1000)
  return <Table linhas={[...linhas].sort((a, b) => ordem(a) - ordem(b))} colunas={cols} nomeCsv="lastro_segmentos_simulado" />
}

function ClientsToReview({ cli, nomeAssessor, total }: { cli: Row[]; nomeAssessor: Map<unknown, string>; total?: Row }) {
  const [filter, setFilter] = useState<'distantes' | 'desenquadrados' | 'abaixo_cdi'>('distantes')
  const { t } = useI18n()
  const w = t.wealth
  const sample = useMemo(() => [...cli].sort((a, b) => b.auc - a.auc).slice(0, 900), [cli])
  const list = useMemo(() => {
    if (filter === 'desenquadrados') return cli.filter((c) => c.desenquadrado)
    if (filter === 'abaixo_cdi') return cli.filter((c) => c.excesso_cdi_12m !== null && c.excesso_cdi_12m < -0.03)
    return [...cli].sort((a, b) => b.distancia_modelo - a.distancia_modelo).slice(0, 300)
  }, [cli, filter])
  const byProfile = groupBy(cli, (c) => c.perfil_suitability)
  const cols: Column[] = [
    { chave: 'id_cliente', titulo: w.cliente, render: (l) => <span className="num">#{l.id_cliente}</span> },
    { chave: 'assessor', titulo: w.assessor, valor: (l) => nomeAssessor.get(l.id_assessor), render: (l) => nomeAssessor.get(l.id_assessor) ?? '-' },
    { chave: 'perfil_suitability', titulo: w.perfil, valor: (l) => cat(l.perfil_suitability), render: (l) => cat(l.perfil_suitability) },
    { chave: 'segmento', titulo: w.segmento, valor: (l) => cat(l.segmento), render: (l) => <span className="fraco">{cat(l.segmento)}</span> },
    { chave: 'auc', titulo: w.auc, numero: true, render: (l) => compactCurrency(l.auc) },
    { chave: 'peso_risco', titulo: w.pesoRisco, numero: true, dica: w.pesoRiscoDica, render: (l) => pct(l.peso_risco, 0) },
    { chave: 'limite_risco', titulo: w.limite, numero: true, render: (l) => pct(l.limite_risco, 0) },
    { chave: 'distancia_modelo', titulo: w.distancia, numero: true, render: (l) => pct(l.distancia_modelo, 0) },
    { chave: 'twr_12m', titulo: w.twr12, numero: true, render: (l) => <Var x={l.twr_12m} /> },
    { chave: 'excesso_cdi_12m', titulo: w.vsCdi, numero: true, render: (l) => <Var x={l.excesso_cdi_12m} /> },
    { chave: 'desenquadrado', titulo: w.suitability, render: (l) => (l.desenquadrado ? <span className="selo selo-erro">{w.acimaLimite}</span> : <span className="fraco">{w.ok}</span>) },
  ]
  return (
    <>
      <Card
        className="c7"
        titulo={w.aderencia}
        sub={w.aderenciaSub}
        nota={w.aderenciaNota}
      >
        <Scatter
          pontos={sample.map((c) => ({
            x: c.distancia_modelo,
            y: c.excesso_cdi_12m ?? 0,
            rotulo: `#${c.id_cliente}`,
            grupo: c.desenquadrado ? w.desenquadrado : w.enquadrado,
            detalhe: (
              <>
                <div>{cat(c.perfil_suitability)}, {cat(c.segmento)}</div>
                <div>{w.aucValor(compactCurrency(c.auc))}</div>
              </>
            ),
          }))}
          grupos={[
            { nome: w.enquadrado, cor: SERIES[0] },
            { nome: w.desenquadrado, cor: SERIES[1] },
          ]}
          formatoX={(v) => pct(v, 0)}
          formatoY={(v) => pct(v, 0)}
          rotuloX={w.distanciaCarteira}
          rotuloY={w.retornoMenosCdi}
          zeroY
          altura={320}
        />
      </Card>
      <Card className="c5" titulo={w.porPerfil}>
        <ScrollRegion className="rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>{w.perfil}</th>
              <th className="direita">{w.clientes}</th>
              <th className="direita">{w.pesoRiscoMedio}</th>
              <th className="direita">{w.limite}</th>
              <th className="direita">{w.acimaCdi}</th>
            </tr>
          </thead>
          <tbody>
            {PROFILES.map((pf) => {
              const g = byProfile.get(pf) ?? []
              const withTwr = g.filter((c) => c.excesso_cdi_12m !== null)
              return (
                <tr key={pf}>
                  <td>{cat(pf)}</td>
                  <td className="direita">{integer(g.length)}</td>
                  <td className="direita">{pct(sum(g.map((c) => c.peso_risco)) / (g.length || 1), 0)}</td>
                  <td className="direita">{pct(g[0]?.limite_risco, 0)}</td>
                  <td className="direita">{pct(withTwr.filter((c) => c.excesso_cdi_12m > 0).length / (withTwr.length || 1), 0)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </ScrollRegion>
        {total && <p className="cartao-nota">{w.baseToda(pct(total.pct_acima_cdi_12m, 0))}</p>}
      </Card>
      <Card
        className="c12"
        titulo={w.revisar}
        acoes={
          <Segmented
            opcoes={[
              { valor: 'distantes', rotulo: w.filtros.distantes },
              { valor: 'desenquadrados', rotulo: w.filtros.desenquadrados },
              { valor: 'abaixo_cdi', rotulo: w.filtros.abaixo_cdi },
            ]}
            valor={filter}
            onChange={setFilter}
          />
        }
      >
        <Table linhas={list} colunas={cols} ordemInicial={{ chave: 'auc', desc: true }} porPagina={15} nomeCsv="clientes_revisar_simulado" />
      </Card>
    </>
  )
}
