-- proventos em dinheiro por ação, já no código de negociação.
-- O histórico de dividendos da B3 informa a espécie (ON, PN, PNA, PNB, UNT);
-- o código é emissor + sufixo da espécie.
with base as (
    select
        emissor,
        upper(trim(tipo_acao)) as especie,
        upper(trim(tipo))      as tipo_original,
        valor,
        {{ data_br('data_com') }}       as data_com,
        {{ data_br('data_aprovacao') }} as data_aprovacao,
        {{ data_br('data_pagamento') }} as data_pagamento,
        preco_data_com,
        fonte
    from {{ source('raw', 'b3_provento') }}
    where valor > 0
)
select
    emissor || case especie
        when 'ON' then '3' when 'PN' then '4' when 'PNA' then '5' when 'PNB' then '6'
        when 'UNT' then '11' when 'CI' then '11' end      as ticker,
    emissor,
    especie,
    case
        when tipo_original like 'JRS%' or tipo_original like '%JUROS%' then 'JCP'
        when tipo_original like 'REND%' then 'RENDIMENTO'
        when tipo_original like 'DIVID%' then 'DIVIDENDO'
        else tipo_original
    end                                                   as tipo,
    valor                                                 as valor_por_acao,
    data_com,
    data_aprovacao,
    data_pagamento,
    preco_data_com,
    fonte
from base
where data_com is not null
