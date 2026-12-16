import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Cartao, Estado, Kpi, SeloFonte, SeloSimulado, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { BarrasH, LinhasXY } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { COR_BENCHMARK, SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, data, mesAno, moedaCompacta, num, pct } from '../lib/formato'
import { base100, inicioPeriodo, PERIODOS, pontos, soma, type Periodo } from '../lib/series'

const NOMES: Record<string, string> = {
  IBOV: 'Ibovespa', CDI: 'CDI', SMLL: 'Small caps (SMAL11)', IDIV: 'Dividendos (DIVO11)', SP500_BRL: 'S&P 500 em R$ (IVVB11)', OURO: 'Ouro (GOLD11)',
}

export default function VisaoGeral() {
  const estado = useTabelas([
    'mercado/painel', 'mercado/benchmarks', 'mercado/setores', 'mercado/curva', 'wealth/auc_mensal', 'quant/estrategias',
  ])
  return (
    <>
      <Cabecalho
        titulo="Visão geral"
        descricao="Fechamento do mercado brasileiro na data-base, juros, setores e um resumo das áreas de assessoria e do laboratório."
      />
      <Estado estado={estado}>{([painel, bench, setores, curva, auc, estr]) => <Conteudo {...{ painel, bench, setores, curva, auc, estr }} />}</Estado>
    </>
  )
}

