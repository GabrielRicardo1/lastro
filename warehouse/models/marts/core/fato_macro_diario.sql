-- Grain: B3 session. CDI, Selic target and FX from the Central Bank; Ibovespa from Yahoo.
-- Series without a value on the day (holiday in only one of the sources) repeat the last value.
with cal as (select data from {{ ref('dim_calendario') }}),
sgs as (
    select data,
        max(valor) filter (where serie = 'cdi')        as cdi_dia_pct,
        max(valor) filter (where serie = 'selic_meta') as selic_meta,
        max(valor) filter (where serie = 'dolar')      as dolar,
        max(valor) filter (where serie = 'euro')       as euro
    from {{ ref('stg_bcb__sgs') }}
    where serie in ('cdi', 'selic_meta', 'dolar', 'euro')
    group by 1
),
ibov as (
    select data, fechamento as ibovespa from {{ ref('stg_yahoo__global') }} where codigo = '^BVSP'
),
base as (
    select cal.data, s.cdi_dia_pct, s.selic_meta, s.dolar, s.euro, i.ibovespa,
           count(s.selic_meta) over (order by cal.data) as g_selic,
           count(s.dolar)      over (order by cal.data) as g_dolar,
           count(s.euro)       over (order by cal.data) as g_euro,
           count(i.ibovespa)   over (order by cal.data) as g_ibov
    from cal
    left join sgs s using (data)
    left join ibov i using (data)
)
select
    data,
    coalesce(cdi_dia_pct, 0) / 100                                          as cdi_dia,
    exp(sum(ln(1 + coalesce(cdi_dia_pct, 0) / 100)) over (order by data))   as cdi_indice,
    first_value(selic_meta) over (partition by g_selic order by data)       as selic_meta,
    first_value(dolar)      over (partition by g_dolar order by data)       as dolar,
    first_value(euro)       over (partition by g_euro  order by data)       as euro,
    first_value(ibovespa)   over (partition by g_ibov  order by data)       as ibovespa
from base
