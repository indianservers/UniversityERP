"""Loopback-only QA API backed by a disposable MySQL database. Never run as production."""
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'isolated-attendance-browser-tests')
import sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
import uvicorn
import database
import AuthRouter
import StudentAttendanceRouter as legacy
import AttendanceIntelligenceRouter as workflows
from test_attendance_intelligence import AttendanceDatabase, ADMIN, TEACHER, OTHER, REVIEWER, SCOPE


def main():
    AttendanceDatabase.setUpClass()
    fixture = AttendanceDatabase()
    def seed():
        fixture.setUp()
        with AttendanceDatabase.connect() as conn:
            cursor=conn.cursor()
            for index in range(3,43):
                course,section=('X','A') if index<23 else ('IX','B')
                cursor.execute('INSERT INTO studfulldetails(Stud_ID,Stud_Name,AdmnNo,Course,Section,Doj) VALUES(%s,%s,%s,%s,%s,%s)',
                               (str(index),f'QA Student {index:02}',f'ADM{index:03}',course,section,'2026-06-01'))
            conn.commit();cursor.close()
        for day in range(3,10):
            fixture.save(f'2026-11-{day:02}',{'a':['V'],**{str(i):['III','V'] if i%4==0 else [] for i in range(3,23)}})
        workflows.add_followup(workflows.Followup(**SCOPE,student_id='a',note='QA fixture: teacher follow-up scheduled',status='monitoring'),TEACHER)
        workflows.save_calendar(workflows.CalendarDay(**SCOPE,on_date='2026-11-04',periods=[],reason='QA fixture: school holiday'),ADMIN)
        workflows.save_calendar(workflows.CalendarDay(**SCOPE,on_date='2026-11-05',periods=['I','II','III','IV','V','VI'],reason='QA fixture: approved school schedule'),ADMIN)
        workflows.save_calendar(workflows.CalendarDay(**SCOPE,on_date='2026-11-10',periods=['I','II','III'],reason='QA fixture: expected past submission'),ADMIN)
        for month in range(6,11):
            fixture.save(f'2026-{month:02}-15',{'a':['III'] if month<9 else [],**{str(i):['IV'] if i%5==0 else [] for i in range(3,23)}})
        fixture.request()
        with AttendanceDatabase.connect() as conn:
            cursor=conn.cursor();cursor.execute("INSERT IGNORE INTO ERP_User_Page_Access(username,page) VALUES('other','AttendanceIntelligence.html')");conn.commit();cursor.close()
    try:
        seed()
        app=FastAPI()
        async def principal(request:Request):
            user=dict({'admin':ADMIN,'teacher':TEACHER,'other':OTHER,'reviewer':REVIEWER}.get(request.cookies.get('qa_principal','admin'),OTHER))
            with AttendanceDatabase.connect() as conn:
                cursor=conn.cursor(dictionary=True)
                user['allowed_pages']=AuthRouter.get_allowed_pages_for_user(cursor,user['username'])
                cursor.close()
            return user
        app.dependency_overrides[AuthRouter.get_current_user]=principal
        app.include_router(legacy.router)
        @app.post('/api/qa/reset')
        def reset():
            seed()
            return {'status':'success'}
        @app.post('/api/qa/shutdown')
        def shutdown():
            app.state.qa_server.should_exit=True
            return {'status':'stopping'}
        @app.get('/api/auth/verify')
        async def verify(request:Request): return await principal(request)
        @app.get('/api/school/info')
        @app.get('/api/admin/school-profile')
        def profile(): return {'school_name':'Attendance QA School','academic_year':'2026-27','attendance_mode':'period_wise'}
        @app.get('/api/admin/currentAcademicYear')
        def year(): return {'data':{'AcademicYear':'2026-27'}}
        @app.get('/api/{path:path}')
        @app.post('/api/{path:path}')
        def auxiliary(path:str): return {'status':'success','data':{},'enabled':False,'initialized':True}
        app.mount('/',StaticFiles(directory=Path(__file__).resolve().parents[1]/'frontend'/'dist',html=True),name='compiled-frontend')
        with patch.object(database,'get_cached_setup_data',return_value={'courses':['X','IX'],'sections_by_course':{'X':['A'],'IX':['B']},'academic_year':'2026-27','academic_years':['2026-27','2025-26']}):
            print('QA database ready; attendance writes are isolated test fixtures.',flush=True)
            app.state.qa_server=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=8247,log_level='warning'))
            app.state.qa_server.run()
    finally:
        AttendanceDatabase.tearDownClass()


if __name__=='__main__':main()
