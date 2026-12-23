import { useMemo, useState } from 'react'
import { AvisoSimulado, Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { Barras, Cascata, Dispersao, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { NEUTRO, SERIES, sequencial } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, inteiro, mesAno, moedaCompacta, num, pct } from '../lib/formato'
import { agrupar, pontos, soma } from '../lib/series'

const PERFIS = ['Conservador', 'Moderado', 'Arrojado', 'Agressivo']

export default function Wealth() {
  const estado = useTabelas([
    'wealth/auc_mensal', 'wealth/alocacao_classe', 'wealth/rentabilidade_perfil', 'wealth/segmento', 'wealth/clientes', 'bi/equipes', 'bi/assessores',
  ])
  return (
    <>
      <Cabecalho
        titulo="Wealth management"
        descricao="AUC, captação, receita e aderência das carteiras de uma operação de assessoria. Os clientes são simulados; o dinheiro deles rende o que o mercado rendeu."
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
  const ids = p.equipes.map((e) => e.id_equipe as string)
  const corEquipe = (id: string) => SERIES[ids.indexOf(id)] ?? NEUTRO
  const nomeEquipe = new Map(p.equipes.map((e) => [e.id_equipe, e.equipe]))
  const nomeAssessor = new Map(p.assessores.map((a) => [a.id_assessor, a.nome]))

  const serie = p.auc.filter((l) => l.id_equipe === equipe)
  const doze = serie.slice(-12)
  const ult = doze[doze.length - 1]
  const receita12 = soma(doze.map((l) => l.receita))
  const aucMedio = soma(doze.map((l) => (l.auc_inicial + l.auc_final) / 2)) / doze.length

  const passos = [
    { rotulo: `AUC ${mesAno(serie[serie.length - 13]?.mes ?? doze[0].mes)}`, valor: doze[0].auc_inicial, total: true },
    { rotulo: 'Aportes', valor: soma(doze.map((l) => l.aportes)) },
    { rotulo: 'Transf. entrada', valor: soma(doze.map((l) => l.transferencias_entrada)) },
    { rotulo: 'Resgates', valor: -soma(doze.map((l) => l.resgates)) },
    { rotulo: 'Transf. saída', valor: -soma(doze.map((l) => l.transferencias_saida)) },
    ...(equipe === 'TOTAL' ? [] : [{ rotulo: 'Troca de equipe', valor: soma(doze.map((l) => l.transferencia_interna)) }]),
    { rotulo: 'Mercado', valor: soma(doze.map((l) => l.efeito_mercado)) },
    { rotulo: `AUC ${mesAno(ult.mes)}`, valor: ult.auc_final, total: true },
  ]

  const meses = useMemo(() => [...new Set(p.auc.map((l) => l.mes as string))].sort(), [p.auc])
  const porEquipe = useMemo(() => {
    const idx = new Map(p.auc.filter((l) => l.id_equipe !== 'TOTAL').map((l) => [`${l.id_equipe}|${l.mes}`, l.auc_final as number]))
    return ids.map((id) => ({ nome: nomeEquipe.get(id) ?? id, cor: corEquipe(id), valores: meses.map((m) => idx.get(`${id}|${m}`) ?? null) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.auc, meses])

  const ult24 = serie.slice(-24)
  const rentSeries: SerieLW[] = [
    ...PERFIS.map((pf, i) => ({ nome: pf, cor: SERIES[i], pontos: pontos(p.rent.filter((l) => l.perfil === pf), 'mes', 'retorno_acumulado') })),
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
          opcoes={[{ valor: 'TOTAL', rotulo: 'Toda a operação' }, ...ids.map((id) => ({ valor: id, rotulo: nomeEquipe.get(id) ?? id }))]}
          valor={equipe}
          onChange={setEquipe}
          rotulo="Equipe"
        />
      </div>
      <div className="linha-kpis">
        <Kpi rotulo="AUC" valor={moedaCompacta(ult.auc_final, 2)} detalhe={<>em 12m <Var x={ult.auc_final / doze[0].auc_inicial - 1} /></>} />
        <Kpi rotulo="Captação líquida 12m" valor={moedaCompacta(soma(doze.map((l) => l.captacao_liquida)))} detalhe={`bruta ${moedaCompacta(soma(doze.map((l) => l.captacao_bruta)))}`} />
        <Kpi rotulo="Efeito mercado 12m" valor={moedaCompacta(soma(doze.map((l) => l.efeito_mercado)))} detalhe="rendimento das posições" />
        <Kpi rotulo="Receita 12m" valor={moedaCompacta(receita12)} detalhe={`ROA ${pct(receita12 / aucMedio, 2)} sobre o AUC médio`} />
        <Kpi rotulo="Clientes ativos" valor={inteiro(ult.clientes_ativos)} detalhe={`+${inteiro(soma(doze.map((l) => l.novos_clientes)))} / -${inteiro(soma(doze.map((l) => l.clientes_perdidos)))} em 12m`} />
      </div>

      <div className="grade">
        <Cartao className="c7" titulo="Ponte do AUC em 12 meses" sub="Da posição inicial à final: fluxos de clientes e efeito de mercado" nota="Troca de assessor dentro da casa fica fora da captação: aparece separada na visão por equipe e some no total.">
          <Cascata passos={passos} formato={(v) => compacto(v)} altura={280} />
        </Cartao>
        <Cartao className="c5" titulo="Captação líquida e mercado" sub="Últimos 24 meses">
          <Barras
            categorias={ult24.map((l) => l.mes)}
            series={[
              { nome: 'Captação líquida', cor: SERIES[0], valores: ult24.map((l) => l.captacao_liquida) },
              { nome: 'Efeito mercado', cor: SERIES[1], valores: ult24.map((l) => l.efeito_mercado) },
            ]}
            rotulo={mesAno}
            formato={(v) => compacto(v)}
            altura={280}
            maxRotulos={8}
          />
        </Cartao>

        <Cartao className="c12" titulo="AUC por equipe" sub="Fim de cada mês">
          <Barras categorias={meses} series={porEquipe} empilhado rotulo={mesAno} formato={(v) => compacto(v)} altura={280} maxRotulos={12} />
        </Cartao>

        <Cartao className="c7" titulo="Rentabilidade acumulada por perfil" sub="Rendimento sobre o saldo inicial de cada mês, encadeado desde 2019" nota="Composição das carteiras simulada; retornos de mercado reais, exceto as séries sintéticas de multimercado, fundo de ações e previdência.">
          <GraficoSerie series={rentSeries} altura={300} formato={(v) => pct(v, 1)} />
        </Cartao>
        <Cartao className="c5" titulo="Alocação por perfil" sub={`Peso de cada classe no patrimônio, ${mesAno(ultMes)}`}>
          <MapaCalor
            linhas={classes}
            colunas={PERFIS}
            valor={(i, j) => pesoAloc.get(`${PERFIS[j]}|${classes[i]}`) ?? null}
            cor={(v) => sequencial(v / 0.5)}
            formato={(v) => pct(v, 0)}
            mostrarValores
            larguraRotulo={140}
            alturaCelula={30}
          />
        </Cartao>

        <Cartao className="c12" titulo="Segmentos e perfis" sub="Base atual">
          <TabelaSegmento linhas={p.seg} />
        </Cartao>

        <ClientesRevisar cli={p.cli} nomeAssessor={nomeAssessor} total={total} />
      </div>
    </>
  )
}

function TabelaSegmento({ linhas }: { linhas: Linha[] }) {
  const cols: Coluna[] = [
    { chave: 'grupo', titulo: 'Grupo', render: (l) => (l.dimensao === 'total' ? <b>Total</b> : <span>{l.grupo} <span className="fraco pequeno">{l.dimensao}</span></span>) },
    { chave: 'clientes', titulo: 'Clientes', numero: true, render: (l) => inteiro(l.clientes) },
    { chave: 'auc', titulo: 'AUC', numero: true, render: (l) => moedaCompacta(l.auc) },
    { chave: 'auc_medio', titulo: 'AUC médio', numero: true, render: (l) => moedaCompacta(l.auc_medio) },
    { chave: 'auc_mediano', titulo: 'AUC mediano', numero: true, render: (l) => moedaCompacta(l.auc_mediano) },
    { chave: 'participacao_patrimonio', titulo: 'Share of wallet', numero: true, dica: 'AUC na casa sobre o patrimônio financeiro declarado', render: (l) => pct(l.participacao_patrimonio, 0) },
    { chave: 'receita_sobre_auc', titulo: 'ROA 12m', numero: true, render: (l) => pct(l.receita_sobre_auc, 2) },
    { chave: 'n_efetivo_produtos_medio', titulo: 'Produtos efetivos', numero: true, dica: '1/HHI dos pesos por produto', render: (l) => num(l.n_efetivo_produtos_medio, 1) },
    { chave: 'distancia_modelo_media', titulo: 'Distância do modelo', numero: true, dica: 'Metade da soma das diferenças absolutas entre o peso por classe e a carteira modelo do perfil', render: (l) => pct(l.distancia_modelo_media, 0) },
    { chave: 'pct_desenquadrados', titulo: 'Desenquadrados', numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'pct_acima_cdi_12m', titulo: 'Acima do CDI', numero: true, render: (l) => pct(l.pct_acima_cdi_12m, 0) },
  ]
  const ordem = (l: Linha) => (l.dimensao === 'total' ? 99 : l.dimensao === 'perfil' ? PERFIS.indexOf(l.grupo) : 10 + String(l.grupo).charCodeAt(0) / 1000)
  return <Tabela linhas={[...linhas].sort((a, b) => ordem(a) - ordem(b))} colunas={cols} nomeCsv="lastro_segmentos_simulado" />
}

function ClientesRevisar({ cli, nomeAssessor, total }: { cli: Linha[]; nomeAssessor: Map<unknown, string>; total?: Linha }) {
  const [filtro, setFiltro] = useState<'distantes' | 'desenquadrados' | 'abaixo_cdi'>('distantes')
  const amostra = useMemo(() => [...cli].sort((a, b) => b.auc - a.auc).slice(0, 900), [cli])
  const lista = useMemo(() => {
    if (filtro === 'desenquadrados') return cli.filter((c) => c.desenquadrado)
    if (filtro === 'abaixo_cdi') return cli.filter((c) => c.excesso_cdi_12m !== null && c.excesso_cdi_12m < -0.03)
    return [...cli].sort((a, b) => b.distancia_modelo - a.distancia_modelo).slice(0, 300)
  }, [cli, filtro])
  const porPerfil = agrupar(cli, (c) => c.perfil_suitability)
  const cols: Coluna[] = [
    { chave: 'id_cliente', titulo: 'Cliente', render: (l) => <span className="num">#{l.id_cliente}</span> },
    { chave: 'assessor', titulo: 'Assessor', valor: (l) => nomeAssessor.get(l.id_assessor), render: (l) => nomeAssessor.get(l.id_assessor) ?? '-' },
    { chave: 'perfil_suitability', titulo: 'Perfil' },
    { chave: 'segmento', titulo: 'Segmento', render: (l) => <span className="fraco">{l.segmento}</span> },
    { chave: 'auc', titulo: 'AUC', numero: true, render: (l) => moedaCompacta(l.auc) },
    { chave: 'peso_risco', titulo: 'Peso em risco', numero: true, dica: 'Renda variável, fundos imobiliários e internacional', render: (l) => pct(l.peso_risco, 0) },
    { chave: 'limite_risco', titulo: 'Limite', numero: true, render: (l) => pct(l.limite_risco, 0) },
    { chave: 'distancia_modelo', titulo: 'Distância', numero: true, render: (l) => pct(l.distancia_modelo, 0) },
    { chave: 'twr_12m', titulo: 'TWR 12m', numero: true, render: (l) => <Var x={l.twr_12m} /> },
    { chave: 'excesso_cdi_12m', titulo: 'vs CDI', numero: true, render: (l) => <Var x={l.excesso_cdi_12m} /> },
    { chave: 'desenquadrado', titulo: 'Suitability', render: (l) => (l.desenquadrado ? <span className="selo selo-erro">acima do limite</span> : <span className="fraco">ok</span>) },
  ]
  return (
    <>
      <Cartao
        className="c7"
        titulo="Aderência ao modelo e resultado"
        sub="900 maiores clientes por AUC"
        nota="Distância 0% é a carteira modelo do perfil; 100% é nenhuma classe em comum. Pontos laranja estão acima do limite de risco do perfil."
      >
        <Dispersao
          pontos={amostra.map((c) => ({
            x: c.distancia_modelo,
            y: c.excesso_cdi_12m ?? 0,
            rotulo: `#${c.id_cliente}`,
            grupo: c.desenquadrado ? 'desenquadrado' : 'enquadrado',
            detalhe: (
              <>
                <div>{c.perfil_suitability}, {c.segmento}</div>
                <div>AUC {moedaCompacta(c.auc)}</div>
              </>
            ),
          }))}
          grupos={[
            { nome: 'enquadrado', cor: SERIES[0] },
            { nome: 'desenquadrado', cor: SERIES[1] },
          ]}
          formatoX={(v) => pct(v, 0)}
          formatoY={(v) => pct(v, 0)}
          rotuloX="distância da carteira modelo"
          rotuloY="retorno 12m menos CDI"
          zeroY
          altura={320}
        />
      </Cartao>
      <Cartao className="c5" titulo="Por perfil de suitability">
        <div className="rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>Perfil</th>
              <th className="direita">Clientes</th>
              <th className="direita">Peso em risco médio</th>
              <th className="direita">Limite</th>
              <th className="direita">Acima do CDI</th>
            </tr>
          </thead>
          <tbody>
            {PERFIS.map((pf) => {
              const g = porPerfil.get(pf) ?? []
              const comTwr = g.filter((c) => c.excesso_cdi_12m !== null)
              return (
                <tr key={pf}>
                  <td>{pf}</td>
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
        {total && <p className="cartao-nota">Na base toda, {pct(total.pct_acima_cdi_12m, 0)} dos clientes com 12 meses de histórico bateram o CDI.</p>}
      </Cartao>
      <Cartao
        className="c12"
        titulo="Clientes para revisar"
        acoes={
          <Segmentado
            opcoes={[
              { valor: 'distantes', rotulo: 'Mais distantes do modelo' },
              { valor: 'desenquadrados', rotulo: 'Acima do limite de risco' },
              { valor: 'abaixo_cdi', rotulo: '3 p.p. abaixo do CDI' },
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
