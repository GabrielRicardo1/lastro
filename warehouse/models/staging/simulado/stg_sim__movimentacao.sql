select id_movimentacao, id_cliente, id_assessor, id_produto,
       data::date as data,
       date_trunc('month', data)::date as mes,
       tipo,
       valor,
       case when tipo in ('aporte', 'transferencia_entrada') then valor else -valor end as valor_com_sinal,
       origem
from {{ source('simulado', 'movimentacao') }}
