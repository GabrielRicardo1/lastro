select
    indice,
    ticker,
    nome,
    tipo,
    participacao / 100.0              as peso,
    quantidade_teorica,
    to_date(data_carteira, 'DD/MM/YY') as data_carteira
from {{ source('raw', 'b3_carteira_indice') }}
