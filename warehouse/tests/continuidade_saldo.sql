{{ config(tags=['pos_simulacao']) }}
-- o saldo final de um mês é o saldo inicial do mês seguinte (por cliente e produto)
with p as (
    select mes, id_cliente, id_produto, saldo_inicial, saldo_final
    from {{ ref('fato_posicao_mensal') }}
)
select coalesce(a.mes, (b.mes - interval '1 month')::date) as mes,
       coalesce(a.id_cliente, b.id_cliente) as id_cliente,
       coalesce(a.id_produto, b.id_produto) as id_produto,
       a.saldo_final, b.saldo_inicial
from (select * from p where mes < {{ mes_base() }}) a
full join (select * from p where mes > (select min(mes) from p)) b
  on b.id_cliente = a.id_cliente and b.id_produto = a.id_produto
 and b.mes = (a.mes + interval '1 month')::date
where abs(coalesce(a.saldo_final, 0) - coalesce(b.saldo_inicial, 0)) > 0.01
