select ticker, data_ex::date as data_ex, multiplicador
from {{ source('raw', 'yahoo_evento') }}
where multiplicador > 0 and multiplicador <> 1
