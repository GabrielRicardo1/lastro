select id_produto, codigo, nome, classe, subclasse,
       roa as roa_anual, receita as tipo_receita,
       serie_sintetica, origem
from {{ source('simulado', 'produto') }}