function Conteudo(p: { painel: Linha[]; bench: Linha[]; setores: Linha[]; curva: Linha[]; auc: Linha[]; estr: Linha[] }) {
  const nav = useNavigate()
  const [periodo, setPeriodo] = useState<Periodo>('3a')
  const ult = p.bench[p.bench.length - 1]
  const base = ult.data as string

  const ultimo = (col: string, desde?: string) => {
    const linhas = p.bench.filter((l) => l[col] !== null && (!desde || l.data <= desde))
    return linhas[linhas.length - 1]?.[col] as number | undefined
  }
  const ibov = ultimo('IBOV')!
  const ibovOntem = p.bench.filter((l) => l.IBOV !== null).slice(-2)[0].IBOV as number
  const um = inicioPeriodo(base, '1a')
  const ibov12 = ibov / ultimo('IBOV', um)! - 1
  const cdi12 = ultimo('CDI')! / ultimo('CDI', um)! - 1
  const usd = ultimo('USD')!
  const usd12 = usd / ultimo('USD', um)! - 1

  const acoes = p.painel.filter((l) => l.classe === 'acao' && l.negociado_na_data_base)
  const acimaMm200 = acoes.filter((l) => l.fechamento > l.mm200).length / acoes.length
  const altas = acoes.filter((l) => l.retorno_dia > 0).length

  const series = useMemo<SerieLW[]>(() => {
    const desde = inicioPeriodo(base, periodo)
    return Object.keys(NOMES).map((k) => ({
      nome: NOMES[k],
      cor: COR_BENCHMARK[k],
      pontos: base100(pontos(p.bench, 'data', k), desde),
    }))
  }, [p.bench, periodo, base])

  const movers = [...acoes].sort((a, b) => b.retorno_dia - a.retorno_dia)
  const itemMover = (l: Linha) => ({
    rotulo: l.ticker,
    valor: l.retorno_dia,
    aoClicar: () => nav(`/ativo/${l.ticker}`),
    detalhe: (
      <>
        <div className="dica-titulo">{l.nome}</div>
        <div>Fechamento R$ {num(l.fechamento)}</div>
      </>
    ),
  })

  const rotulos = ['data-base', '6 meses', '12 meses']
  const curvas = rotulos.map((r, i) => {
    const linhas = p.curva.filter((l) => l.rotulo === r && l.taxa_nominal !== null)
    return {
      nome: r === 'data-base' ? `Hoje (${data(linhas[0]?.data)})` : `${r} atrás`,
      cor: SERIES[i],
      tracejada: i > 0,
      pontos: linhas.map((l) => ({ x: l.prazo_anos, y: l.taxa_nominal })),
    }
  })
  const di1 = p.curva.find((l) => l.rotulo === 'data-base' && l.prazo_anos === 2)?.taxa_nominal

  const total = p.auc.filter((l) => l.id_equipe === 'TOTAL')
  const t12 = total.slice(-12)
  const aucFinal = t12[t12.length - 1]
  const principal = p.estr.find((l) => l.principal)
  const ibovEstr = p.estr.find((l) => l.estrategia === 'ibovespa')
  const melhor = [...p.estr].filter((l) => l.estrategia.startsWith('meta') || l.estrategia.startsWith('primario')).sort((a, b) => b.sharpe - a.sharpe)[0]

  return (
    <>
      <div className="linha-kpis">
        <Kpi rotulo="Ibovespa" valor={num(ibov, 0)} detalhe={<><Var x={ibov / ibovOntem - 1} /> no dia, <Var x={ibov12} /> em 12m</>} />
        <Kpi rotulo="CDI 12 meses" valor={pct(cdi12, 2)} detalhe="acumulado, base 252" />
        <Kpi rotulo="Pré 2 anos" valor={pct(di1, 2)} detalhe="curva prefixada do Tesouro" />
        <Kpi rotulo="Dólar" valor={'R$ ' + num(usd, 3)} detalhe={<><Var x={usd12} /> em 12m</>} />
        <Kpi rotulo="Ações acima da MM200" valor={pct(acimaMm200, 0)} detalhe={`${altas} de ${acoes.length} subiram no dia`} />
      </div>

      <div className="grade">
        <Cartao
          className="c8"
          titulo="Classes de ativos"
          sub="Base 100 no início do período, em reais"
          acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} rotulo="Período" />}
          nota={<>Fonte: B3 (ETFs usados como proxy de cada classe, retorno total calculado do COTAHIST), Yahoo Finance (nível do Ibovespa), BCB (CDI e dólar). <SeloFonte fonte="dados reais" /></>}
        >
          <GraficoSerie series={series} altura={330} formato={(v) => num(v, 1)} />
        </Cartao>

        <Cartao className="c4" titulo="Maiores variações do dia" sub={`Ações do universo, ${data(base)}`}>
          <BarrasH itens={[...movers.slice(0, 6), ...movers.slice(-6)].map(itemMover)} corPorSinal formato={(v) => pct(v, 1, true)} larguraRotulo={56} alturaLinha={26} />
        </Cartao>

        <Cartao className="c6" titulo="Setores em 12 meses" sub="Retorno mediano das ações de cada setor">
          <BarrasH
            itens={[...p.setores]
              .sort((a, b) => b.retorno_12m_mediana - a.retorno_12m_mediana)
              .map((s) => ({
                rotulo: s.setor,
                valor: s.retorno_12m_mediana,
                detalhe: (
                  <>
                    <div className="dica-titulo">{s.setor}</div>
                    <div>{s.ativos} ações, valor de mercado R$ {compacto(s.valor_mercado)}</div>
                    <div>P/L mediano {num(s.p_l_mediano, 1)}, DY mediano {pct(s.dy_mediano)}</div>
                  </>
                ),
              }))}
            corPorSinal
            formato={(v) => pct(v, 1, true)}
            larguraRotulo={170}
          />
        </Cartao>

        <Cartao className="c6" titulo="Curva prefixada" sub="Taxa nominal por prazo, hoje e meses atrás" acoes={<Link className="botao fantasma" to="/macro">Macro e juros</Link>}>
          <LinhasXY series={curvas} formatoX={(v) => num(v, Number.isInteger(v) ? 0 : 1) + 'a'} formatoY={(v) => pct(v, 1)} rotuloX="prazo em anos" altura={250} />
        </Cartao>

        <Cartao
          className="c6"
          titulo={<>Operação de assessoria <SeloSimulado /></>}
          sub={`Base de clientes simulada, ${mesAno(aucFinal.mes)}`}
          acoes={<Link className="botao fantasma" to="/wealth">Abrir</Link>}
        >
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">AUC</div><div className="destaque-numero num">{moedaCompacta(aucFinal.auc_final, 2)}</div></div>
            <div><div className="kpi-rotulo">Captação líquida 12m</div><div className="destaque-numero num">{moedaCompacta(soma(t12.map((l) => l.captacao_liquida)))}</div></div>
            <div><div className="kpi-rotulo">Clientes ativos</div><div className="destaque-numero num">{aucFinal.clientes_ativos.toLocaleString('pt-BR')}</div></div>
          </div>
        </Cartao>

        <Cartao className="c6" titulo="Laboratório quant" sub="Fora da amostra desde 2018, com custos" acoes={<Link className="botao fantasma" to="/laboratorio">Abrir</Link>}>
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">Sharpe da estratégia principal</div><div className="destaque-numero num">{num(principal?.sharpe, 2)}</div></div>
            <div><div className="kpi-rotulo">Melhor variante (Sharpe e DSR)</div><div className="destaque-numero num">{num(melhor?.sharpe, 2)} <span className="fraco" style={{ fontSize: 14 }}>({pct(melhor?.dsr, 0)})</span></div></div>
            <div><div className="kpi-rotulo">Ibovespa no período</div><div className="destaque-numero num">{num(ibovEstr?.sharpe, 2)}</div></div>
          </div>
          <p className="cartao-nota">Nenhuma variante passa em 95% no Deflated Sharpe: o resultado está dentro do que se espera do acaso dado o número de tentativas.</p>
        </Cartao>
      </div>
    </>
  )
}
