{{ config(tags=['pos_simulacao']) }}
-- as movimentações explicam as entradas e saídas da posição. Tolerância de
-- R$ 1 por linha: resíduos abaixo disso não viram movimentação.
with m as (
    select mes, id_cliente, id_produto,
           sum(valor) filter (where valor_com_sinal > 0) as entradas,
           sum(valor) filter (where valor_com_sinal < 0) as saidas
    from {{ ref('fato_movimentacao') }}
    group by 1, 2, 3
)
select p.mes, p.id_cliente, p.id_produto, p.entradas, m.entradas as mov_entradas, p.saidas, m.saidas as mov_saidas
from {{ ref('fato_posicao_mensal') }} p
left join m using (mes, id_cliente, id_produto)
where abs(p.entradas - coalesce(m.entradas, 0)) > 1.01
   or abs(p.saidas - coalesce(m.saidas, 0)) > 1.01
