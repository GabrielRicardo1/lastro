import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Abas, Cartao, Estado, Kpi, SeloSimulado, Segmentado } from '../componentes/base'
import { useLargura } from '../componentes/graficos/comum'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { MARCA, SERIES } from '../lib/cores'
import { useJson, useTabela, type Indice } from '../lib/dados'
import { data, inteiro, pct } from '../lib/formato'

type Aba = 'fontes' | 'linhagem' | 'metricas' | 'qualidade' | 'limites'

export default function Metodo() {
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) ?? 'fontes'
  return (
    <>
      <Cabecalho titulo="Método e fontes" descricao="De onde vem cada número, como ele é transformado, o que é testado e o que não dá para concluir." />
      <Abas
        abas={[
          { valor: 'fontes', rotulo: 'Fontes e execuções' },
          { valor: 'linhagem', rotulo: 'Linhagem dbt' },
          { valor: 'metricas', rotulo: 'Dicionário de métricas' },
          { valor: 'qualidade', rotulo: 'Conciliação' },
          { valor: 'limites', rotulo: 'Limitações e créditos' },
        ]}
        valor={aba}
        onChange={(v) => setBusca({ aba: v }, { replace: true })}
      />
      {aba === 'fontes' && <Fontes />}
      {aba === 'linhagem' && <Linhagem />}
      {aba === 'metricas' && <Metricas />}
      {aba === 'qualidade' && <Qualidade />}
      {aba === 'limites' && <Limites />}
    </>
  )
}

const FONTES = [
  { fonte: 'B3, COTAHIST', uso: 'Preço, volume e negócios diários de ações, FIIs e ETFs desde 2014. Base do retorno total.', tipo: 'real' },
  { fonte: 'B3, proventos e eventos', uso: 'Dividendos, JCP, rendimentos, desdobramentos e grupamentos do cadastro de cada emissor.', tipo: 'real' },
  { fonte: 'CVM, dados abertos', uso: 'DFP e ITR padronizados (DRE, balanço, fluxo de caixa) e composição do capital informada junto com DFP e ITR.', tipo: 'real' },
  { fonte: 'BCB, SGS', uso: 'CDI, Selic, meta da Selic, IPCA, IGP-M e dólar PTAX.', tipo: 'real' },
  { fonte: 'BCB, Focus (Olinda)', uso: 'Mediana das expectativas anuais de Selic, IPCA, câmbio e PIB.', tipo: 'real' },
  { fonte: 'Tesouro Transparente', uso: 'Taxas diárias dos títulos do Tesouro Direto: curva nominal, real e inflação implícita.', tipo: 'real' },
  { fonte: 'Yahoo Finance', uso: 'Índices globais, commodities, cripto e nível do Ibovespa. Preço ajustado só para conferência e eventos antigos que faltam na B3.', tipo: 'real' },
  { fonte: 'Simulação própria', uso: 'Clientes, assessores, equipes, fluxos, oportunidades e receitas da operação de assessoria. Semente fixa, regras no código. Multimercado, fundo de ações e previdência rendem séries sintéticas.', tipo: 'simulado' },
]

