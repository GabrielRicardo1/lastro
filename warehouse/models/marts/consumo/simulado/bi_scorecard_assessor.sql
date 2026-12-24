-- Scorecard of active advisors over the 12 months to the base date.
-- The composite score is the average of percentiles on six fronts: net new money, revenue,
-- target, retention, conversion and portfolio fit to the client profile.
with janela as (
    select *
    from {{ ref('bi_assessor_mensal') }}
    where mes > ({{ mes_base() }} - interval '12 months') and mes <= {{ mes_base() }}
),
m12 as (
    select id_assessor,
           count(*) as meses_na_janela,
           sum(captacao_liquida) as captacao_liquida_12m,
           sum(captacao_bruta)   as captacao_bruta_12m,
           sum(evasao)           as evasao_12m,
           sum(efeito_mercado)   as efeito_mercado_12m,
           sum(transferencia_interna) as transferencia_interna_12m,
           sum(receita)          as receita_12m,
           avg((auc_inicial + auc_final) / 2) as auc_medio_12m,
           sum(meta_captacao_mensal) as meta_12m,
           sum(novos_clientes)    as novos_clientes_12m,
           sum(clientes_perdidos) as clientes_perdidos_12m
    from janela group by 1
),
atual as (
    select id_assessor, auc_final as auc, clientes_ativos
    from {{ ref('bi_assessor_mensal') }}
    where mes = {{ mes_base() }}
),
inicio as (
    select id_assessor, clientes_ativos as clientes_inicio
    from {{ ref('bi_assessor_mensal') }}
    where mes = ({{ mes_base() }} - interval '12 months')::date
),
funil as (
    select id_assessor,
           count(*) filter (where estagio = 'ganha')   as ganhas_12m,
           count(*) filter (where estagio = 'perdida') as perdidas_12m
    from {{ ref('fato_oportunidade') }}
    where data_fechamento > ({{ mes_base() }} - interval '12 months') and data_fechamento <= date '{{ var("data_base") }}'
    group by 1
),
carteiras as (
    select id_assessor,
           avg(case when desenquadrado then 1.0 else 0 end) as pct_desenquadrados,
           avg(distancia_modelo) as distancia_modelo_media,
           sum(excesso_cdi_12m * auc) / nullif(sum(auc) filter (where excesso_cdi_12m is not null), 0) as excesso_cdi_12m_ponderado
    from {{ ref('wm_cliente_carteira') }}
    group by 1
),
base as (
    select
        a.id_assessor, a.nome, a.id_equipe, a.equipe, a.senioridade, a.certificacao, a.meses_de_casa,
        t.auc, t.clientes_ativos, t.auc / nullif(t.clientes_ativos, 0) as auc_por_cliente,
        m.captacao_liquida_12m, m.captacao_bruta_12m, m.evasao_12m, m.efeito_mercado_12m,
        m.transferencia_interna_12m,
        m.meta_12m, m.captacao_liquida_12m / nullif(m.meta_12m, 0) as atingimento_meta_12m,
        m.receita_12m, m.receita_12m / nullif(m.auc_medio_12m, 0) as roa_12m,
        m.novos_clientes_12m, m.clientes_perdidos_12m,
        m.clientes_perdidos_12m::numeric / nullif(coalesce(i.clientes_inicio, 0) + m.novos_clientes_12m, 0) as taxa_evasao_12m,
        f.ganhas_12m, f.perdidas_12m,
        f.ganhas_12m::numeric / nullif(f.ganhas_12m + f.perdidas_12m, 0) as taxa_conversao_12m,
        c.pct_desenquadrados, c.distancia_modelo_media, c.excesso_cdi_12m_ponderado,
        m.meses_na_janela
    from {{ ref('dim_assessor') }} a
    join atual t using (id_assessor)
    join m12 m using (id_assessor)
    left join inicio i using (id_assessor)
    left join funil f using (id_assessor)
    left join carteiras c using (id_assessor)
    where a.ativo
),
pct as (
    select *,
           percent_rank() over (order by captacao_liquida_12m)             as p_captacao,
           percent_rank() over (order by receita_12m)                      as p_receita,
           percent_rank() over (order by atingimento_meta_12m nulls first) as p_meta,
           percent_rank() over (order by taxa_evasao_12m desc nulls first) as p_retencao,
           percent_rank() over (order by taxa_conversao_12m nulls first)   as p_conversao,
           percent_rank() over (order by distancia_modelo_media desc nulls first) as p_aderencia
    from base
)
select *,
       (p_captacao + p_receita + p_meta + p_retencao + p_conversao + p_aderencia) / 6 as score,
       rank() over (order by (p_captacao + p_receita + p_meta + p_retencao + p_conversao + p_aderencia) desc) as ranking_geral,
       rank() over (partition by id_equipe
                    order by (p_captacao + p_receita + p_meta + p_retencao + p_conversao + p_aderencia) desc) as ranking_equipe,
       meses_na_janela < 12 as janela_incompleta,
       'SIMULADO' as origem
from pct
