-- Allocation by asset class, month by month, in total and by suitability profile.
with base as (
    select p.mes, c.perfil_suitability, p.classe, sum(p.saldo_final) as saldo
    from {{ ref('fato_posicao_mensal') }} p
    join {{ ref('dim_cliente') }} c using (id_cliente)
    group by 1, 2, 3
),
g as (
    select mes,
           case when grouping(perfil_suitability) = 1 then 'TOTAL' else perfil_suitability end as perfil,
           classe, sum(saldo) as saldo
    from base
    group by grouping sets ((mes, perfil_suitability, classe), (mes, classe))
)
select mes, perfil, classe, saldo,
       saldo / nullif(sum(saldo) over (partition by mes, perfil), 0) as peso,
       'SIMULADO' as origem
from g
