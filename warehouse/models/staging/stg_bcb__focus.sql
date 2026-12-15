select
    indicador,
    data::date              as data,
    ano_referencia::int     as ano_referencia,
    mediana,
    media,
    desvio_padrao,
    minimo,
    maximo,
    respondentes
from {{ source('raw', 'bcb_focus') }}
