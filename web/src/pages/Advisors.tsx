import { useMemo, useState } from 'react'
import { AvisoSimulado, Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie } from '../componentes/graficos/Serie'
import { Barras, BarrasH, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { ALTA, BAIXA, MARCA, SERIES, sequencial } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, inteiro, mesAno, moedaCompacta, num, pct, trimestre } from '../lib/formato'
import { agrupar, pontos, soma } from '../lib/series'

export default function Assessores() {
  const { t } = useI18n()
  const estado = useTabelas(['bi/scorecard', 'bi/assessor_mensal', 'bi/funil', 'bi/pipeline', 'bi/retencao', 'bi/equipes'])
  return (
    <>
      <Cabecalho
        titulo={t.layout.titulos.assessores}
        descricao={t.assessores.descricao}
      />
      <AvisoSimulado>{t.assessores.aviso}</AvisoSimulado>
      <Estado estado={estado}>{([score, mensal, funil, pipe, ret, equipes]) => <Conteudo {...{ score, mensal, funil, pipe, ret, equipes }} />}</Estado>
    </>
  )
}

const FRENTES = ['p_captacao', 'p_receita', 'p_meta', 'p_retencao', 'p_conversao', 'p_aderencia']

function Conteudo(p: { score: Linha[]; mensal: Linha[]; funil: Linha[]; pipe: Linha[]; ret: Linha[]; equipes: Linha[] }) {
  const [equipe, setEquipe] = useState('todas')
  const { t } = useI18n()
  const s = t.assessores
  const [sel, setSel] = useState<number>(p.score.find((l) => l.ranking_geral === 1)?.id_assessor)
  const doTime = (l: Linha) => equipe === 'todas' || l.id_equipe === equipe
  const score = p.score.filter(doTime)
  const atual = p.score.find((l) => l.id_assessor === sel)

  const cols: Coluna[] = [
    { chave: 'ranking_geral', titulo: '#', numero: true, render: (l) => l.ranking_geral },
    { chave: 'nome', titulo: s.assessor, render: (l) => <span className={l.id_assessor === sel ? 'marca' : ''}>{l.nome}{l.janela_incompleta && <span className="fraco pequeno" title={s.janelaIncompleta}> *</span>}</span> },
    { chave: 'equipe', titulo: s.equipe, valor: (l) => cat(l.equipe), render: (l) => <span className="fraco">{cat(l.equipe)}</span> },
    { chave: 'senioridade', titulo: s.nivel, valor: (l) => cat(l.senioridade), render: (l) => <span className="fraco">{cat(l.senioridade)}</span> },
    { chave: 'auc', titulo: s.auc, numero: true, render: (l) => compacto(l.auc) },
    { chave: 'clientes_ativos', titulo: s.clientes, numero: true, render: (l) => l.clientes_ativos },
    { chave: 'captacao_liquida_12m', titulo: s.captacao12, numero: true, render: (l) => <span className={l.captacao_liquida_12m < 0 ? 'baixa' : ''}>{compacto(l.captacao_liquida_12m)}</span> },
    { chave: 'atingimento_meta_12m', titulo: s.meta, numero: true, render: (l) => pct(l.atingimento_meta_12m, 0) },
    { chave: 'receita_12m', titulo: s.receita12, numero: true, render: (l) => compacto(l.receita_12m) },
    { chave: 'roa_12m', titulo: s.roa, numero: true, render: (l) => pct(l.roa_12m, 2) },
    { chave: 'taxa_evasao_12m', titulo: s.evasao, numero: true, dica: s.evasaoDica, render: (l) => pct(l.taxa_evasao_12m, 1) },
    { chave: 'taxa_conversao_12m', titulo: s.conversao, numero: true, render: (l) => pct(l.taxa_conversao_12m, 0) },
    { chave: 'pct_desenquadrados', titulo: s.desenq, numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'score', titulo: s.score, numero: true, dica: s.scoreDica, render: (l) => <b className="num">{num(l.score * 100, 0)}</b> },
  ]

  return (
    <>
      <div className="filtros" style={{ marginBottom: 14 }}>
        <Segmentado opcoes={[{ valor: 'todas', rotulo: s.todasEquipes }, ...p.equipes.map((e) => ({ valor: e.id_equipe as string, rotulo: cat(e.equipe as string) }))]} valor={equipe} onChange={setEquipe} />
      </div>
      <div className="grade">
        <Cartao
          className="c12"
          titulo={s.scorecard}
          sub={s.scorecardSub}
          nota={s.scorecardNota}
        >
          <Tabela linhas={score} colunas={cols} ordemInicial={{ chave: 'ranking_geral' }} aoClicar={(l) => setSel(l.id_assessor)} porPagina={15} nomeCsv="scorecard_simulado" />
        </Cartao>
        {atual && <Detalhe a={atual} mensal={p.mensal.filter((l) => l.id_assessor === atual.id_assessor)} />}
        <Funil funil={p.funil.filter(doTime)} />
        <Pipeline pipe={p.pipe.filter(doTime)} />
        <Retencao ret={p.ret} />
      </div>
    </>
  )
}

