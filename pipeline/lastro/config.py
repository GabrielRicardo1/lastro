import os
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = Path(os.getenv('LASTRO_DADOS', RAIZ / 'dados'))
BRUTOS = DADOS / 'brutos'          # arquivos baixados das fontes, como vieram
EXPORT = Path(os.getenv('LASTRO_EXPORT', RAIZ / 'web' / 'public' / 'data'))
WAREHOUSE = RAIZ / 'warehouse'

DB_URL = os.getenv('LASTRO_DB_URL', 'postgresql://lastro:lastro@localhost:5433/lastro')

# janela do projeto
INICIO = date(2014, 1, 1)
FIM = date(2026, 11, 30)
ANOS = list(range(INICIO.year, FIM.year + 1))

# data de referência da operação simulada (último fechamento de mês da base)
DATA_BASE = date(2026, 11, 30)

USER_AGENT = 'Mozilla/5.0 (lastro-pipeline)'
