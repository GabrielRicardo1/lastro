-- Quantidade de ações por espécie em cada DFP/ITR, como informada (última versão
-- de cada data de referência). A escala (unidades ou milhares) é resolvida em
-- int_capital_social, que precisa cruzar com a B3 e com os eventos do papel.
with base as (
    select
        cd_cvm,
        documento,
        dt_refer::date as data_referencia,
        qt_acao_ordin_cap_integr  as acoes_on,
        qt_acao_pref_cap_integr   as acoes_pn,
        qt_acao_total_cap_integr  as acoes_total,
        coalesce(qt_acao_ordin_tesouro, 0) as acoes_on_tesouraria,
        coalesce(qt_acao_pref_tesouro, 0)  as acoes_pn_tesouraria,
        row_number() over (partition by cd_cvm, dt_refer order by versao::int desc,
                           case documento when 'DFP' then 0 else 1 end) as ordem
    from {{ source('raw', 'cvm_composicao_capital') }}
)
select cd_cvm, documento, data_referencia, acoes_on, acoes_pn, acoes_total,
       acoes_on_tesouraria, acoes_pn_tesouraria
from base
where ordem = 1 and acoes_total > 0
