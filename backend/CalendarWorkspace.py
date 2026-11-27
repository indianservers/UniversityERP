"""Transactions, optimistic concurrency, approvals and history for the working-day master.
Governance is metadata in the existing institute monthly row; counts remain in the legacy master.
"""
import calendar
import hashlib
import json
from datetime import date, datetime, timezone
from typing import Optional
from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator
from request_context import get_tenant_id, get_school_id
from CalendarModels import Scope, DayEntry, MonthlyEntry

class DayGroup(BaseModel):
    scopes: list[Scope] = Field(min_length=1,max_length=200)
    days: list[DayEntry] = Field(max_length=366)
    restore: bool = False

class MonthGroup(BaseModel):
    scopes: list[Scope] = Field(min_length=1,max_length=200)
    months: list[MonthlyEntry] = Field(max_length=12)

class TemplateDay(BaseModel):
    weekday: int = Field(ge=0,le=6)
    working: bool
    hours: float | None = Field(default=None,ge=0,le=24,allow_inf_nan=False)
    periods: int | None = Field(default=None,ge=0,le=24)

class WeeklyTemplate(BaseModel):
    name: str = Field(min_length=1,max_length=80)
    days: list[TemplateDay] = Field(min_length=7,max_length=7)
    saturday_holidays: list[int] = Field(default_factory=list,max_length=5)
    preserve_holidays: bool = True

    @model_validator(mode="after")
    def validate_week(self):
        if {item.weekday for item in self.days} != set(range(7)):
            raise ValueError("Template requires each weekday exactly once")
        if len(set(self.saturday_holidays)) != len(self.saturday_holidays) or any(day not in range(1,6) for day in self.saturday_holidays):
            raise ValueError("Saturday occurrences must be unique numbers from 1 to 5")
        return self

class LockChange(BaseModel):
    scope: Scope = Field(default_factory=Scope)
    year: int = Field(ge=1900,le=2200)
    month: int = Field(ge=1,le=12)
    locked: bool
    reason: str = Field(min_length=3,max_length=250)

class BatchSave(BaseModel):
    academic_year: str = Field(min_length=4,max_length=45)
    start_month: int = Field(default=6,ge=1,le=12)
    expected_revision: str | None = Field(default=None,max_length=64)
    day_groups: list[DayGroup] = Field(default_factory=list,max_length=200)
    month_groups: list[MonthGroup] = Field(default_factory=list,max_length=200)
    lock_changes: list[LockChange] = Field(default_factory=list,max_length=200)
    templates: list[WeeklyTemplate] | None = Field(default=None,max_length=40)
    reason: str = Field(default="Working-day master update",max_length=250)

    @model_validator(mode="after")
    def limit_batch(self):
        if sum(len(g.days)*len(g.scopes) for g in self.day_groups)+sum(len(g.months)*len(g.scopes) for g in self.month_groups)>10000:
            raise ValueError("Save at most 10,000 scope entries at a time")
        if self.templates is not None and len({t.name.strip().casefold() for t in self.templates})!=len(self.templates):
            raise ValueError("Template names must be unique")
        return self

def revision(days,months):
    encoded=json.dumps({"days":days,"monthly":months},sort_keys=True,default=str,separators=(",",":"))
    return hashlib.sha256(encoded.encode()).hexdigest()

def governance(months):
    from InstituteWorkingDaysRouter import decode_meta
    row=next((row for row in months if row.get("Course")=="__INSTITUTE__" and not row.get("Section")),None)
    return decode_meta(row.get("calendar_meta")).get("_workspace",{}) if row else {}

def workspace_extras(days,months,user):
    data=governance(months)
    namespace="::".join([get_tenant_id() or get_school_id() or "local",user.get("username","")])
    return {"revision":revision(days,months),"locks":data.get("locks",[]),"templates":data.get("templates",[]),"history":data.get("history",[]),"last_saved":data.get("last_saved"),"draft_namespace":namespace}

