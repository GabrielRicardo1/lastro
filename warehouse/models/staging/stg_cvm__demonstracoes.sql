-- One row per company, filing, reference date, period and account.
-- Rules: only the latest version of each filing (restatements replace
-- the original); consolidated statement when it exists, individual otherwise;
-- values in BRL (the CVM publishes in MIL (thousands) or UNIDADE (units)).
with base as (
    select
        cd_cvm,
        cnpj_cia,
        denom_cia,
        documento,
        dt_refer::date                       as data_referencia,
        versao::int                          as versao,
        demonstracao,
        escopo,
        nullif(dt_ini_exerc, '')::date       as inicio_periodo,
        dt_fim_exerc::date                   as fim_periodo,
        cd_conta,
        trim(ds_conta)                       as ds_conta,
        vl_conta * case when escala_moeda = 'MIL' then 1000 else 1 end as valor
    from {{ source('raw', 'cvm_demonstracao') }}
),
versao_final as (
    select *,
        max(versao) over (partition by cd_cvm, documento, data_referencia) as versao_max,
        bool_or(escopo = 'con') over (partition by cd_cvm, documento, data_referencia, demonstracao) as tem_con
    from base
)
select
    cd_cvm, cnpj_cia, denom_cia, documento, data_referencia, demonstracao, escopo,
    inicio_periodo, fim_periodo, cd_conta, ds_conta,
    array_length(string_to_array(cd_conta, '.'), 1) as nivel,
    valor
from versao_final
where versao = versao_max
  and (escopo = 'con' or not tem_con)
