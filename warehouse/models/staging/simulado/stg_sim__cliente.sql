select id_cliente, id_assessor_origem, perfil_suitability, segmento,
       patrimonio_declarado, uf, faixa_etaria, canal_aquisicao,
       date_trunc('month', data_inicio)::date as mes_inicio,
       date_trunc('month', data_saida)::date  as mes_saida,
       motivo_saida, origem
from {{ source('simulado', 'cliente') }}
