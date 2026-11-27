"""Verify the running local app using an existing administrator's temporary session.

Uses the normal AuthRouter session factory and HTTP cookie verification. It does
not reset passwords, modify roles, bypass endpoint dependencies or change school
records. The single maintenance session is deleted even if verification fails.
The token remains in process memory and subprocess stdin, never an artifact.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from http.cookies import SimpleCookie
ROOT=Path(__file__).resolve().parents[1]
os.environ['ERP_AUTH_SECRET']=(ROOT/'backend'/'.erp_auth_secret').read_text().strip()
os.environ['PRODUCTION_SAFE_MODE']='true'
os.environ['MULTI_TENANT_MODE']='false'
sys.path.insert(0,str(ROOT/'backend'))
import database
from AuthRouter import _create_session
from starlette.requests import Request
from starlette.responses import Response


def main():
    master=database.get_provisioning_connection();c=master.cursor(dictionary=True)
    c.execute("SELECT id,db_name FROM erp_master.erp_schools WHERE school_code='LOCAL' AND is_active=1")
    school=c.fetchone();c.close();master.close()
    if not school:raise RuntimeError('The existing LOCAL school was not found')
    conn=database.get_provisioning_connection(school['db_name']);cursor=conn.cursor(dictionary=True);session_id=None
    try:
        cursor.execute("SELECT username,role FROM ERP_Users WHERE role='admin' AND is_active=1 ORDER BY id LIMIT 1")
        user=cursor.fetchone()
        if not user:raise RuntimeError('No existing active local administrator is available')
        request=Request({'type':'http','scheme':'http','server':('127.0.0.1',8001),'client':('127.0.0.1',0),'path':'/local-maintenance-verification','headers':[(b'user-agent',b'FacultyAttendanceLocalReadOnlyVerification')]})
        response=Response();session_id,_=_create_session(cursor,user['username'],request,response,school['id'],user['role'])
        cursor.execute('UPDATE ERP_Sessions SET expires=%s WHERE session_id=%s',(int(time.time())+600,session_id));conn.commit()
        cookie=SimpleCookie()
        for key,value in response.raw_headers:
            if key.lower()==b'set-cookie':cookie.load(value.decode())
        result=subprocess.run(['node',str(ROOT/'scripts'/'verify-local-faculty-attendance.cjs')],input=json.dumps({'token':cookie['erp_token'].value}),text=True,cwd=ROOT,capture_output=True)
        print(result.stdout,end='')
        if result.returncode:
            print(result.stderr,end='',file=sys.stderr)
            raise RuntimeError('Local browser verification failed; see the evidence artifact')
    finally:
        if session_id:
            cursor.execute('DELETE FROM ERP_Sessions WHERE session_id=%s',(session_id,));conn.commit()
        cursor.close();conn.close()


if __name__=='__main__':main()
