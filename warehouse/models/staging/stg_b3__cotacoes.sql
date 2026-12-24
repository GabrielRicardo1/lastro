-- one row per ticker and session. When the same ticker appears in more than one
-- BDI code on the same day (e.g. BOVA11 in 2019), the row with the highest volume is kept.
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
