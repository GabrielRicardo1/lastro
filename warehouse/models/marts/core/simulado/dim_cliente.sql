-- current advisor = last recorded change, otherwise the original one
with ultima_troca as (
    select distinct on (id_cliente) id_cliente, id_assessor_novo
    from {{ ref('stg_sim__troca_assessor') }}
    order by id_cliente, mes desc
)
select
    c.id_cliente,
    coalesce(t.id_assessor_novo, c.id_assessor_origem) as id_assessor_atual,
    c.id_assessor_origem,
    c.perfil_suitability, c.segmento, c.patrimonio_declarado,
    case
        when c.patrimonio_declarado >= 10e6 then '5. acima de 10 mi'
        when c.patrimonio_declarado >= 3e6  then '4. 3 a 10 mi'
        when c.patrimonio_declarado >= 1e6  then '3. 1 a 3 mi'
        when c.patrimonio_declarado >= 3e5  then '2. 300 mil a 1 mi'
        else '1. até 300 mil'
    end as faixa_patrimonio,
    c.uf, c.faixa_etaria, c.canal_aquisicao,
    c.mes_inicio, c.mes_saida, c.motivo_saida,
    c.mes_saida is null as ativo,
    c.origem
from {{ ref('stg_sim__cliente') }} c
left join ultima_troca t using (id_cliente)
