with negociacao as (
    select ticker, min(data) as primeiro_pregao, max(data) as ultimo_pregao,
           avg(volume_financeiro) filter (where data > date '{{ var("data_base") }}' - 90) as volume_medio_3m
    from {{ ref('int_cotacao_continua') }}
    group by 1
)
select
    u.ticker,
    u.classe,
    u.emissor,
    u.setor,
    u.subsetor,
    coalesce(e.nome_pregao, u.emissor)            as nome,
    e.cd_cvm,
    e.segmento_listagem,
    case
        when u.ticker ~ '11$' and u.classe = 'acao' then 'UNIT'
        when u.ticker ~ '3$' then 'ON'
        when u.ticker ~ '[456]$' then 'PN'
        else 'COTA'
    end                                           as especie,
    n.primeiro_pregao,
    n.ultimo_pregao,
    n.ultimo_pregao = date '{{ var("data_base") }}' as negociado_na_data_base,
    n.volume_medio_3m
from {{ ref('universo_ativos') }} u
left join {{ ref('dim_empresa') }} e on e.emissor = u.emissor
left join negociacao n on n.ticker = u.ticker
