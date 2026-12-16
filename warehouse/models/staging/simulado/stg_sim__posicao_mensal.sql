select date_trunc('month', mes)::date as mes,
       id_cliente, id_assessor, id_produto,
       saldo_inicial, entradas, saidas, rendimento, saldo_final, receita,
       origem
from {{ source('simulado', 'posicao_mensal') }}
