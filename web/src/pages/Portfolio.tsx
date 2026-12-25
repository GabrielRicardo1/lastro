import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Loading, State, Kpi, Segmented, Var, Empty, ScrollRegion } from '../components/base'
import { SeriesChart, type LwSeries } from '../components/charts/SeriesChart'
import { Bars, HBars, Heatmap } from '../components/charts/svg'
import { Header } from '../components/Layout'
import { Table, type Column } from '../components/Table'
import { useI18n } from '../i18n/context'
import { cat } from '../i18n/state'
import { DOWN, diverging, SERIES } from '../lib/colors'
import { download, EXAMPLE, readCsv, toCsv, usePortfolio, type Position } from '../lib/portfolio'
import { useTable, useTables, type Row } from '../lib/data'
import {
  accumulate, align, beta, cagr, riskContribution, correlation, historicalEs, covMatrix, maxDrawdown, returns, drawdownSeries, sharpe,
  historicalVar, annualVol,
} from '../lib/stats'
import { date, currency, compactCurrency, num, pct } from '../lib/format'
import { groupBy, periodStart, PERIODS, toMap, points, adjustedPrice, sum, useAssets, type Period } from '../lib/series'

export default function Portfolio() {
  const [itens, setItens] = usePortfolio()
  const painel = useTable('mercado/painel')
  const file = useRef<HTMLInputElement>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const { t } = useI18n()
  const c = t.carteira

  const importCsv = async (f: File) => {
    const { itens: added, erros } = readCsv(await f.text())
    if (added.length) setItens(consolidate(added))
    setWarning(erros.length ? c.importadasIgnoradas(added.length, erros.slice(0, 3).join(', ') + (erros.length > 3 ? '…' : '')) : c.importadas(added.length))
  }

  return (
    <>
      <Header
        titulo={c.titulo}
        descricao={c.descricao}
        acoes={
          <>
            <button className="botao" onClick={() => setItens(EXAMPLE)}>{c.exemplo}</button>
            <button className="botao" onClick={() => file.current?.click()}>{c.importar}</button>
            <button className="botao" disabled={!itens.length} onClick={() => download('minha_carteira.csv', toCsv(itens))}>{c.exportar}</button>
            <button className="botao fantasma" disabled={!itens.length} onClick={() => confirm(c.confirmarLimpar) && setItens([])}>{c.limpar}</button>
            <input
              ref={file}
              type="file"
              accept=".csv,.txt"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importCsv(f)
                e.target.value = ''
              }}
            />
          </>
        }
      />
      {warning && (
        <div className="aviso-simulado" role="status" style={{ marginBottom: 14 }}>
          <span>{warning}</span>
          <button className="botao fantasma" style={{ marginLeft: 'auto' }} onClick={() => setWarning(null)}>{c.fechar}</button>
        </div>
      )}
      <State estado={painel}>{(pn) => <Body itens={itens} setItens={setItens} painel={pn} />}</State>
    </>
  )
}

