-- Retorno anual de cada classe/benchmark e da inflação: a tabela que relaciona
-- ciclo macro e desempenho das classes de ativos.
with fim_ano as (
    select benchmark, extract(year from data)::int as ano,
           (array_agg(nivel order by data desc))[1] as nivel_fim
    from {{ ref('fato_benchmark_diario') }}
    group by 1, 2
),
r as (
    select benchmark, ano,
           nivel_fim / lag(nivel_fim) over (partition by benchmark order by ano) - 1 as retorno
    from fim_ano
),
ipca as (
    select 'IPCA' as benchmark, extract(year from mes)::int as ano, exp(sum(ln(1 + ipca))) - 1 as retorno
    from {{ ref('fato_macro_mensal') }}
    where ipca is not null
    group by 2
)
select benchmark, ano, retorno,
       (extract(year from date '{{ var("data_base") }}')::int = ano) as ano_parcial
from (select * from r where retorno is not null union all select * from ipca) x
where ano >= 2015
