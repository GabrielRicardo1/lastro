-- Funil comercial por trimestre de criação da oportunidade, equipe e tipo.
select
    date_trunc('quarter', data_criacao)::date as trimestre,
    id_equipe, tipo,
    count(*) as criadas,
    count(*) filter (where estagio = 'ganha')   as ganhas,
    count(*) filter (where estagio = 'perdida') as perdidas,
    count(*) filter (where estagio not in ('ganha', 'perdida')) as em_aberto,
    sum(valor_realizado) as valor_ganho,
    sum(valor_estimado) filter (where estagio not in ('ganha', 'perdida')) as valor_em_aberto,
    count(*) filter (where estagio = 'ganha')::numeric
        / nullif(count(*) filter (where estagio in ('ganha', 'perdida')), 0) as taxa_conversao,
    avg(ciclo_dias) filter (where estagio = 'ganha') as ciclo_medio_dias,
    'SIMULADO' as origem
from {{ ref('fato_oportunidade') }}
group by 1, 2, 3
