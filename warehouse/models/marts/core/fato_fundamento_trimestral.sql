-- Grain: company (CVM code) x quarter. Quarterly flows and trailing
-- 12 months (TTM, sum of the last 4 quarters, only when all 4 exist and are
-- consecutive). Balance sheet on the reference date.
with t as (
    select * from {{ ref('int_fundamentos_trimestre') }}
),
ttm as (
    select *,
        count(receita)            over w4 as n_trim,
        min(trimestre)            over w4 as primeiro_trim,
        sum(receita)              over w4 as receita_ttm,
        sum(resultado_bruto)      over w4 as resultado_bruto_ttm,
        sum(ebit)                 over w4 as ebit_ttm,
        sum(ebitda)               over w4 as ebitda_ttm,
        sum(lucro_liquido)        over w4 as lucro_liquido_ttm,
        sum(lucro_controladores)  over w4 as lucro_controladores_ttm,
        lag(pl_controladores, 4)  over w  as pl_controladores_4t
    from t
    window w  as (partition by cd_cvm order by trimestre),
           w4 as (partition by cd_cvm order by trimestre rows between 3 preceding and current row)
),
validado as (
    select *,
        n_trim = 4 and primeiro_trim = (date_trunc('quarter', trimestre) - interval '9 months'
                                         + interval '3 months' - interval '1 day')::date as ttm_valido
    from ttm
)
select
    cd_cvm,
    trimestre,
    -- without a filing date, the regulatory deadline: 45 days for the ITR,
    -- 3 months for the annual DFP (December quarter)
    coalesce(data_divulgacao,
             trimestre + case when extract(month from trimestre) = 12 then 90 else 45 end) as data_divulgacao,
    data_divulgacao is null                                               as divulgacao_estimada,
    case when ebit is null then 'financeiro' else 'geral' end             as modelo_contabil,
    receita, resultado_bruto, ebit, depreciacao_amortizacao, ebitda,
    lucro_liquido, lucro_controladores,
    ativo_total, caixa, aplicacoes_cp, divida_bruta, divida_liquida,
    patrimonio_liquido, pl_controladores,
    case when ttm_valido then receita_ttm end                  as receita_ttm,
    case when ttm_valido then resultado_bruto_ttm end          as resultado_bruto_ttm,
    case when ttm_valido then ebit_ttm end                     as ebit_ttm,
    case when ttm_valido then ebitda_ttm end                   as ebitda_ttm,
    case when ttm_valido then lucro_liquido_ttm end            as lucro_liquido_ttm,
    case when ttm_valido then lucro_controladores_ttm end      as lucro_controladores_ttm,
    -- accounting ratios (independent of price)
    case when ttm_valido and ebit is not null then resultado_bruto_ttm / nullif(receita_ttm, 0) end as margem_bruta,
    case when ttm_valido and ebit is not null then ebitda_ttm / nullif(receita_ttm, 0) end          as margem_ebitda,
    case when ttm_valido and ebit is not null then lucro_controladores_ttm / nullif(receita_ttm, 0) end as margem_liquida,
    -- ROE only with positive equity at both ends: with negative equity or crossing
    -- zero the ratio has no economic meaning
    case when ttm_valido and pl_controladores > 0 and pl_controladores_4t > 0
         then lucro_controladores_ttm / ((pl_controladores + pl_controladores_4t) / 2) end as roe,
    case when ttm_valido and ebit is not null and ebitda_ttm > 0 then divida_liquida / ebitda_ttm end as divida_liquida_ebitda
from validado
