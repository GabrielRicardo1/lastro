import { useMemo, useState } from 'react'
import { Cartao, Estado, Kpi, Segmentado, Var } from '../componentes/base'
import { GraficoSerie, type SerieLW } from '../componentes/graficos/Serie'
import { LinhasXY, MapaCalor } from '../componentes/graficos/svg'
import { Cabecalho } from '../componentes/Layout'
import { useI18n } from '../i18n/contexto'
import { cat } from '../i18n/estado'
import { corRetorno, NEUTRO, SERIES } from '../lib/cores'
import { useTabelas, type Linha } from '../lib/dados'
import { data, mesNumerico, moeda, num, pct, pp } from '../lib/formato'
import { agrupar, base100, inicioPeriodo, PERIODOS, pontos, quebrarBuracos, type Periodo } from '../lib/series'

type Taxa = 'taxa_nominal' | 'taxa_real' | 'inflacao_implicita'
const TAXAS: Taxa[] = ['taxa_nominal', 'taxa_real', 'inflacao_implicita']

export default function Macro() {
  const { t } = useI18n()
  const estado = useTabelas(['mercado/curva', 'mercado/curva_historico', 'mercado/focus', 'mercado/macro_mensal', 'mercado/classes_por_ano', 'mercado/globais'])
  return (
    <>
      <Cabecalho
        titulo={t.layout.titulos.macro}
        descricao={t.macro.descricao}
      />
      <Estado estado={estado}>{([curva, hist, focus, macro, classes, globais]) => <Conteudo {...{ curva, hist, focus, macro, classes, globais }} />}</Estado>
    </>
  )
}

