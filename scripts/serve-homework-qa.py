import importlib.util
from pathlib import Path
p=Path(__file__).with_name('qa-ten-schools.py')
spec=importlib.util.spec_from_file_location('qa_setup',p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
m.configure()
import uvicorn
uvicorn.run('main:app',host='127.0.0.1',port=8011,access_log=False)
