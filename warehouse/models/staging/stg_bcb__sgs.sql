select
    codigo_sgs,
    serie,
    descricao,
    unidade,
    {{ data_br('data') }} as data,
    valor
from {{ source('raw', 'bcb_sgs') }}
