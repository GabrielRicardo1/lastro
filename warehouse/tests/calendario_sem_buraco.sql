-- no gap of more than 6 calendar days between trading sessions
select data, anterior from (
    select data, lag(data) over (order by data) as anterior from {{ ref('dim_calendario') }}
) x where data - anterior > 6
