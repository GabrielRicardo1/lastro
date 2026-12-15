-- uma linha por ticker e pregão. Quando o mesmo ticker aparece em mais de um
-- BDI no mesmo dia (ex.: BOVA11 em 2019), fica a linha de maior volume.
with base as (
    select
        upper(trim(ticker))                         as ticker,
        data_pregao::date                           as data,
        codbdi,
        isin,
        nome_resumido,
        trim(regexp_replace(especificacao, '\s+', ' ', 'g')) as especificacao,
        abertura, maxima, minima, media, fechamento,
        negocios,
        quantidade,
        volume                                      as volume_financeiro,
        row_number() over (
            partition by upper(trim(ticker)), data_pregao
            order by volume desc, codbdi
        ) as ordem
    from {{ source('raw', 'b3_cotahist') }}
    where fechamento > 0
)
select
    ticker, data, codbdi, isin, nome_resumido, especificacao,
    abertura, maxima, minima, media, fechamento,
    negocios, quantidade, volume_financeiro
from base
where ordem = 1
