-- Quantidade de ações por espécie em cada DFP/ITR.
-- Parte das companhias informa o capital em milhares de ações e o arquivo não
-- traz a escala. Ela é detectada comparando com a quantidade atual do cadastro
-- da B3: razão entre 300 e 3000 indica milhares.
with base as (
    select
        cd_cvm,
        documento,
        dt_refer::date as data_referencia,
        versao::int    as versao,
        qt_acao_ordin_cap_integr  as acoes_on,
        qt_acao_pref_cap_integr   as acoes_pn,
        qt_acao_total_cap_integr  as acoes_total,
        coalesce(qt_acao_total_tesouro, 0) as acoes_tesouraria,
        coalesce(qt_acao_ordin_tesouro, 0) as acoes_on_tesouraria,
        coalesce(qt_acao_pref_tesouro, 0)  as acoes_pn_tesouraria,
        row_number() over (partition by cd_cvm, dt_refer order by versao::int desc,
                           case documento when 'DFP' then 0 else 1 end) as ordem
    from {{ source('raw', 'cvm_composicao_capital') }}
),
escala as (
    select b.*,
           case when e.acoes_total / nullif(b.acoes_total, 0) between 300 and 3000 then 1000 else 1 end as fator
    from base b
    left join {{ ref('stg_b3__empresas') }} e on e.codigo_cvm = b.cd_cvm
    where b.ordem = 1 and b.acoes_total > 0
)
select
    cd_cvm, documento, data_referencia,
    fator                                                  as escala_detectada,
    acoes_on * fator                                       as acoes_on,
    acoes_pn * fator                                       as acoes_pn,
    acoes_total * fator                                    as acoes_total,
    acoes_tesouraria * fator                               as acoes_tesouraria,
    (acoes_on - acoes_on_tesouraria) * fator               as acoes_on_circulacao,
    (acoes_pn - acoes_pn_tesouraria) * fator               as acoes_pn_circulacao
from escala