function Conteudo(p: { curva: Linha[]; hist: Linha[]; focus: Linha[]; macro: Linha[]; classes: Linha[]; globais: Linha[] }) {
  const [taxa, setTaxa] = useState<Taxa>('taxa_nominal')
  const [taxaHist, setTaxaHist] = useState<Taxa>('taxa_nominal')
  const { t } = useI18n()
  const m = t.macro
  const taxas = TAXAS.map((valor) => ({ valor, rotulo: m.taxas[valor] }))

  const ROTULOS = ['data-base', '1 mês', '6 meses', '12 meses', '24 meses'] // i18n-ignore (chaves dos dados)
  const curvas = ROTULOS.map((r, i) => {
    const ls = p.curva.filter((l) => l.rotulo === r && l[taxa] !== null)
    return {
      nome: r === 'data-base' ? t.comum.hoje(data(ls[0]?.data)) : t.comum.atras[r] ?? r,
      cor: SERIES[i],
      tracejada: i > 0,
      pontos: ls.map((l) => ({ x: l.prazo_anos, y: l[taxa] })),
    }
  }).filter((c) => c.pontos.length)

  const porPrazo = agrupar(p.hist, (l) => String(l.prazo_anos))
  const prazos = [...porPrazo.keys()].sort((a, b) => +a - +b)
  const histSeries: SerieLW[] = prazos.map((pz, i) => ({ nome: m.anos(pz), cor: SERIES[i], pontos: quebrarBuracos(pontos(porPrazo.get(pz)!, 'data', taxaHist)) }))
  // o vértice de 10 anos só existe quando o Tesouro Direto oferece prefixado tão longo (metade
  // do histórico); a inclinação usa o vértice mais longo com cobertura de pelo menos 90%
  const cobertura = (pz: string) => pontos(porPrazo.get(pz) ?? [], 'data', 'taxa_nominal').length
  const longo = [...prazos].reverse().find((pz) => cobertura(pz) >= 0.9 * cobertura(prazos[0])) ?? prazos[prazos.length - 1]
  const inclinacao = useMemo(() => {
    const curto = new Map(pontos(porPrazo.get(prazos[0]) ?? [], 'data', 'taxa_nominal').map((x) => [x.time, x.value]))
    return pontos(porPrazo.get(longo) ?? [], 'data', 'taxa_nominal')
      .filter((x) => curto.has(x.time))
      .map((x) => ({ time: x.time, value: x.value - curto.get(x.time)! }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.hist])

  const hoje = (pz: number, k: Taxa) => p.curva.find((l) => l.rotulo === 'data-base' && l.prazo_anos === pz)?.[k] as number | undefined
  const ultMacro = p.macro[p.macro.length - 1]

  return (
    <>
      <div className="linha-kpis">
        <Kpi rotulo={m.selicMeta} valor={num(ultMacro.selic_meta_fim, 2) + '%'} detalhe={m.fimDe(mesNumerico(ultMacro.mes))} />
        <Kpi rotulo={m.ipca12} valor={pct(ultMacro.ipca_12m, 2)} detalhe={m.noMes(pct(ultMacro.ipca, 2))} />
        <Kpi rotulo={m.pre2} valor={pct(hoje(2, 'taxa_nominal'), 2)} detalhe={m.real(pct(hoje(2, 'taxa_real'), 2))} />
        <Kpi rotulo={m.pre10} valor={pct(hoje(10, 'taxa_nominal'), 2)} detalhe={m.real(pct(hoje(10, 'taxa_real'), 2))} />
        <Kpi rotulo={m.implicita5} valor={pct(hoje(5, 'inflacao_implicita'), 2)} detalhe={m.implicitaDetalhe} />
      </div>
      <div className="grade">
        <Cartao
          className="c6"
          titulo={m.estrutura}
          sub={m.estruturaSub}
          acoes={<Segmentado opcoes={taxas} valor={taxa} onChange={setTaxa} />}
          nota={m.estruturaNota}
        >
          <LinhasXY series={curvas} formatoX={(v) => num(v, Number.isInteger(v) ? 0 : 1) + t.comum.sufixoAnos} formatoY={(v) => pct(v, 1)} rotuloX={t.comum.prazoAnos} altura={300} />
        </Cartao>
        <Cartao className="c6" titulo={m.vertices} acoes={<Segmentado opcoes={taxas} valor={taxaHist} onChange={setTaxaHist} />}>
          <GraficoSerie series={histSeries} altura={300} formato={(v) => pct(v, 2)} />
        </Cartao>
        <Cartao className="c12" titulo={m.inclinacao(longo, prazos[0])} sub={m.inclinacaoSub}>
          <GraficoSerie series={[{ nome: m.inclinacaoSerie, cor: SERIES[0], tipo: 'base', pontos: inclinacao }]} altura={200} formato={(v) => pp(v, 2)} legenda={false} />
        </Cartao>

        <Focus focus={p.focus} />
        <MacroMensal macro={p.macro} />
        <Classes classes={p.classes} />
        <Globais globais={p.globais} />
      </div>
    </>
  )
}

const INDICADORES = ['Selic', 'IPCA', 'Câmbio', 'PIB Total'] // i18n-ignore (chaves dos dados)

function Focus({ focus }: { focus: Linha[] }) {
  const [ind, setInd] = useState('Selic')
  const { t } = useI18n()
  const m = t.macro
  const linhas = focus.filter((l) => l.indicador === ind)
  const anos = [...new Set(linhas.map((l) => l.ano_referencia as number))].sort()
  const fmt = ind === 'Câmbio' ? (v: number) => moeda(v, 2) : (v: number) => num(v, 2) + '%' // i18n-ignore (chave dos dados)
  const series: SerieLW[] = anos.map((a, i) => ({ nome: String(a), cor: SERIES[i], pontos: pontos(linhas.filter((l) => l.ano_referencia === a), 'data', 'mediana') }))
  const ult = anos.map((a) => linhas.filter((l) => l.ano_referencia === a).pop())
  return (
    <Cartao
      className="c7"
      titulo={m.focus}
      sub={m.focusSub}
      acoes={<Segmentado opcoes={INDICADORES.map((i) => ({ valor: i, rotulo: m.indicadores[i] ?? i }))} valor={ind} onChange={setInd} />}
      nota={
        <>
          {m.focusNota}{' '}
          {ult.map((u, i) => u && <span key={i}>{m.focusLeitura(String(u.ano_referencia), fmt(u.mediana), String(u.respondentes))}{i < ult.length - 1 ? '; ' : '.'}</span>)}
        </>
      }
    >
      <GraficoSerie series={series} altura={280} formato={fmt} />
    </Cartao>
  )
}

function MacroMensal({ macro }: { macro: Linha[] }) {
  const { t } = useI18n()
  const m = t.macro
  const series = useMemo<SerieLW[]>(() => {
    const real: { time: string; value: number }[] = []
    for (let i = 11; i < macro.length; i++) {
      const janela = macro.slice(i - 11, i + 1)
      if (janela.some((l) => l.cdi_mes === null)) continue
      const cdi12 = janela.reduce((a, l) => a * (1 + l.cdi_mes), 1) - 1
      if (macro[i].ipca_12m !== null) real.push({ time: macro[i].mes, value: (1 + cdi12) / (1 + macro[i].ipca_12m) - 1 })
    }
    return [
      { nome: m.selicMeta, cor: SERIES[0], pontos: pontos(macro, 'mes', 'selic_meta_fim').map((x) => ({ ...x, value: x.value / 100 })) },
      { nome: m.ipca12m, cor: SERIES[1], pontos: pontos(macro, 'mes', 'ipca_12m') },
      { nome: m.juroReal, cor: SERIES[2], pontos: real },
    ]
  }, [macro, m])
  return (
    <Cartao className="c5" titulo={m.politica} sub={m.politicaSub} nota={m.politicaNota}>
      <GraficoSerie series={series} altura={280} formato={(v) => pct(v, 1)} />
    </Cartao>
  )
}

function Classes({ classes }: { classes: Linha[] }) {
  const { t } = useI18n()
  const m = t.macro
  const bms = [...new Set(classes.map((l) => l.benchmark as string))]
  const anos = [...new Set(classes.map((l) => l.ano as number))].sort()
  const idx = new Map(classes.map((l) => [`${l.benchmark}|${l.ano}`, l]))
  const parcial = classes.find((l) => l.ano_parcial)?.ano
  // ordena pelo retorno acumulado no período
  const acum = (b: string) => anos.reduce((a, y) => a * (1 + (idx.get(`${b}|${y}`)?.retorno ?? 0)), 1)
  const ordem = [...bms].sort((a, b) => acum(b) - acum(a))
  return (
    <Cartao
      className="c12"
      titulo={m.classes}
      sub={m.classesSub}
      nota={(parcial ? m.parcial(parcial) : '') + m.classesNota}
    >
      <MapaCalor
        linhas={ordem.map((b) => m.nomesClasse[b] ?? b)}
        colunas={anos.map(String)}
        valor={(i, j) => idx.get(`${ordem[i]}|${anos[j]}`)?.retorno ?? null}
        cor={(v) => corRetorno(v, 0.4)}
        formato={(v) => pct(v, 0)}
        mostrarValores
        rotuloColuna={(c) => (+c === parcial ? c + '*' : c)}
        larguraRotulo={120}
        alturaCelula={28}
      />
    </Cartao>
  )
}

function Globais({ globais }: { globais: Linha[] }) {
  const porCodigo = useMemo(() => agrupar(globais, (l) => l.codigo), [globais])
  const meta = [...porCodigo].map(([codigo, ls]) => ({ codigo, nome: ls[0].nome as string, grupo: ls[0].grupo as string, moeda: ls[0].moeda as string }))
  const precos = meta.filter((m) => m.grupo !== 'volatilidade' && m.grupo !== 'juros_global')
  const [sel, setSel] = useState<string[]>(['^BVSP', '^GSPC', '^IXIC', '^STOXX50E', 'GC=F'])
  const [periodo, setPeriodo] = useState<Periodo>('3a')
  const { t } = useI18n()
  const m = t.macro
  const ultima = globais.reduce((a, l) => (l.data > a ? l.data : a), '')
  const desde = inicioPeriodo(ultima, periodo)
  const series: SerieLW[] = sel.map((c, i) => ({ nome: cat(meta.find((x) => x.codigo === c)?.nome) ?? c, cor: SERIES[i], pontos: base100(pontos(porCodigo.get(c) ?? [], 'data', 'fechamento'), desde) }))
  const nivel = (c: string, cor: string, f: (v: number) => string): SerieLW[] => [{ nome: c, cor, pontos: pontos(porCodigo.get(c) ?? [], 'data', 'fechamento').filter((x) => x.time >= desde), formato: f }]
  const tabela = precos.map((m) => {
    const pts = pontos(porCodigo.get(m.codigo) ?? [], 'data', 'fechamento')
    const ult = pts[pts.length - 1]
    const antes = (d: string) => pts.filter((x) => x.time <= d).pop()?.value
    return { ...m, ult: ult?.value, r1a: ult && antes(inicioPeriodo(ult.time, '1a')) ? ult.value / antes(inicioPeriodo(ult.time, '1a'))! - 1 : null }
  })
  const alternar = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : s.length >= SERIES.length ? s : [...s, c]))
  return (
    <>
      <Cartao
        className="c8"
        titulo={m.globais}
        sub={m.globaisSub}
        acoes={<Segmentado opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />}
        nota={m.globaisNota}
      >
        <GraficoSerie series={series} altura={300} formato={(v) => num(v, 1)} />
      </Cartao>
      <Cartao className="c4" titulo={m.em12}>
        <table className="tabela">
          <tbody>
            {tabela.map((g) => (
              <tr key={g.codigo} className="clicavel" onClick={() => alternar(g.codigo)}>
                <td>
                  <span className="com-marcador">
                    <i className="marcador" style={{ background: sel.includes(g.codigo) ? SERIES[sel.indexOf(g.codigo)] : 'transparent', border: `1px solid ${sel.includes(g.codigo) ? 'transparent' : NEUTRO}` }} />
                    {cat(g.nome)}
                  </span>
                </td>
                <td className="direita fraco">{cat(g.moeda)}</td>
                <td className="direita"><Var x={g.r1a} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
      <Cartao className="c6" titulo={m.vix} sub={m.vixSub}>
        <GraficoSerie series={nivel('^VIX', SERIES[4], (v) => num(v, 1))} altura={200} legenda={false} formato={(v) => num(v, 1)} />
      </Cartao>
      <Cartao className="c6" titulo={m.treasury} sub={m.treasurySub}>
        <GraficoSerie series={nivel('^TNX', SERIES[5], (v) => num(v, 2) + '%')} altura={200} legenda={false} formato={(v) => num(v, 2) + '%'} />
      </Cartao>
    </>
  )
}
