-- Daily move above 35% with no recorded event and outside a day of
-- market-wide stress. Warning, not error: each case needs manual review
-- (event missing from the sources or a real company move).
{{ config(severity='warn') }}
with mercado as (
    select data, retorno from {{ ref('fato_benchmark_diario') }} where benchmark = 'IBOV'
)
select f.ticker, f.data, f.retorno_total, m.retorno as ibov
from {{ ref('fato_cotacao_diaria') }} f
left join mercado m using (data)
where abs(f.retorno_total) > 0.35
  and f.tipos_evento is null
  and coalesce(abs(m.retorno), 0) < 0.05
