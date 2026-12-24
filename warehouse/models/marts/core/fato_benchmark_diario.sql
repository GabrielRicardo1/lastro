-- Benchmarks in a single table, all as total return indices.
-- IFIX, SMLL and IDIV have no free official history: they use ETFs that
-- track them (SMAL11, DIVO11) or, for IFIX, an equal-weight basket of the universe's FIIs.
with ibov as (
    select data, 'IBOV' as benchmark, ibovespa as nivel from {{ ref('fato_macro_diario') }} where ibovespa is not null
),
cdi as (
    select data, 'CDI', cdi_indice from {{ ref('fato_macro_diario') }}
),
dolar as (
    select data, 'USD', dolar from {{ ref('fato_macro_diario') }} where dolar is not null
),
etfs as (
    select data,
           case ticker when 'SMAL11' then 'SMLL' when 'DIVO11' then 'IDIV' when 'IVVB11' then 'SP500_BRL'
                       when 'GOLD11' then 'OURO' when 'BOVA11' then 'BOVA11' end,
           indice_rt
    from {{ ref('int_retorno_diario') }}
    where ticker in ('SMAL11', 'DIVO11', 'IVVB11', 'GOLD11', 'BOVA11')
),
fii as (
    select data, 'IFIX_PROXY', exp(sum(ln(1 + r)) over (order by data))
    from (
        select r.data, avg(r.retorno_total) as r
        from {{ ref('int_retorno_diario') }} r
        join {{ ref('universo_ativos') }} u using (ticker)
        where u.classe = 'fii' and r.retorno_total is not null
        group by 1
    ) x
),
todos as (
    select * from ibov union all select * from cdi union all select * from dolar
    union all select * from etfs union all select * from fii
)
select
    benchmark,
    data,
    nivel,
    nivel / lag(nivel) over (partition by benchmark order by data) - 1 as retorno
from todos
