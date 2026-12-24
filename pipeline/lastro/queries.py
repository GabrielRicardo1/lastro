"""Read queries used by the static exporter and by the API.

One place for each number: the JSON served by the site and the API response
come from the same SQL, over the marts (consumo, core and quant). Nothing is
recomputed here beyond pivots and sampling.
"""

import pandas as pd
import psycopg

from . import db
from .config import BASE_DATE

# name -> (sql, description). Names become paths: mercado/painel -> mercado/painel.json.
# The descriptions are published in indice.json and stay in Portuguese.
DATASETS = {
    # ---- market (real public data)
    'mercado/painel': (
        'select * from consumo.equity_painel order by ticker',
        'Painel de ações, ETFs e FIIs na data-base: retornos, risco, técnica e múltiplos',
    ),
    'mercado/setores': (
        'select * from consumo.setor_desempenho order by valor_mercado desc nulls last',
        'Desempenho e múltiplos medianos por setor B3',
    ),
    'mercado/classes_por_ano': (
        'select * from consumo.classes_por_ano order by benchmark, ano',
        'Retorno anual de classes e benchmarks, com IPCA',
    ),
    'mercado/macro_mensal': (
        "select * from core.fato_macro_mensal where mes >= '2014-01-01' order by mes",
        'CDI, Selic meta, IPCA, IGP-M e câmbio mensais (BCB)',
    ),
    'mercado/focus': (
        """
        select indicador, data, ano_referencia, mediana, desvio_padrao, respondentes
        from staging.stg_bcb__focus
        where ano_referencia between extract(year from %(base)s::date) and extract(year from %(base)s::date) + 2
          and data between %(base)s::date - interval '3 years' and %(base)s::date
        order by indicador, ano_referencia, data""",
        'Expectativas Focus (mediana) para o ano corrente e os dois seguintes',
    ),
    'mercado/curva_historico': (
        """
        select data, prazo_anos, taxa_nominal, taxa_real, inflacao_implicita
        from core.fato_curva_juros
        where prazo_anos in (2, 5, 10) and extract(isodow from data) = 5
        order by data, prazo_anos""",
        'Vértices de 2, 5 e 10 anos da curva (toda sexta-feira)',
    ),
    'mercado/globais': (
        """
        select codigo, nome, grupo, moeda, data, fechamento
        from staging.stg_yahoo__global order by codigo, data""",
        'Índices e ativos globais (Yahoo Finance), só como contexto',
    ),
    'mercado/qualidade': (
        'select * from consumo.qualidade_conciliacao order by abs(diferenca_cagr) desc nulls last',
        'Conciliação do retorno total calculado com a B3 contra o ajustado do Yahoo',
    ),
    'mercado/proventos_recentes': (
        """
        select p.ticker, p.data_com, p.data_ex, p.tipos_provento, p.provento_por_acao, p.yield_evento
        from core.fato_provento p
        where p.data_ex > %(base)s::date - interval '12 months'
        order by p.data_ex desc""",
        'Proventos com data ex nos últimos 12 meses',
    ),
    # ---- wealth management (SIMULATED business)
    'wealth/auc_mensal': (
        'select * from consumo.wm_auc_mensal order by id_equipe, mes',
        'AUC mensal decomposto em captação, mercado e transferência interna (SIMULADO)',
    ),
    'wealth/alocacao_classe': (
        'select * from consumo.wm_alocacao_classe order by perfil, classe, mes',
        'Alocação por classe e perfil (SIMULADO)',
    ),
    'wealth/rentabilidade_perfil': (
        'select * from consumo.wm_rentabilidade_perfil order by perfil, mes',
        'Retorno ponderado pelo tempo por perfil contra o CDI (SIMULADO)',
    ),
    'wealth/segmento': (
        'select * from consumo.wm_segmento order by dimensao, grupo',
        'Resumo por segmento e perfil na data-base (SIMULADO)',
    ),
    'wealth/clientes': (
        """
        select id_cliente, id_assessor, perfil_suitability, segmento, faixa_patrimonio, auc,
               participacao_patrimonio, n_produtos, n_efetivo_produtos, hhi_classe, peso_rv, peso_risco,
               limite_risco, desenquadrado, distancia_modelo, twr_12m, excesso_cdi_12m, roa_12m
        from consumo.wm_cliente_carteira order by auc desc""",
        'Foto de cada carteira de cliente na data-base (SIMULADO)',
    ),
    'wealth/produtos': ('select * from core.dim_produto order by id_produto', 'Prateleira de produtos (SIMULADO)'),
    # ---- advisor BI (SIMULATED business)
    'bi/scorecard': (
        'select * from consumo.bi_scorecard_assessor order by ranking_geral',
        'Scorecard de 12 meses dos assessores ativos (SIMULADO)',
    ),
    'bi/assessor_mensal': (
        'select * from consumo.bi_assessor_mensal order by id_assessor, mes',
        'Decomposição do AUC e meta por assessor e mês (SIMULADO)',
    ),
    'bi/funil': (
        'select * from consumo.bi_funil order by trimestre, id_equipe, tipo',
        'Funil comercial por trimestre, equipe e tipo (SIMULADO)',
    ),
    'bi/pipeline': (
        'select * from consumo.bi_pipeline order by categoria, item',
        'Pipeline em aberto e motivos de perda (SIMULADO)',
    ),
    'bi/retencao': (
        'select * from consumo.bi_retencao order by safra, meses_desde_entrada',
        'Retenção por safra trimestral de clientes (SIMULADO)',
    ),
    'bi/assessores': ('select * from core.dim_assessor order by id_assessor', 'Assessores (SIMULADO)'),
    'bi/equipes': ('select * from core.dim_equipe order by id_equipe', 'Equipes (SIMULADO)'),
    # ---- quant lab (real market data)
    'quant/estrategias': (
        'select * from quant.estrategia_metricas order by sharpe desc nulls last',
        'Métricas das estratégias fora da amostra, com PSR e Sharpe deflacionado',
    ),
    'quant/curvas': (
        'select * from quant.estrategia_curva order by estrategia, data',
        'Curvas de capital das estratégias principais',
    ),
    'quant/grade_cruzamento': (
        'select * from quant.cruzamento_grade order by curto, longo',
        'Todas as combinações de médias testadas',
    ),
    'quant/validacao': (
        'select * from quant.experimento_validacao order by experimento, modelo, validacao, metrica, dobra',
        'Métricas por dobra: k-fold embaralhado x purgado x walk-forward',
    ),
    'quant/importancia': (
        'select * from quant.importancia_feature order by importancia_permutacao_auc desc',
        'Importância das features do meta-modelo',
    ),
    'quant/sinais': ('select * from quant.sinal_atual order by ticker', 'Foto técnica e probabilidade do meta-modelo'),
    'quant/var_backtest': (
        'select * from quant.var_backtest order by ticker, metodo, nivel',
        'Backtest de VaR: Kupiec, Christoffersen e zona de Basileia',
    ),
    'quant/fatores_mensal': ('select * from quant.fator_mensal order by mes', 'Retorno mensal dos fatores'),
    'quant/fatores_resumo': ('select * from quant.fator_resumo', 'Prêmio, volatilidade e estatística t dos fatores'),
    'quant/fatores_exposicao': (
        'select * from quant.fator_exposicao order by ticker',
        'Betas de cada ativo nos fatores',
    ),
    'quant/fatores_correlacao': ('select * from quant.fator_correlacao', 'Correlação entre os fatores'),
}


