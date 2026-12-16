import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Cartao, Carregando, Estado, Segmentado, Var, Vazio } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { Tabela, type Coluna } from '../componentes/Tabela'
import { divergente, NEUTRO, SERIES } from '../lib/cores'
import { useTabela, useTabelas, type Linha } from '../lib/dados'
import {
  acumular, alinhar, beta, cagr, correlacao, esHistorico, maxDrawdown, retornos, serieDrawdown, sharpe, varHistorico, volAnual,
} from '../lib/estatistica'
import { compacto, num, pct } from '../lib/formato'
import { inicioPeriodo, PERIODOS, pontos, paraMapa, precoAjustado, useAtivos, type Periodo } from '../lib/series'

const MAX = 5
const REFERENCIA = '#8b95a7'

export default function Comparador() {
  const [params, setParams] = useSearchParams()
  const tickers = (params.get('t') ?? '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean).slice(0, MAX)
  const painel = useTabela('mercado/painel')
  const definir = (lista: string[]) => setParams(lista.length ? { t: lista.join(',') } : {}, { replace: true })

  return (
    <>
      <Cabecalho
        titulo="Comparador de ativos"
        descricao="Até cinco ativos lado a lado: retorno total, risco, correlação e fundamentos, todos na mesma janela de datas."
      />
      <Estado estado={painel}>
        {(pn) => <Seletor painel={pn} tickers={tickers} definir={definir} />}
      </Estado>
      {tickers.length === 0 ? (
        <Cartao>
          <Vazio texto="Escolha ativos acima, ou comece por um destes pares." />
          <div className="filtros" style={{ justifyContent: 'center' }}>
            {[['PETR4', 'PRIO3', 'VALE3'], ['ITUB4', 'BBDC4', 'BBAS3', 'BPAC11'], ['WEGE3', 'RAIL3', 'SUZB3'], ['HGLG11', 'KNRI11', 'XPLG11'], ['BOVA11', 'IVVB11', 'GOLD11']].map((g) => (
              <button key={g.join()} className="botao" onClick={() => definir(g)}>
                {g.join(' · ')}
              </button>
            ))}
          </div>
        </Cartao>
      ) : (
        painel.dados && <Comparacao tickers={tickers} painel={painel.dados} />
      )}
    </>
  )
}

function Seletor(props: { painel: Linha[]; tickers: string[]; definir: (l: string[]) => void }) {
  const [texto, setTexto] = useState('')
  const validos = new Set(props.painel.map((l) => l.ticker))
  const adicionar = () => {
    const t = texto.trim().toUpperCase()
    if (validos.has(t) && !props.tickers.includes(t) && props.tickers.length < MAX) props.definir([...props.tickers, t])
    setTexto('')
  }
  return (
    <div className="filtros" style={{ marginBottom: 16 }}>
      {props.tickers.map((t, i) => (
        <span key={t} className="ficha">
          <i className="marcador" style={{ background: SERIES[i] }} />
          <Link to={`/ativo/${t}`} className="ticker">{t}</Link>
          <button aria-label={`Remover ${t}`} onClick={() => props.definir(props.tickers.filter((x) => x !== t))}>×</button>
        </span>
      ))}
      {props.tickers.length < MAX && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            adicionar()
          }}
          className="filtros"
        >
          <input className="campo" list="lista-tickers" placeholder="Adicionar ativo" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <datalist id="lista-tickers">
            {props.painel.map((l) => (
              <option key={l.ticker} value={l.ticker}>{l.nome}</option>
            ))}
          </datalist>
          <button className="botao" type="submit">Adicionar</button>
        </form>
      )}
    </div>
  )
}

