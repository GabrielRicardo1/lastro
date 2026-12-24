-- Summary on the base date by segment and by profile: client base, AUC, share of
-- declared wealth (share of wallet), revenue and suitability compliance.
select
    case when grouping(segmento) = 0 then 'segmento'
         when grouping(perfil_suitability) = 0 then 'perfil'
         else 'total' end as dimensao,
    coalesce(segmento, perfil_suitability, 'TOTAL') as grupo,
    count(*) as clientes,
    sum(auc) as auc,
    avg(auc) as auc_medio,
    percentile_cont(0.5) within group (order by auc) as auc_mediano,
    sum(auc) / nullif(sum(patrimonio_declarado), 0) as participacao_patrimonio,
    sum(receita_12m) as receita_12m,
    sum(receita_12m) / nullif(sum(auc), 0) as receita_sobre_auc,
    avg(n_efetivo_produtos) as n_efetivo_produtos_medio,
    avg(case when desenquadrado then 1.0 else 0 end) as pct_desenquadrados,
    avg(distancia_modelo) as distancia_modelo_media,
    avg(case when excesso_cdi_12m > 0 then 1.0 else 0 end) filter (where excesso_cdi_12m is not null) as pct_acima_cdi_12m,
    'SIMULADO' as origem
from {{ ref('wm_cliente_carteira') }}
group by grouping sets ((segmento), (perfil_suitability), ())
