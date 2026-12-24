{{ config(tags=['pos_simulacao']) }}
-- AUC reconciles: opening + internal transfer + net new money + market = closing,
-- and the internal transfer nets to zero in the office total
select mes, id_equipe,
       auc_final - (auc_inicial + captacao_liquida + efeito_mercado) as diferenca,
       transferencia_interna
from {{ ref('wm_auc_mensal') }}
where abs(auc_final - (auc_inicial + captacao_liquida + efeito_mercado)) > 1
   or (id_equipe = 'TOTAL' and abs(transferencia_interna) > 1)
