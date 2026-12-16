select id_cliente, id_assessor_anterior, id_assessor_novo,
       date_trunc('month', data)::date as mes,
       motivo, origem
from {{ source('simulado', 'troca_assessor') }}
