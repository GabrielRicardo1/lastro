select
    a.id_assessor, a.nome, a.id_equipe, e.equipe, e.publico_alvo,
    a.senioridade, a.certificacao, a.meta_captacao_mensal,
    a.data_entrada, a.data_saida,
    a.data_saida is null as ativo,
    (extract(year from age(coalesce(a.data_saida, date '{{ var("data_base") }}'), a.data_entrada)) * 12
     + extract(month from age(coalesce(a.data_saida, date '{{ var("data_base") }}'), a.data_entrada)))::int as meses_de_casa,
    a.origem
from {{ ref('stg_sim__assessor') }} a
join {{ ref('stg_sim__equipe') }} e using (id_equipe)
