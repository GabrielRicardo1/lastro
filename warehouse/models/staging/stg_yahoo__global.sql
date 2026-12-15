select codigo, nome, grupo, moeda, data::date as data, fechamento
from {{ source('raw', 'yahoo_global') }}
where fechamento > 0