function Detalhe({ a, mensal }: { a: Linha; mensal: Linha[] }) {
  const ult = mensal.slice(-24)
  const { t } = useI18n()
  const s = t.assessores
  return (
    <>
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={a.nome} valor={`#${a.ranking_geral}`} detalhe={s.mesesCasa(cat(a.equipe), cat(a.senioridade), a.certificacao, a.meses_de_casa)} />
        <Kpi rotulo={s.auc} valor={moedaCompacta(a.auc)} detalhe={s.clientesMedia(a.clientes_ativos, moedaCompacta(a.auc_por_cliente))} />
        <Kpi rotulo={s.captacaoLiquida12} valor={moedaCompacta(a.captacao_liquida_12m)} detalhe={s.metaDetalhe(moedaCompacta(a.meta_12m), pct(a.atingimento_meta_12m, 0))} />
        <Kpi rotulo={s.receita12} valor={moedaCompacta(a.receita_12m)} detalhe={s.roaValor(pct(a.roa_12m, 2))} />
        <Kpi rotulo={s.clientesCdi} valor={<Var x={a.excesso_cdi_12m_ponderado} />} detalhe={s.clientesCdiDetalhe} />
      </div>
      <Cartao className="c4" titulo={s.percentil} sub={s.percentilSub}>
        <BarrasH itens={FRENTES.map((f) => ({ rotulo: s.frentes[f], valor: a[f] }))} cor={MARCA} formato={(v) => num(v * 100, 0)} larguraRotulo={150} alturaLinha={30} />
      </Cartao>
      <Cartao className="c8" titulo={s.decomposicao} sub={s.decomposicaoSub}>
        <Barras
          categorias={ult.map((l) => l.mes)}
          series={[
            { nome: s.captacaoBruta, cor: SERIES[0], valores: ult.map((l) => l.captacao_bruta) },
            { nome: s.evasao, cor: SERIES[1], valores: ult.map((l) => -l.evasao) },
            { nome: s.mercado, cor: SERIES[2], valores: ult.map((l) => l.efeito_mercado) },
            { nome: s.trocaAssessor, cor: SERIES[3], valores: ult.map((l) => l.transferencia_interna) },
          ]}
          empilhado
          rotulo={mesAno}
          formato={(v) => compacto(v)}
          altura={240}
          maxRotulos={8}
        />
      </Cartao>
      <Cartao className="c12" titulo={s.aucAssessor} sub={s.fimMes}>
        <GraficoSerie series={[{ nome: s.auc, cor: SERIES[0], tipo: 'area', pontos: pontos(mensal, 'mes', 'auc_final') }]} altura={200} formato={(v) => compacto(v)} legenda={false} />
      </Cartao>
    </>
  )
}