/** Merges repeated rows of the same ticker (weighted average price). */
function consolidate(list: Position[]) {
  const m = new Map<string, Position>()
  for (const p of list) {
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

function Body({ itens, setItens, painel }: { itens: Position[]; setItens: (p: Position[]) => void; painel: Row[] }) {
  const byTicker = useMemo(() => new Map(painel.map((l) => [l.ticker, l])), [painel])
  const validRows = itens.filter((p) => byTicker.has(p.ticker))
  const posicoes = validRows.map((p) => {
    const l = byTicker.get(p.ticker)!
    const valor = p.quantidade * l.fechamento
    return { ...p, linha: l, preco: l.fechamento as number, valor }
  })
  const total = sum(posicoes.map((p) => p.valor))
  const weighted = posicoes.map((p) => ({ ...p, peso: total ? p.valor / total : 0 }))

  return (
    <div className="pilha">
      <Editor itens={itens} setItens={setItens} painel={painel} porTicker={byTicker} total={total} />
      {weighted.length > 0 && <Analysis posicoes={weighted} total={total} />}
    </div>
  )
}

function Editor(props: { itens: Position[]; setItens: (p: Position[]) => void; painel: Row[]; porTicker: Map<string, Row>; total: number }) {
  const [draft, setDraft] = useState({ ticker: '', quantidade: '', preco: '' })
  const [erro, setError] = useState<string | null>(null)
  const { t } = useI18n()
  const c = t.carteira
  const update = (i: number, field: keyof Position, v: string) => {
    const list = [...props.itens]
    const n = Number(v.replace(',', '.'))
    list[i] = { ...list[i], [field]: field === 'ticker' ? v.toUpperCase() : v === '' ? null : isFinite(n) ? n : list[i][field] }
    props.setItens(list)
  }
  const include = () => {
    const tk = draft.ticker.trim().toUpperCase()
    const q = Number(draft.quantidade.replace(',', '.'))
    if (!props.porTicker.has(tk)) return setError(c.foraUniverso(tk || c.codigo))
    if (!(q > 0)) return setError(c.quantidadePositiva)
    const pm = draft.preco ? Number(draft.preco.replace(',', '.')) : null
    props.setItens(consolidate([...props.itens, { ticker: tk, quantidade: q, precoMedio: pm && isFinite(pm) ? pm : null }]))
    setDraft({ ticker: '', quantidade: '', preco: '' })
    setError(null)
  }

  return (
    <Card titulo={c.posicoes} sub={c.posicoesSub}>
      {props.itens.length > 0 && (
        <ScrollRegion className="tabela-envoltorio" style={{ marginBottom: 12 }}>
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
                <th><span className="sr">{c.acoesColuna}</span></th>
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
                      <input className="campo curto num" inputMode="decimal" value={p.quantidade} onChange={(e) => update(i, 'quantidade', e.target.value)} aria-label={c.quantidadeDe(p.ticker)} />
                    </td>
                    <td className="direita">
                      <input className="campo curto num" inputMode="decimal" value={p.precoMedio ?? ''} placeholder="-" onChange={(e) => update(i, 'precoMedio', e.target.value)} aria-label={c.precoMedioDe(p.ticker)} />
                    </td>
                    <td className="direita">{num(l?.fechamento, 2)}</td>
                    <td className="direita">{currency(valor, 0)}</td>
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
        </ScrollRegion>
      )}
      <form
        className="filtros"
        onSubmit={(e) => {
          e.preventDefault()
          include()
        }}
      >
        <input className="campo" list="carteira-tickers" placeholder={c.codigoExemplo} value={draft.ticker} onChange={(e) => setDraft({ ...draft, ticker: e.target.value })} />
        <datalist id="carteira-tickers">
          {props.painel.map((l) => (
            <option key={l.ticker} value={l.ticker}>{l.nome}</option>
          ))}
        </datalist>
        <input className="campo curto" inputMode="decimal" placeholder={c.quantidade} value={draft.quantidade} onChange={(e) => setDraft({ ...draft, quantidade: e.target.value })} />
        <input className="campo curto" inputMode="decimal" placeholder={c.precoMedio} value={draft.preco} onChange={(e) => setDraft({ ...draft, preco: e.target.value })} />
        <button className="botao primario" type="submit">{c.incluir}</button>
        {erro && <span className="baixa pequeno">{erro}</span>}
      </form>
      {!props.itens.length && <Empty texto={c.vazia} />}
    </Card>
  )
}

type ComputedPosition = Position & { linha: Row; preco: number; valor: number; peso: number }

function Analysis({ posicoes, total }: { posicoes: ComputedPosition[]; total: number }) {
  const key = posicoes.map((p) => `${p.ticker}:${p.peso}`).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tickers = useMemo(() => posicoes.map((p) => p.ticker), [key])
  const { pacotes, carregando } = useAssets(tickers)
  const bench = useTables(['mercado/benchmarks'])
  const [period, setPeriod] = useState<Period>('3a')
  const { t } = useI18n()
  const c = t.carteira

  const calc = useMemo(() => {
    if (!bench.dados || pacotes.length !== tickers.length) return null
    const b = bench.dados[0]
    const prices = tickers.map((t) => adjustedPrice(pacotes.find((p) => p.ticker === t)!))
    const ibov = toMap(points(b, 'data', 'IBOV'))
    const cdi = toMap(points(b, 'data', 'CDI'))
    const latestRow = [...ibov.keys()].sort().pop()!
    const { datas, valores } = align([...prices, ibov, cdi], periodStart(latestRow, period))
    if (datas.length < 30) return null
    const n = tickers.length
    const R = valores.slice(0, n).map(returns)
    const rIbov = returns(valores[n]), rCdi = returns(valores[n + 1])
    const w = posicoes.map((p) => p.peso)
    // current weights held constant (daily rebalancing)
    const rP = rIbov.map((_, k) => R.reduce((a, r, i) => a + w[i] * r[k], 0))
    const nivel = accumulate(rP, 100)
    const cov = covMatrix(R)
    const { vol, contrib } = riskContribution(w, cov)
    const retTot = valores.slice(0, n).map((v) => v[v.length - 1] / v[0] - 1)
    const piores = rP.map((r, k) => ({ data: datas[k + 1], r, ibov: rIbov[k] })).sort((a, b) => a.r - b.r).slice(0, 8)
    return {
      datas, dias: datas.length,
      nivel, rP,
      ret: nivel[nivel.length - 1] / 100 - 1,
      cagr: cagr(nivel, rP.length),
      vol, volHist: annualVol(rP),
      sharpe: sharpe(rP, rCdi),
      mdd: maxDrawdown(nivel),
      beta: beta(rP, rIbov),
      var99: historicalVar(rP, 0.99),
      es975: historicalEs(rP, 0.975),
      contrib,
      retTot,
      volAtivo: R.map(annualVol),
      betaAtivo: R.map((r) => beta(r, rIbov)),
      corr: R.map((a) => R.map((b2) => correlation(a, b2))),
      piores,
      series: [
        { nome: c.carteira, cor: SERIES[0], pontos: datas.map((d, k) => ({ time: d, value: nivel[k] })), largura: 2 },
        { nome: 'Ibovespa', cor: SERIES[1], pontos: datas.map((d, k) => ({ time: d, value: (valores[n][k] / valores[n][0]) * 100 })) },
        { nome: 'CDI', cor: SERIES[2], pontos: datas.map((d, k) => ({ time: d, value: (valores[n + 1][k] / valores[n + 1][0]) * 100 })), tracejada: true },
      ] as LwSeries[],
      dd: [{ nome: t.ativo.drawdown, cor: DOWN, tipo: 'area', pontos: drawdownSeries(nivel).map((v, k) => ({ time: datas[k], value: v })) }] as LwSeries[],
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bench.dados, pacotes, key, period, t])

  // allocation and metrics that do not depend on history
  const hhi = sum(posicoes.map((p) => p.peso ** 2))
  const dy = sum(posicoes.map((p) => p.peso * (p.linha.dy_12m ?? 0)))
  const cost = sum(posicoes.map((p) => (p.precoMedio ? p.precoMedio * p.quantidade : p.valor)))
  const hasPm = posicoes.some((p) => p.precoMedio)
  const bySector = groupBy(posicoes, (p) => (p.linha.classe === 'acao' ? cat(p.linha.setor) ?? c.semSetor : c.classes[p.linha.classe]))
  const byClass = groupBy(posicoes, (p) => c.classes[p.linha.classe] ?? p.linha.classe)

  if (carregando || !bench.dados) return <Loading texto={c.carregandoHistorico} />
  if (!calc) return <Empty texto={c.historicoCurto} />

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
  const cols: Column[] = [
    { chave: 'ticker', titulo: t.comum.ativo, render: (l) => <Link className="ticker" to={`/ativo/${l.ticker}`}>{l.ticker}</Link> },
    { chave: 'valor', titulo: c.valor, numero: true, render: (l) => currency(l.valor, 0) },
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
        <Kpi rotulo={c.patrimonio} valor={compactCurrency(total, 2)} detalhe={hasPm ? <>{c.resultadoSobre} <Var x={total / cost - 1} /> {c.sobreCusto}</> : c.nAtivos(posicoes.length)} />
        <Kpi rotulo={c.volAnual} valor={pct(calc.vol)} detalhe={c.betaContra(num(calc.beta, 2))} />
        <Kpi rotulo={c.var1d} valor={currency(calc.var99 * total, 0)} detalhe={c.varDetalhe(pct(calc.var99, 2), pct(calc.es975, 2))} />
        <Kpi rotulo={c.concentracao} valor={num(1 / hhi, 1)} detalhe={c.concentracaoDetalhe(pct(Math.max(...posicoes.map((p) => p.peso))))} />
        <Kpi rotulo={c.proventos} valor={compactCurrency(dy * total)} detalhe={c.proventosDetalhe(pct(dy))} />
      </div>

      <div className="grade">
        <Card
          className="c8"
          titulo={c.historico}
          sub={c.historicoSub(pct(calc.ret, 1, true), pct(calc.cagr, 1), num(calc.sharpe, 2), pct(calc.mdd))}
          acoes={<Segmented opcoes={PERIODS} valor={period} onChange={setPeriod} />}
          nota={c.historicoNota(calc.dias, date(calc.datas[0]))}
        >
          <SeriesChart series={calc.series} altura={320} formato={(v) => num(v, 1)} />
        </Card>
        <Card className="c4" titulo={t.comum.distanciaTopo}>
          <SeriesChart series={calc.dd} altura={320} formato={(v) => pct(v, 1)} legenda={false} />
        </Card>

        <Card className="c7" titulo={c.pesoRisco} sub={c.pesoRiscoSub}>
          <Bars
            categorias={tickers}
            series={[
              { nome: c.peso, cor: SERIES[0], valores: posicoes.map((p) => p.peso) },
              { nome: c.parcelaRisco, cor: SERIES[1], valores: calc.contrib.map((x) => x / calc.vol) },
            ]}
            formato={(v) => pct(v, 0)}
            altura={260}
          />
        </Card>
        <Card className="c5" titulo={c.alocacao}>
          <HBars itens={[...bySector].map(([k, ps]) => ({ rotulo: k, valor: sum(ps.map((p) => p.peso)) })).sort((a, b) => b.valor - a.valor)} formato={(v) => pct(v, 1)} larguraRotulo={170} />
          <div className="legenda espaco-acima">
            {[...byClass].map(([k, ps]) => (
              <span key={k}>{k}: <b className="num">{pct(sum(ps.map((p) => p.peso)))}</b></span>
            ))}
          </div>
        </Card>

        <Card className="c12" titulo={c.ativosJanela}>
          <Table linhas={linhas} colunas={cols} ordemInicial={{ chave: 'peso', desc: true }} nomeCsv="carteira_metricas" />
        </Card>

        <Card className="c7" titulo={t.comum.correlacaoDiaria}>
          <Heatmap linhas={tickers} colunas={tickers} valor={(i, j) => calc.corr[i][j]} cor={(v) => diverging(v)} formato={(v) => num(v, 2)} mostrarValores={tickers.length <= 10} larguraRotulo={64} alturaCelula={tickers.length > 10 ? 22 : 30} />
        </Card>
        <Card className="c5" titulo={c.piores} sub={c.pioresSub}>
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
                  <td>{date(d.data)}</td>
                  <td className="direita"><Var x={d.r} casas={2} /></td>
                  <td className="direita"><Var x={d.ibov} casas={2} /></td>
                  <td className="direita baixa">{currency(d.r * total, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cartao-nota">{c.pioresNota(pct(calc.volHist))}</p>
        </Card>
      </div>
    </>
  )
}
