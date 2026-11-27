from typing import Literal
from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel, Field, ConfigDict, field_validator
from AuthRouter import require_roles
import faculty_attendance_service as service
from faculty_attendance_domain import clock, iso, encode

router=APIRouter(prefix='/attendance',tags=['Faculty Attendance Workflows'])
auth=require_roles('admin','faculty')


class Correction(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    faculty_id:str=Field(min_length=1,max_length=45)
    on_date:str
    status:Literal['Present','Absent','Half Day','On Leave','On Duty','Work From Home','Holiday','Unmarked']
    in_time:str|None=None
    out_time:str|None=None
    remarks:str=Field(default='',max_length=300)
    reason:str=Field(min_length=3,max_length=500)
    client_key:str=Field(min_length=8,max_length=80)
    expected_revision:str=Field(min_length=64,max_length=64)


class Decision(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    status:Literal['Approved','Rejected']
    expected_revision:int=Field(ge=1)
    reason:str=Field(min_length=3,max_length=500)

    @field_validator('reason')
    @classmethod
    def reason_required(cls,value):
        if len(value.strip())<3:raise ValueError('Enter a decision reason')
        return value.strip()


class Resolution(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    expected_revision:int=Field(ge=1)
    reason:str=Field(min_length=3,max_length=500)


class Schedule(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    faculty_id:str=Field(min_length=1,max_length=45)
    on_date:str
    shift_start:str
    shift_end:str
    grace_minutes:int=Field(ge=0,le=240)
    late_exempt:bool=False
    working_day:bool|None=None
    reason:str=Field(min_length=3,max_length=500)
    expected_revision:str=Field(min_length=64,max_length=64)


@router.get('/corrections')
def list_corrections(faculty_id:str|None=None,on_date:str|None=None,user:dict=Depends(auth)):
    return service.corrections(user,faculty_id,on_date)


@router.post('/corrections')
def request_correction(payload:Correction,user:dict=Depends(auth)):
    return service.request_correction(payload,user)


@router.post('/corrections/{correction_id}/decision')
def decide(correction_id:int,payload:Decision,user:dict=Depends(auth)):
    return service.decide(correction_id,payload,user)


@router.post('/corrections/{correction_id}/payroll-review')
def resolve(correction_id:int,payload:Resolution,user:dict=Depends(auth)):
    return service.resolve_payroll(correction_id,payload,user)


@router.get('/intelligence')
def intelligence(start:str,end:str,department:str='',designation:str='',category:str='',source:str='',status:str='',search:str='',user:dict=Depends(auth)):
    return service.analytics(start,end,user,department,designation,category,source,status,search)


@router.get('/face-health')
def face_health(user:dict=Depends(auth)):
    # Never return templates, embedding vectors, hashes or device identifiers.
    with service.read() as cursor:
        faculty=service.visible(cursor,user,service.hr().get_faculty_list(cursor))
        ids={str(f['Facultyid']) for f in faculty}
        available=service.hr()._table_exists(cursor,'face_attendance_users')
        enrolled=0
        if available:
            cursor.execute('SELECT student_id FROM face_attendance_users')
            enrolled=sum(str(r['student_id']) in ids for r in cursor.fetchall())
    devices=[]
    if user.get('role')=='admin':
        from FaceAttendanceRouter import list_face_attendance_device_health
        # Missing device provisioning is represented as unavailable, not simulated health.
        with service.read() as cursor:
            device_available=service.hr()._table_exists(cursor,'face_attendance_devices')
        if device_available:
            raw=list_face_attendance_device_health(user)
            devices=[dict(name=d.get('device_name') or 'Unnamed device',health=d.get('health_status','Unknown'),pending=d.get('pending_logs',0),failed=d.get('failed_logs',0)) for d in raw['devices']]
    return dict(status='success',enrolled=enrolled,total=len(faculty),available=available,devices=devices)


@router.post('/schedule')
def save_schedule(payload:Schedule,user:dict=Depends(auth)):
    service.admin(user);on_date=str(iso(payload.on_date))
    if not clock(payload.shift_start) or not clock(payload.shift_end):raise HTTPException(422,'Invalid shift times')
    with service.write(user) as cursor:
        service.check_revision(payload.expected_revision,service.snapshot(cursor,on_date))
        service.leaves.lock_faculty(cursor,payload.faculty_id)
        if service.finalized(cursor,payload.faculty_id,on_date):raise HTTPException(409,'Finalized payroll: schedule changes require controlled payroll review; use a time correction')
        settings=payload.model_dump(include={'shift_start','shift_end','grace_minutes','late_exempt','working_day'})
        old=service.overrides(cursor,on_date,on_date).get((payload.faculty_id,on_date))
        cursor.execute('''INSERT INTO faculty_attendance_schedule_overrides(FacultyID,OnDate,SettingsJSON,Reason,UpdatedBy)
            VALUES(%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE SettingsJSON=VALUES(SettingsJSON),Reason=VALUES(Reason),UpdatedBy=VALUES(UpdatedBy)''',
            (payload.faculty_id,on_date,encode(settings),payload.reason,user['username']))
        service.audit(cursor,user,'schedule_changed',payload.reason,payload.faculty_id,old,dict(on_date=on_date,**settings))
        return dict(status='success',revision=service.snapshot(cursor,on_date))
