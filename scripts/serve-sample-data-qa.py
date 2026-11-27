"""Dedicated browser server for the newly created sample-data QA database only."""
import importlib.util,json,os
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
os.environ['ERP_COMPANY_STORE']='sqlite'  # Explicit offline QA registry, never the company master.
spec=importlib.util.spec_from_file_location('sample_qa_setup',ROOT/'scripts'/'qa-ten-schools.py');setup=importlib.util.module_from_spec(spec);spec.loader.exec_module(setup)
config=setup.configure()
evidence=json.loads((ROOT/'artifacts'/'optional-sample-data-qa.json').read_text());name=evidence['database']
assert evidence['passed'] and name.startswith('qa_sample_') and len(name)==22
os.environ['ERP_MASTER_DB_NAME']=name+'_master'
for field in ('host','port','user','password'):os.environ['ERP_MASTER_DB_'+field.upper()]=str(config[field])
import company_store
company_store.initialize()  # Workload leases use this isolated QA master, never erp_master.
master=setup.database.get_master_db_connection()
try:setup.database.ensure_master_tables(master)
finally:master.close()
registry=ROOT/'artifacts'/'sample-data-tenants.json'
registry.write_text(json.dumps({'tenants':[{'tenant_id':name,'school_code':'SAMPLEQA','branch_code':'MAIN','display_name':'Sample Data QA School','hostnames':['samples-qa.localhost'],'database_name':name,'status':'active','settings':{'test_only':True,'sample_data_eligible':True,'limits':{'students':200,'staff':30}}}]}))
os.environ['TENANT_REGISTRY_PATH']=str(registry)
import tenant_config,database
tenant_config.TENANT_REGISTRY_PATH=registry;tenant_config.clear_tenant_registry_cache()
conn=database.mysql.connector.connect(**{k:config[k] for k in ('host','port','user','password')},database=name)
try:
    from school_migrations import apply
    apply(conn)
    from CoreAdminRouter import _ensure_school_admin
    password=json.loads((setup.STATE/'manifest.json').read_text())['password'];_ensure_school_admin(conn,'qa_admin',password)
finally:conn.close()
if __name__=='__main__':
    import uvicorn
    uvicorn.run('main:app',host='127.0.0.1',port=8048,access_log=False)