function Funil({ funil }: { funil: Linha[] }) {
  const tri = [...new Set(funil.map((l) => l.trimestre as string))].sort().slice(-12)
  const porTri = agrupar(funil.filter((l) => tri.includes(l.trimestre)), (l) => l.trimestre)
  const ult4 = funil.filter((l) => tri.slice(-5, -1).includes(l.trimestre))
  const porTipo = agrupar(ult4, (l) => l.tipo)
  const { t } = useI18n()
  const s = t.assessores
  return (
    <>
      <Cartao className="c7" titulo={s.funil} sub={s.funilSub}>
        <Barras
          categorias={tri}
          series={[
            { nome: s.ganhas, cor: ALTA, valores: tri.map((q) => soma(porTri.get(q)!.map((l) => l.ganhas))) },
            { nome: s.perdidas, cor: BAIXA, valores: tri.map((q) => soma(porTri.get(q)!.map((l) => l.perdidas))) },
            { nome: s.emAberto, cor: SERIES[5], valores: tri.map((q) => soma(porTri.get(q)!.map((l) => l.em_aberto))) },
          ]}
          empilhado
          rotulo={trimestre}
          formato={(v) => inteiro(v)}
          altura={250}
        />
      </Cartao>
      <Cartao className="c5" titulo={s.conversaoTipo} sub={s.conversaoTipoSub}>
        <div className="rolagem-x">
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
            {[...porTipo].map(([tipo, ls]) => {
              const g = soma(ls.map((l) => l.ganhas)), pe = soma(ls.map((l) => l.perdidas))
              const ciclo = soma(ls.map((l) => (l.ciclo_medio_dias ?? 0) * l.ganhas)) / (g || 1)
              return (
                <tr key={tipo}>
                  <td>{cat(tipo)}</td>
                  <td className="direita">{inteiro(soma(ls.map((l) => l.criadas)))}</td>
                  <td className="direita">{pct(g / (g + pe || 1), 0)}</td>
                  <td className="direita">{s.dias(num(ciclo, 0))}</td>
                  <td className="direita">{moedaCompacta(soma(ls.map((l) => l.valor_ganho)))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
      </Cartao>
    </>
  )
}

function Pipeline({ pipe }: { pipe: Linha[] }) {
  const { t } = useI18n()
  const s = t.assessores
  const etapa = (categoria: string) => {
    const g = agrupar(pipe.filter((l) => l.categoria === categoria), (l) => l.item)
    return [...g].map(([item, ls]) => ({ item, n: soma(ls.map((l) => l.oportunidades)), valor: soma(ls.map((l) => l.valor)) }))
  }
  const ORDEM = ['prospecção', 'reunião', 'proposta'] // i18n-ignore (chaves dos dados)
  // i18n-ignore
  const abertas = etapa('em aberto').sort((a, b) => ORDEM.indexOf(a.item) - ORDEM.indexOf(b.item))
  // i18n-ignore
  const perdas = etapa('motivo de perda').sort((a, b) => b.n - a.n)
  return (
    <>
      <Cartao className="c6" titulo={s.pipeline} sub={s.pipelineSub}>
        <BarrasH itens={abertas.map((e) => ({ rotulo: `${cat(e.item)} (${e.n})`, valor: e.valor }))} cor={SERIES[0]} formato={(v) => moedaCompacta(v)} larguraRotulo={130} alturaLinha={32} />
      </Cartao>
      <Cartao className="c6" titulo={s.perdas} sub={s.perdasSub}>
        <BarrasH itens={perdas.map((e) => ({ rotulo: cat(e.item), valor: e.n }))} cor={SERIES[1]} formato={(v) => inteiro(v)} larguraRotulo={160} alturaLinha={32} />
      </Cartao>
    </>
  )
}

const MESES_RET = [3, 6, 12, 18, 24, 36, 48, 60, 72]

function Retencao({ ret }: { ret: Linha[] }) {
  const [base, setBase] = useState<'retencao_clientes' | 'retencao_auc'>('retencao_clientes')
  const { t } = useI18n()
  const s = t.assessores
  const { anos, mapa, peso } = useMemo(() => {
    const mapa = new Map<string, { s: number; w: number }>()
    for (const l of ret) {
      if (!MESES_RET.includes(l.meses_desde_entrada) || l[base] === null) continue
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
    <Cartao
      className="c12"
      titulo={s.retencao}
      sub={s.retencaoSub}
      acoes={
        <Segmentado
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
      <MapaCalor
        linhas={anos.map((a) => `${a} (${inteiro(peso.get(a))})`)}
        colunas={MESES_RET.map(String)}
        valor={(i, j) => {
          const c = mapa.get(`${anos[i]}|${MESES_RET[j]}`)
          return c && c.w ? c.s / c.w : null
        }}
        cor={(v) => sequencial((v - 0.6) / 0.6)}
        formato={(v) => pct(v, 0)}
        mostrarValores
        rotuloColuna={(c) => s.meses(c)}
        larguraRotulo={110}
        alturaCelula={28}
      />
    </Cartao>
  )
}
