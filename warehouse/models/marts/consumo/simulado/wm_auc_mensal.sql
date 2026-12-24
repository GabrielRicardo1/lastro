-- AUC by month, for the office (id_equipe = 'TOTAL') and for each team.
--   auc_final = auc_inicial + transferencia_interna + captacao_liquida + efeito_mercado
-- transferencia_interna: the book that changes teams when an advisor leaves.
-- It is zero in the total: an advisor change is not net new money for the office.
with pos as (
    select p.mes, a.id_equipe, p.id_cliente,
           p.saldo_inicial, p.entradas, p.saidas, p.rendimento, p.saldo_final, p.receita,
           (p.mes = c.mes_inicio) as mes_de_entrada,
           (p.mes = c.mes_saida)  as mes_de_saida
    from {{ ref('fato_posicao_mensal') }} p
    join {{ ref('dim_assessor') }} a using (id_assessor)
    join {{ ref('dim_cliente') }} c using (id_cliente)
),
agg as (
    select mes,
           case when grouping(id_equipe) = 1 then 'TOTAL' else id_equipe end as id_equipe,
           sum(saldo_inicial) as auc_inicial,
           sum(entradas)      as entradas,
           sum(saidas)        as saidas,
           sum(rendimento)    as efeito_mercado,
           sum(saldo_final)   as auc_final,
           sum(receita)       as receita,
           count(distinct id_cliente) filter (where saldo_final > 0) as clientes_ativos,
           count(distinct id_cliente) filter (where mes_de_entrada)  as novos_clientes,
           count(distinct id_cliente) filter (where mes_de_saida)    as clientes_perdidos
    from pos
    group by grouping sets ((mes, id_equipe), (mes))
),
mov as (
    select m.mes,
           case when grouping(a.id_equipe) = 1 then 'TOTAL' else a.id_equipe end as id_equipe,
           sum(valor) filter (where tipo = 'aporte')                as aportes,
           sum(valor) filter (where tipo = 'transferencia_entrada') as transferencias_entrada,
           sum(valor) filter (where tipo = 'resgate')               as resgates,
           sum(valor) filter (where tipo = 'transferencia_saida')   as transferencias_saida
    from {{ ref('fato_movimentacao') }} m
    join {{ ref('dim_assessor') }} a using (id_assessor)
    group by grouping sets ((m.mes, a.id_equipe), (m.mes))
)
select
    g.mes, g.id_equipe,
    g.auc_inicial,
    g.auc_inicial - coalesce(lag(g.auc_final) over w, 0) as transferencia_interna,
    coalesce(m.aportes, 0) + coalesce(m.transferencias_entrada, 0) as captacao_bruta,
    coalesce(m.aportes, 0)                as aportes,
    coalesce(m.transferencias_entrada, 0) as transferencias_entrada,
    coalesce(m.resgates, 0)               as resgates,
    coalesce(m.transferencias_saida, 0)   as transferencias_saida,
    g.entradas - g.saidas                 as captacao_liquida,
    g.efeito_mercado,
    g.auc_final,
    g.receita,
    g.receita * 12 / nullif((g.auc_inicial + g.auc_final) / 2, 0) as roa_anualizado,
    -- flows at month end: the month's time-weighted return is exact
    g.efeito_mercado / nullif(g.auc_inicial, 0) as rentabilidade_mes,
    mm.cdi_mes,
    g.clientes_ativos, g.novos_clientes, g.clientes_perdidos,
    'SIMULADO' as origem
from agg g
left join mov m using (mes, id_equipe)
left join {{ ref('fato_macro_mensal') }} mm using (mes)
window w as (partition by g.id_equipe order by g.mes)