function Comparacao({ tickers, painel }: { tickers: string[]; painel: Linha[] }) {
  const { pacotes, faltando, carregando } = useAtivos(tickers)
  const bench = useTabelas(['mercado/benchmarks'])
  const [periodo, setPeriodo] = useState<Periodo>('3a')

  const calc = useMemo(() => {
    if (!bench.dados || !pacotes.length) return null
    const b = bench.dados[0]
    const ordem = tickers.filter((t) => pacotes.some((p) => p.ticker === t))
    const precos = ordem.map((t) => precoAjustado(pacotes.find((p) => p.ticker === t)!))
    const ibov = paraMapa(pontos(b, 'data', 'IBOV'))
    const cdi = paraMapa(pontos(b, 'data', 'CDI'))
    const ultima = [...precos[0].keys()].sort().pop()!
    const { datas, valores } = alinhar([...precos, ibov, cdi], inicioPeriodo(ultima, periodo))
    if (datas.length < 30) return { ordem, curto: true as const }
    const rets = valores.map(retornos)
    const rIbov = rets[ordem.length], rCdi = rets[ordem.length + 1]
    const metricas = ordem.map((t, i) => {
      const niv = valores[i], r = rets[i]
      return {
        ticker: t,
        cor: SERIES[tickers.indexOf(t)],
        retorno: niv[niv.length - 1] / niv[0] - 1,
        cagr: cagr(niv, r.length),
        vol: volAnual(r),
        sharpe: sharpe(r, rCdi),
        mdd: maxDrawdown(niv),
        beta: beta(r, rIbov),
        corr: correlacao(r, rIbov),
        var99: varHistorico(r, 0.99),
        es975: esHistorico(r, 0.975),
      }
    })
    const ib = valores[ordem.length]
    metricas.push({
      ticker: 'Ibovespa', cor: REFERENCIA, retorno: ib[ib.length - 1] / ib[0] - 1, cagr: cagr(ib, rIbov.length), vol: volAnual(rIbov),
      sharpe: sharpe(rIbov, rCdi), mdd: maxDrawdown(ib), beta: 1, corr: 1, var99: varHistorico(rIbov, 0.99), es975: esHistorico(rIbov, 0.975),
    })
    const nomes = [...ordem, 'Ibovespa']
    const corr = nomes.map((_, i) => nomes.map((_, j) => correlacao(rets[i], rets[j])))
    const serie = (i: number, transf: (n: number[]) => number[]) => {
      const v = transf(valores[i])
      return datas.map((d, k) => ({ time: d, value: v[k] }))
    }
    const norm: SerieLW[] = [
      ...ordem.map((t, i) => ({ nome: t, cor: SERIES[tickers.indexOf(t)], pontos: serie(i, (n) => n.map((x) => (x / n[0]) * 100)) })),
      { nome: 'Ibovespa', cor: REFERENCIA, pontos: serie(ordem.length, (n) => n.map((x) => (x / n[0]) * 100)), tracejada: true, largura: 1 },
      { nome: 'CDI', cor: NEUTRO, pontos: serie(ordem.length + 1, (n) => acumular(retornos(n), 100)), largura: 1 },
    ]
    const dd: SerieLW[] = ordem.map((t, i) => ({ nome: t, cor: SERIES[tickers.indexOf(t)], pontos: serie(i, serieDrawdown), largura: 1 }))
    return { ordem, curto: false as const, metricas, nomes, corr, norm, dd, dias: datas.length, desde: datas[0] }
  }, [bench.dados, pacotes, tickers, periodo])

  if (carregando || !bench.dados) return <Carregando />
  if (!calc) return <Vazio texto="Nenhum dos ativos foi encontrado." />
  if (calc.curto) return <Vazio texto="Período em comum curto demais; escolha uma janela maior ou ativos com mais histórico." />

  const cols: Coluna[] = [
    { chave: 'ticker', titulo: 'Ativo', render: (l) => <span className="com-marcador"><i className="marcador" style={{ background: l.cor }} /><span className="ticker">{l.ticker}</span></span> },
    { chave: 'retorno', titulo: 'Retorno', numero: true, render: (l) => <Var x={l.retorno} /> },
    { chave: 'cagr', titulo: 'Ao ano', numero: true, render: (l) => <Var x={l.cagr} /> },
    { chave: 'vol', titulo: 'Volatilidade', numero: true, render: (l) => pct(l.vol) },
    { chave: 'sharpe', titulo: 'Sharpe', numero: true, dica: 'Excesso sobre o CDI, anualizado', render: (l) => num(l.sharpe, 2) },
    { chave: 'mdd', titulo: 'Drawdown máx.', numero: true, render: (l) => <span className="baixa">{pct(l.mdd)}</span> },
    { chave: 'beta', titulo: 'Beta', numero: true, render: (l) => num(l.beta, 2) },
    { chave: 'corr', titulo: 'Correl. Ibov', numero: true, render: (l) => num(l.corr, 2) },
    { chave: 'var99', titulo: 'VaR 99% 1d', numero: true, dica: 'Histórico, na janela escolhida', render: (l) => pct(l.var99, 2) },
    { chave: 'es975', titulo: 'ES 97,5%', numero: true, render: (l) => pct(l.es975, 2) },
  ]
  const fund = calc.ordem.map((t) => painel.find((l) => l.ticker === t)!).filter(Boolean)
  const linhasFund: { nome: string; f: (l: Linha) => string }[] = [
    { nome: 'Setor', f: (l) => l.setor ?? '-' },
    { nome: 'Valor de mercado', f: (l) => compacto(l.valor_mercado) },
    { nome: 'P/L', f: (l) => num(l.p_l, 1) },
    { nome: 'P/VP', f: (l) => num(l.p_vp, 2) },
    { nome: 'EV/EBITDA', f: (l) => num(l.ev_ebitda, 1) },
    { nome: 'Dividend yield 12m', f: (l) => pct(l.dy_12m) },
    { nome: 'ROE', f: (l) => pct(l.roe) },
    { nome: 'Margem líquida', f: (l) => pct(l.margem_liquida) },
    { nome: 'Dív. líquida / EBITDA', f: (l) => num(l.divida_liquida_ebitda, 2) },
    { nome: 'Volume médio 21d', f: (l) => 'R$ ' + compacto(l.volume_medio_21d) },
  ]

  return (
    <div className="grade">
      {faltando.length > 0 && <div className="c12 aviso-simulado">Não encontrados: {faltando.join(', ')}</div>}
      <Cartao
        className="c12"
        titulo="Retorno total no período"
        sub={`Base 100, preço ajustado, ${calc.dias} pregões em comum`}
        acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}
        nota="Referências em cinza: Ibovespa tracejado e CDI em linha fina."
      >
        <GraficoSerie series={calc.norm} altura={340} formato={(v) => num(v, 1)} />
      </Cartao>
      <Cartao className="c12" titulo="Métricas na janela">
        <Tabela linhas={calc.metricas} colunas={cols} />
      </Cartao>
      <Cartao className="c7" titulo="Distância do topo" sub="Drawdown de cada ativo">
        <GraficoSerie series={calc.dd} altura={260} formato={(v) => pct(v, 1)} />
      </Cartao>
      <Cartao className="c5" titulo="Correlação dos retornos diários">
        <MapaCalor
          linhas={calc.nomes}
          colunas={calc.nomes}
          valor={(i, j) => calc.corr[i][j]}
          cor={(v) => divergente(v)}
          formato={(v) => num(v, 2)}
          mostrarValores
          larguraRotulo={70}
          alturaCelula={34}
        />
      </Cartao>
      {fund.some((l) => l.classe === 'acao') && (
        <Cartao className="c12" titulo="Fundamentos na data-base">
          <div className="tabela-envoltorio">
            <table className="tabela">
              <thead>
                <tr>
                  <th />
                  {fund.map((l) => (
                    <th key={l.ticker} className="direita">{l.ticker}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhasFund.map((lf) => (
                  <tr key={lf.nome}>
                    <td className="medio">{lf.nome}</td>
                    {fund.map((l) => (
                      <td key={l.ticker} className="direita">{lf.f(l)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Cartao>
      )}
    </div>
  )
}