def dataset(name):
    sql, _ = DATASETS[name]
    return db.query(sql, {'base': BASE_DATE} if '%(base)s' in sql else None)


def benchmarks():
    df = db.query('select data, benchmark, nivel from core.fato_benchmark_diario order by data')
    return df.pivot(index='data', columns='benchmark', values='nivel').reset_index()


def curve_snapshots():
    """Full curve on the base date and on comparison dates (1, 6, 12 and 24 months earlier)."""
    return db.query(
        """
        with alvo as (
            select rotulo, (%(base)s::date - intervalo)::date as d
            from (values ('data-base', interval '0'), ('1 mês', interval '1 month'), ('6 meses', interval '6 months'),
                         ('12 meses', interval '12 months'), ('24 meses', interval '24 months')) v(rotulo, intervalo)
        ),
        escolhida as (
            select a.rotulo, (select max(data) from core.fato_curva_juros c where c.data <= a.d) as data
            from alvo a
        )
        select e.rotulo, c.*
        from escolhida e join core.fato_curva_juros c using (data)
        order by c.data desc, c.prazo_anos""",
        {'base': BASE_DATE},
    )


def tickers():
    return db.query('select ticker from core.dim_ativo order by ticker')['ticker'].tolist()


def asset(ticker):
    """Everything the asset page needs, in a single package."""
    p = {'ticker': ticker}
    row = db.query('select * from consumo.equity_painel where ticker = %s', (ticker,))
    p['painel'] = row.iloc[0].to_dict() if len(row) else None
    p['cotacoes'] = db.query(
        """
        select data, abertura, maxima, minima, fechamento, fechamento_ajustado, volume_financeiro
        from core.fato_cotacao_diaria where ticker = %s order by data""",
        (ticker,),
    )
    p['proventos'] = db.query(
        """
        select data_com, data_ex, tipos_provento, provento_por_acao, jcp_por_acao, yield_evento
        from core.fato_provento where ticker = %s order by data_ex""",
        (ticker,),
    )
    p['eventos'] = db.query(
        """
        select data, multiplicador_evento, tipos_evento
        from core.fato_cotacao_diaria
        where ticker = %s and multiplicador_evento is not null and multiplicador_evento <> 1
        order by data""",
        (ticker,),
    )
    # multiples: the last session of each week is enough for the chart
    p['multiplos'] = db.query(
        """
        select distinct on (date_trunc('week', data)) data, p_l, p_vp, ev_ebitda, dy_12m, valor_mercado
        from core.fato_multiplo_diario where ticker = %s
        order by date_trunc('week', data), data desc""",
        (ticker,),
    )
    p['fundamentos'] = db.query(
        """
        select f.* from core.fato_fundamento_trimestral f
        join core.dim_ativo a on a.cd_cvm = f.cd_cvm
        where a.ticker = %s order by f.trimestre""",
        (ticker,),
    )
    p['risco'] = _optional(
        """
        select data, retorno, var99_historico, var99_ewma, var99_fhs, es975_historico
        from quant.var_diario
        where ticker = %s and data > %s::date - interval '3 years' order by data""",
        (ticker, BASE_DATE),
    )
    p['var_backtest'] = _optional('select * from quant.var_backtest where ticker = %s', (ticker,))
    p['fatores'] = _optional('select * from quant.fator_exposicao where ticker = %s', (ticker,))
    p['sinal'] = _optional('select * from quant.sinal_atual where ticker = %s', (ticker,))
    return p


def run_history():
    """Last successful run of each load (meta.execucao)."""
    return db.query("""
        select distinct on (tarefa, destino) tarefa, fonte, destino, inicio, fim, linhas
        from meta.execucao where status = 'ok'
        order by tarefa, destino, fim desc""")


def _optional(sql, params):
    """Tables in the quant schema may not exist yet (the lab has not run)."""
    try:
        return db.query(sql, params)
    except psycopg.errors.UndefinedTable:
        return pd.DataFrame()
