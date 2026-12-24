import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Cartao, Estado, Kpi, SeloFonte, SeloSimulado, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { BarrasH, LinhasXY } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { COR_BENCHMARK, SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { compacto, data, inteiro, mesAno, moedaCompacta, num, pct } from '../lib/formato'
import { base100, inicioPeriodo, PERIODOS, pontos, soma, type Periodo } from '../lib/series'

const BENCHMARKS = ['IBOV', 'CDI', 'SMLL', 'IDIV', 'SP500_BRL', 'OURO']

export default function VisaoGeral() {
  const { t } = useI18n()
  const estado = useTabelas([
    'mercado/painel', 'mercado/benchmarks', 'mercado/setores', 'mercado/curva', 'wealth/auc_mensal', 'quant/estrategias',
  ])
  return (
    <>
      <Cabecalho
        titulo={t.visao.titulo}
        descricao={t.visao.descricao}
      />
      <Estado estado={estado}>{([painel, bench, setores, curva, auc, estr]) => <Conteudo {...{ painel, bench, setores, curva, auc, estr }} />}</Estado>
    </>
  )
}

function Conteudo(p: { painel: Linha[]; bench: Linha[]; setores: Linha[]; curva: Linha[]; auc: Linha[]; estr: Linha[] }) {
  const nav = useNavigate()
  const { t } = useI18n()
  const v = t.visao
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
    return BENCHMARKS.map((k) => ({
      nome: v.nomes[k],
      cor: COR_BENCHMARK[k],
      pontos: base100(pontos(p.bench, 'data', k), desde),
    }))
  }, [p.bench, periodo, base, v])

  const movers = [...acoes].sort((a, b) => b.retorno_dia - a.retorno_dia)
  const itemMover = (l: Linha) => ({
    rotulo: l.ticker,
    valor: l.retorno_dia,
    aoClicar: () => nav(`/ativo/${l.ticker}`),
    detalhe: (
      <>
        <div className="dica-titulo">{l.nome}</div>
        <div>{v.fechamento(num(l.fechamento))}</div>
      </>
    ),
  })

  const rotulos = ['data-base', '6 meses', '12 meses'] // i18n-ignore (chaves dos dados)
  const curvas = rotulos.map((r, i) => {
    const linhas = p.curva.filter((l) => l.rotulo === r && l.taxa_nominal !== null)
    return {
      nome: r === 'data-base' ? t.comum.hoje(data(linhas[0]?.data)) : t.comum.atras[r] ?? r,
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
        <Kpi rotulo={v.ibovespa} valor={num(ibov, 0)} detalhe={<><Var x={ibov / ibovOntem - 1} /> {t.comum.noDia}, <Var x={ibov12} /> {t.comum.em12m}</>} />
        <Kpi rotulo={v.cdi12} valor={pct(cdi12, 2)} detalhe={v.cdi12Detalhe} />
        <Kpi rotulo={v.pre2} valor={pct(di1, 2)} detalhe={v.pre2Detalhe} />
        <Kpi rotulo={v.dolar} valor={'R$ ' + num(usd, 3)} detalhe={<><Var x={usd12} /> {t.comum.em12m}</>} />
        <Kpi rotulo={v.acimaMm200} valor={pct(acimaMm200, 0)} detalhe={v.subiram(altas, acoes.length)} />
      </div>

      <div className="grade">
        <Cartao
          className="c8"
          titulo={v.classes}
          sub={v.classesSub}
          acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} rotulo={t.comum.periodo} />}
          nota={<>{v.classesNota} <SeloFonte fonte={t.comum.dadosReais} /></>}
        >
          <GraficoSerie series={series} altura={330} formato={(v) => num(v, 1)} />
        </Cartao>

        <Cartao className="c4" titulo={v.movers} sub={v.moversSub(data(base))}>
          <BarrasH itens={[...movers.slice(0, 6), ...movers.slice(-6)].map(itemMover)} corPorSinal formato={(v) => pct(v, 1, true)} larguraRotulo={56} alturaLinha={26} />
        </Cartao>

        <Cartao className="c6" titulo={v.setores} sub={v.setoresSub}>
          <BarrasH
            itens={[...p.setores]
              .sort((a, b) => b.retorno_12m_mediana - a.retorno_12m_mediana)
              .map((s) => ({
                rotulo: cat(s.setor),
                valor: s.retorno_12m_mediana,
                detalhe: (
                  <>
                    <div className="dica-titulo">{cat(s.setor)}</div>
                    <div>{v.setorAcoes(s.ativos, compacto(s.valor_mercado))}</div>
                    <div>{v.setorMultiplos(num(s.p_l_mediano, 1), pct(s.dy_mediano))}</div>
                  </>
                ),
              }))}
            corPorSinal
            formato={(v) => pct(v, 1, true)}
            larguraRotulo={170}
          />
        </Cartao>

        <Cartao className="c6" titulo={v.curva} sub={v.curvaSub} acoes={<Link className="botao fantasma" to="/macro">{t.layout.telas.macro}</Link>}>
          <LinhasXY series={curvas} formatoX={(x) => num(x, Number.isInteger(x) ? 0 : 1) + t.comum.sufixoAnos} formatoY={(x) => pct(x, 1)} rotuloX={t.comum.prazoAnos} altura={250} />
        </Cartao>

        <Cartao
          className="c6"
          titulo={<>{v.assessoria} <SeloSimulado /></>}
          sub={v.assessoriaSub(mesAno(aucFinal.mes))}
          acoes={<Link className="botao fantasma" to="/wealth">{t.comum.abrir}</Link>}
        >
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">{v.auc}</div><div className="destaque-numero num">{moedaCompacta(aucFinal.auc_final, 2)}</div></div>
            <div><div className="kpi-rotulo">{v.captacao12}</div><div className="destaque-numero num">{moedaCompacta(soma(t12.map((l) => l.captacao_liquida)))}</div></div>
            <div><div className="kpi-rotulo">{v.clientesAtivos}</div><div className="destaque-numero num">{inteiro(aucFinal.clientes_ativos)}</div></div>
          </div>
        </Cartao>

        <Cartao className="c6" titulo={v.lab} sub={v.labSub} acoes={<Link className="botao fantasma" to="/laboratorio">{t.comum.abrir}</Link>}>
          <div className="linha-kpis" style={{ marginBottom: 0 }}>
            <div><div className="kpi-rotulo">{v.sharpePrincipal}</div><div className="destaque-numero num">{num(principal?.sharpe, 2)}</div></div>
            <div><div className="kpi-rotulo">{v.sharpeMelhor}</div><div className="destaque-numero num">{num(melhor?.sharpe, 2)} <span className="fraco" style={{ fontSize: 14 }}>DSR {pct(melhor?.dsr, 0)}</span></div></div>
            <div><div className="kpi-rotulo">{v.ibovPeriodo}</div><div className="destaque-numero num">{num(ibovEstr?.sharpe, 2)}</div></div>
          </div>
          <p className="cartao-nota">{v.labNota}</p>
        </Cartao>
      </div>
    </>
  )
}
