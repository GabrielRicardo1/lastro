-- Retorno total calculado (B3) x fechamento ajustado do Yahoo, por ativo, desde 2016.
with y as (
    select ticker, data,
           fechamento_ajustado / lag(fechamento_ajustado) over (partition by ticker order by data) - 1 as ry
    from {{ ref('stg_yahoo__ajustado') }}
),
j as (
    select f.ticker, f.data, f.retorno_total as r, y.ry
    from {{ ref('fato_cotacao_diaria') }} f
    join y using (ticker, data)
    where f.data >= date '2016-01-01' and y.ry is not null and f.retorno_total is not null
),
t as (
    select ticker, count(*) as pregoes,
           exp(sum(ln(1 + r)))  ^ (252.0 / count(*)) - 1 as cagr_b3,
           exp(sum(ln(1 + ry))) ^ (252.0 / count(*)) - 1 as cagr_yahoo,
           corr(r, ry) as correlacao_diaria,
           sum((abs(r - ry) > 0.02)::int) as dias_divergentes
    from j group by 1
)
select t.*, t.cagr_b3 - t.cagr_yahoo as diferenca_cagr,
       case when abs(t.cagr_b3 - t.cagr_yahoo) <= 0.02 then 'conciliado' else 'divergente' end as status,
       e.explicacao
from t
left join {{ ref('explicacoes_conciliacao') }} e using (ticker)
