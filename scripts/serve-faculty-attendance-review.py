"""Loopback-only, read-only review of existing faculty data using the real app.

No seeding, migrations, password changes or business writes. The process owns
one temporary existing-administrator session and revokes it on shutdown.
"""
import argparse
import html
import json
import os
from pathlib import Path
import re
import sys
from http.cookies import SimpleCookie

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))


class ReadOnlyCursor:
    def __init__(self,cursor):self.cursor=cursor
    def execute(self,operation,params=None,**kwargs):
        sql=str(operation).strip()
        probe=re.match(r'^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?([A-Za-z0-9_]+)`?\s*\(',sql,re.I)
        if probe:
            # Legacy read handlers call idempotent schema bootstrap functions.
            # Validate the existing table instead of executing any DDL.
            self.cursor.execute('SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s',(probe[1],))
            if self.cursor.fetchone():return None
            raise PermissionError('The review cannot create missing school tables')
        permitted=bool(re.match(r'^(SELECT|SHOW|SET|DESCRIBE|EXPLAIN)\b',sql,re.I))
        # Normal authenticated reads update only the owned session's heartbeat.
        heartbeat=bool(re.match(r'^UPDATE\s+ERP_Sessions\s+SET\s+last_seen\s*=\s*%s\s+WHERE\s+session_id\s*=\s*%s\s*$',sql,re.I))
        if not permitted and not heartbeat:raise PermissionError('The faculty review connection cannot modify school records')
        return self.cursor.execute(operation,params,**kwargs)
    def executemany(self,*args,**kwargs):raise PermissionError('School writes are disabled in faculty review')
    def __getattr__(self,key):return getattr(self.cursor,key)
    def __iter__(self):return iter(self.cursor)
    def __enter__(self):return self
    def __exit__(self,*args):self.cursor.close()


