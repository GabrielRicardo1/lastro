-- Grain: stock in the universe x session (since 2016).
--
-- Market cap = common shares outstanding x common price + preferred shares x preferred price,
-- with the count from the last filing delivered to the CVM. A class with no trades on
-- the day uses the price of the company's other class.
--
-- The CVM only publishes share capital composition from 2020 on. Before that the
-- count comes from the first filing, unwound through the stock's events
-- (split, reverse split, stock dividend) via a share count index. Issuances and
-- buybacks in that period are not captured: capital_estimado = true flags those days.
--
-- Fundamentals enter on the date the ITR/DFP was delivered to the CVM, never on the
-- reference date: a day's multiple only uses information that was public that day.
--
-- 12m DY = dividends with ex-date in the last 12 months, adjusted for later events
-- (split, reverse split, stock dividend), over the close.
{{ config(indexes=[{'columns': ['ticker', 'data']}]) }}

with acoes as (
    select a.ticker, a.emissor, a.cd_cvm, a.especie
    from {{ ref('dim_ativo') }} a
    where a.classe = 'acao' and a.cd_cvm is not null
),
dias as (
    select r.ticker, r.data, r.fechamento, r.provento_dinheiro, r.indice_quantidade
    from {{ ref('int_retorno_diario') }} r
    join acoes using (ticker)
    where r.data >= date '2015-01-01'
),
-- price of the company's common and preferred classes (including those outside the universe)
precos_classe as (
    select substr(ticker, 1, 4) as emissor, data,
           max(fechamento) filter (where ticker ~ '^[A-Z]{4}3$')    as preco_on,
           coalesce(max(fechamento) filter (where ticker ~ '^[A-Z]{4}4$'),
                    max(fechamento) filter (where ticker ~ '^[A-Z]{4}5$'),
                    max(fechamento) filter (where ticker ~ '^[A-Z]{4}6$')) as preco_pn
    from {{ ref('stg_b3__cotacoes') }}
    where data >= date '2015-01-01'
      and substr(ticker, 1, 4) in (select emissor from acoes)
      and ticker ~ '^[A-Z]{4}[3456]$'
    group by 1, 2
),
capital as (
    select cd_cvm, data_referencia,
           lead(data_referencia) over (partition by cd_cvm order by data_referencia) as proxima,
           acoes_on_circulacao, acoes_pn_circulacao
    from {{ ref('int_capital_social') }}
),
primeiro_capital as (
    select distinct on (cd_cvm) cd_cvm, data_referencia, acoes_on_circulacao, acoes_pn_circulacao
    from {{ ref('int_capital_social') }}
    order by cd_cvm, data_referencia
),
indice_no_primeiro as (
    -- share count index of the stock on the date of the first filing
    select distinct on (d.ticker) d.ticker, d.indice_quantidade
    from dias d
    join acoes a using (ticker)
    join primeiro_capital p on p.cd_cvm = a.cd_cvm and d.data <= p.data_referencia
    order by d.ticker, d.data desc
),
fund as (
    select f.*,
           lead(data_divulgacao) over (partition by cd_cvm order by data_divulgacao, trimestre) as proxima_divulgacao
    from {{ ref('fato_fundamento_trimestral') }} f
),
dy as (
    select ticker, data,
           sum(provento_dinheiro * indice_quantidade) over (
               partition by ticker order by data
               range between interval '364 days' preceding and current row
           ) / indice_quantidade as proventos_12m
    from dias
),
base as (
    select
        d.ticker, d.data, d.fechamento, a.cd_cvm,
        -- reference price of the classes: the universe asset itself counts for its class
        coalesce(pc.preco_on, case when a.especie = 'ON' then d.fechamento end, pc.preco_pn) as preco_on,
        coalesce(pc.preco_pn, case when a.especie = 'PN' then d.fechamento end, pc.preco_on) as preco_pn,
        coalesce(c.acoes_on_circulacao, cap0.acoes_on_circulacao * d.indice_quantidade / ip.indice_quantidade) as acoes_on_circulacao,
        coalesce(c.acoes_pn_circulacao, cap0.acoes_pn_circulacao * d.indice_quantidade / ip.indice_quantidade) as acoes_pn_circulacao,
        (c.cd_cvm is null and cap0.cd_cvm is not null) as capital_estimado,
        f.trimestre as trimestre_referencia,
        f.data_divulgacao,
        f.modelo_contabil,
        f.lucro_controladores_ttm, f.ebitda_ttm, f.receita_ttm, f.divida_liquida, f.pl_controladores,
        f.roe, f.margem_bruta, f.margem_ebitda, f.margem_liquida, f.divida_liquida_ebitda,
        dy.proventos_12m
    from dias d
    join acoes a using (ticker)
    left join precos_classe pc on pc.emissor = a.emissor and pc.data = d.data
    left join capital c on c.cd_cvm = a.cd_cvm and d.data >= c.data_referencia
                       and (c.proxima is null or d.data < c.proxima)
    left join primeiro_capital cap0 on cap0.cd_cvm = a.cd_cvm and d.data < cap0.data_referencia
    left join indice_no_primeiro ip on ip.ticker = d.ticker
    left join fund f on f.cd_cvm = a.cd_cvm and d.data >= f.data_divulgacao
                    and (f.proxima_divulgacao is null or d.data < f.proxima_divulgacao)
    left join dy on dy.ticker = d.ticker and dy.data = d.data
),
calc as (
    select *,
        nullif(coalesce(acoes_on_circulacao * preco_on, 0) + coalesce(acoes_pn_circulacao * preco_pn, 0), 0) as valor_mercado
    from base
)
select
    ticker, data, fechamento, cd_cvm,
    trimestre_referencia, data_divulgacao, modelo_contabil,
    valor_mercado,
    capital_estimado,
    case when lucro_controladores_ttm > 0 then valor_mercado / lucro_controladores_ttm end as p_l,
    case when pl_controladores > 0 then valor_mercado / pl_controladores end              as p_vp,
    case when modelo_contabil = 'geral' and ebitda_ttm > 0
         then (valor_mercado + coalesce(divida_liquida, 0)) / ebitda_ttm end               as ev_ebitda,
    case when receita_ttm > 0 and modelo_contabil = 'geral' then valor_mercado / receita_ttm end as p_receita,
    proventos_12m / nullif(fechamento, 0)                                    as dy_12m,
    roe, margem_bruta, margem_ebitda, margem_liquida, divida_liquida_ebitda,
    lucro_controladores_ttm, ebitda_ttm, receita_ttm, divida_liquida, pl_controladores
from calc
