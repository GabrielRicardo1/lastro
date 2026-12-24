import os
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv('LASTRO_DADOS', ROOT / 'dados'))
RAW_DIR = DATA_DIR / 'brutos'  # files downloaded from the sources, as they came
EXPORT_DIR = Path(os.getenv('LASTRO_EXPORT', ROOT / 'web' / 'public' / 'data'))
WAREHOUSE = ROOT / 'warehouse'

DB_URL = os.getenv('LASTRO_DB_URL', 'postgresql://lastro:lastro@localhost:5433/lastro')

# project window
START = date(2014, 1, 1)
END = date(2026, 11, 30)
YEARS = list(range(START.year, END.year + 1))

# reference date of the simulated business (last month-end close in the data)
BASE_DATE = date(2026, 11, 30)

USER_AGENT = 'Mozilla/5.0 (lastro-pipeline)'