class ReadOnlyConnection:
    def __init__(self,connection):object.__setattr__(self,'connection',connection)
    def cursor(self,*args,**kwargs):return ReadOnlyCursor(self.connection.cursor(*args,**kwargs))
    def __getattr__(self,key):return getattr(self.connection,key)
    def __setattr__(self,key,value):setattr(self.connection,key,value)
    def __enter__(self):return self
    def __exit__(self,*args):self.connection.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',required=True);parser.add_argument('--port',type=int,default=8002)
    args=parser.parse_args()
    targets=json.loads((ROOT/'artifacts/faculty-attendance/local-migration-results.json').read_text())['targets']
    if args.database not in targets:raise RuntimeError('Choose an existing registered local school database')
    os.environ.update(ERP_DB_NAME=args.database,MULTI_TENANT_MODE='false',PRODUCTION_SAFE_MODE='true',
        ERP_AUTH_SECRET=(ROOT/'backend/.erp_auth_secret').read_text().strip(),
        ERP_CORS_ORIGINS=f'http://faculty-review.localhost:{args.port}',
        ERP_HOMEWORK_REMINDERS_DISABLED='true',ERP_FACULTY_LEAVE_REMINDERS_DISABLED='true',ERP_BACKUP_SCHEDULER_DISABLED='true')
    import database
    config=database.load_db_config()
    if config['host'] not in ('localhost','127.0.0.1','::1'):raise RuntimeError('Review refuses remote MySQL hosts')
    from local_school_credentials import lookup
    config.update(lookup(config) or {})
    review_school='faculty-review:'+args.database
    # A process-local connection mapping; master/default school records stay unchanged.
    database.get_school_db_config=lambda school_id:dict(config) if str(school_id)==review_school else None
    original_connection=database.get_db_connection
    def connection(*values,**options):
        conn=original_connection(*values,**options)
        if conn is None:return None
        cursor=conn.cursor();cursor.execute('SELECT DATABASE()');selected=cursor.fetchone()[0];cursor.close()
        if selected!=args.database:conn.close();raise RuntimeError('Review connection attempted to leave its selected school')
        return ReadOnlyConnection(conn)
    database.get_db_connection=connection

    from fastapi import Request
    from fastapi.responses import HTMLResponse,JSONResponse,RedirectResponse,Response
    from fastapi.staticfiles import StaticFiles
    from main import app
    from starlette.routing import Mount
    import AuthRouter
    import faculty_attendance_service as attendance
    import uvicorn
    # The normal app's source-file mount precedes new routes. Replace that
    # mount in this process so the review uses built assets and its entry route.
    app.router.routes[:]=[route for route in app.router.routes if not isinstance(route,Mount) or route.path not in ('','/')]
    # Public branding must resolve this selected school, rather than the normal
    # LOCAL master entry. Read its existing company-registry display name.
    display_name=args.database
    registry=database.get_provisioning_connection();registry_cursor=registry.cursor(dictionary=True)
    registry_cursor.execute("SELECT TABLE_SCHEMA FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME='company_tenants'")
    for item in registry_cursor.fetchall():
        master=database.validate_database_name(item['TABLE_SCHEMA'])
        registry_cursor.execute(f'SELECT payload FROM `{master}`.company_tenants WHERE db_name=%s',(args.database,))
        registered=registry_cursor.fetchone()
        if registered:
            display_name=json.loads(registered['payload']).get('display_name') or display_name
            break
    registry_cursor.close();registry.close()
    AuthRouter._tenant_connection_for_request=lambda request,code=None:(database.get_db_connection(),{'school_code':args.database,'school_name':display_name})

    # Preserve the real endpoint authentication and SQL-backed user verification.
    # Only the local maintenance entry point issues the review session cookie.
    admin_conn=database.get_provisioning_connection(args.database)
    cursor=admin_conn.cursor(dictionary=True)
    cursor.execute("SELECT username,role FROM ERP_Users WHERE role='admin' AND COALESCE(is_active,1)=1 ORDER BY id LIMIT 1")
    user=cursor.fetchone()
    if not user:raise RuntimeError('The selected school has no existing administrator')
    cursor.execute('SELECT COUNT(*) AS total FROM faculty');faculty_count=cursor.fetchone()['total']
    request=Request({'type':'http','scheme':'http','server':('faculty-review.localhost',args.port),'client':('127.0.0.1',0),
        'path':'/review','headers':[(b'user-agent',b'FacultyAttendanceExistingDataReadOnlyReview')]})
    response=Response();session_id,_=AuthRouter._create_session(cursor,user['username'],request,response,review_school,user['role'])
    admin_conn.commit();cursor.close();admin_conn.close()
    cookie=SimpleCookie()
    for key,value in response.raw_headers:
        if key.lower()==b'set-cookie':cookie.load(value.decode())
    token=cookie['erp_token'].value
    original_day=attendance.day
    def review_day(*values,**options):
        result=original_day(*values,**options);result['can_mark']=False;result['read_only_review']=True;return result
    attendance.day=review_day

    safe_exact={'/api/auth/verify','/api/faculty-hrm/meta','/api/admin/school-profile','/api/admin/settings/school_profile',
        '/api/school/info','/api/admin/currentAcademicYear','/api/admin/settings/academicyears',
        '/api/face-attendance/records','/api/face-attendance/devices/health',
        '/api/setup/status','/api/admin/setup-readiness','/api/system/version-check'}
    @app.middleware('http')
    async def read_only(request,call_next):
        if request.client and request.client.host not in ('127.0.0.1','::1'):
            return JSONResponse({'detail':'Local review only'},status_code=403)
        if request.url.path=='/api/system/logs/frontend':
            return Response(status_code=204)
        if request.method not in ('GET','HEAD','OPTIONS'):
            return JSONResponse({'detail':'Read-only review: attendance, payroll and school changes are disabled'},status_code=403)
        path=request.url.path
        if path.startswith('/api/') and path not in safe_exact and not path.startswith('/api/faculty-hrm/attendance/'):
            return JSONResponse({'detail':'This endpoint is outside the faculty attendance review'},status_code=403)
        return await call_next(request)

    @app.get('/review')
    def entry():
        result=RedirectResponse('/FacultyAttendance.html')
        result.set_cookie('erp_token',token,httponly=True,samesite='strict',path='/')
        return result

    @app.get('/FacultyAttendance.html')
    def page():
        source=(ROOT/'frontend/dist/FacultyAttendance.html').read_text(encoding='utf-8')
        banner=f'''<aside role="status" style="padding:12px 22px;background:#eaf4ff;border-bottom:1px solid #bcd4f4;color:#173d78;font:13px Inter,sans-serif"><strong>Read-only review</strong> · {html.escape(display_name)} · {faculty_count} existing faculty · Attendance and payroll changes are disabled.</aside>'''
        source=re.sub(r'(<body\b[^>]*>)',lambda match:match[1]+banner,source,count=1)
        source=source.replace('</head>','''<style>#attendance-correction-submit,#attendance-shift-save{display:none!important}</style>
        <script>localStorage.setItem('erp_offline_sync_enabled','false');localStorage.setItem('erp_important_pages_preloaded_at',String(Date.now()));localStorage.setItem('erp_offline_sync_last_warmup',String(Date.now()));</script></head>''')
        return HTMLResponse(source)

    app.mount('/',StaticFiles(directory=ROOT/'frontend/dist',html=True),name='faculty-review-assets')
    @app.on_event('shutdown')
    def revoke_session():
        conn=database.get_provisioning_connection(args.database)
        try:
            cur=conn.cursor();cur.execute('DELETE FROM ERP_Sessions WHERE session_id=%s',(session_id,));conn.commit();cur.close()
        finally:conn.close()
    print(f'Existing-data faculty review: http://faculty-review.localhost:{args.port}/review ({faculty_count} existing faculty). School records are read-only.',flush=True)
    uvicorn.run(app,host='127.0.0.1',port=args.port,log_level='warning')


if __name__=='__main__':main()
