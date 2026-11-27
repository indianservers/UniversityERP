"""Dedicated local QA server; reuses only the guarded synthetic-school registry."""
import runpy
from pathlib import Path

root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/'scripts'/'serve-inventory-cash-qa.py'),run_name='qa_setup')

if __name__=='__main__':
    import uvicorn
    uvicorn.run('main:app',host='127.0.0.1',port=8013,access_log=False)
