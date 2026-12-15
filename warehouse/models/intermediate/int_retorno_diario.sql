-- Retorno total diário calculado só com dados da B3:
--   r_t = (P_t * m_t + D_t) / P_{t-1} - 1
-- P preço de fechamento, m multiplicador de ações do evento (desdobramento,
-- grupamento, bonificação) e D provento em dinheiro por ação (bruto de IR),
-- ambos na data ex. O preço ajustado é o índice de retorno total reescalado
-- para coincidir com o último fechamento, mesma convenção dos terminais.
with base as (
    select
        c.ticker, c.data, c.fechamento, c.volume_financeiro, c.negocios,
        lag(c.fechamento) over w as fechamento_anterior,
        coalesce(e.multiplicador_acoes, 1) as multiplicador,
        coalesce(e.provento_por_acao, 0)   as provento,
        coalesce(e.provento_por_acao, 0) - coalesce(e.em_especie_por_acao, 0) as provento_dinheiro,
        e.tipos_provento, e.tipos_evento
    from {{ ref('int_cotacao_continua') }} c
    left join {{ ref('int_eventos_ex') }} e on e.ticker = c.ticker and e.data_ex = c.data
    window w as (partition by c.ticker order by c.data)
),
retornos as (
    select *,
        fechamento * multiplicador / fechamento_anterior - 1                  as retorno_preco,
        (fechamento * multiplicador + provento) / fechamento_anterior - 1    as retorno_total
    from base
),
indice as (
    select *,
        exp(sum(ln(1 + coalesce(retorno_total, 0))) over (partition by ticker order by data)) as indice_rt,
        exp(sum(ln(1 + coalesce(retorno_preco, 0))) over (partition by ticker order by data)) as indice_preco,
        -- quantas ações hoje equivalem a uma ação do início da série
        exp(sum(ln(multiplicador)) over (partition by ticker order by data))                  as indice_quantidade
    from retornos
)
select
    ticker, data, fechamento, volume_financeiro, negocios,
    retorno_preco, retorno_total,
    provento, provento_dinheiro, multiplicador, tipos_provento, tipos_evento,
    indice_rt,
    indice_preco,
    indice_quantidade,
    last_value(fechamento) over p * indice_rt / last_value(indice_rt) over p as fechamento_ajustado,
    abs(retorno_total) > 0.35 as variacao_extrema
from indice
window p as (partition by ticker order by data rows between unbounded preceding and unbounded following)
