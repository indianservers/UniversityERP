"""Loopback QA API with real MySQL writes confined to a disposable tenant."""
import os
os.environ.setdefault('ERP_AUTH_SECRET','isolated-faculty-attendance-tests')
import sys
from pathlib import Path
from unittest.mock import patch
from datetime import date
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from fastapi import FastAPI,Request
from fastapi.staticfiles import StaticFiles
import uvicorn
import database
import AuthRouter
import FacultyHRMRouter as hr
import FaceAttendanceRouter as face
import faculty_attendance_service as attendance
from test_faculty_attendance_workflows import AttendanceIntegration,ADMIN,REVIEWER,TEACHER,OTHER


def main():
    AttendanceIntegration.setUpClass()
    fixture=AttendanceIntegration()
    def seed():
        fixture.setUp()
        fixture.policy(weekly_off=[6])
        # Fixed QA fixtures are written to SQL, never sent as production mock responses.
        fixture.execute("UPDATE faculty SET Teaching_Nonteaching='Teaching',Active=1")
        fixture.execute("INSERT IGNORE INTO ERP_Users(username,role) VALUES('reviewer','admin')")
        fixture.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1','2026-11-10','09:22'),(2,'F1','2026-11-10','16:05'),(3,'F2','2026-11-10','09:00')")
        with AttendanceIntegration.connect() as conn:
            face.ensure_face_attendance_tables(conn)
        fixture.save({'F1':'Present'})
        fixture.execute("INSERT INTO facultyattendance(ID,FacultyID,OnDate,`Leave`) VALUES(2,'F1','2026-11-09','Present'),(3,'F2','2026-11-09','Absent')")
        attendance.request_correction(__import__('FacultyAttendanceWorkflowRouter').Correction(faculty_id='F1',on_date='2026-11-10',status='Absent',reason='QA correction request for independent review',client_key='initial-correction',expected_revision=fixture.load()['revision']),ADMIN)
    try:
        seed()
        app=FastAPI()
        async def principal(request:Request):
            return {**{'admin':ADMIN,'reviewer':REVIEWER,'teacher':TEACHER,'other':OTHER}.get(request.cookies.get('qa_principal','admin'),OTHER), 'allowed_pages':['FacultyAttendance.html','FacultyHRM.html','FaceAttendanceSyncSettings.html'],'school_id':'attendance-qa','school_name':'Faculty Attendance QA'}
        app.dependency_overrides[AuthRouter.get_current_user]=principal
        app.include_router(hr.router);app.include_router(face.router)
        @app.post('/api/qa/reset')
        def reset():seed();return {'status':'success'}
        @app.post('/api/qa/shutdown')
        def shutdown():app.state.server.should_exit=True;return {'status':'stopping'}
        @app.get('/api/auth/verify')
        async def verify(request:Request):return await principal(request)
        @app.get('/api/school/info')
        @app.get('/api/admin/school-profile')
        def school():return {'school_name':'Faculty Attendance QA School','academic_year':'2026-27'}
        @app.get('/api/admin/currentAcademicYear')
        def year():return {'data':{'AcademicYear':'2026-27'}}
        @app.get('/api/{path:path}')
        def auxiliary(path:str):return {'status':'success','data':{},'enabled':False,'initialized':True}
        app.mount('/',StaticFiles(directory=Path(__file__).resolve().parents[1]/'frontend'/'dist',html=True))
        with patch.object(attendance,'today',return_value=date(2026,11,10)):
            print('Live faculty attendance QA ready on 8251; writes use a disposable MySQL tenant.',flush=True)
            app.state.server=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=8251,log_level='warning'))
            app.state.server.run()
    finally:
        # Fixture owns only an erp_leave_test_<random> database, verified by teardown.
        AttendanceIntegration.tearDownClass()


if __name__=='__main__':main()
