-- desdobramento e bonificação: fator em % de ações novas (300 = cada ação vira 4);
-- grupamento: fator é o multiplicador direto (0,1 = dez viram uma).
-- multiplicador_acoes = quantas ações o acionista tem depois, por ação de antes.
select distinct
    emissor,
    isin,
    -- a espécie está no ISIN: BRMGLUACNOR2 -> AC (ação) + NOR (ordinária);
    -- CD é certificado de depósito (unit) e CT, cota de fundo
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
  -- só o ISIN principal da espécie (AC ação, CD unit, CT cota). Os demais são
  -- ISINs temporários de recibos e direitos e repetiriam o mesmo evento
  and substr(isin, 7, 2) in ('AC', 'CD', 'CT')
