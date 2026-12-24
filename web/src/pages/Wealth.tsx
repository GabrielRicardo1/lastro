import { useMemo, useState } from 'react'
import { AvisoSimulado, Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { Barras, Cascata, Dispersao, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { NEUTRO, SERIES, sequencial } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, inteiro, mesAno, moedaCompacta, num, pct } from '../lib/formato'
import { agrupar, pontos, soma } from '../lib/series'

const PERFIS = ['Conservador', 'Moderado', 'Arrojado', 'Agressivo'] // i18n-ignore (chaves dos dados; o rótulo passa por cat)

export default function Wealth() {
  const { t } = useI18n()
  const estado = useTabelas([
    'wealth/auc_mensal', 'wealth/alocacao_classe', 'wealth/rentabilidade_perfil', 'wealth/segmento', 'wealth/clientes', 'bi/equipes', 'bi/assessores',
  ])
  return (
    <>
      <Cabecalho
        titulo={t.layout.titulos.wealth}
        descricao={t.wealth.descricao}
      />
      <AvisoSimulado />
      <Estado estado={estado}>
        {([auc, aloc, rent, seg, cli, equipes, assessores]) => <Conteudo {...{ auc, aloc, rent, seg, cli, equipes, assessores }} />}
      </Estado>
    </>
  )
}

function Conteudo(p: { auc: Linha[]; aloc: Linha[]; rent: Linha[]; seg: Linha[]; cli: Linha[]; equipes: Linha[]; assessores: Linha[] }) {
  const [equipe, setEquipe] = useState('TOTAL')
  const { t } = useI18n()
  const w = t.wealth
  const ids = p.equipes.map((e) => e.id_equipe as string)
  const corEquipe = (id: string) => SERIES[ids.indexOf(id)] ?? NEUTRO
  const nomeEquipe = new Map(p.equipes.map((e) => [e.id_equipe, cat(e.equipe as string)]))
  const nomeAssessor = new Map(p.assessores.map((a) => [a.id_assessor, a.nome]))

  const serie = p.auc.filter((l) => l.id_equipe === equipe)
  const doze = serie.slice(-12)
  const ult = doze[doze.length - 1]
  const receita12 = soma(doze.map((l) => l.receita))
  const aucMedio = soma(doze.map((l) => (l.auc_inicial + l.auc_final) / 2)) / doze.length

  const passos = [
    { rotulo: w.aucMes(mesAno(serie[serie.length - 13]?.mes ?? doze[0].mes)), valor: doze[0].auc_inicial, total: true },
    { rotulo: w.aportes, valor: soma(doze.map((l) => l.aportes)) },
    { rotulo: w.transfEntrada, valor: soma(doze.map((l) => l.transferencias_entrada)) },
    { rotulo: w.resgates, valor: -soma(doze.map((l) => l.resgates)) },
    { rotulo: w.transfSaida, valor: -soma(doze.map((l) => l.transferencias_saida)) },
    ...(equipe === 'TOTAL' ? [] : [{ rotulo: w.trocaEquipe, valor: soma(doze.map((l) => l.transferencia_interna)) }]),
    { rotulo: w.mercado, valor: soma(doze.map((l) => l.efeito_mercado)) },
    { rotulo: w.aucMes(mesAno(ult.mes)), valor: ult.auc_final, total: true },
  ]

  const meses = useMemo(() => [...new Set(p.auc.map((l) => l.mes as string))].sort(), [p.auc])
  const porEquipe = useMemo(() => {
    const idx = new Map(p.auc.filter((l) => l.id_equipe !== 'TOTAL').map((l) => [`${l.id_equipe}|${l.mes}`, l.auc_final as number]))
    return ids.map((id) => ({ nome: nomeEquipe.get(id) ?? id, cor: corEquipe(id), valores: meses.map((m) => idx.get(`${id}|${m}`) ?? null) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.auc, meses, t])

  const ult24 = serie.slice(-24)
  const rentSeries: SerieLW[] = [
    ...PERFIS.map((pf, i) => ({ nome: cat(pf), cor: SERIES[i], pontos: pontos(p.rent.filter((l) => l.perfil === pf), 'mes', 'retorno_acumulado') })),
    { nome: 'CDI', cor: NEUTRO, tracejada: true, pontos: pontos(p.rent.filter((l) => l.perfil === PERFIS[0]), 'mes', 'cdi_acumulado') },
  ]

  const ultMes = p.aloc.reduce((a, l) => (l.mes > a ? l.mes : a), '')
  const alocUlt = p.aloc.filter((l) => l.mes === ultMes)
  const classes = [...new Set(alocUlt.map((l) => l.classe as string))].sort()
  const pesoAloc = new Map(alocUlt.map((l) => [`${l.perfil}|${l.classe}`, l.peso as number]))

  const total = p.seg.find((l) => l.dimensao === 'total')

  return (
    <>
      <div className="filtros" style={{ marginBottom: 14 }}>
        <Segmentado
          opcoes={[{ valor: 'TOTAL', rotulo: w.todaOperacao }, ...ids.map((id) => ({ valor: id, rotulo: nomeEquipe.get(id) ?? id }))]}
          valor={equipe}
          onChange={setEquipe}
          rotulo={w.equipe}
        />
      </div>
      <div className="linha-kpis">
        <Kpi rotulo={w.auc} valor={moedaCompacta(ult.auc_final, 2)} detalhe={<>{t.comum.em12m} <Var x={ult.auc_final / doze[0].auc_inicial - 1} /></>} />
        <Kpi rotulo={w.captacao12} valor={moedaCompacta(soma(doze.map((l) => l.captacao_liquida)))} detalhe={w.bruta(moedaCompacta(soma(doze.map((l) => l.captacao_bruta))))} />
        <Kpi rotulo={w.efeito12} valor={moedaCompacta(soma(doze.map((l) => l.efeito_mercado)))} detalhe={w.efeitoDetalhe} />
        <Kpi rotulo={w.receita12} valor={moedaCompacta(receita12)} detalhe={w.roaDetalhe(pct(receita12 / aucMedio, 2))} />
        <Kpi rotulo={w.clientesAtivos} valor={inteiro(ult.clientes_ativos)} detalhe={w.clientesDetalhe(inteiro(soma(doze.map((l) => l.novos_clientes))), inteiro(soma(doze.map((l) => l.clientes_perdidos))))} />
      </div>

      <div className="grade">
        <Cartao className="c7" titulo={w.ponte} sub={w.ponteSub} nota={w.ponteNota}>
          <Cascata passos={passos} formato={(v) => compacto(v)} altura={280} />
        </Cartao>
        <Cartao className="c5" titulo={w.captacaoMercado} sub={w.ultimos24}>
          <Barras
            categorias={ult24.map((l) => l.mes)}
            series={[
              { nome: w.captacaoLiquida, cor: SERIES[0], valores: ult24.map((l) => l.captacao_liquida) },
              { nome: w.efeitoMercado, cor: SERIES[1], valores: ult24.map((l) => l.efeito_mercado) },
            ]}
            rotulo={mesAno}
            formato={(v) => compacto(v)}
            altura={280}
            maxRotulos={8}
          />
        </Cartao>

        <Cartao className="c12" titulo={w.aucEquipe} sub={w.fimMes}>
          <Barras categorias={meses} series={porEquipe} empilhado rotulo={mesAno} formato={(v) => compacto(v)} altura={280} maxRotulos={12} />
        </Cartao>

        <Cartao className="c7" titulo={w.rentabilidade} sub={w.rentabilidadeSub} nota={w.rentabilidadeNota}>
          <GraficoSerie series={rentSeries} altura={300} formato={(v) => pct(v, 1)} />
        </Cartao>
        <Cartao className="c5" titulo={w.alocacao} sub={w.alocacaoSub(mesAno(ultMes))}>
          <MapaCalor
            linhas={classes.map((x) => cat(x))}
            colunas={PERFIS.map((x) => cat(x))}
            valor={(i, j) => pesoAloc.get(`${PERFIS[j]}|${classes[i]}`) ?? null}
            cor={(v) => sequencial(v / 0.5)}
            formato={(v) => pct(v, 0)}
            mostrarValores
            larguraRotulo={140}
            alturaCelula={30}
          />
        </Cartao>

        <Cartao className="c12" titulo={w.segmentos} sub={w.segmentosSub}>
          <TabelaSegmento linhas={p.seg} />
        </Cartao>

        <ClientesRevisar cli={p.cli} nomeAssessor={nomeAssessor} total={total} />
      </div>
    </>
  )
}

function TabelaSegmento({ linhas }: { linhas: Linha[] }) {
  const { t } = useI18n()
  const w = t.wealth
  const cols: Coluna[] = [
    { chave: 'grupo', titulo: w.grupo, valor: (l) => cat(l.grupo), render: (l) => (l.dimensao === 'total' ? <b>{t.comum.total}</b> : <span>{cat(l.grupo)} <span className="fraco pequeno">{cat(l.dimensao)}</span></span>) },
    { chave: 'clientes', titulo: w.clientes, numero: true, render: (l) => inteiro(l.clientes) },
    { chave: 'auc', titulo: w.auc, numero: true, render: (l) => moedaCompacta(l.auc) },
    { chave: 'auc_medio', titulo: w.aucMedio, numero: true, render: (l) => moedaCompacta(l.auc_medio) },
    { chave: 'auc_mediano', titulo: w.aucMediano, numero: true, render: (l) => moedaCompacta(l.auc_mediano) },
    { chave: 'participacao_patrimonio', titulo: w.shareWallet, numero: true, dica: w.shareWalletDica, render: (l) => pct(l.participacao_patrimonio, 0) },
    { chave: 'receita_sobre_auc', titulo: w.roa12, numero: true, render: (l) => pct(l.receita_sobre_auc, 2) },
    { chave: 'n_efetivo_produtos_medio', titulo: w.produtosEfetivos, numero: true, dica: w.produtosEfetivosDica, render: (l) => num(l.n_efetivo_produtos_medio, 1) },
    { chave: 'distancia_modelo_media', titulo: w.distanciaModelo, numero: true, dica: w.distanciaModeloDica, render: (l) => pct(l.distancia_modelo_media, 0) },
    { chave: 'pct_desenquadrados', titulo: w.desenquadrados, numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'pct_acima_cdi_12m', titulo: w.acimaCdi, numero: true, render: (l) => pct(l.pct_acima_cdi_12m, 0) },
  ]
  const ordem = (l: Linha) => (l.dimensao === 'total' ? 99 : l.dimensao === 'perfil' ? PERFIS.indexOf(l.grupo) : 10 + String(l.grupo).charCodeAt(0) / 1000)
  return <Tabela linhas={[...linhas].sort((a, b) => ordem(a) - ordem(b))} colunas={cols} nomeCsv="lastro_segmentos_simulado" />
}

function ClientesRevisar({ cli, nomeAssessor, total }: { cli: Linha[]; nomeAssessor: Map<unknown, string>; total?: Linha }) {
  const [filtro, setFiltro] = useState<'distantes' | 'desenquadrados' | 'abaixo_cdi'>('distantes')
  const { t } = useI18n()
  const w = t.wealth
  const amostra = useMemo(() => [...cli].sort((a, b) => b.auc - a.auc).slice(0, 900), [cli])
  const lista = useMemo(() => {
    if (filtro === 'desenquadrados') return cli.filter((c) => c.desenquadrado)
    if (filtro === 'abaixo_cdi') return cli.filter((c) => c.excesso_cdi_12m !== null && c.excesso_cdi_12m < -0.03)
    return [...cli].sort((a, b) => b.distancia_modelo - a.distancia_modelo).slice(0, 300)
  }, [cli, filtro])
  const porPerfil = agrupar(cli, (c) => c.perfil_suitability)
  const cols: Coluna[] = [
    { chave: 'id_cliente', titulo: w.cliente, render: (l) => <span className="num">#{l.id_cliente}</span> },
    { chave: 'assessor', titulo: w.assessor, valor: (l) => nomeAssessor.get(l.id_assessor), render: (l) => nomeAssessor.get(l.id_assessor) ?? '-' },
    { chave: 'perfil_suitability', titulo: w.perfil, valor: (l) => cat(l.perfil_suitability), render: (l) => cat(l.perfil_suitability) },
    { chave: 'segmento', titulo: w.segmento, valor: (l) => cat(l.segmento), render: (l) => <span className="fraco">{cat(l.segmento)}</span> },
    { chave: 'auc', titulo: w.auc, numero: true, render: (l) => moedaCompacta(l.auc) },
    { chave: 'peso_risco', titulo: w.pesoRisco, numero: true, dica: w.pesoRiscoDica, render: (l) => pct(l.peso_risco, 0) },
    { chave: 'limite_risco', titulo: w.limite, numero: true, render: (l) => pct(l.limite_risco, 0) },
    { chave: 'distancia_modelo', titulo: w.distancia, numero: true, render: (l) => pct(l.distancia_modelo, 0) },
    { chave: 'twr_12m', titulo: w.twr12, numero: true, render: (l) => <Var x={l.twr_12m} /> },
    { chave: 'excesso_cdi_12m', titulo: w.vsCdi, numero: true, render: (l) => <Var x={l.excesso_cdi_12m} /> },
    { chave: 'desenquadrado', titulo: w.suitability, render: (l) => (l.desenquadrado ? <span className="selo selo-erro">{w.acimaLimite}</span> : <span className="fraco">{w.ok}</span>) },
  ]
  return (
    <>
      <Cartao
        className="c7"
        titulo={w.aderencia}
        sub={w.aderenciaSub}
        nota={w.aderenciaNota}
      >
        <Dispersao
          pontos={amostra.map((c) => ({
            x: c.distancia_modelo,
            y: c.excesso_cdi_12m ?? 0,
            rotulo: `#${c.id_cliente}`,
            grupo: c.desenquadrado ? w.desenquadrado : w.enquadrado,
            detalhe: (
              <>
                <div>{cat(c.perfil_suitability)}, {cat(c.segmento)}</div>
                <div>{w.aucValor(moedaCompacta(c.auc))}</div>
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
      </Cartao>
      <Cartao className="c5" titulo={w.porPerfil}>
        <div className="rolagem-x">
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
            {PERFIS.map((pf) => {
              const g = porPerfil.get(pf) ?? []
              const comTwr = g.filter((c) => c.excesso_cdi_12m !== null)
              return (
                <tr key={pf}>
                  <td>{cat(pf)}</td>
                  <td className="direita">{inteiro(g.length)}</td>
                  <td className="direita">{pct(soma(g.map((c) => c.peso_risco)) / (g.length || 1), 0)}</td>
                  <td className="direita">{pct(g[0]?.limite_risco, 0)}</td>
                  <td className="direita">{pct(comTwr.filter((c) => c.excesso_cdi_12m > 0).length / (comTwr.length || 1), 0)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
        {total && <p className="cartao-nota">{w.baseToda(pct(total.pct_acima_cdi_12m, 0))}</p>}
      </Cartao>
      <Cartao
        className="c12"
        titulo={w.revisar}
        acoes={
          <Segmentado
            opcoes={[
              { valor: 'distantes', rotulo: w.filtros.distantes },
              { valor: 'desenquadrados', rotulo: w.filtros.desenquadrados },
              { valor: 'abaixo_cdi', rotulo: w.filtros.abaixo_cdi },
            ]}
            valor={filtro}
            onChange={setFiltro}
          />
        }
      >
        <Tabela linhas={lista} colunas={cols} ordemInicial={{ chave: 'auc', desc: true }} porPagina={15} nomeCsv="clientes_revisar_simulado" />
      </Cartao>
    </>
  )
}
