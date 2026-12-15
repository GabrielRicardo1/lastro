-- nenhum intervalo de mais de 6 dias corridos entre pregões
select data, anterior from (
    select data, lag(data) over (order by data) as anterior from {{ ref('dim_calendario') }}
) x where data - anterior > 6
