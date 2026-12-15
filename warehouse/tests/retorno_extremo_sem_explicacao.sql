-- Variação diária acima de 35% sem evento registrado e fora de um dia de
-- estresse geral do mercado. Aviso, não erro: cada caso precisa de revisão manual
-- (evento ausente nas fontes ou movimento real da empresa).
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
