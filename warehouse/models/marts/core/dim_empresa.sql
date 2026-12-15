select
    e.emissor,
    e.codigo_cvm                                  as cd_cvm,
    e.nome_pregao,
    c.denom_social                                as razao_social,
    c.cnpj_cia                                    as cnpj,
    e.segmento_listagem,
    c.setor_ativ                                  as setor_cvm,
    e.acoes_on,
    e.acoes_pn,
    e.acoes_total
from {{ ref('stg_b3__empresas') }} e
left join (
    select distinct on (cd_cvm::int) cd_cvm::int as cd_cvm, denom_social, cnpj_cia, setor_ativ
    from {{ source('raw', 'cvm_cadastro') }}
    order by cd_cvm::int, (sit = 'ATIVO') desc, dt_reg desc
) c on c.cd_cvm = e.codigo_cvm
