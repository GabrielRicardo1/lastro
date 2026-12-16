-- "habilidade" é variável latente do gerador e fica de fora: é o que o BI
-- deveria descobrir pelos resultados, não um dado que a operação teria.
select id_assessor, nome, id_equipe, senioridade, certificacao,
       meta_captacao_mensal,
       data_entrada::date as data_entrada,
       data_saida::date   as data_saida,
       origem
from {{ source('simulado', 'assessor') }}
