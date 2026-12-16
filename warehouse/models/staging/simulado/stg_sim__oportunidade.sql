select id_oportunidade,
       id_cliente::bigint as id_cliente,
       id_assessor, tipo, estagio,
       valor_estimado, valor_realizado,
       data_criacao::date    as data_criacao,
       data_fechamento::date as data_fechamento,
       motivo_perda, origem
from {{ source('simulado', 'oportunidade') }}