function Fontes() {
  const exec = useTabela('metodo/execucoes')
  const indice = useJson<Indice>('indice')
  const cols: Coluna[] = [
    { chave: 'tarefa', titulo: 'Tarefa', render: (l) => <code className="pequeno">{l.tarefa}</code> },
    { chave: 'fonte', titulo: 'Fonte' },
    { chave: 'destino', titulo: 'Destino', render: (l) => <code className="pequeno">{l.destino}</code> },
    { chave: 'fim', titulo: 'Concluída', render: (l) => <span className="fraco">{String(l.fim).replace('T', ' ').slice(0, 16)}</span> },
    { chave: 'linhas', titulo: 'Linhas', numero: true, render: (l) => inteiro(l.linhas) },
  ]
  return (
    <div className="grade">
      <Cartao className="c6" titulo="Fontes" sub="Tudo público e gratuito; nenhuma informação interna ou de clientes reais">
        <table className="tabela">
          <tbody>
            {FONTES.map((f) => (
              <tr key={f.fonte}>
                <td style={{ whiteSpace: 'normal', width: 170 }}>
                  <b>{f.fonte}</b> {f.tipo === 'simulado' && <SeloSimulado />}
                </td>
                <td className="medio" style={{ whiteSpace: 'normal' }}>{f.uso}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <Cartao className="c6" titulo="Como os dados chegam aqui">
        <ol className="lista-simples">
          <li><b>Pipeline Python</b> baixa cada fonte, guarda o arquivo bruto em cache e grava no schema <code>raw</code> do Postgres. Cada tarefa registra início, fim e linhas.</li>
          <li><b>dbt</b> limpa (<code>staging</code>), resolve sucessão de códigos, eventos e escala do capital (<code>intermediate</code>), monta fatos e dimensões (<code>core</code>) e as tabelas que as telas usam (<code>consumo</code>).</li>
          <li><b>Simulação</b> roda depois dos marts de mercado: cada produto rende o retorno de mercado do mês (multimercado, fundo de ações e previdência com séries sintéticas).</li>
          <li><b>Laboratório</b> lê os marts, treina e testa os modelos e grava o schema <code>quant</code>, também testado pelo dbt.</li>
          <li><b>Exportador</b> gera os JSON estáticos que este site lê. A mesma consulta serve a API FastAPI.</li>
        </ol>
        {indice.dados && (
          <div className="linha-kpis espaco-acima" style={{ marginBottom: 0 }}>
            <Kpi rotulo="Data-base" valor={data(indice.dados.data_base)} />
            <Kpi rotulo="Ativos" valor={indice.dados.ativos.length} />
            <Kpi rotulo="Conjuntos" valor={indice.dados.conjuntos.length} />
          </div>
        )}
      </Cartao>
      <Cartao className="c12" titulo="Última execução" sub="Registro gravado pelo próprio pipeline">
        <Estado estado={exec}>{(ls) => <Tabela linhas={ls} colunas={cols} />}</Estado>
      </Cartao>
    </div>
  )
}

// -------------------------------------------------------------- linhagem
type No = { id: string; nome: string; tipo: string; camada: string; descricao: string; tags: string[]; materializacao: string | null; testes: number }
type Grafo = { nos: No[]; arestas: { de: string; para: string }[]; total_testes: number }

const COLUNAS = ['fonte', 'staging', 'intermediate', 'core', 'consumo']
const NOME_COL: Record<string, string> = { fonte: 'Fontes e seeds', staging: 'Staging', intermediate: 'Intermediate', core: 'Core', consumo: 'Consumo' }

function dominio(n: No) {
  if (n.nome.startsWith('quant.')) return 'quant'
  if (n.nome.startsWith('simulado.') || n.tags.includes('pos_simulacao') || n.nome === 'alocacao_perfil') return 'simulado'
  return 'mercado'
}

function Linhagem() {
  const g = useJson<Grafo>('metodo/linhagem_dbt')
  return <Estado estado={g}>{(d) => <GrafoLinhagem g={d} />}</Estado>
}

function GrafoLinhagem({ g }: { g: Grafo }) {
  const [ref, largura] = useLargura()
  const [dom, setDom] = useState('mercado')
  const [foco, setFoco] = useState<string | null>(null)

  const { pos, nos, arestas, altura } = useMemo(() => {
    const nos = g.nos.filter((n) => dom === 'tudo' || dominio(n) === dom)
    const ids = new Set(nos.map((n) => n.id))
    const arestas = g.arestas.filter((a) => ids.has(a.de) && ids.has(a.para))
    const pais = new Map<string, string[]>()
    for (const a of arestas) pais.set(a.para, [...(pais.get(a.para) ?? []), a.de])
    const col = (n: No) => Math.max(0, COLUNAS.indexOf(n.camada === 'referencia' ? 'fonte' : n.camada))
    const pos = new Map<string, { c: number; i: number }>()
    for (let c = 0; c < COLUNAS.length; c++) {
      const daCol = nos.filter((n) => col(n) === c)
      // baricentro dos pais já posicionados, para cruzar menos arestas
      const bari = (n: No) => {
        const ps = (pais.get(n.id) ?? []).map((p) => pos.get(p)).filter(Boolean) as { c: number; i: number }[]
        return ps.length ? ps.reduce((a, p) => a + p.i, 0) / ps.length : c === 0 ? (n.tipo === 'seed' ? 1000 : 0) : 999
      }
      daCol.sort((a, b) => bari(a) - bari(b) || a.nome.localeCompare(b.nome)).forEach((n, i) => pos.set(n.id, { c, i }))
    }
    const maxLinhas = Math.max(...COLUNAS.map((_, c) => nos.filter((n) => col(n) === c).length))
    return { pos, nos, arestas, altura: maxLinhas * 19 + 40 }
  }, [g, dom])

  const relacionados = useMemo(() => {
    if (!foco) return null
    const s = new Set([foco])
    const andar = (dir: 'de' | 'para') => {
      let fronteira = [foco]
      while (fronteira.length) {
        const prox: string[] = []
        for (const a of arestas) {
          const [orig, dest] = dir === 'para' ? [a.de, a.para] : [a.para, a.de]
          if (fronteira.includes(orig) && !s.has(dest)) {
            s.add(dest)
            prox.push(dest)
          }
        }
        fronteira = prox
      }
    }
    andar('para')
    andar('de')
    return s
  }, [foco, arestas])

  const lc = largura / COLUNAS.length
  const larguraNo = Math.min(200, lc - 26)
  const xy = (id: string) => {
    const p = pos.get(id)!
    return { x: p.c * lc + 4, y: 30 + p.i * 19 }
  }
  const noFoco = nos.find((n) => n.id === foco)
  const totalTestes = nos.reduce((a, n) => a + n.testes, 0)

  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo="Modelos dbt" valor={g.nos.filter((n) => n.tipo === 'model').length} />
        <Kpi rotulo="Fontes" valor={g.nos.filter((n) => n.tipo === 'source').length} detalhe={`${g.nos.filter((n) => n.tipo === 'seed').length} seeds de referência`} />
        <Kpi rotulo="Testes de dados" valor={g.total_testes} detalhe="unicidade, nulos, intervalos, relações e identidades contábeis" />
      </div>
      <Cartao
        className="c12"
        titulo="Grafo de dependências"
        sub="Passe o mouse em um nó para ver de onde ele vem e o que depende dele"
        acoes={
          <Segmentado
            opcoes={[
              { valor: 'mercado', rotulo: 'Mercado' },
              { valor: 'simulado', rotulo: 'Assessoria (simulada)' },
              { valor: 'quant', rotulo: 'Laboratório' },
              { valor: 'tudo', rotulo: 'Tudo' },
            ]}
            valor={dom}
            onChange={(v) => {
              setDom(v)
              setFoco(null)
            }}
          />
        }
        nota={
          noFoco ? (
            <>
              <b>{noFoco.nome}</b> · {noFoco.tipo}
              {noFoco.materializacao ? `, ${noFoco.materializacao}` : ''} · {noFoco.testes} testes{noFoco.descricao ? ` · ${noFoco.descricao}` : ''}
            </>
          ) : (
            `${nos.length} nós, ${arestas.length} dependências e ${totalTestes} testes nesta visão. Gerado do manifest.json do dbt.`
          )
        }
      >
        <div ref={ref} className="grafico">
          {largura > 0 && (
            <svg width={largura} height={altura} onMouseLeave={() => setFoco(null)}>
              {COLUNAS.map((c, i) => (
                <text key={c} x={i * lc + 4} y={12} style={{ fill: 'var(--texto-3)', fontSize: 11, letterSpacing: '0.04em' }}>
                  {NOME_COL[c].toUpperCase()}
                </text>
              ))}
              {arestas.map((a, k) => {
                const o = xy(a.de), d = xy(a.para)
                const x1 = o.x + larguraNo, y1 = o.y + 7, x2 = d.x, y2 = d.y + 7
                const ativa = relacionados ? relacionados.has(a.de) && relacionados.has(a.para) : false
                const meio = (x1 + x2) / 2
                return (
                  <path
                    key={k}
                    d={`M${x1},${y1} C${meio},${y1} ${meio},${y2} ${x2},${y2}`}
                    fill="none"
                    stroke={ativa ? MARCA : 'var(--borda-forte)'}
                    strokeWidth={ativa ? 1.4 : 1}
                    opacity={relacionados && !ativa ? 0.15 : 0.8}
                  />
                )
              })}
              {nos.map((n) => {
                const { x, y } = xy(n.id)
                const apagado = relacionados && !relacionados.has(n.id)
                const cor = n.tipo === 'source' ? SERIES[0] : n.tipo === 'seed' ? SERIES[3] : n.testes > 0 ? SERIES[2] : 'var(--texto-3)'
                return (
                  <g key={n.id} onMouseEnter={() => setFoco(n.id)} opacity={apagado ? 0.25 : 1} style={{ cursor: 'default' }}>
                    <rect x={x} y={y} width={larguraNo} height={15} rx={4} fill="var(--superficie-2)" stroke={foco === n.id ? MARCA : 'var(--borda)'} />
                    <circle cx={x + 8} cy={y + 7.5} r={3} fill={cor} />
                    <text x={x + 16} y={y + 11} style={{ fontSize: 10.5, fill: 'var(--texto)' }}>
                      {n.nome.length > larguraNo / 6.2 ? n.nome.slice(0, Math.floor(larguraNo / 6.2) - 1) + '…' : n.nome}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
        </div>
        <div className="legenda espaco-acima">
          <span><i className="marcador" style={{ background: SERIES[0], borderRadius: 4 }} /> fonte (schema raw, simulado ou quant)</span>
          <span><i className="marcador" style={{ background: SERIES[3], borderRadius: 4 }} /> seed de referência</span>
          <span><i className="marcador" style={{ background: SERIES[2], borderRadius: 4 }} /> modelo com testes</span>
          <span><i className="marcador" style={{ background: 'var(--texto-3)', borderRadius: 4 }} /> modelo sem teste próprio</span>
        </div>
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- métricas
const METRICAS: { grupo: string; itens: [string, string][] }[] = [
  {
    grupo: 'Retorno e risco',
    itens: [
      ['Retorno total', 'Preço ajustado por proventos e eventos: cada provento é reinvestido na data ex. Calculado a partir do COTAHIST, não do Yahoo.'],
      ['Volatilidade', 'Desvio padrão dos retornos diários vezes raiz de 252.'],
      ['Beta', 'Covariância com o Ibovespa sobre a variância do Ibovespa, retornos diários de 12 meses.'],
      ['Drawdown máximo', 'Maior queda do preço ajustado em relação ao pico anterior dentro da janela.'],
      ['Sharpe', 'Média do retorno diário em excesso ao CDI sobre o desvio padrão desse excesso, vezes raiz de 252.'],
      ['Sortino', 'Como o Sharpe, mas o denominador só considera os dias de excesso negativo.'],
      ['VaR 99% (1 dia)', 'Perda que só é superada em 1% dos dias. Histórico: quantil dos últimos 250 retornos. EWMA: normal com vol λ 0,94. FHS: quantil dos retornos padronizados pela EWMA, reescalado pela vol de hoje.'],
      ['Expected shortfall 97,5%', 'Média das perdas além do quantil de 2,5%. É a medida de cauda usada em Basileia (FRTB).'],
    ],
  },
  {
    grupo: 'Fundamentos e múltiplos',
    itens: [
      ['Números de 12 meses', 'Soma dos últimos quatro trimestres. O 4º trimestre é a DFP anual menos o acumulado de nove meses do ITR.'],
      ['Lucro', 'Atribuído aos controladores; quando a companhia não separa, o lucro líquido consolidado.'],
      ['Valor de mercado', 'Ações de cada classe vezes o preço de cada classe. O número de ações vem da composição de capital da CVM, com a escala de cada documento conferida contra os eventos.'],
      ['P/L, P/VP, EV/EBITDA', 'Preço do dia sobre o último balanço já divulgado naquela data (sem olhar o futuro).'],
      ['Dividend yield 12m', 'Proventos com data ex nos últimos 12 meses sobre o preço atual.'],
      ['Dív. líquida / EBITDA', 'Empréstimos e debêntures menos caixa e aplicações, sobre o EBITDA de 12 meses. Não se aplica a bancos.'],
    ],
  },
  {
    grupo: 'Assessoria (simulada)',
    itens: [
      ['AUC', 'Soma dos saldos de fim de mês das posições dos clientes ativos.'],
      ['Captação líquida', 'Aportes e transferências de entrada menos resgates e transferências de saída. Troca de assessor dentro da casa fica fora.'],
      ['Efeito mercado', 'Rendimento das posições no mês. AUC final = inicial + captação líquida + mercado + transferência interna.'],
      ['Rentabilidade', 'Rendimento sobre o saldo inicial do mês (fluxos no fim do mês), encadeada.'],
      ['ROA', 'Receita de 12 meses sobre o AUC médio do período.'],
      ['Distância do modelo', 'Metade da soma das diferenças absolutas entre os pesos por classe e a carteira modelo do perfil: 0% é aderência total.'],
      ['Desenquadrado', 'Peso em risco (renda variável, FIIs e internacional) acima do limite do perfil de suitability.'],
      ['Score do assessor', 'Média dos percentis em captação, receita, meta, retenção, conversão e aderência.'],
    ],
  },
  {
    grupo: 'Laboratório',
    itens: [
      ['CUSUM', 'Filtro que dispara um evento quando o retorno acumulado desde o último evento passa de um limiar (aqui, 2 volatilidades diárias).'],
      ['Barreira tripla', 'Rótulo pelo que acontece primeiro: alvo de lucro, stop ou fim do prazo.'],
      ['Meta-rotulagem', 'Um modelo primário dá a direção; um segundo modelo decide se vale entrar e com que convicção.'],
      ['Validação purgada', 'Retira do treino os eventos cujo rótulo se sobrepõe ao teste e aplica um embargo depois dele.'],
      ['PSR', 'Probabilidade de o Sharpe verdadeiro ser positivo, ajustada por assimetria, curtose e tamanho da amostra.'],
      ['DSR', 'PSR contra o maior Sharpe esperado entre N estratégias sem habilidade. Abaixo de 95%, o resultado é compatível com sorte.'],
    ],
  },
]

function Metricas() {
  return (
    <div className="grade">
      {METRICAS.map((g) => (
        <Cartao key={g.grupo} className="c6" titulo={g.grupo}>
          <dl className="dicionario">
            {g.itens.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
        </Cartao>
      ))}
    </div>
  )
}

// ------------------------------------------------------------- conciliação
function Qualidade() {
  const q = useTabela('mercado/qualidade')
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'status', titulo: 'Status', render: (l) => <span className={`selo ${l.status === 'conciliado' ? 'selo-ok' : l.status === 'divergente' ? 'selo-alerta' : 'selo-real'}`}>{l.status}</span> },
    { chave: 'pregoes', titulo: 'Pregões', numero: true, render: (l) => inteiro(l.pregoes) },
    { chave: 'cagr_b3', titulo: 'CAGR B3', numero: true, render: (l) => pct(l.cagr_b3, 2) },
    { chave: 'cagr_yahoo', titulo: 'CAGR Yahoo', numero: true, render: (l) => pct(l.cagr_yahoo, 2) },
    { chave: 'diferenca_cagr', titulo: 'Diferença', numero: true, render: (l) => pct(l.diferenca_cagr, 2) },
    { chave: 'correlacao_diaria', titulo: 'Correl. diária', numero: true, render: (l) => (l.correlacao_diaria === null ? '-' : l.correlacao_diaria.toFixed(3).replace('.', ',')) },
    { chave: 'dias_divergentes', titulo: 'Dias divergentes', numero: true, render: (l) => l.dias_divergentes },
    { chave: 'explicacao', titulo: 'Explicação', render: (l) => <span className="medio" style={{ whiteSpace: 'normal', display: 'block', minWidth: 320 }}>{l.explicacao ?? '-'}</span> },
  ]
  return (
    <Cartao
      titulo="Retorno total calculado da B3 contra o ajustado do Yahoo"
      sub="Mesmo período e mesmos pregões. Diferenças grandes são investigadas uma a uma e a causa fica registrada."
    >
      <Estado estado={q}>
        {(ls) => (
          <>
            <p className="cartao-nota" style={{ marginTop: 0 }}>
              {ls.filter((l) => l.status === 'conciliado').length} de {ls.length} ativos batem com o Yahoo. Nos demais, a explicação mostra quem está certo.
            </p>
            <Tabela linhas={ls} colunas={cols} ordemInicial={{ chave: 'diferenca_cagr', desc: true }} porPagina={20} nomeCsv="lastro_conciliacao" />
          </>
        )}
      </Estado>
    </Cartao>
  )
}

// -------------------------------------------------------------- limitações
function Limites() {
  return (
    <div className="grade">
      <Cartao className="c6" titulo="Limitações">
        <ul className="lista-simples">
          <li>Universo de cerca de 100 ativos líquidos, não a bolsa inteira. Fatores e rankings valem para esse recorte.</li>
          <li>Ativos escolhidos hoje: quem sumiu da bolsa antes da data-base não está no universo, o que favorece retornos passados (viés de sobrevivência).</li>
          <li>Antes de 2020 a CVM não tem composição de capital estruturada; o número de ações é estimado a partir da mais antiga corrigida por eventos.</li>
          <li>Curva de juros pelas taxas dos títulos do Tesouro Direto, interpolação linear e taxa do papel com cupom como aproximação da curva zero.</li>
          <li>Small caps, dividendos, S&P 500 e ouro usam ETFs como proxy; FIIs usam uma cesta igual dos fundos acompanhados.</li>
          <li>VaR e backtests sem custos de liquidez nem impacto de mercado além de 0,10% por lado nas estratégias.</li>
          <li>
            A operação de assessoria <SeloSimulado /> é inteiramente fictícia. As regras de comportamento são plausíveis, mas números como captação, evasão e
            conversão refletem os parâmetros da simulação, não o mercado.
          </li>
        </ul>
      </Cartao>
      <Cartao className="c6" titulo="Créditos e aviso">
        <div className="texto">
          <p>
            Gráficos de séries temporais feitos com <b>TradingView Lightweight Charts</b>, licença Apache 2.0. Os demais gráficos são SVG próprio.
          </p>
          <p>
            A ideia do laboratório parte do notebook público <i>Building an Asset Trading Strategy</i> (Kaggle). Meta-rotulagem, barreira tripla, validação
            purgada e Deflated Sharpe seguem López de Prado, <i>Advances in Financial Machine Learning</i> (2018), e Bailey e López de Prado (2014).
          </p>
          <p>
            Dados públicos de B3, CVM, Banco Central, Tesouro Nacional e Yahoo Finance, usados para estudo. Podem conter erros e atrasos.
          </p>
          <p>
            <strong>Nada aqui é recomendação de investimento.</strong> É um projeto de portfólio para mostrar engenharia de dados, análise e modelagem.
          </p>
        </div>
      </Cartao>
    </div>
  )
}
