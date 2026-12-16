import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cartao, Carregando, Estado, Kpi, Segmentado, Var, Vazio } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { Barras, BarrasH, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { BAIXA, divergente, SERIES } from '../lib/cores'
import { baixar, EXEMPLO, lerCsv, paraCsv, useCarteira, type Posicao } from '../lib/carteira'
import { useTabela, useTabelas, type Linha } from '../lib/dados'
import {
  acumular, alinhar, beta, cagr, contribuicaoRisco, correlacao, esHistorico, matrizCov, maxDrawdown, retornos, serieDrawdown, sharpe,
  varHistorico, volAnual,
} from '../lib/estatistica'
import { data, moeda, moedaCompacta, num, pct } from '../lib/formato'
import { agrupar, inicioPeriodo, PERIODOS, paraMapa, pontos, precoAjustado, soma, useAtivos, type Periodo } from '../lib/series'

const CLASSES: Record<string, string> = { acao: 'Ações', fii: 'Fundos imobiliários', etf: 'ETFs' }

export default function Carteira() {
  const [itens, setItens] = useCarteira()
  const painel = useTabela('mercado/painel')
  const arquivo = useRef<HTMLInputElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const importar = async (f: File) => {
    const { itens: novos, erros } = lerCsv(await f.text())
    if (novos.length) setItens(consolidar(novos))
    setAviso(erros.length ? `${novos.length} posições importadas; ignoradas: ${erros.slice(0, 3).join(', ')}${erros.length > 3 ? '…' : ''}` : `${novos.length} posições importadas.`)
  }

  return (
    <>
      <Cabecalho
        titulo="Minha carteira"
        descricao="Monte ou importe uma carteira e veja alocação, risco, correlação e o histórico com os pesos atuais. Tudo é calculado no navegador; nada sai da sua máquina."
        acoes={
          <>
            <button className="botao" onClick={() => setItens(EXEMPLO)}>Carteira de exemplo</button>
            <button className="botao" onClick={() => arquivo.current?.click()}>Importar CSV</button>
            <button className="botao" disabled={!itens.length} onClick={() => baixar('minha_carteira.csv', paraCsv(itens))}>Exportar CSV</button>
            <button className="botao fantasma" disabled={!itens.length} onClick={() => confirm('Remover todas as posições?') && setItens([])}>Limpar</button>
            <input
              ref={arquivo}
              type="file"
              accept=".csv,.txt"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importar(f)
                e.target.value = ''
              }}
            />
          </>
        }
      />
      {aviso && (
        <div className="aviso-simulado" role="status" style={{ marginBottom: 14 }}>
          <span>{aviso}</span>
          <button className="botao fantasma" style={{ marginLeft: 'auto' }} onClick={() => setAviso(null)}>Fechar</button>
        </div>
      )}
      <Estado estado={painel}>{(pn) => <Corpo itens={itens} setItens={setItens} painel={pn} />}</Estado>
    </>
  )
}

/** Junta linhas repetidas do mesmo ticker (preço médio ponderado). */
function consolidar(lista: Posicao[]) {
  const m = new Map<string, Posicao>()
  for (const p of lista) {
    const a = m.get(p.ticker)
    if (!a) m.set(p.ticker, { ...p })
    else {
      const q = a.quantidade + p.quantidade
      const pm = a.precoMedio && p.precoMedio ? (a.precoMedio * a.quantidade + p.precoMedio * p.quantidade) / q : a.precoMedio ?? p.precoMedio
      m.set(p.ticker, { ticker: p.ticker, quantidade: q, precoMedio: pm })
    }
  }
  return [...m.values()]
}

