-- Quantidade de ações em circulação por formulário da CVM, na escala certa.
--
-- Parte das companhias informa o capital em milhares de ações e o arquivo não
-- diz. Para cada formulário a quantidade é comparada com uma referência: a
-- quantidade atual do cadastro da B3 desfeita pelos eventos do papel
-- (desdobramentos, grupamentos, bonificações) até a data do formulário. Fica a
-- escala, 1 ou 1000, que deixa a quantidade mais perto da referência em log.
-- Comparar com a quantidade de hoje, sem desfazer eventos, erra em quem fez
-- grupamento ou desdobramento grande no meio do caminho.
with papel as (
    select emissor, min(ticker) as ticker
    from {{ ref('universo_ativos') }}
    where classe = 'acao'
    group by 1
),
indice as (
    select p.emissor, r.data,
           r.indice_quantidade / last_value(r.indice_quantidade) over (
               partition by r.ticker order by r.data
               rows between unbounded preceding and unbounded following) as razao_eventos
    from {{ ref('int_retorno_diario') }} r
    join papel p using (ticker)
),
referencia as (
    select distinct on (f.cd_cvm, f.data_referencia)
           f.*, e.acoes_total as acoes_b3_hoje, i.razao_eventos
    from {{ ref('stg_cvm__composicao_capital') }} f
    left join {{ ref('stg_b3__empresas') }} e on e.codigo_cvm = f.cd_cvm
    left join indice i on i.emissor = e.emissor and i.data <= f.data_referencia
    order by f.cd_cvm, f.data_referencia, i.data desc
),
escala as (
    select *,
           acoes_b3_hoje * coalesce(razao_eventos, 1) as acoes_referencia,
           case when acoes_b3_hoje > 0
                 and abs(ln(acoes_total * 1000 / (acoes_b3_hoje * coalesce(razao_eventos, 1))))
                   < abs(ln(acoes_total / (acoes_b3_hoje * coalesce(razao_eventos, 1))))
                then 1000 else 1 end as escala
    from referencia
)
select
    cd_cvm, documento, data_referencia, escala,
    acoes_referencia,
    acoes_on * escala                              as acoes_on,
    acoes_pn * escala                              as acoes_pn,
    acoes_total * escala                           as acoes_total,
    (acoes_on - acoes_on_tesouraria) * escala      as acoes_on_circulacao,
    (acoes_pn - acoes_pn_tesouraria) * escala      as acoes_pn_circulacao
from escala
