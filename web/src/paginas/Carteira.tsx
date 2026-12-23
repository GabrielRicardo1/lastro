import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cartao, Carregando, Estado, Kpi, Segmentado, Var, Vazio } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { Barras, BarrasH, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { BAIXA, divergente, SERIES } from '../lib/cores'
import { baixar, EXEMPLO, lerCsv, paraCsv, useCarteira, type Posicao } from '../lib/carteira'
import { useTabela, useTabelas, type Linha } from '../lib/dados'
import {
  acumular, alinhar, beta, cagr, contribuicaoRisco, correlacao, esHistorico, matrizCov, maxDrawdown, retornos, serieDrawdown, sharpe,
  varHistorico, volAnual,
} from '../lib/estatistica'
import { data, moeda, moedaCompacta, num, pct } from '../lib/formato'
import { agrupar, inicioPeriodo, PERIODOS, paraMapa, pontos, precoAjustado, soma, useAtivos, type Periodo } from '../lib/series'

export default function Carteira() {
  const [itens, setItens] = useCarteira()
  const painel = useTabela('mercado/painel')
  const arquivo = useRef<HTMLInputElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const { t } = useI18n()
  const c = t.carteira

  const importar = async (f: File) => {
    const { itens: novos, erros } = lerCsv(await f.text())
    if (novos.length) setItens(consolidar(novos))
    setAviso(erros.length ? c.importadasIgnoradas(novos.length, erros.slice(0, 3).join(', ') + (erros.length > 3 ? '…' : '')) : c.importadas(novos.length))
  }

  return (
    <>
      <Cabecalho
        titulo={c.titulo}
        descricao={c.descricao}
        acoes={
          <>
            <button className="botao" onClick={() => setItens(EXEMPLO)}>{c.exemplo}</button>
            <button className="botao" onClick={() => arquivo.current?.click()}>{c.importar}</button>
            <button className="botao" disabled={!itens.length} onClick={() => baixar('minha_carteira.csv', paraCsv(itens))}>{c.exportar}</button>
            <button className="botao fantasma" disabled={!itens.length} onClick={() => confirm(c.confirmarLimpar) && setItens([])}>{c.limpar}</button>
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
          <button className="botao fantasma" style={{ marginLeft: 'auto' }} onClick={() => setAviso(null)}>{c.fechar}</button>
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
  const { t } = useI18n()
  const c = t.carteira
  const alterar = (i: number, campo: keyof Posicao, v: string) => {
    const lista = [...props.itens]
    const n = Number(v.replace(',', '.'))
    lista[i] = { ...lista[i], [campo]: campo === 'ticker' ? v.toUpperCase() : v === '' ? null : isFinite(n) ? n : lista[i][campo] }
    props.setItens(lista)
  }
  const incluir = () => {
    const tk = novo.ticker.trim().toUpperCase()
    const q = Number(novo.quantidade.replace(',', '.'))
    if (!props.porTicker.has(tk)) return setErro(c.foraUniverso(tk || c.codigo))
    if (!(q > 0)) return setErro(c.quantidadePositiva)
    const pm = novo.preco ? Number(novo.preco.replace(',', '.')) : null
    props.setItens(consolidar([...props.itens, { ticker: tk, quantidade: q, precoMedio: pm && isFinite(pm) ? pm : null }]))
    setNovo({ ticker: '', quantidade: '', preco: '' })
    setErro(null)
  }

  return (
    <Cartao titulo={c.posicoes} sub={c.posicoesSub}>
      {props.itens.length > 0 && (
        <div className="tabela-envoltorio" style={{ marginBottom: 12 }}>
          <table className="tabela editor">
            <thead>
              <tr>
                <th>{t.comum.ativo}</th>
                <th className="direita">{c.quantidade}</th>
                <th className="direita">{c.precoMedio}</th>
                <th className="direita">{c.precoAtual}</th>
                <th className="direita">{c.valor}</th>
                <th className="direita">{c.peso}</th>
                <th className="direita">{c.resultado}</th>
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
                      {l ? <Link className="ticker" to={`/ativo/${p.ticker}`}>{p.ticker}</Link> : <span className="ticker baixa" title={c.foraDoUniverso}>{p.ticker}</span>}
                      <div className="fraco pequeno">{l?.nome ?? c.naoEncontrado}</div>
                    </td>
                    <td className="direita">
                      <input className="campo curto num" inputMode="decimal" value={p.quantidade} onChange={(e) => alterar(i, 'quantidade', e.target.value)} aria-label={c.quantidadeDe(p.ticker)} />
                    </td>
                    <td className="direita">
                      <input className="campo curto num" inputMode="decimal" value={p.precoMedio ?? ''} placeholder="-" onChange={(e) => alterar(i, 'precoMedio', e.target.value)} aria-label={c.precoMedioDe(p.ticker)} />
                    </td>
                    <td className="direita">{num(l?.fechamento, 2)}</td>
                    <td className="direita">{moeda(valor, 0)}</td>
                    <td className="direita">{valor !== null && props.total ? pct(valor / props.total, 1) : '-'}</td>
                    <td className="direita"><Var x={res} /></td>
                    <td className="direita">
                      <button className="botao fantasma" aria-label={t.comum.remover(p.ticker)} onClick={() => props.setItens(props.itens.filter((_, j) => j !== i))}>{c.remover}</button>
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
        <input className="campo" list="carteira-tickers" placeholder={c.codigoExemplo} value={novo.ticker} onChange={(e) => setNovo({ ...novo, ticker: e.target.value })} />
        <datalist id="carteira-tickers">
          {props.painel.map((l) => (
            <option key={l.ticker} value={l.ticker}>{l.nome}</option>
          ))}
        </datalist>
        <input className="campo curto" inputMode="decimal" placeholder={c.quantidade} value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} />
        <input className="campo curto" inputMode="decimal" placeholder={c.precoMedio} value={novo.preco} onChange={(e) => setNovo({ ...novo, preco: e.target.value })} />
        <button className="botao primario" type="submit">{c.incluir}</button>
        {erro && <span className="baixa pequeno">{erro}</span>}
      </form>
      {!props.itens.length && <Vazio texto={c.vazia} />}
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
  const { t } = useI18n()
  const c = t.carteira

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
        { nome: c.carteira, cor: SERIES[0], pontos: datas.map((d, k) => ({ time: d, value: nivel[k] })), largura: 2 },
        { nome: 'Ibovespa', cor: SERIES[1], pontos: datas.map((d, k) => ({ time: d, value: (valores[n][k] / valores[n][0]) * 100 })) },
        { nome: 'CDI', cor: SERIES[2], pontos: datas.map((d, k) => ({ time: d, value: (valores[n + 1][k] / valores[n + 1][0]) * 100 })), tracejada: true },
      ] as SerieLW[],
      dd: [{ nome: t.ativo.drawdown, cor: BAIXA, tipo: 'area', pontos: serieDrawdown(nivel).map((v, k) => ({ time: datas[k], value: v })) }] as SerieLW[],
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bench.dados, pacotes, chave, periodo, t])

  // alocação e indicadores que não dependem do histórico
  const hhi = soma(posicoes.map((p) => p.peso ** 2))
  const dy = soma(posicoes.map((p) => p.peso * (p.linha.dy_12m ?? 0)))
  const custo = soma(posicoes.map((p) => (p.precoMedio ? p.precoMedio * p.quantidade : p.valor)))
  const temPm = posicoes.some((p) => p.precoMedio)
  const porSetor = agrupar(posicoes, (p) => (p.linha.classe === 'acao' ? cat(p.linha.setor) ?? c.semSetor : c.classes[p.linha.classe]))
  const porClasse = agrupar(posicoes, (p) => c.classes[p.linha.classe] ?? p.linha.classe)

  if (carregando || !bench.dados) return <Carregando texto={c.carregandoHistorico} />
  if (!calc) return <Vazio texto={c.historicoCurto} />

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
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <Link className="ticker" to={`/ativo/${l.ticker}`}>{l.ticker}</Link> },
    { chave: 'valor', titulo: c.valor, numero: true, render: (l) => moeda(l.valor, 0) },
    { chave: 'peso', titulo: c.peso, numero: true, render: (l) => pct(l.peso) },
    { chave: 'risco', titulo: c.parcelaRisco, numero: true, dica: c.parcelaRiscoDica, render: (l) => <span className={l.risco > l.peso * 1.25 ? 'baixa' : ''}>{pct(l.risco)}</span> },
    { chave: 'retorno', titulo: c.retornoJanela, numero: true, render: (l) => <Var x={l.retorno} /> },
    { chave: 'contrib_ret', titulo: c.contribuicao, numero: true, dica: c.contribuicaoDica, render: (l) => <Var x={l.contrib_ret} /> },
    { chave: 'vol', titulo: c.volatilidade, numero: true, render: (l) => pct(l.vol) },
    { chave: 'beta', titulo: t.mercado.beta, numero: true, render: (l) => num(l.beta, 2) },
    { chave: 'dy', titulo: c.dy12, numero: true, render: (l) => pct(l.dy) },
  ]

  return (
    <>
      <div className="linha-kpis" style={{ marginBottom: 0 }}>
        <Kpi rotulo={c.patrimonio} valor={moedaCompacta(total, 2)} detalhe={temPm ? <>{c.resultadoSobre} <Var x={total / custo - 1} /> {c.sobreCusto}</> : c.nAtivos(posicoes.length)} />
        <Kpi rotulo={c.volAnual} valor={pct(calc.vol)} detalhe={c.betaContra(num(calc.beta, 2))} />
        <Kpi rotulo={c.var1d} valor={moeda(calc.var99 * total, 0)} detalhe={c.varDetalhe(pct(calc.var99, 2), pct(calc.es975, 2))} />
        <Kpi rotulo={c.concentracao} valor={num(1 / hhi, 1)} detalhe={c.concentracaoDetalhe(pct(Math.max(...posicoes.map((p) => p.peso))))} />
        <Kpi rotulo={c.proventos} valor={moedaCompacta(dy * total)} detalhe={c.proventosDetalhe(pct(dy))} />
      </div>

      <div className="grade">
        <Cartao
          className="c8"
          titulo={c.historico}
          sub={c.historicoSub(pct(calc.ret, 1, true), pct(calc.cagr, 1), num(calc.sharpe, 2), pct(calc.mdd))}
          acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}
          nota={c.historicoNota(calc.dias, data(calc.datas[0]))}
        >
          <GraficoSerie series={calc.series} altura={320} formato={(v) => num(v, 1)} />
        </Cartao>
        <Cartao className="c4" titulo={t.comum.distanciaTopo}>
          <GraficoSerie series={calc.dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
        </Cartao>

        <Cartao className="c7" titulo={c.pesoRisco} sub={c.pesoRiscoSub}>
          <Barras
            categorias={tickers}
            series={[
              { nome: c.peso, cor: SERIES[0], valores: posicoes.map((p) => p.peso) },
              { nome: c.parcelaRisco, cor: SERIES[1], valores: calc.contrib.map((x) => x / calc.vol) },
            ]}
            formato={(v) => pct(v, 0)}
            altura={260}
          />
        </Cartao>
        <Cartao className="c5" titulo={c.alocacao}>
          <BarrasH itens={[...porSetor].map(([k, ps]) => ({ rotulo: k, valor: soma(ps.map((p) => p.peso)) })).sort((a, b) => b.valor - a.valor)} formato={(v) => pct(v, 1)} larguraRotulo={170} />
          <div className="legenda espaco-acima">
            {[...porClasse].map(([k, ps]) => (
              <span key={k}>{k}: <b className="num">{pct(soma(ps.map((p) => p.peso)))}</b></span>
            ))}
          </div>
        </Cartao>

        <Cartao className="c12" titulo={c.ativosJanela}>
          <Tabela linhas={linhas} colunas={cols} ordemInicial={{ chave: 'peso', desc: true }} nomeCsv="carteira_metricas" />
        </Cartao>

        <Cartao className="c7" titulo={t.comum.correlacaoDiaria}>
          <MapaCalor linhas={tickers} colunas={tickers} valor={(i, j) => calc.corr[i][j]} cor={(v) => divergente(v)} formato={(v) => num(v, 2)} mostrarValores={tickers.length <= 10} larguraRotulo={64} alturaCelula={tickers.length > 10 ? 22 : 30} />
        </Cartao>
        <Cartao className="c5" titulo={c.piores} sub={c.pioresSub}>
          <table className="tabela">
            <thead>
              <tr>
                <th>{c.data}</th>
                <th className="direita">{c.carteira}</th>
                <th className="direita">Ibovespa</th>
                <th className="direita">{c.emReais}</th>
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
          <p className="cartao-nota">{c.pioresNota(pct(calc.volHist))}</p>
        </Cartao>
      </div>
    </>
  )
}
