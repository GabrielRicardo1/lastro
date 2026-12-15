select
    emissor,
    trim(nome_pregao)                 as nome_pregao,
    acoes_on,
    acoes_pn,
    coalesce(acoes_on, 0) + coalesce(acoes_pn, 0) as acoes_total,
    nullif(codigo_cvm, '')::int       as codigo_cvm,
    trim(segmento_listagem)           as segmento_listagem
from {{ source('raw', 'b3_empresa') }}
