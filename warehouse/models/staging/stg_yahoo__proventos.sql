select ticker, data_ex::date as data_ex, valor as valor_por_acao
from {{ source('raw', 'yahoo_provento') }}
where valor > 0
