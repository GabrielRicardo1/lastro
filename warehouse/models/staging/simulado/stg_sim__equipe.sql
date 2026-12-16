select id_equipe, equipe, publico_alvo, gestor, origem
from {{ source('simulado', 'equipe') }}
