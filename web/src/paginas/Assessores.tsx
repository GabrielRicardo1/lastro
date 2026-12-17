import { useMemo, useState } from 'react'
import { AvisoSimulado, Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie } from '../componentes/graficos/Serie'
import { Barras, BarrasH, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { ALTA, BAIXA, MARCA, SERIES, sequencial } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, inteiro, mesAno, moedaCompacta, num, pct, trimestre } from '../lib/formato'
import { agrupar, pontos, soma } from '../lib/series'

export default function Assessores() {
  const estado = useTabelas(['bi/scorecard', 'bi/assessor_mensal', 'bi/funil', 'bi/pipeline', 'bi/retencao', 'bi/equipes'])
  return (
    <>
      <Cabecalho
        titulo="Advisor BI"
        descricao="Scorecard dos assessores em seis frentes, decomposição mensal do AUC, funil comercial, pipeline e retenção por safra de clientes."
      />
      <AvisoSimulado>Assessores, equipes, metas, oportunidades e clientes são fictícios. Nomes gerados aleatoriamente, sem relação com pessoas reais.</AvisoSimulado>
      <Estado estado={estado}>{([score, mensal, funil, pipe, ret, equipes]) => <Conteudo {...{ score, mensal, funil, pipe, ret, equipes }} />}</Estado>
    </>
  )
}

const FRENTES = [
  { k: 'p_captacao', nome: 'Captação líquida' },
  { k: 'p_receita', nome: 'Receita' },
  { k: 'p_meta', nome: 'Atingimento da meta' },
  { k: 'p_retencao', nome: 'Retenção' },
  { k: 'p_conversao', nome: 'Conversão' },
  { k: 'p_aderencia', nome: 'Aderência ao modelo' },
]

