{{ config(indexes=[{'columns': ['ticker']}]) }}
-- Grain: asset x ex-date. Yield computed over the close on the record date
-- (last session with entitlement, immediately before the ex-date).
with pregoes as (
    select ticker, data,
           lag(data) over w       as data_com,
           lag(fechamento) over w as fechamento_data_com
    from {{ ref('int_cotacao_continua') }}
    window w as (partition by ticker order by data)
)
select
    e.ticker,
    p.data_com,
    e.data_ex,
    e.tipos_provento,
    e.provento_por_acao,
    e.jcp_por_acao,
    p.fechamento_data_com,
    e.provento_por_acao / nullif(p.fechamento_data_com, 0) as yield_evento
from {{ ref('int_eventos_ex') }} e
join pregoes p on p.ticker = e.ticker and p.data = e.data_ex
where e.provento_por_acao > 0
