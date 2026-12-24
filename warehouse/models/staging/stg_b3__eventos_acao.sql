-- split and stock dividend: factor in % of new shares (300 = each share becomes 4);
-- reverse split: the factor is the direct multiplier (0.1 = ten become one).
-- multiplicador_acoes = how many shares the holder has afterwards, per share held before.
select distinct
    emissor,
    isin,
    -- the share type is in the ISIN: BRMGLUACNOR2 -> AC (share) + NOR (common);
    -- CD is a deposit certificate (unit) and CT a fund unit
    emissor || case
        when substr(isin, 7, 2) in ('CD', 'CT') then '11'
        when substr(isin, 9, 3) = 'NOR' then '3'
        when substr(isin, 9, 3) = 'NPR' then '4'
        when substr(isin, 9, 3) = 'NPA' then '5'
        when substr(isin, 9, 3) = 'NPB' then '6'
        else '3' end                                            as ticker,
    upper(trim(tipo))                                           as tipo,
    fator,
    case upper(trim(tipo))
        when 'GRUPAMENTO' then fator
        else 1 + fator / 100
    end                                                         as multiplicador_acoes,
    {{ data_br('data_com') }}                                   as data_com,
    {{ data_br('data_aprovacao') }}                             as data_aprovacao
from {{ source('raw', 'b3_evento_acao') }}
where upper(trim(tipo)) in ('DESDOBRAMENTO', 'GRUPAMENTO', 'BONIFICACAO')
  and fator > 0
  -- only the main ISIN of the type (AC share, CD unit, CT fund unit). The others are
  -- temporary ISINs for receipts and rights and would repeat the same event
  and substr(isin, 7, 2) in ('AC', 'CD', 'CT')
