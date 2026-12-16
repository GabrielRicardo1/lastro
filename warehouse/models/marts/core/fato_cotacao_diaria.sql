{{ config(indexes=[{'columns': ['ticker', 'data']}]) }}
-- Grão: ativo x pregão. Preços não ajustados como negociados na B3 e o
-- fechamento ajustado (retorno total) calculado em int_retorno_diario.
select
    c.ticker,
    c.data,
    c.codigo_negociado,
    c.abertura, c.maxima, c.minima, c.fechamento,
    r.fechamento_ajustado,
    r.retorno_preco,
    r.retorno_total,
    r.indice_rt,
    c.negocios,
    c.quantidade,
    c.volume_financeiro,
    r.provento                       as provento_na_data_ex,
    r.multiplicador                  as multiplicador_evento,
    r.tipos_provento,
    r.tipos_evento,
    r.variacao_extrema
from {{ ref('int_cotacao_continua') }} c
join {{ ref('int_retorno_diario') }} r using (ticker, data)
