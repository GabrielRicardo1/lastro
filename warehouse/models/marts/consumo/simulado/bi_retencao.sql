-- Retention by cohort (quarter the client joined). For each age k in months:
--   retencao_clientes = clients still with a balance / clients in the cohort observable at k
--   retencao_auc      = cohort AUC at k / cohort AUC in the month of entry (net: includes contributions and market)
-- Only clients who already had k months on the base date enter the denominator.
with c as (
    select id_cliente, mes_inicio, date_trunc('quarter', mes_inicio)::date as safra,
           (extract(year from age({{ mes_base() }}, mes_inicio)) * 12
            + extract(month from age({{ mes_base() }}, mes_inicio)))::int as idade_max
    from {{ ref('dim_cliente') }}
),
p as (
    select c.safra, c.id_cliente, c.idade_max,
           (extract(year from age(p.mes, c.mes_inicio)) * 12 + extract(month from age(p.mes, c.mes_inicio)))::int as k,
           sum(p.saldo_final) as saldo
    from {{ ref('fato_posicao_mensal') }} p
    join c using (id_cliente)
    group by 1, 2, 3, 4
),
idades as (
    select c.safra, c.id_cliente, k.k
    from c
    cross join lateral generate_series(0, c.idade_max) as k(k)
),
s as (
    select i.safra, i.k,
           count(*) as clientes_observaveis,
           count(*) filter (where p.saldo > 0) as clientes_ativos,
           sum(coalesce(p.saldo, 0)) as auc
    from idades i
    left join p on p.id_cliente = i.id_cliente and p.k = i.k
    group by 1, 2
),
inicial as (
    select p.safra, i.k, sum(p.saldo) as auc_inicial_observaveis
    from p
    join (select distinct safra, k from s) i on i.safra = p.safra
    where p.k = 0 and p.idade_max >= i.k
    group by 1, 2
)
select s.safra, s.k as meses_desde_entrada,
       s.clientes_observaveis, s.clientes_ativos,
       s.clientes_ativos::numeric / s.clientes_observaveis as retencao_clientes,
       s.auc / nullif(ini.auc_inicial_observaveis, 0) as retencao_auc,
       'SIMULADO' as origem
from s
join inicial ini using (safra, k)
