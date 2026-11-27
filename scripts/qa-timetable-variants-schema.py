"""Provision the new variant table in the disposable QA tenant only."""
import json, runpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/'scripts/serve-inventory-cash-qa.py'),run_name='qa_setup')
import database
manifest=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())
school=manifest['schools'][0]
assert school['tenant']['settings']['test_only']
assert school['tenant']['database_name'].startswith('qa_')
config=database.refresh_db_config()
conn=database.mysql.connector.connect(**{**{k:config[k] for k in ('host','port','user','password')},'database':school['tenant']['database_name']})
c=conn.cursor();c.execute('CREATE TABLE IF NOT EXISTS timetable2_variants (singleton_id INT PRIMARY KEY, variants_json LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');conn.commit();c.close();conn.close()
print('QA variant schema ready')
