-- Oportunidades em aberto na data-base, por estágio, e motivos de perda dos últimos 12 meses.
select 'em aberto' as categoria, estagio as item, id_equipe, tipo,
       count(*) as oportunidades, sum(valor_estimado) as valor, 'SIMULADO' as origem
from {{ ref('fato_oportunidade') }}
where estagio not in ('ganha', 'perdida')
group by 2, 3, 4
union all
select 'motivo de perda', motivo_perda, id_equipe, tipo,
       count(*), sum(valor_estimado), 'SIMULADO'
from {{ ref('fato_oportunidade') }}
where estagio = 'perdida'
  and data_fechamento > ({{ mes_base() }} - interval '12 months')
group by 2, 3, 4
