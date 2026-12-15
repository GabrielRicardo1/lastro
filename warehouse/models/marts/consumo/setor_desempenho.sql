-- Desempenho por setor (ações), ponderado por valor de mercado e mediana.
select
    setor,
    count(*)                                                     as ativos,
    sum(valor_mercado)                                           as valor_mercado,
    sum(retorno_1m * valor_mercado) / nullif(sum(valor_mercado) filter (where retorno_1m is not null), 0)  as retorno_1m,
    sum(retorno_3m * valor_mercado) / nullif(sum(valor_mercado) filter (where retorno_3m is not null), 0)  as retorno_3m,
    sum(retorno_12m * valor_mercado) / nullif(sum(valor_mercado) filter (where retorno_12m is not null), 0) as retorno_12m,
    sum(retorno_ano * valor_mercado) / nullif(sum(valor_mercado) filter (where retorno_ano is not null), 0) as retorno_ano,
    percentile_cont(0.5) within group (order by retorno_12m)    as retorno_12m_mediana,
    percentile_cont(0.5) within group (order by p_l) filter (where p_l > 0)  as p_l_mediano,
    percentile_cont(0.5) within group (order by dy_12m)          as dy_mediano,
    avg(vol_12m)                                                 as vol_12m_media
from {{ ref('equity_painel') }}
where classe = 'acao' and negociado_na_data_base
group by 1
