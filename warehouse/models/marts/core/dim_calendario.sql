-- Dias de pregão da B3 (qualquer dia com negócio no mercado à vista).
with dias as (
    select distinct data from {{ ref('stg_b3__cotacoes') }}
    where data >= date '2014-01-01'
)
select
    data,
    extract(year from data)::int                          as ano,
    extract(quarter from data)::int                       as trimestre,
    extract(month from data)::int                         as mes,
    to_char(data, 'YYYY-MM')                              as ano_mes,
    extract(isodow from data)::int                        as dia_semana,
    row_number() over (order by data)                     as numero_pregao,
    data = max(data) over (partition by date_trunc('month', data))   as fim_de_mes,
    data = max(data) over (partition by date_trunc('quarter', data)) as fim_de_trimestre,
    data = max(data) over (partition by date_trunc('year', data))    as fim_de_ano
from dias
