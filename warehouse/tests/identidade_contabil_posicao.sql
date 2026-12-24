{{ config(tags=['pos_simulacao']) }}
-- saldo_final = saldo_inicial + entradas - saidas + rendimento on every row
select mes, id_cliente, id_produto,
       saldo_inicial + entradas - saidas + rendimento - saldo_final as diferenca
from {{ ref('fato_posicao_mensal') }}
where abs(saldo_inicial + entradas - saidas + rendimento - saldo_final) > 0.01
