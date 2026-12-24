with m as (
    select date_trunc('month', data)::date as mes,
        max(valor) filter (where serie = 'ipca')     / 100 as ipca,
        max(valor) filter (where serie = 'ipca_12m') / 100 as ipca_12m,
        max(valor) filter (where serie = 'igpm')     / 100 as igpm
    from {{ ref('stg_bcb__sgs') }}
    where serie in ('ipca', 'ipca_12m', 'igpm')
    group by 1
),
cdi as (
    select date_trunc('month', data)::date as mes,
           exp(sum(ln(1 + cdi_dia))) - 1 as cdi_mes,
           (array_agg(selic_meta order by data desc))[1] as selic_meta_fim,
           (array_agg(dolar order by data desc))[1] as dolar_fim
    from {{ ref('fato_macro_diario') }}
    group by 1
)
select
    coalesce(m.mes, c.mes) as mes,
    m.ipca, m.ipca_12m, m.igpm,
    c.cdi_mes, c.selic_meta_fim, c.dolar_fim,
    -- ex-post real rate for the month
    (1 + c.cdi_mes) / (1 + m.ipca) - 1 as cdi_real_mes
from m
full join cdi c using (mes)
