{{ config(indexes=[{'columns': ['mes']}, {'columns': ['id_cliente']}, {'columns': ['id_assessor']}]) }}
-- Grain: client x product x month. id_assessor is the advisor responsible for the client that month.
select
    p.mes, p.id_cliente, p.id_assessor, p.id_produto, pr.classe,
    p.saldo_inicial, p.entradas, p.saidas, p.rendimento, p.saldo_final, p.receita,
    p.origem
from {{ ref('stg_sim__posicao_mensal') }} p
join {{ ref('stg_sim__produto') }} pr using (id_produto)
