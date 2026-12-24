-- "habilidade" (skill) is a latent variable of the generator and is left out: it is what the BI
-- should discover from the results, not data the business would have.
select id_assessor, nome, id_equipe, senioridade, certificacao,
       meta_captacao_mensal,
       data_entrada::date as data_entrada,
       data_saida::date   as data_saida,
       origem
from {{ source('simulado', 'assessor') }}
