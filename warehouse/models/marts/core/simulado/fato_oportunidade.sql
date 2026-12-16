select
    o.*,
    case when o.data_fechamento is not null then o.data_fechamento - o.data_criacao end as ciclo_dias,
    a.id_equipe
from {{ ref('stg_sim__oportunidade') }} o
join {{ ref('stg_sim__assessor') }} a using (id_assessor)