function Corpo({ itens, setItens, painel }: { itens: Posicao[]; setItens: (p: Posicao[]) => void; painel: Linha[] }) {
  const porTicker = useMemo(() => new Map(painel.map((l) => [l.ticker, l])), [painel])
  const validas = itens.filter((p) => porTicker.has(p.ticker))
  const posicoes = validas.map((p) => {
    const l = porTicker.get(p.ticker)!
    const valor = p.quantidade * l.fechamento
    return { ...p, linha: l, preco: l.fechamento as number, valor }
  })
  const total = soma(posicoes.map((p) => p.valor))
  const comPeso = posicoes.map((p) => ({ ...p, peso: total ? p.valor / total : 0 }))

  return (
    <div className="pilha">
      <Editor itens={itens} setItens={setItens} painel={painel} porTicker={porTicker} total={total} />
      {comPeso.length > 0 && <Analise posicoes={comPeso} total={total} />}
    </div>
  )
}

function Editor(props: { itens: Posicao[]; setItens: (p: Posicao[]) => void; painel: Linha[]; porTicker: Map<string, Linha>; total: number }) {
  const [novo, setNovo] = useState({ ticker: '', quantidade: '', preco: '' })
  const [erro, setErro] = useState<string | null>(null)
  const alterar = (i: number, campo: keyof Posicao, v: string) => {
    const lista = [...props.itens]
    const n = Number(v.replace(',', '.'))
    lista[i] = { ...lista[i], [campo]: campo === 'ticker' ? v.toUpperCase() : v === '' ? null : isFinite(n) ? n : lista[i][campo] }
    props.setItens(lista)
  }
  const incluir = () => {
    const t = novo.ticker.trim().toUpperCase()
    const q = Number(novo.quantidade.replace(',', '.'))
    if (!props.porTicker.has(t)) return setErro(`${t || 'Código'} não está no universo acompanhado.`)
    if (!(q > 0)) return setErro('Informe uma quantidade positiva.')
    const pm = novo.preco ? Number(novo.preco.replace(',', '.')) : null
    props.setItens(consolidar([...props.itens, { ticker: t, quantidade: q, precoMedio: pm && isFinite(pm) ? pm : null }]))
    setNovo({ ticker: '', quantidade: '', preco: '' })
    setErro(null)
  }

  return (
    <Cartao titulo="Posições" sub="Preços de fechamento da data-base. CSV aceito: ticker;quantidade;preco_medio, com cabeçalho opcional.">
      {props.itens.length > 0 && (
        <div className="tabela-envoltorio" style={{ marginBottom: 12 }}>
          <table className="tabela editor">
            <thead>
              <tr>
                <th>Ativo</th>
                <th className="direita">Quantidade</th>
                <th className="direita">Preço médio</th>
                <th className="direita">Preço atual</th>
                <th className="direita">Valor</th>
                <th className="direita">Peso</th>
                <th className="direita">Resultado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {props.itens.map((p, i) => {
                const l = props.porTicker.get(p.ticker)
                const valor = l ? p.quantidade * l.fechamento : null
                const res = l && p.precoMedio ? l.fechamento / p.precoMedio - 1 : null
                return (
                  <tr key={p.ticker + i}>
                    <td>
                      {l ? <Link className="ticker" to={`/ativo/${p.ticker}`}>{p.ticker}</Link> : <span className="ticker baixa" title="Fora do universo acompanhado">{p.ticker}</span>}
                      <div className="fraco pequeno">{l?.nome ?? 'não encontrado'}</div>
                    </td>
                    <td className="direita">
                      <input className="campo curto num" inputMode="decimal" value={p.quantidade} onChange={(e) => alterar(i, 'quantidade', e.target.value)} aria-label={`Quantidade de ${p.ticker}`} />
                    </td>
                    <td className="direita">
                      <input className="campo curto num" inputMode="decimal" value={p.precoMedio ?? ''} placeholder="-" onChange={(e) => alterar(i, 'precoMedio', e.target.value)} aria-label={`Preço médio de ${p.ticker}`} />
                    </td>
                    <td className="direita">{num(l?.fechamento, 2)}</td>
                    <td className="direita">{moeda(valor, 0)}</td>
                    <td className="direita">{valor !== null && props.total ? pct(valor / props.total, 1) : '-'}</td>
                    <td className="direita"><Var x={res} /></td>
                    <td className="direita">
                      <button className="botao fantasma" aria-label={`Remover ${p.ticker}`} onClick={() => props.setItens(props.itens.filter((_, j) => j !== i))}>Remover</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <form
        className="filtros"
        onSubmit={(e) => {
          e.preventDefault()
          incluir()
        }}
      >
        <input className="campo" list="carteira-tickers" placeholder="Código (ex.: ITUB4)" value={novo.ticker} onChange={(e) => setNovo({ ...novo, ticker: e.target.value })} />
        <datalist id="carteira-tickers">
          {props.painel.map((l) => (
            <option key={l.ticker} value={l.ticker}>{l.nome}</option>
          ))}
        </datalist>
        <input className="campo curto" inputMode="decimal" placeholder="Quantidade" value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} />
        <input className="campo curto" inputMode="decimal" placeholder="Preço médio" value={novo.preco} onChange={(e) => setNovo({ ...novo, preco: e.target.value })} />
        <button className="botao primario" type="submit">Incluir</button>
        {erro && <span className="baixa pequeno">{erro}</span>}
      </form>
      {!props.itens.length && <Vazio texto="Carteira vazia. Inclua posições, importe um CSV ou carregue a carteira de exemplo." />}
    </Cartao>
  )
}

type PosicaoCalc = Posicao & { linha: Linha; preco: number; valor: number; peso: number }

function Analise({ posicoes, total }: { posicoes: PosicaoCalc[]; total: number }) {
  const chave = posicoes.map((p) => `${p.ticker}:${p.peso}`).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tickers = useMemo(() => posicoes.map((p) => p.ticker), [chave])
  const { pacotes, carregando } = useAtivos(tickers)
  const bench = useTabelas(['mercado/benchmarks'])
  const [periodo, setPeriodo] = useState<Periodo>('3a')

  const calc = useMemo(() => {
    if (!bench.dados || pacotes.length !== tickers.length) return null
    const b = bench.dados[0]
    const precos = tickers.map((t) => precoAjustado(pacotes.find((p) => p.ticker === t)!))
    const ibov = paraMapa(pontos(b, 'data', 'IBOV'))
    const cdi = paraMapa(pontos(b, 'data', 'CDI'))
    const ultima = [...ibov.keys()].sort().pop()!
    const { datas, valores } = alinhar([...precos, ibov, cdi], inicioPeriodo(ultima, periodo))
    if (datas.length < 30) return null
    const n = tickers.length
    const R = valores.slice(0, n).map(retornos)
    const rIbov = retornos(valores[n]), rCdi = retornos(valores[n + 1])
    const w = posicoes.map((p) => p.peso)
    // pesos atuais mantidos constantes (rebalanceamento diário)
    const rP = rIbov.map((_, k) => R.reduce((a, r, i) => a + w[i] * r[k], 0))
    const nivel = acumular(rP, 100)
    const cov = matrizCov(R)
    const { vol, contrib } = contribuicaoRisco(w, cov)
    const retTot = valores.slice(0, n).map((v) => v[v.length - 1] / v[0] - 1)
    const piores = rP.map((r, k) => ({ data: datas[k + 1], r, ibov: rIbov[k] })).sort((a, b) => a.r - b.r).slice(0, 8)
    return {
      datas, dias: datas.length,
      nivel, rP,
      ret: nivel[nivel.length - 1] / 100 - 1,
      cagr: cagr(nivel, rP.length),
      vol, volHist: volAnual(rP),
      sharpe: sharpe(rP, rCdi),
      mdd: maxDrawdown(nivel),
      beta: beta(rP, rIbov),
      var99: varHistorico(rP, 0.99),
      es975: esHistorico(rP, 0.975),
      contrib,
      retTot,
      volAtivo: R.map(volAnual),
      betaAtivo: R.map((r) => beta(r, rIbov)),
      corr: R.map((a) => R.map((b2) => correlacao(a, b2))),
      piores,
      series: [
        { nome: 'Carteira', cor: SERIES[0], pontos: datas.map((d, k) => ({ time: d, value: nivel[k] })), largura: 2 },
        { nome: 'Ibovespa', cor: SERIES[1], pontos: datas.map((d, k) => ({ time: d, value: (valores[n][k] / valores[n][0]) * 100 })) },
        { nome: 'CDI', cor: SERIES[2], pontos: datas.map((d, k) => ({ time: d, value: (valores[n + 1][k] / valores[n + 1][0]) * 100 })), tracejada: true },
      ] as SerieLW[],
      dd: [{ nome: 'Drawdown', cor: BAIXA, tipo: 'area', pontos: serieDrawdown(nivel).map((v, k) => ({ time: datas[k], value: v })) }] as SerieLW[],
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bench.dados, pacotes, chave, periodo])

  // alocação e indicadores que não dependem do histórico
  const hhi = soma(posicoes.map((p) => p.peso ** 2))
  const dy = soma(posicoes.map((p) => p.peso * (p.linha.dy_12m ?? 0)))
  const custo = soma(posicoes.map((p) => (p.precoMedio ? p.precoMedio * p.quantidade : p.valor)))
  const temPm = posicoes.some((p) => p.precoMedio)
  const porSetor = agrupar(posicoes, (p) => (p.linha.classe === 'acao' ? p.linha.setor ?? 'Sem setor' : CLASSES[p.linha.classe]))
  const porClasse = agrupar(posicoes, (p) => CLASSES[p.linha.classe] ?? p.linha.classe)

  if (carregando || !bench.dados) return <Carregando texto="Carregando o histórico dos ativos" />
  if (!calc) return <Vazio texto="Histórico em comum curto demais para a janela escolhida." />

  const linhas = posicoes.map((p, i) => ({
    ticker: p.ticker,
    nome: p.linha.nome,
    peso: p.peso,
    valor: p.valor,
    retorno: calc.retTot[i],
    vol: calc.volAtivo[i],
    beta: calc.betaAtivo[i],
    risco: calc.contrib[i] / calc.vol,
    contrib_ret: p.peso * calc.retTot[i],
    dy: p.linha.dy_12m,
  }))
  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <Link className="ticker" to={`/ativo/${l.ticker}`}>{l.ticker}</Link> },
    { chave: 'valor', titulo: 'Valor', numero: true, render: (l) => moeda(l.valor, 0) },
    { chave: 'peso', titulo: 'Peso', numero: true, render: (l) => pct(l.peso) },
    { chave: 'risco', titulo: 'Parcela do risco', numero: true, dica: 'Contribuição marginal para a volatilidade da carteira; soma 100%', render: (l) => <span className={l.risco > l.peso * 1.25 ? 'baixa' : ''}>{pct(l.risco)}</span> },
    { chave: 'retorno', titulo: 'Retorno na janela', numero: true, render: (l) => <Var x={l.retorno} /> },
    { chave: 'contrib_ret', titulo: 'Contribuição', numero: true, dica: 'Peso atual vezes o retorno do ativo na janela', render: (l) => <Var x={l.contrib_ret} /> },
    { chave: 'vol', titulo: 'Volatilidade', numero: true, render: (l) => pct(l.vol) },
    { chave: 'beta', titulo: 'Beta', numero: true, render: (l) => num(l.beta, 2) },
    { chave: 'dy', titulo: 'DY 12m', numero: true, render: (l) => pct(l.dy) },
  ]

  return (
    <>
      <div className="linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo="Patrimônio" valor={moedaCompacta(total, 2)} detalhe={temPm ? <>resultado <Var x={total / custo - 1} /> sobre o custo</> : `${posicoes.length} ativos`} />
        <Kpi rotulo="Volatilidade anual" valor={pct(calc.vol)} detalhe={`beta ${num(calc.beta, 2)} contra o Ibovespa`} />
        <Kpi rotulo="VaR 99% em 1 dia" valor={moeda(calc.var99 * total, 0)} detalhe={`${pct(calc.var99, 2)}; ES 97,5% ${pct(calc.es975, 2)}`} />
        <Kpi rotulo="Concentração" valor={num(1 / hhi, 1)} detalhe={`ativos efetivos (1/HHI); maior peso ${pct(Math.max(...posicoes.map((p) => p.peso)))}`} />
        <Kpi rotulo="Proventos estimados" valor={moedaCompacta(dy * total)} detalhe={`por ano, yield de ${pct(dy)} nos últimos 12m`} />
      </div>

      <div className="grade">
        <Cartao
          className="c8"
          titulo="Histórico com os pesos atuais"
          sub={`Retorno ${pct(calc.ret, 1, true)}, ${pct(calc.cagr, 1)} ao ano, Sharpe ${num(calc.sharpe, 2)}, drawdown máximo ${pct(calc.mdd)}`}
          acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}
          nota={`Simulação com os pesos de hoje mantidos constantes, sem custos nem impostos: mostra o comportamento da composição, não o resultado que você teve. ${calc.dias} pregões em comum a partir de ${data(calc.datas[0])}.`}
        >
          <GraficoSerie series={calc.series} altura={320} formato={(v) => num(v, 1)} />
        </Cartao>
        <Cartao className="c4" titulo="Distância do topo">
          <GraficoSerie series={calc.dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
        </Cartao>

        <Cartao className="c7" titulo="Peso contra parcela do risco" sub="Quando a barra de risco passa muito do peso, o ativo pesa mais na oscilação do que no patrimônio">
          <Barras
            categorias={tickers}
            series={[
              { nome: 'Peso', cor: SERIES[0], valores: posicoes.map((p) => p.peso) },
              { nome: 'Parcela do risco', cor: SERIES[1], valores: calc.contrib.map((c) => c / calc.vol) },
            ]}
            formato={(v) => pct(v, 0)}
            altura={260}
          />
        </Cartao>
        <Cartao className="c5" titulo="Alocação">
          <BarrasH itens={[...porSetor].map(([k, ps]) => ({ rotulo: k, valor: soma(ps.map((p) => p.peso)) })).sort((a, b) => b.valor - a.valor)} formato={(v) => pct(v, 1)} larguraRotulo={170} />
          <div className="legenda espaco-acima">
            {[...porClasse].map(([k, ps]) => (
              <span key={k}>{k}: <b className="num">{pct(soma(ps.map((p) => p.peso)))}</b></span>
            ))}
          </div>
        </Cartao>

        <Cartao className="c12" titulo="Ativos na janela">
          <Tabela linhas={linhas} colunas={cols} ordemInicial={{ chave: 'peso', desc: true }} nomeCsv="carteira_metricas" />
        </Cartao>

        <Cartao className="c7" titulo="Correlação dos retornos diários">
          <MapaCalor linhas={tickers} colunas={tickers} valor={(i, j) => calc.corr[i][j]} cor={(v) => divergente(v)} formato={(v) => num(v, 2)} mostrarValores={tickers.length <= 10} larguraRotulo={64} alturaCelula={tickers.length > 10 ? 22 : 30} />
        </Cartao>
        <Cartao className="c5" titulo="Piores dias da carteira" sub="Na janela escolhida, com o Ibovespa no mesmo dia">
          <table className="tabela">
            <thead>
              <tr>
                <th>Data</th>
                <th className="direita">Carteira</th>
                <th className="direita">Ibovespa</th>
                <th className="direita">Em R$ hoje</th>
              </tr>
            </thead>
            <tbody>
              {calc.piores.map((d) => (
                <tr key={d.data}>
                  <td>{data(d.data)}</td>
                  <td className="direita"><Var x={d.r} casas={2} /></td>
                  <td className="direita"><Var x={d.ibov} casas={2} /></td>
                  <td className="direita baixa">{moeda(d.r * total, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cartao-nota">Os valores em reais aplicam a queda do dia ao patrimônio de hoje. Volatilidade realizada da série: {pct(calc.volHist)}.</p>
        </Cartao>
      </div>
    </>
  )
}
