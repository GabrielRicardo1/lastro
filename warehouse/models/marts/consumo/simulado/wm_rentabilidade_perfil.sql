-- Rentabilidade agregada das carteiras por perfil (e do total) contra o CDI.
-- Retorno do mês = rendimento / saldo inicial (fluxos no fim do mês), encadeado.
with r as (
    select p.mes,
           case when grouping(c.perfil_suitability) = 1 then 'TOTAL' else c.perfil_suitability end as perfil,
           sum(p.rendimento) / nullif(sum(p.saldo_inicial), 0) as retorno_mes
    from {{ ref('fato_posicao_mensal') }} p
    join {{ ref('dim_cliente') }} c using (id_cliente)
    group by grouping sets ((p.mes, c.perfil_suitability), (p.mes))
)
select r.mes, r.perfil, r.retorno_mes, m.cdi_mes,
       exp(sum(ln(1 + coalesce(r.retorno_mes, 0))) over w) - 1 as retorno_acumulado,
       exp(sum(ln(1 + coalesce(m.cdi_mes, 0))) over w) - 1     as cdi_acumulado,
       'SIMULADO' as origem
from r
left join {{ ref('fato_macro_mensal') }} m using (mes)
window w as (partition by r.perfil order by r.mes)
