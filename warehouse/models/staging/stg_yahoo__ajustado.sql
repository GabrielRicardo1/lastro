select ticker, data::date as data, fechamento_ajustado
from {{ source('raw', 'yahoo_ajustado') }}
where fechamento_ajustado > 0
