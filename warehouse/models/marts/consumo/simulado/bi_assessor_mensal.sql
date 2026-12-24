-- Grain: advisor x month. Same decomposition as wm_auc_mensal, on the advisor's book:
--   auc_final = auc_inicial + transferencia_interna + captacao_liquida + efeito_mercado
-- transferencia_interna here is the book inherited (+) or handed over (-) when colleagues leave.
with pos as (
    select p.mes, p.id_assessor, p.id_cliente,
           p.saldo_inicial, p.entradas, p.saidas, p.rendimento, p.saldo_final, p.receita,
           (p.mes = c.mes_inicio) as mes_de_entrada,
           (p.mes = c.mes_saida)  as mes_de_saida
    from {{ ref('fato_posicao_mensal') }} p
    join {{ ref('dim_cliente') }} c using (id_cliente)
),
agg as (
    select mes, id_assessor,
           sum(saldo_inicial) as auc_inicial,
           sum(entradas) - sum(saidas) as captacao_liquida,
           sum(rendimento)  as efeito_mercado,
           sum(saldo_final) as auc_final,
           sum(receita)     as receita,
           count(distinct id_cliente) filter (where saldo_final > 0) as clientes_ativos,
           count(distinct id_cliente) filter (where mes_de_entrada)  as novos_clientes,
           count(distinct id_cliente) filter (where mes_de_saida)    as clientes_perdidos
    from pos group by 1, 2
),
mov as (
    select mes, id_assessor,
           sum(valor) filter (where tipo in ('aporte', 'transferencia_entrada')) as captacao_bruta,
           sum(valor) filter (where tipo = 'transferencia_saida') as evasao
    from {{ ref('fato_movimentacao') }}
    group by 1, 2
)
select
    g.mes, g.id_assessor, a.id_equipe,
    g.auc_inicial,
    g.auc_inicial - coalesce(ant.auc_final, 0) as transferencia_interna,
    coalesce(m.captacao_bruta, 0) as captacao_bruta,
    coalesce(m.evasao, 0)         as evasao,
    g.captacao_liquida, g.efeito_mercado, g.auc_final, g.receita,
    a.meta_captacao_mensal,
    g.captacao_liquida / nullif(a.meta_captacao_mensal, 0) as atingimento_meta,
    g.clientes_ativos, g.novos_clientes, g.clientes_perdidos,
    'SIMULADO' as origem
from agg g
join {{ ref('dim_assessor') }} a using (id_assessor)
left join agg ant on ant.id_assessor = g.id_assessor and ant.mes = (g.mes - interval '1 month')::date
left join mov m on m.id_assessor = g.id_assessor and m.mes = g.mes