def load_raw(conn,year,start_month):
    from StudentAttendanceRouter import academic_year_months
    months=academic_year_months(year,start_month)
    first=date(months[0]["year"],list(calendar.month_name).index(months[0]["column"]),1)
    end=date(first.year+1,first.month,1)
    cur=conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT * FROM institute_working_days WHERE on_date >= %s AND on_date < %s ORDER BY on_date",(first,end))
        days=cur.fetchall()
        cur.execute("SELECT * FROM attendance_monthlyattendance_course WHERE AcademicYear = %s ORDER BY id",(year,))
        return days,cur.fetchall()
    finally:cur.close()

def lock_for(locks,scope,year,month):
    for item in locks:
        if item["year"]!=year or item["month"]!=month:continue
        # Changing defaults can also change locked classes. Class-wide edits affect all sections.
        if not scope.course or not item.get("course") or (scope.course==item.get("course") and (not scope.section or not item.get("section") or scope.section==item.get("section"))):return item
    return None

def assert_unlocked(locks,scopes,keys):
    for scope in scopes:
        for year,month in keys:
            item=lock_for(locks,scope,year,month)
            if item:
                raise HTTPException(423,f"{year}-{month:02d} is approved and locked for {item.get('course') or 'all classes'}. Reopen it with a reason before editing.")

def snapshot(days,months):
    from InstituteWorkingDaysRouter import decode_meta
    result={}
    for row in days:
        value={"status":row["status"],"note":row.get("note") or "",**decode_meta(row.get("details_json"))}
        key=json.dumps(["date",row.get("course") or "",row.get("section") or "",str(row["on_date"])])
        result[key]=value
    for row in months:
        meta=decode_meta(row.get("calendar_meta"))
        for column in list(calendar.month_name)[1:]:
            entry=meta.get(column)
            if entry is None and meta.get("managed"):continue
            course="" if row.get("Course")=="__INSTITUTE__" else row.get("Course") or ""
            result[json.dumps(["month",course,row.get("Section") or "",column])] = {"working":float(row.get(column) or 0),"holidays":(entry or {}).get("holidays"),"hours":(entry or {}).get("hours"),"inherit":bool((entry or {}).get("inherit")),"review_note":(entry or {}).get("review_note","")}
    return result

def store_governance(conn,year,data):
    from InstituteWorkingDaysRouter import decode_meta
    cur=conn.cursor(dictionary=True)
    try:
        cur.execute("SELECT * FROM attendance_monthlyattendance_course WHERE Course='__INSTITUTE__' AND Section='' AND AcademicYear=%s ORDER BY id FOR UPDATE",(year,))
        rows=cur.fetchall()
        if not rows:
            cur.execute("SELECT COALESCE(MAX(id),0)+1 AS next_id FROM attendance_monthlyattendance_course")
            row_id=cur.fetchone()["next_id"]
            cur.execute("INSERT INTO attendance_monthlyattendance_course (id,Course,Section,AcademicYear,calendar_meta) VALUES(%s,'__INSTITUTE__','',%s,%s)",(row_id,year,json.dumps({"managed":True,"_workspace":data})))
        else:
            for row in rows:
                meta=decode_meta(row.get("calendar_meta"));meta["_workspace"]=data
                cur.execute("UPDATE attendance_monthlyattendance_course SET calendar_meta=%s WHERE id=%s",(json.dumps(meta,default=str),row["id"]))
    finally:cur.close()

