-- Grão: empresa (código CVM) x trimestre. Fluxos do trimestre e acumulados em
-- 12 meses (TTM, soma dos 4 últimos trimestres, só quando os 4 existem e são
-- consecutivos). Balanço na data de referência.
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
    coalesce(data_divulgacao, trimestre + 45)                             as data_divulgacao,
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
    -- indicadores contábeis (independem de preço)
    case when ttm_valido and ebit is not null then resultado_bruto_ttm / nullif(receita_ttm, 0) end as margem_bruta,
    case when ttm_valido and ebit is not null then ebitda_ttm / nullif(receita_ttm, 0) end          as margem_ebitda,
    case when ttm_valido and ebit is not null then lucro_controladores_ttm / nullif(receita_ttm, 0) end as margem_liquida,
    -- ROE só com patrimônio positivo nas duas pontas: com PL negativo ou cruzando
    -- zero o indicador não tem leitura econômica
    case when ttm_valido and pl_controladores > 0 and pl_controladores_4t > 0
         then lucro_controladores_ttm / ((pl_controladores + pl_controladores_4t) / 2) end as roe,
    case when ttm_valido and ebit is not null and ebitda_ttm > 0 then divida_liquida / ebitda_ttm end as divida_liquida_ebitda
from validado
