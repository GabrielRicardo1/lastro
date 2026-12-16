import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Abas, Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { Barras, BarrasH, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { divergente, MARCA, NEUTRO, SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { data, inteiro, num, pct } from '../lib/formato'
import { agrupar, pontos, soma } from '../lib/series'

type Aba = 'notebook' | 'meta' | 'backtest' | 'risco' | 'fatores' | 'sinais'

export default function Laboratorio() {
  const [busca, setBusca] = useSearchParams()
  const aba = (busca.get('aba') as Aba) ?? 'notebook'
  const estado = useTabelas([
    'quant/estrategias', 'quant/curvas', 'quant/grade_cruzamento', 'quant/validacao', 'quant/importancia', 'quant/var_backtest',
    'quant/fatores_mensal', 'quant/fatores_resumo', 'quant/fatores_exposicao', 'quant/fatores_correlacao', 'quant/sinais',
  ])
  return (
    <>
      <Cabecalho
        titulo="Laboratório quant"
        descricao="O notebook de estratégia por cruzamento de médias levado para a B3 e testado com o rigor que costuma faltar: validação purgada, backtest fora da amostra com custos e Sharpe corrigido pelo número de tentativas."
      />
      <Abas
        abas={[
          { valor: 'notebook', rotulo: '1. O notebook' },
          { valor: 'meta', rotulo: '2. Meta-rotulagem' },
          { valor: 'backtest', rotulo: '3. Backtest' },
          { valor: 'risco', rotulo: 'VaR' },
          { valor: 'fatores', rotulo: 'Fatores' },
          { valor: 'sinais', rotulo: 'Sinais na data-base' },
        ]}
        valor={aba}
        onChange={(v) => setBusca({ aba: v }, { replace: true })}
      />
      <Estado estado={estado}>
        {([estr, curvas, grade, valid, imp, vb, fm, fr, fe, fc, sinais]) => (
          <>
            {aba === 'notebook' && <Notebook valid={valid} />}
            {aba === 'meta' && <Meta valid={valid} imp={imp} />}
            {aba === 'backtest' && <Backtest estr={estr} curvas={curvas} grade={grade} />}
            {aba === 'risco' && <Risco vb={vb} />}
            {aba === 'fatores' && <Fatores fm={fm} fr={fr} fe={fe} fc={fc} />}
            {aba === 'sinais' && <Sinais sinais={sinais} />}
          </>
        )}
      </Estado>
    </>
  )
}

/** média das dobras ponderada pelo número de amostras */
function medias(valid: Linha[], exp: string) {
  const m = new Map<string, number>()
  const g = agrupar(valid.filter((l) => l.experimento === exp), (l) => `${l.modelo}|${l.validacao}|${l.metrica}`)
  for (const [k, ls] of g) m.set(k, soma(ls.map((l) => l.valor * l.amostras)) / soma(ls.map((l) => l.amostras)))
  return m
}

const MODELOS: Record<string, string> = { arvore: 'Árvore', lda: 'LDA', random_forest: 'Random forest', regressao_logistica: 'Logística' }

// --------------------------------------------------------------- notebook
function Notebook({ valid }: { valid: Linha[] }) {
  const m = medias(valid, 'A_notebook')
  const modelos = Object.keys(MODELOS)
  const v = (mod: string, val: string, met: string) => m.get(`${mod}|${val}|${met}`) ?? null
  const acWf = v('random_forest', 'walk_forward', 'acuracia_alvo')
  const dirWf = v('random_forest', 'walk_forward', 'acerto_direcao_20d')
  const base = v('random_forest', 'walk_forward', 'taxa_alta_20d')
  return (
    <div className="grade">
      <Cartao className="c5" titulo="O que o notebook faz">
        <div className="texto">
          <p>
            O notebook original ensina um classificador a prever se a <strong>média de 10 dias está acima da de 60</strong>, usando como features médias
            exponenciais, IFR, estocástico e taxa de variação. As acurácias passam de 90% e parecem um achado.
          </p>
          <p>
            O problema é que o alvo é quase uma função das próprias features: médias e osciladores de hoje já dizem onde estão as médias de hoje. O modelo
            aprende a recalcular a regra, não a prever o mercado.
          </p>
          <p>
            Aqui o mesmo pipeline roda nas ações da B3 desde 2015, com k-fold embaralhado (como no notebook) e com walk-forward. Além da acurácia no alvo, mede-se o que interessa para quem opera:
            <strong> o sinal acerta a direção do preço nos 20 pregões seguintes?</strong>
          </p>
        </div>
      </Cartao>
      <div className="c7 pilha">
        <div className="linha-kpis" style={{ marginBottom: 0 }}>
          <Kpi rotulo="Acurácia no alvo (walk-forward)" valor={pct(acWf, 1)} detalhe="random forest" />
          <Kpi rotulo="Acerto da direção em 20 dias" valor={pct(dirWf, 1)} detalhe="mesmo modelo, mesmo período" />
          <Kpi rotulo="Taxa de alta em 20 dias" valor={pct(base, 1)} detalhe="chutar sempre alta acerta isso" />
        </div>
        <Cartao titulo="Acurácia alta, previsão nenhuma" sub="Média das dobras, ponderada pelo tamanho">
          <Barras
            categorias={modelos}
            rotulo={(c) => MODELOS[c]}
            series={[
              { nome: 'Alvo, k-fold embaralhado', cor: SERIES[0], valores: modelos.map((x) => v(x, 'kfold_embaralhado', 'acuracia_alvo')) },
              { nome: 'Alvo, walk-forward', cor: SERIES[1], valores: modelos.map((x) => v(x, 'walk_forward', 'acuracia_alvo')) },
              { nome: 'Direção em 20d, walk-forward', cor: SERIES[2], valores: modelos.map((x) => v(x, 'walk_forward', 'acerto_direcao_20d')) },
            ]}
            linhaRef={base !== null ? { valor: base, rotulo: 'taxa de alta' } : undefined}
            formato={(x) => pct(x, 0)}
            altura={260}
          />
        </Cartao>
      </div>
      <Cartao className="c12" titulo="Conclusão do experimento A" nota="Por isso a etapa 2 troca a pergunta: em vez de prever a média, decide se vale entrar quando o cruzamento acontece.">
        <div className="texto">
          <p>
            A acurácia no alvo é alta em qualquer esquema de validação, inclusive o walk-forward, porque não há vazamento: há tautologia. Quando a pergunta vira
            a direção do preço, o acerto cai para perto de {pct(dirWf, 0)}, abaixo de simplesmente apostar em alta ({pct(base, 0)}).
          </p>
        </div>
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------- meta
const VALIDACOES: Record<string, string> = { kfold_embaralhado: 'k-fold embaralhado', kfold_purgado_embargo: 'k-fold purgado + embargo', walk_forward: 'walk-forward' }

function Meta({ valid, imp }: { valid: Linha[]; imp: Linha[] }) {
  const m = medias(valid, 'B_meta_rotulagem')
  const vals = Object.keys(VALIDACOES)
  const v = (val: string, met: string) => m.get(`random_forest|${val}|${met}`) ?? null
  const ordem = [...imp].sort((a, b) => b.importancia_permutacao_auc - a.importancia_permutacao_auc)
  return (
    <div className="grade">
      <Cartao className="c6" titulo="Como o problema foi reformulado">
        <ol className="lista-simples">
          <li><strong>Eventos:</strong> filtro CUSUM simétrico com limiar de 2 volatilidades diárias. Só se olha o mercado quando algo se moveu.</li>
          <li><strong>Modelo primário:</strong> no evento, se SMA10 está acima da SMA60, há sinal de compra (a regra do notebook).</li>
          <li><strong>Rótulo:</strong> barreira tripla. Alvo de lucro e stop a 1 volatilidade vezes raiz do horizonte, saída por tempo em 10 ou 20 pregões. O rótulo é 1 se a operação terminou no lucro.</li>
          <li><strong>Meta-modelo:</strong> random forest que decide se vale seguir o sinal, com features do notebook e de contexto (volatilidade, distância da máxima, regime do Ibovespa).</li>
          <li><strong>Pesos por unicidade:</strong> rótulos que se sobrepõem no tempo pesam menos.</li>
          <li><strong>Validação purgada:</strong> tira do treino os eventos cujo rótulo cruza o período de teste e aplica embargo depois dele.</li>
        </ol>
      </Cartao>
      <Cartao className="c6" titulo="AUC do meta-modelo por esquema de validação" sub="Embaralhar as dobras infla o resultado; purgar e andar para frente devolve o número honesto">
        <Barras
          categorias={vals}
          rotulo={(c) => VALIDACOES[c]}
          series={[{ nome: 'AUC', cor: SERIES[0], valores: vals.map((x) => v(x, 'auc')) }]}
          linhaRef={{ valor: 0.5, rotulo: 'acaso' }}
          formato={(x) => num(x, 3)}
          altura={220}
        />
        <table className="tabela espaco-acima">
          <thead>
            <tr>
              <th>Validação</th>
              <th className="direita">AUC</th>
              <th className="direita">Precisão</th>
              <th className="direita">Taxa base</th>
              <th className="direita">Ganho</th>
            </tr>
          </thead>
          <tbody>
            {vals.map((x) => (
              <tr key={x}>
                <td>{VALIDACOES[x]}</td>
                <td className="direita">{num(v(x, 'auc'), 3)}</td>
                <td className="direita">{pct(v(x, 'precisao'), 1)}</td>
                <td className="direita">{pct(v(x, 'taxa_base'), 1)}</td>
                <td className="direita"><Var x={(v(x, 'precisao') ?? 0) - (v(x, 'taxa_base') ?? 0)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <Cartao
        className="c12"
        titulo="Importância das features"
        sub="Queda de AUC ao embaralhar cada feature, medida nos eventos do último ano, fora do treino do modelo"
        nota="Azul: features do notebook. Laranja: features de contexto adicionadas aqui. MDI (impureza) aparece na dica; ela favorece variáveis contínuas e não é medida fora da amostra."
      >
        <BarrasH
          itens={ordem.map((l) => ({
            rotulo: l.feature,
            valor: l.importancia_permutacao_auc,
            cor: l.origem === 'extra' ? SERIES[1] : SERIES[0],
            detalhe: (
              <>
                <div className="dica-titulo">{l.feature}</div>
                <div>Permutação: {num(l.importancia_permutacao_auc, 4)} ± {num(l.desvio_permutacao, 4)}</div>
                <div>MDI: {num(l.importancia_mdi, 4)}</div>
              </>
            ),
          }))}
          formato={(x) => num(x, 4)}
          larguraRotulo={130}
          alturaLinha={22}
        />
      </Cartao>
    </div>
  )
}

// --------------------------------------------------------------- backtest
const NOMES_ESTR: Record<string, string> = {
  cdi: 'CDI', ibovespa: 'Ibovespa', igual_ponderada: 'Igual ponderada', cruzamento_10_60: 'Notebook 10/60', cruzamento_5_60_melhor: 'Melhor cruzamento 5/60',
  primario_h20: 'Primário h20', meta_h20_p050: 'Meta h20 p0,50 (principal)',
}
/** meta_h10_p055 -> Meta h10 p0,55 */
function nomeEstr(id: string) {
  if (NOMES_ESTR[id]) return NOMES_ESTR[id]
  const m = id.match(/^(meta|primario)_h(\d+)(?:_p(\d)(\d+))?$/)
  if (!m) return id
  return `${m[1] === 'meta' ? 'Meta' : 'Primário'} h${m[2]}${m[3] ? ` p${m[3]},${m[4]}` : ''}`
}
const COR_ESTR: Record<string, string> = {
  meta_h20_p050: SERIES[0], primario_h20: SERIES[1], cruzamento_10_60: SERIES[2], cruzamento_5_60_melhor: SERIES[3], igual_ponderada: SERIES[4], ibovespa: SERIES[5], cdi: NEUTRO,
}

function Backtest({ estr, curvas, grade }: { estr: Linha[]; curvas: Linha[]; grade: Linha[] }) {
  const [log, setLog] = useState(true)
  const series = useMemo<SerieLW[]>(() => {
    const g = agrupar(curvas, (l) => l.estrategia)
    return Object.keys(COR_ESTR)
      .filter((k) => g.has(k))
      .map((k) => ({ nome: nomeEstr(k), cor: COR_ESTR[k], pontos: pontos(g.get(k)!, 'data', 'indice'), tracejada: k === 'cdi', largura: k === 'meta_h20_p050' ? 2 : 1 }))
  }, [curvas])
  const curtos = [...new Set(grade.map((l) => l.curto as number))].sort((a, b) => a - b)
  const longos = [...new Set(grade.map((l) => l.longo as number))].sort((a, b) => a - b)
  const celula = new Map(grade.map((l) => [`${l.curto}|${l.longo}`, l]))
  const cols: Coluna[] = [
    { chave: 'estrategia', titulo: 'Estratégia', render: (l) => <span className={l.principal ? 'marca' : ''} title={l.descricao}>{nomeEstr(l.estrategia)}</span> },
    { chave: 'cagr', titulo: 'CAGR', numero: true, render: (l) => <Var x={l.cagr} /> },
    { chave: 'volatilidade', titulo: 'Vol', numero: true, render: (l) => pct(l.volatilidade) },
    { chave: 'sharpe', titulo: 'Sharpe', numero: true, dica: 'Excesso sobre o CDI, anualizado', render: (l) => num(l.sharpe, 2) },
    { chave: 'sortino', titulo: 'Sortino', numero: true, render: (l) => num(l.sortino, 2) },
    { chave: 'max_drawdown', titulo: 'Drawdown', numero: true, render: (l) => <span className="baixa">{pct(l.max_drawdown)}</span> },
    { chave: 'calmar', titulo: 'Calmar', numero: true, render: (l) => num(l.calmar, 2) },
    { chave: 'giro_anual', titulo: 'Giro/ano', numero: true, render: (l) => (l.giro_anual === null ? '-' : num(l.giro_anual, 1) + 'x') },
    { chave: 'psr', titulo: 'PSR', numero: true, dica: 'Probabilidade de o Sharpe verdadeiro ser maior que zero, dado assimetria e curtose', render: (l) => pct(l.psr, 0) },
    { chave: 'tentativas', titulo: 'Tentativas', numero: true, render: (l) => l.tentativas ?? '-' },
    { chave: 'dsr', titulo: 'DSR', numero: true, dica: 'Deflated Sharpe: PSR contra o melhor Sharpe esperado entre N tentativas ao acaso', render: (l) => (l.dsr === null ? '-' : <b className={l.dsr >= 0.95 ? 'alta' : ''}>{pct(l.dsr, 0)}</b>) },
  ]
  const principal = estr.find((l) => l.principal)
  return (
    <div className="grade">
      <div className="c12 linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo="Período fora da amostra" valor={`${data(principal?.inicio).slice(6)} a ${data(principal?.fim).slice(6)}`} detalhe={`${inteiro(principal?.pregoes)} pregões, retreino anual`} />
        <Kpi rotulo="Custo por operação" valor="0,10%" detalhe="por lado, mais caixa remunerado a CDI" />
        <Kpi rotulo="Configuração principal" valor="h20, p ≥ 0,50" detalhe="fixada antes de ver o resultado" />
        <Kpi rotulo="DSR mais alto" valor={pct(Math.max(...estr.map((l) => l.dsr ?? 0)), 0)} detalhe="nenhuma variante chega a 95%" />
      </div>
      <Cartao className="c12" titulo="Curvas fora da amostra" sub="Base 1 em 2018; carteira de até 20 posições" acoes={<Segmentado opcoes={[{ valor: 'log', rotulo: 'Log' }, { valor: 'linear', rotulo: 'Linear' }]} valor={log ? 'log' : 'linear'} onChange={(v) => setLog(v === 'log')} />}>
        <GraficoSerie series={series} altura={360} logaritmica={log} formato={(v) => num(v, 2)} />
      </Cartao>
      <Cartao className="c12" titulo="Métricas" nota="A melhor variante do meta-modelo foi escolhida olhando o resultado; por isso o DSR desconta as seis configurações testadas. A principal foi fixada antes.">
        <Tabela linhas={estr} colunas={cols} ordemInicial={{ chave: 'sharpe', desc: true }} nomeCsv="lastro_estrategias" />
      </Cartao>
      <Cartao className="c7" titulo="Os 16 pares de médias testados" sub="Sharpe de cada combinação de média curta e longa">
        <MapaCalor
          linhas={curtos.map((c) => `SMA ${c}`)}
          colunas={longos.map(String)}
          valor={(i, j) => celula.get(`${curtos[i]}|${longos[j]}`)?.sharpe ?? null}
          cor={(v) => divergente(v / 0.3)}
          formato={(v) => num(v, 2)}
          mostrarValores
          rotuloColuna={(c) => `SMA ${c}`}
          larguraRotulo={70}
          alturaCelula={34}
          dica={(i, j) => {
            const c = celula.get(`${curtos[i]}|${longos[j]}`)
            return c ? (
              <>
                <div className="dica-titulo">SMA {c.curto} / SMA {c.longo}{c.notebook ? ' (notebook)' : ''}{c.escolhida ? ' (melhor)' : ''}</div>
                <div>CAGR {pct(c.cagr)}, vol {pct(c.volatilidade)}</div>
                <div>Drawdown {pct(c.max_drawdown)}, PSR {pct(c.psr, 0)}</div>
              </>
            ) : null
          }}
        />
      </Cartao>
      <Cartao className="c5" titulo="Por que deflacionar">
        <div className="texto">
          <p>
            Testar 16 pares e ficar com o melhor é uma seleção. Mesmo sem nenhum poder preditivo, o maior Sharpe entre 16 sorteios tende a ser positivo. O
            <strong> Deflated Sharpe Ratio</strong> (Bailey e López de Prado) calcula esse máximo esperado a partir da variância dos Sharpes testados e pergunta
            se o vencedor o supera, considerando assimetria, curtose e tamanho da amostra.
          </p>
          <p>
            Resultado: o melhor par fica com DSR de {pct(estr.find((l) => l.estrategia === 'cruzamento_5_60_melhor')?.dsr, 0)}. É uma moeda viciada, não uma
            estratégia. A versão do notebook ({pct(estr.find((l) => l.estrategia === 'cruzamento_10_60')?.dsr, 0)}) também não passa.
          </p>
        </div>
      </Cartao>
    </div>
  )
}

// ------------------------------------------------------------------ risco
const METODOS: Record<string, string> = { historico: 'Histórico 250d', ewma: 'EWMA λ 0,94', fhs: 'Histórica filtrada (FHS)' }

function Risco({ vb }: { vb: Linha[] }) {
  const nav = useNavigate()
  const grupos = agrupar(vb, (l) => `${l.metodo}|${l.nivel}`)
  const resumo = [...grupos].map(([k, ls]) => {
    const [metodo, nivel] = k.split('|')
    const z = (zona: string) => ls.filter((l) => l.zona_basileia_250d === zona).length
    return {
      metodo, nivel: +nivel, ativos: ls.length,
      taxa: soma(ls.map((l) => l.excecoes)) / soma(ls.map((l) => l.observacoes)),
      kupiec: ls.filter((l) => l.p_kupiec < 0.05).length / ls.length,
      christ: ls.filter((l) => l.p_christoffersen < 0.05).length / ls.length,
      verde: z('verde'), amarela: z('amarela'), vermelha: z('vermelha'),
    }
  })
  const ordemM = Object.keys(METODOS)
  resumo.sort((a, b) => ordemM.indexOf(a.metodo) - ordemM.indexOf(b.metodo) || b.nivel - a.nivel)
  const r99 = resumo.filter((r) => r.nivel === 0.99)
  const det = vb.filter((l) => l.nivel === 0.99 && l.metodo === 'fhs')
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'observacoes', titulo: 'Dias', numero: true, render: (l) => inteiro(l.observacoes) },
    { chave: 'excecoes', titulo: 'Exceções', numero: true, render: (l) => l.excecoes },
    { chave: 'taxa_excecao', titulo: 'Taxa', numero: true, render: (l) => pct(l.taxa_excecao, 2) },
    { chave: 'p_kupiec', titulo: 'p Kupiec', numero: true, render: (l) => <span className={l.p_kupiec < 0.05 ? 'baixa' : ''}>{num(l.p_kupiec, 3)}</span> },
    { chave: 'p_christoffersen', titulo: 'p Christoffersen', numero: true, render: (l) => <span className={l.p_christoffersen < 0.05 ? 'baixa' : ''}>{num(l.p_christoffersen, 3)}</span> },
    { chave: 'excecoes_250d', titulo: 'Exc. 250d', numero: true, render: (l) => l.excecoes_250d },
    { chave: 'zona_basileia_250d', titulo: 'Zona', render: (l) => <span className={`selo selo-${{ verde: 'ok', amarela: 'alerta', vermelha: 'erro' }[l.zona_basileia_250d as string] ?? 'real'}`}>{l.zona_basileia_250d ?? '-'}</span> },
  ]
  return (
    <div className="grade">
      <Cartao className="c7" titulo="Backtest do VaR em todo o universo" sub="Uma previsão por ativo e pregão desde 2014, só com dados até a véspera">
        <table className="tabela">
          <thead>
            <tr>
              <th>Método</th>
              <th className="direita">Nível</th>
              <th className="direita">Taxa de exceção</th>
              <th className="direita">Rejeita Kupiec</th>
              <th className="direita">Rejeita Christoffersen</th>
              <th className="direita">Zonas (250d)</th>
            </tr>
          </thead>
          <tbody>
            {resumo.map((r) => (
              <tr key={r.metodo + r.nivel}>
                <td>{METODOS[r.metodo]}</td>
                <td className="direita">{pct(r.nivel, 0)}</td>
                <td className="direita">{pct(r.taxa, 2)} <span className="fraco">/ {pct(1 - r.nivel, 0)}</span></td>
                <td className="direita">{pct(r.kupiec, 0)}</td>
                <td className="direita">{pct(r.christ, 0)}</td>
                <td className="direita">{r.nivel === 0.99 ? <span><span className="alta">{r.verde}</span> · <span style={{ color: 'var(--alerta)' }}>{r.amarela}</span> · <span className="baixa">{r.vermelha}</span></span> : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="cartao-nota">Rejeição a 5% de significância. Zonas de Basileia pelo número de exceções do VaR 99% nos últimos 250 pregões (verde até 4, amarela de 5 a 9, vermelha 10 ou mais).</p>
      </Cartao>
      <Cartao className="c5" titulo="Ativos rejeitados no teste de Kupiec" sub="VaR 99%, fração do universo">
        <BarrasH itens={r99.map((r) => ({ rotulo: { historico: 'Histórico', ewma: 'EWMA', fhs: 'FHS' }[r.metodo] ?? r.metodo, valor: r.kupiec }))} cor={MARCA} formato={(v) => pct(v, 0)} larguraRotulo={90} alturaLinha={34} />
        <div className="texto espaco-acima">
          <p>
            O histórico puro reage devagar e acumula exceções em sequência quando a volatilidade muda de regime. O EWMA reage rápido mas supõe normalidade e
            subestima a cauda. A FHS junta os dois: padroniza os retornos pela vol EWMA, tira o quantil da cauda empírica e reescala pela vol de hoje.
          </p>
        </div>
      </Cartao>
      <Cartao className="c12" titulo="Detalhe por ativo, FHS 99%">
        <Tabela linhas={det} colunas={cols} ordemInicial={{ chave: 'p_kupiec' }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={15} nomeCsv="lastro_var_backtest" />
      </Cartao>
    </div>
  )
}

// ---------------------------------------------------------------- fatores
const FATORES: Record<string, string> = { MKT: 'Mercado menos CDI', SMB: 'Pequenas menos grandes', HML: 'Valor menos crescimento', WML: 'Vencedoras menos perdedoras', IML: 'Ilíquidas menos líquidas' }

function Fatores({ fm, fr, fe, fc }: { fm: Linha[]; fr: Linha[]; fe: Linha[]; fc: Linha[] }) {
  const nav = useNavigate()
  const nomes = Object.keys(FATORES)
  const series = useMemo<SerieLW[]>(
    () =>
      nomes.map((f, i) => {
        let ac = 1
        return { nome: f, cor: SERIES[i], pontos: fm.filter((l) => l[f] !== null).map((l) => ({ time: l.mes, value: (ac *= 1 + l[f]) })) }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fm],
  )
  const corr = new Map(fc.map((l) => [`${l.fator_a}|${l.fator_b}`, l.correlacao as number]))
  const t = (x: number) => <span className={Math.abs(x) >= 2 ? '' : 'fraco'}>{num(x, 1)}</span>
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'beta_capm', titulo: 'Beta CAPM', numero: true, render: (l) => num(l.beta_capm, 2) },
    { chave: 'alfa_anual', titulo: 'Alfa/ano', numero: true, render: (l) => <Var x={l.alfa_anual} /> },
    { chave: 't_alfa', titulo: 't', numero: true, render: (l) => t(l.t_alfa) },
    { chave: 'beta_mkt', titulo: 'MKT', numero: true, render: (l) => num(l.beta_mkt, 2) },
    { chave: 'beta_smb', titulo: 'SMB', numero: true, render: (l) => num(l.beta_smb, 2) },
    { chave: 't_smb', titulo: 't', numero: true, render: (l) => t(l.t_smb) },
    { chave: 'beta_hml', titulo: 'HML', numero: true, render: (l) => num(l.beta_hml, 2) },
    { chave: 't_hml', titulo: 't', numero: true, render: (l) => t(l.t_hml) },
    { chave: 'beta_wml', titulo: 'WML', numero: true, render: (l) => num(l.beta_wml, 2) },
    { chave: 't_wml', titulo: 't', numero: true, render: (l) => t(l.t_wml) },
    { chave: 'r2', titulo: 'R²', numero: true, render: (l) => num(l.r2, 2) },
  ]
  return (
    <div className="grade">
      <Cartao className="c8" titulo="Retorno acumulado dos fatores" sub="Carteiras long-short mensais construídas no próprio universo" nota="Metodologia no estilo NEFIN: tercis igual-ponderados por valor de mercado (SMB), valor patrimonial sobre valor de mercado (HML), retorno de t-11 a t-1 (WML) e iliquidez de Amihud (IML); MKT é a carteira ponderada por valor menos o CDI. Uma ação por empresa.">
        <GraficoSerie series={series} altura={320} logaritmica formato={(v) => num(v, 2)} />
      </Cartao>
      <Cartao className="c4" titulo="Correlação entre fatores" nota="SMB e IML andam juntos: empresa pequena costuma ser pouco líquida. Por isso as exposições por ativo usam só os quatro de Carhart.">
        <MapaCalor linhas={nomes} colunas={nomes} valor={(i, j) => corr.get(`${nomes[i]}|${nomes[j]}`) ?? null} cor={(v) => divergente(v)} formato={(v) => num(v, 2)} mostrarValores larguraRotulo={44} alturaCelula={34} />
      </Cartao>
      <Cartao className="c12" titulo="Resumo">
        <table className="tabela">
          <thead>
            <tr>
              <th>Fator</th>
              <th />
              <th className="direita">Meses</th>
              <th className="direita">Média anual</th>
              <th className="direita">Vol anual</th>
              <th className="direita">Sharpe</th>
              <th className="direita">t da média</th>
              <th className="direita">Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {fr.map((l) => (
              <tr key={l.fator}>
                <td><b>{l.fator}</b></td>
                <td className="medio">{FATORES[l.fator]}</td>
                <td className="direita">{l.meses}</td>
                <td className="direita"><Var x={l.media_anual} /></td>
                <td className="direita">{pct(l.vol_anual)}</td>
                <td className="direita">{num(l.sharpe, 2)}</td>
                <td className="direita">{t(l.t_media)}</td>
                <td className="direita"><Var x={l.retorno_acumulado} casas={0} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <Cartao className="c12" titulo="Exposição de cada ativo" sub="Regressão de Carhart nos últimos 60 meses de retorno em excesso ao CDI; t em cinza quando |t| < 2">
        <Tabela linhas={fe} colunas={cols} ordemInicial={{ chave: 'beta_capm', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={20} nomeCsv="lastro_exposicao_fatores" />
      </Cartao>
    </div>
  )
}

// ----------------------------------------------------------------- sinais
function Sinais({ sinais }: { sinais: Linha[] }) {
  const nav = useNavigate()
  const comprados = sinais.filter((l) => l.comprado).length
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <span className="ticker">{l.ticker}</span> },
    { chave: 'comprado', titulo: 'SMA10 > SMA60', render: (l) => <span className={`selo ${l.comprado ? 'selo-ok' : 'selo-erro'}`}>{l.comprado ? 'sim' : 'não'}</span> },
    { chave: 'pregoes_desde_cruzamento', titulo: 'Desde o cruzamento', numero: true, render: (l) => `${l.pregoes_desde_cruzamento} pregões` },
    { chave: 'rsi14', titulo: 'IFR 14', numero: true, render: (l) => num(l.rsi14, 0) },
    { chave: 'estocastico_k14', titulo: '%K 14', numero: true, render: (l) => num(l.estocastico_k14, 0) },
    { chave: 'roc20', titulo: 'ROC 20', numero: true, render: (l) => <Var x={l.roc20} /> },
    { chave: 'vol20', titulo: 'Vol 20d', numero: true, render: (l) => pct(l.vol20, 0) },
    { chave: 'dist_max252', titulo: 'Da máxima', numero: true, render: (l) => <Var x={l.dist_max252} /> },
    { chave: 'evento_recente', titulo: 'Evento CUSUM', render: (l) => (l.evento_recente ? 'sim' : <span className="fraco">não</span>) },
    { chave: 'prob_meta', titulo: 'Prob. meta', numero: true, dica: 'Probabilidade do meta-modelo para o evento mais recente, se houve nos últimos 10 pregões', render: (l) => (l.prob_meta === null ? <span className="fraco">-</span> : <b>{pct(l.prob_meta, 0)}</b>) },
  ]
  return (
    <Cartao
      titulo={`${comprados} de ${sinais.length} ações com a média curta acima da longa`}
      sub={`Leitura de ${data(sinais[0]?.data)}`}
      nota="Leitura técnica gerada pelo laboratório para fins de estudo. Os testes acima mostram que a regra não tem vantagem estatística sobre o acaso; não é recomendação de investimento."
    >
      <Tabela linhas={sinais} colunas={cols} ordemInicial={{ chave: 'prob_meta', desc: true }} aoClicar={(l) => nav(`/ativo/${l.ticker}`)} porPagina={20} nomeCsv="lastro_sinais" />
    </Cartao>
  )
}
