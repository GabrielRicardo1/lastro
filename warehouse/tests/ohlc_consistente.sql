-- máxima >= fechamento/abertura >= mínima em todo pregão
{{ config(severity='error') }}
select ticker, data, abertura, maxima, minima, fechamento
from {{ ref('fato_cotacao_diaria') }}
where minima > maxima + 1e-9
   or fechamento > maxima + 1e-6 or fechamento < minima - 1e-6