def execute_batch(payload,user,legacy=False):
    from InstituteWorkingDaysRouter import connect, validate_workspace, WorkspaceDaySave, WorkspaceMonthSave, _write_workspace_days, _write_workspace_months
    if not legacy and not payload.expected_revision:
        raise HTTPException(422,"A loaded calendar revision is required")
    conn=connect();cur=None;locked=False
    try:
        conn.autocommit=False
        cur=conn.cursor(dictionary=True)
        months=validate_workspace(cur,payload.academic_year,payload.start_month,[])
        allowed={(m["year"],list(calendar.month_name).index(m["column"])) for m in months}
        lock_name="calendar-months:"+str(conn.database)
        cur.execute("SELECT GET_LOCK(%s,10) AS acquired",(lock_name,))
        if not (cur.fetchone() or {}).get("acquired"):raise HTTPException(409,"Another calendar save is in progress. Retry shortly.")
        locked=True
        before_days,before_months=load_raw(conn,payload.academic_year,payload.start_month)
        if payload.expected_revision and payload.expected_revision!=revision(before_days,before_months):
            raise HTTPException(409,"The calendar changed after you loaded it. Your draft is retained. Reload the latest records and review the differences before saving.")
        data=governance(before_months);locks=data.get("locks",[])
        seen_dates=set();seen_months=set()
        for group in payload.day_groups:
            validate_workspace(cur,payload.academic_year,payload.start_month,group.scopes)
            assert_unlocked(locks,group.scopes,{(entry.on_date.year,entry.on_date.month) for entry in group.days})
            for scope in group.scopes:
                for entry in group.days:
                    key=(scope.course,scope.section,entry.on_date)
                    if key in seen_dates:raise HTTPException(422,"Duplicate date changes in this batch")
                    seen_dates.add(key)
        for group in payload.month_groups:
            validate_workspace(cur,payload.academic_year,payload.start_month,group.scopes)
            assert_unlocked(locks,group.scopes,{(entry.year,entry.month) for entry in group.months})
            for scope in group.scopes:
                for entry in group.months:
                    key=(scope.course,scope.section,entry.year,entry.month)
                    if key in seen_months:raise HTTPException(422,"Duplicate monthly changes in this batch")
                    seen_months.add(key)
        for change in payload.lock_changes:
            validate_workspace(cur,payload.academic_year,payload.start_month,[change.scope])
            if (change.year,change.month) not in allowed:raise HTTPException(422,"Approval month is outside the academic year")
        for group in payload.day_groups:
            _write_workspace_days(WorkspaceDaySave(academic_year=payload.academic_year,start_month=payload.start_month,**group.model_dump()),user,conn)
        for group in payload.month_groups:
            _write_workspace_months(WorkspaceMonthSave(academic_year=payload.academic_year,start_month=payload.start_month,**group.model_dump()),user,conn)
        # Monthly writes can update the same institute row; merge governance into its newest metadata.
        now=datetime.now(timezone.utc).isoformat();actor=user.get("username","")
        history=list(data.get("history",[]));after_days,after_months=load_raw(conn,payload.academic_year,payload.start_month)
        before=snapshot(before_days,before_months);after=snapshot(after_days,after_months)
        for key in sorted(set(before)|set(after)):
            if before.get(key)!=after.get(key):
                kind,course,section,value=json.loads(key)
                history.append({"kind":kind,"course":course,"section":section,"value":value,"before":before.get(key),"after":after.get(key),"actor":actor,"at":now,"reason":payload.reason})
        for change in payload.lock_changes:
            key=(change.scope.course,change.scope.section,change.year,change.month)
            previous=next((item for item in locks if (item.get("course",""),item.get("section",""),item["year"],item["month"])==key),None)
            locks=[item for item in locks if (item.get("course",""),item.get("section",""),item["year"],item["month"])!=key]
            entry={**change.scope.model_dump(),"year":change.year,"month":change.month,"actor":actor,"at":now,"reason":change.reason}
            if change.locked:locks.append(entry)
            history.append({"kind":"approval" if change.locked else "reopen",**entry,"value":f"{change.year}-{change.month:02d}","before":previous,"after":entry if change.locked else None})
        if payload.templates is not None:
            templates=[template.model_dump() for template in payload.templates]
            history.append({"kind":"templates","value":"Weekly templates","course":"","section":"","before":data.get("templates",[]),"after":templates,"actor":actor,"at":now,"reason":payload.reason})
            data["templates"]=templates
        data.update({"locks":locks,"history":history,"last_saved":{"actor":actor,"at":now,"changes":len(seen_dates)+len(seen_months)}})
        store_governance(conn,payload.academic_year,data)
        latest_days,latest_months=load_raw(conn,payload.academic_year,payload.start_month)
        result={"status":"success",**workspace_extras(latest_days,latest_months,user)}
        conn.commit()
        return result
    except Exception:
        conn.rollback();raise
    finally:
        if locked:
            cur.execute("SELECT RELEASE_LOCK(%s)",(lock_name,));cur.fetchone()
        if cur:cur.close()
        conn.close()