function Conteudo(p: { score: Linha[]; mensal: Linha[]; funil: Linha[]; pipe: Linha[]; ret: Linha[]; equipes: Linha[] }) {
  const [equipe, setEquipe] = useState('todas')
  const [sel, setSel] = useState<number>(p.score.find((l) => l.ranking_geral === 1)?.id_assessor)
  const doTime = (l: Linha) => equipe === 'todas' || l.id_equipe === equipe
  const score = p.score.filter(doTime)
  const atual = p.score.find((l) => l.id_assessor === sel)

  const cols: Coluna[] = [
    { chave: 'ranking_geral', titulo: '#', numero: true, render: (l) => l.ranking_geral },
    { chave: 'nome', titulo: 'Assessor', render: (l) => <span className={l.id_assessor === sel ? 'marca' : ''}>{l.nome}{l.janela_incompleta && <span className="fraco pequeno" title="Menos de 12 meses na janela"> *</span>}</span> },
    { chave: 'equipe', titulo: 'Equipe', render: (l) => <span className="fraco">{l.equipe}</span> },
    { chave: 'senioridade', titulo: 'Nível', render: (l) => <span className="fraco">{l.senioridade}</span> },
    { chave: 'auc', titulo: 'AUC', numero: true, render: (l) => compacto(l.auc) },
    { chave: 'clientes_ativos', titulo: 'Clientes', numero: true, render: (l) => l.clientes_ativos },
    { chave: 'captacao_liquida_12m', titulo: 'Capt. líq. 12m', numero: true, render: (l) => <span className={l.captacao_liquida_12m < 0 ? 'baixa' : ''}>{compacto(l.captacao_liquida_12m)}</span> },
    { chave: 'atingimento_meta_12m', titulo: 'Meta', numero: true, render: (l) => pct(l.atingimento_meta_12m, 0) },
    { chave: 'receita_12m', titulo: 'Receita 12m', numero: true, render: (l) => compacto(l.receita_12m) },
    { chave: 'roa_12m', titulo: 'ROA', numero: true, render: (l) => pct(l.roa_12m, 2) },
    { chave: 'taxa_evasao_12m', titulo: 'Evasão', numero: true, dica: 'Clientes perdidos sobre a base do início da janela mais os novos', render: (l) => pct(l.taxa_evasao_12m, 1) },
    { chave: 'taxa_conversao_12m', titulo: 'Conversão', numero: true, render: (l) => pct(l.taxa_conversao_12m, 0) },
    { chave: 'pct_desenquadrados', titulo: 'Desenq.', numero: true, render: (l) => pct(l.pct_desenquadrados, 1) },
    { chave: 'score', titulo: 'Score', numero: true, dica: 'Média dos percentis nas seis frentes', render: (l) => <b className="num">{num(l.score * 100, 0)}</b> },
  ]

  return (
    <>
      <div className="filtros" style={{ marginBottom: 14 }}>
        <Segmentado opcoes={[{ valor: 'todas', rotulo: 'Todas as equipes' }, ...p.equipes.map((e) => ({ valor: e.id_equipe as string, rotulo: e.equipe as string }))]} valor={equipe} onChange={setEquipe} />
      </div>
      <div className="grade">
        <Cartao
          className="c12"
          titulo="Scorecard de 12 meses"
          sub="Clique em um assessor para ver o detalhe. Score = média dos percentis em captação, receita, meta, retenção, conversão e aderência."
          nota="* assessor com menos de 12 meses na janela: os números de 12m cobrem só o período em que esteve na casa."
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
  return (
    <>
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={a.nome} valor={`#${a.ranking_geral}`} detalhe={`${a.equipe}, ${a.senioridade}, ${a.certificacao}, ${a.meses_de_casa} meses de casa`} />
        <Kpi rotulo="AUC" valor={moedaCompacta(a.auc)} detalhe={`${a.clientes_ativos} clientes, média ${moedaCompacta(a.auc_por_cliente)}`} />
        <Kpi rotulo="Captação líquida 12m" valor={moedaCompacta(a.captacao_liquida_12m)} detalhe={`meta ${moedaCompacta(a.meta_12m)}, ${pct(a.atingimento_meta_12m, 0)}`} />
        <Kpi rotulo="Receita 12m" valor={moedaCompacta(a.receita_12m)} detalhe={`ROA ${pct(a.roa_12m, 2)}`} />
        <Kpi rotulo="Clientes vs CDI" valor={<Var x={a.excesso_cdi_12m_ponderado} />} detalhe="excesso sobre o CDI em 12m, ponderado por AUC" />
      </div>
      <Cartao className="c4" titulo="Percentil em cada frente" sub="Contra os demais assessores ativos">
        <BarrasH itens={FRENTES.map((f) => ({ rotulo: f.nome, valor: a[f.k] }))} cor={MARCA} formato={(v) => num(v * 100, 0)} larguraRotulo={150} alturaLinha={30} />
      </Cartao>
      <Cartao className="c8" titulo="Decomposição mensal" sub="Captação líquida (com troca de assessor separada) e efeito de mercado, últimos 24 meses">
        <Barras
          categorias={ult.map((l) => l.mes)}
          series={[
            { nome: 'Captação bruta', cor: SERIES[0], valores: ult.map((l) => l.captacao_bruta) },
            { nome: 'Evasão', cor: SERIES[1], valores: ult.map((l) => -l.evasao) },
            { nome: 'Mercado', cor: SERIES[2], valores: ult.map((l) => l.efeito_mercado) },
            { nome: 'Troca de assessor', cor: SERIES[3], valores: ult.map((l) => l.transferencia_interna) },
          ]}
          empilhado
          rotulo={mesAno}
          formato={(v) => compacto(v)}
          altura={240}
          maxRotulos={8}
        />
      </Cartao>
      <Cartao className="c12" titulo="AUC do assessor" sub="Fim de cada mês">
        <GraficoSerie series={[{ nome: 'AUC', cor: SERIES[0], tipo: 'area', pontos: pontos(mensal, 'mes', 'auc_final') }]} altura={200} formato={(v) => compacto(v)} legenda={false} />
      </Cartao>
    </>
  )
}

function Funil({ funil }: { funil: Linha[] }) {
  const tri = [...new Set(funil.map((l) => l.trimestre as string))].sort().slice(-12)
  const porTri = agrupar(funil.filter((l) => tri.includes(l.trimestre)), (l) => l.trimestre)
  const ult4 = funil.filter((l) => tri.slice(-5, -1).includes(l.trimestre))
  const porTipo = agrupar(ult4, (l) => l.tipo)
  return (
    <>
      <Cartao className="c7" titulo="Funil por trimestre de criação" sub="Oportunidades ganhas, perdidas e ainda abertas">
        <Barras
          categorias={tri}
          series={[
            { nome: 'Ganhas', cor: ALTA, valores: tri.map((t) => soma(porTri.get(t)!.map((l) => l.ganhas))) },
            { nome: 'Perdidas', cor: BAIXA, valores: tri.map((t) => soma(porTri.get(t)!.map((l) => l.perdidas))) },
            { nome: 'Em aberto', cor: SERIES[5], valores: tri.map((t) => soma(porTri.get(t)!.map((l) => l.em_aberto))) },
          ]}
          empilhado
          rotulo={trimestre}
          formato={(v) => inteiro(v)}
          altura={250}
        />
      </Cartao>
      <Cartao className="c5" titulo="Conversão por tipo" sub="Últimos 4 trimestres completos, oportunidades já fechadas">
        <div className="rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>Tipo</th>
              <th className="direita">Criadas</th>
              <th className="direita">Conversão</th>
              <th className="direita">Ciclo médio</th>
              <th className="direita">Valor ganho</th>
            </tr>
          </thead>
          <tbody>
            {[...porTipo].map(([tipo, ls]) => {
              const g = soma(ls.map((l) => l.ganhas)), pe = soma(ls.map((l) => l.perdidas))
              const ciclo = soma(ls.map((l) => (l.ciclo_medio_dias ?? 0) * l.ganhas)) / (g || 1)
              return (
                <tr key={tipo}>
                  <td>{tipo}</td>
                  <td className="direita">{inteiro(soma(ls.map((l) => l.criadas)))}</td>
                  <td className="direita">{pct(g / (g + pe || 1), 0)}</td>
                  <td className="direita">{num(ciclo, 0)} dias</td>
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
  const etapa = (cat: string) => {
    const g = agrupar(pipe.filter((l) => l.categoria === cat), (l) => l.item)
    return [...g].map(([item, ls]) => ({ item, n: soma(ls.map((l) => l.oportunidades)), valor: soma(ls.map((l) => l.valor)) }))
  }
  const ORDEM = ['prospecção', 'reunião', 'proposta']
  const abertas = etapa('em aberto').sort((a, b) => ORDEM.indexOf(a.item) - ORDEM.indexOf(b.item))
  const perdas = etapa('motivo de perda').sort((a, b) => b.n - a.n)
  return (
    <>
      <Cartao className="c6" titulo="Pipeline em aberto" sub="Valor potencial por etapa">
        <BarrasH itens={abertas.map((e) => ({ rotulo: `${e.item} (${e.n})`, valor: e.valor }))} cor={SERIES[0]} formato={(v) => moedaCompacta(v)} larguraRotulo={130} alturaLinha={32} />
      </Cartao>
      <Cartao className="c6" titulo="Motivos de perda" sub="Oportunidades perdidas nos últimos 12 meses">
        <BarrasH itens={perdas.map((e) => ({ rotulo: e.item, valor: e.n }))} cor={SERIES[1]} formato={(v) => inteiro(v)} larguraRotulo={160} alturaLinha={32} />
      </Cartao>
    </>
  )
}

const MESES_RET = [3, 6, 12, 18, 24, 36, 48, 60, 72]

function Retencao({ ret }: { ret: Linha[] }) {
  const [base, setBase] = useState<'retencao_clientes' | 'retencao_auc'>('retencao_clientes')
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
      titulo="Retenção por safra de entrada"
      sub="Média das safras mensais de cada ano, ponderada pelo número de clientes"
      acoes={
        <Segmentado
          opcoes={[
            { valor: 'retencao_clientes', rotulo: 'Clientes' },
            { valor: 'retencao_auc', rotulo: 'AUC' },
          ]}
          valor={base}
          onChange={setBase}
        />
      }
      nota="Retenção de AUC compara o patrimônio atual da safra com o inicial: passa de 100% quando aportes e rendimento superam as saídas."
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
        rotuloColuna={(c) => `${c}m`}
        larguraRotulo={110}
        alturaCelula={28}
      />
    </Cartao>
  )
}
