-- taxa_compra: taxa que o investidor recebe comprando o título nessa data (% a.a.)
select
    tipo_titulo,
    case
        when tipo_titulo = 'Tesouro Prefixado' then 'LTN'
        when tipo_titulo = 'Tesouro Prefixado com Juros Semestrais' then 'NTN-F'
        when tipo_titulo = 'Tesouro IPCA+' then 'NTN-B Principal'
        when tipo_titulo = 'Tesouro IPCA+ com Juros Semestrais' then 'NTN-B'
        when tipo_titulo = 'Tesouro Selic' then 'LFT'
        else 'outro'
    end                                as titulo,
    {{ data_br('data_vencimento') }}   as vencimento,
    {{ data_br('data_base') }}         as data,
    taxa_compra,
    taxa_venda,
    pu_compra,
    pu_venda,
    pu_base
from {{ source('raw', 'tesouro_taxas') }}
