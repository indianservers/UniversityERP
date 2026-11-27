"""Tenant-local, transactional attendance workflows using the existing HRM audit log.

All attendance writers acquire faculty locks in ID order, then the attendance
coordinator. Payroll/leave already acquire the same faculty lock. No runtime DDL.
"""
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone, time
from uuid import uuid4
import json
from fastapi import HTTPException
import database
import faculty_leave_service as leaves
from faculty_leave_reconciliation import approved_status
from faculty_attendance_domain import STATUSES, TZ, clock, derive_periods, encode, iso, lateness, revision, punch


def hr():
    import FacultyHRMRouter
    return FacultyHRMRouter


def decode(value):
    return json.loads(value) if isinstance(value, (str, bytes)) else value


def admin(user):
    leaves.admin(user)


def today():
    return datetime.now(TZ).date()


@contextmanager
def read():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'Attendance database unavailable')
    try:
        conn.rollback()
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SET time_zone = '+00:00'")
        yield cursor
    except Exception as exc:
        if getattr(exc,'errno',None)==1146:
            raise HTTPException(503,'Attendance/HRM workflow schema is not provisioned. Run the company maintenance migration before enabling this workspace.') from exc
        raise
    finally:
        conn.rollback()
        conn.close()


@contextmanager
def write(user):
    with leaves.transaction() as cursor:
        # Also serializes legacy numeric ID allocation across dates.
        cursor.execute('SELECT Facultyid FROM faculty ORDER BY Facultyid FOR UPDATE')
        cursor.fetchall()
        cursor.execute('SELECT Revision FROM faculty_attendance_write_lock WHERE id=1 FOR UPDATE')
        if not cursor.fetchone():
            raise HTTPException(503, 'Attendance workflow migration is required')
        yield cursor
        cursor.execute('UPDATE faculty_attendance_write_lock SET Revision=Revision+1 WHERE id=1')


def audit(cursor, user, action, reason, faculty=None, previous=None, updated=None):
    leaves.audit(cursor, user, 'attendance_' + action, reason, faculty=faculty, previous=previous, updated=updated)


def visible(cursor, user, rows):
    if user.get('role') == 'admin':
        return rows
    owner = leaves.identity(cursor, user)
    if not owner:
        raise HTTPException(403, 'Faculty identity is not linked; contact administration')
    return [r for r in rows if str(r.get('Facultyid', r.get('FacultyID'))) == owner]


def records(cursor, on_date):
    cursor.execute('SELECT FacultyID,`Leave` FROM facultyattendance WHERE OnDate=%s ORDER BY FacultyID,ID', (on_date,))
    return {str(r['FacultyID']): r['Leave'] for r in cursor.fetchall()}


def sources(cursor,start,end):
    cursor.execute("""SELECT FacultyID,Action,UpdatedJSON FROM faculty_leave_audit
        WHERE Action IN ('attendance_marked','attendance_face_applied','attendance_period_marked','attendance_correction_approved')
        AND JSON_UNQUOTE(JSON_EXTRACT(UpdatedJSON,'$.on_date')) BETWEEN %s AND %s ORDER BY id""",(start,end))
    result={}
    mapping={'attendance_marked':'manual','attendance_face_applied':'face','attendance_period_marked':'period','attendance_correction_approved':'correction'}
    for row in cursor.fetchall():
        data=decode(row['UpdatedJSON']);result[(str(row['FacultyID']),data['on_date'])]=mapping[row['Action']]
    return result


def approved(cursor, start, end):
    cursor.execute("""SELECT a.FacultyID,a.FromDate,a.ToDate,a.SessionMode,a.LeaveType,s.DaysJSON
        FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        WHERE a.Status='Approved' AND a.FromDate<=%s AND a.ToDate>=%s ORDER BY a.id""", (end, start))
    return cursor.fetchall()


def snapshot(cursor, start, end=None, year=None):
    end = end or start
    parts = [dict(start=start,end=end,academic_year=year)]
    queries = [
        ('SELECT FacultyID,OnDate,`Leave` FROM facultyattendance WHERE OnDate BETWEEN %s AND %s ORDER BY FacultyID,OnDate,ID', (start,end)),
        ('SELECT FacultyID,OnDate,PeriodNo,Status,Remarks FROM faculty_attendance_periods WHERE OnDate BETWEEN %s AND %s ORDER BY FacultyID,OnDate,PeriodNo', (start,end)),
        ('SELECT FacultyID,OnDate,SettingsJSON FROM faculty_attendance_schedule_overrides WHERE OnDate BETWEEN %s AND %s ORDER BY FacultyID,OnDate', (start,end)),
        ('SELECT id,FacultyID,Revision,Status,ProposedJSON FROM faculty_attendance_corrections WHERE OnDate BETWEEN %s AND %s ORDER BY id', (start,end)),
        ('SELECT FacultyID,OnDate,OnTime FROM biofacultyattendance WHERE OnDate BETWEEN %s AND %s ORDER BY FacultyID,OnDate,OnTime', (str(iso(start)-timedelta(days=1)),str(iso(end)+timedelta(days=1)))),
        ('SELECT * FROM faculty_hr_policies ORDER BY FacultyID',()),
        ('SELECT * FROM faculty_holidays WHERE HolidayDate BETWEEN %s AND %s ORDER BY id',(start,end)),
        ('SELECT id,PolicyJSON FROM faculty_leave_policies ORDER BY id',()),
    ]
    if year is not None:
        queries.append(('SELECT FacultyID,MonthKey,WorkingDays,PresentDays FROM faculty_monthly_attendance WHERE AcademicYear=%s ORDER BY FacultyID,MonthKey', (year,)))
    for sql,args in queries:
        cursor.execute(sql,args)
        parts.append(cursor.fetchall())
    parts.append(approved(cursor, start, end))
    return revision(parts)


def check_revision(expected, current):
    if not expected:
        raise HTTPException(428, 'Load this register first; an attendance revision is required')
    if expected != current:
        raise HTTPException(409, 'Attendance changed since this register was loaded. Draft retained; refresh and review before saving.')


def policy_data(cursor):
    return hr().get_hr_policy_map(cursor)


def overrides(cursor, start, end):
    cursor.execute('SELECT FacultyID,OnDate,SettingsJSON FROM faculty_attendance_schedule_overrides WHERE OnDate BETWEEN %s AND %s', (start,end))
    return {(str(r['FacultyID']), str(r['OnDate'])):decode(r['SettingsJSON']) for r in cursor.fetchall()}


def policy_for(faculty_id, on_date, policies, exceptions):
    policy = hr().hr_policy_for_faculty(policies, faculty_id)
    effective = policy.get('effective_from')
    if effective and str(effective)[:10] > on_date:
        policy = dict(hr().HR_SETUP_DEFAULTS)
    extra = exceptions.get((str(faculty_id),on_date), {})
    return {**policy, **extra}


def calendar_data(cursor, start, end):
    cursor.execute('SELECT HolidayDate,HolidayType,AppliesTo,Title FROM faculty_holidays WHERE HolidayDate BETWEEN %s AND %s', (start,end))
    holidays = cursor.fetchall()
    cursor.execute("SELECT Department,Designation,EffectiveFrom,EffectiveTo,PolicyJSON FROM faculty_leave_policies WHERE LeaveType='*' ORDER BY EffectiveFrom DESC,id DESC")
    return holidays, cursor.fetchall()


def working_day(faculty, day, calendar, extra):
    if extra.get('working_day') is not None:
        return bool(extra['working_day'])
    holidays, policies = calendar
    matches = [r for r in holidays if str(r['HolidayDate']) == str(day) and r['AppliesTo'] in ('All Faculty','All',str(faculty['Facultyid']),faculty.get('department'))]
    if matches:
        return any(r['HolidayType'] == 'Working Day' for r in matches)
    candidates = [r for r in policies if r['Department'] in ('',faculty.get('department')) and r['Designation'] in ('',faculty.get('Designation')) and str(r['EffectiveFrom'])<=str(day) and (not r['EffectiveTo'] or str(r['EffectiveTo'])>=str(day))]
    candidates.sort(key=lambda r:(bool(r['Department']),bool(r['Designation']),str(r['EffectiveFrom'])), reverse=True)
    if candidates:
        return day.weekday() not in decode(candidates[0]['PolicyJSON']).get('weekly_off',[])
    # No configured calendar means unknown. Never assume all dates are workdays.
    return None


def punches(cursor, start, end):
    # The legacy device table stores calendar dates. Read the adjacent dates so
    # an overnight checkout is reconciled to its preceding scheduled shift.
    first,last=iso(start),iso(end)
    expanded_first,expanded_last=str(first-timedelta(days=1)),str(last+timedelta(days=1))
    policies=policy_data(cursor);exceptions=overrides(cursor,expanded_first,expanded_last)
    cursor.execute('SELECT FacultyID,OnDate,OnTime FROM biofacultyattendance WHERE OnDate BETWEEN %s AND %s ORDER BY FacultyID,OnDate,OnTime', (expanded_first,expanded_last))
    result = {}
    for row in cursor.fetchall():
        fid=str(row['FacultyID']);recorded=iso(str(row['OnDate'])[:10]);raw=row['OnTime']
        timestamp=punch(raw,recorded,time(0),False)
        shift_date=recorded
        previous=recorded-timedelta(days=1)
        policy=policy_for(fid,str(previous),policies,exceptions)
        begin,finish=clock(policy.get('shift_start')),clock(policy.get('shift_end'))
        if timestamp and begin and finish and finish<=begin:
            boundary=((begin.hour*60+begin.minute)+(finish.hour*60+finish.minute))/2
            if timestamp.hour*60+timestamp.minute<boundary:shift_date=previous
        if first<=shift_date<=last:
            result.setdefault((fid,str(shift_date)),[]).append(timestamp.isoformat() if timestamp else raw)
    return result


def roster(cursor):
    cursor.execute('SELECT FacultyID,PreviousActive,NextActive,ChangedOn FROM faculty_status_history ORDER BY ChangedOn,id')
    result={}
    for r in cursor.fetchall():result.setdefault(str(r['FacultyID']),[]).append(r)
    return result


def roster_eligible(faculty,day,history):
    if faculty.get('doj') and str(faculty['doj'])[:10]>str(day):return False
    changes=history.get(str(faculty['Facultyid']),[])
    active=bool(changes[0]['PreviousActive']) if changes else faculty.get('Active',True)
    for change in changes:
        timestamp=change['ChangedOn']
        if isinstance(timestamp,datetime):
            changed=timestamp.replace(tzinfo=timezone.utc).astimezone(TZ).date()
        else:changed=iso(str(timestamp)[:10])
        if changed<=day:active=bool(change['NextActive'])
    return active


def timing_range(cursor,start,end,faculty):
    bio=punches(cursor,start,end);policies=policy_data(cursor);extra=overrides(cursor,start,end);cal=calendar_data(cursor,start,end)
    applications=approved(cursor,start,end)
    cursor.execute('SELECT FacultyID,OnDate FROM facultyattendance WHERE OnDate BETWEEN %s AND %s AND `Leave`=%s',(start,end,'Half Day'))
    half_days={(str(r['FacultyID']),str(r['OnDate'])) for r in cursor.fetchall()}
    cursor.execute("SELECT FacultyID,OnDate,ProposedJSON FROM faculty_attendance_corrections WHERE Status='Approved' AND OnDate BETWEEN %s AND %s ORDER BY id",(start,end))
    for r in cursor.fetchall():
        proposal=decode(r['ProposedJSON'])
        if proposal.get('time_override'):bio[(str(r['FacultyID']),str(r['OnDate']))]=[proposal[k] for k in ('in_time','out_time') if proposal.get(k)]
    by_id={str(f['Facultyid']):f for f in faculty};result={}
    for (fid,on_date),raw in bio.items():
        if fid not in by_id:continue
        policy=policy_for(fid,on_date,policies,extra)
        work=working_day(by_id[fid],iso(on_date),cal,policy)
        timing=lateness(on_date,raw,policy,policy.get('late_exempt',False),work is not False)
        half=(fid,on_date) in half_days or any(str(a['FacultyID'])==fid and approved_status(a,on_date)=='Half Day' for a in applications)
        if half and (fid,on_date) not in extra:
            timing.update(late_minutes=None,early_minutes=None,needs_schedule_review=True,policy_status='Half-day schedule requires review')
        result[(fid,on_date)]=timing
    return result


def effective_times(cursor, on_date):
    cursor.execute("SELECT FacultyID,ProposedJSON FROM faculty_attendance_corrections WHERE OnDate=%s AND Status='Approved' ORDER BY id", (on_date,))
    times = {}
    for row in cursor.fetchall():
        proposal=decode(row['ProposedJSON'])
        times[str(row['FacultyID'])] = proposal
    return times


def day(on_date, user):
    iso(on_date)
    with read() as cursor:
        return build_day(cursor,on_date,user)


def build_day(cursor,on_date,user):
        faculty = visible(cursor,user,hr().get_faculty_list(cursor))
        saved = records(cursor,on_date)
        leave_map = {str(r['FacultyID']):approved_status(r,on_date) for r in approved(cursor,on_date,on_date) if approved_status(r,on_date)}
        bio, policies, exceptions = punches(cursor,on_date,on_date), policy_data(cursor), overrides(cursor,on_date,on_date)
        cal = calendar_data(cursor,on_date,on_date)
        face = hr().get_faculty_face_attendance_map(cursor,on_date)
        corrected = effective_times(cursor,on_date)
        origins=sources(cursor,on_date,on_date)
        history=roster(cursor)
        cursor.execute("SELECT FacultyID,COUNT(*) AS n FROM faculty_attendance_corrections WHERE OnDate=%s AND Status='Pending' GROUP BY FacultyID",(on_date,))
        pending = {str(r['FacultyID']):r['n'] for r in cursor.fetchall()}
        rows=[]
        for f in faculty:
            fid=str(f['Facultyid']); policy=policy_for(fid,on_date,policies,exceptions)
            is_eligible=roster_eligible(f,iso(on_date),history)
            if not is_eligible and fid not in saved:continue
            work=working_day(f,iso(on_date),cal,policy)
            raw=bio.get((fid,on_date),[])
            correction=corrected.get(fid,{})
            if correction.get('time_override'):
                raw=[correction[k] for k in ('in_time','out_time') if correction.get(k)]
            timing=lateness(on_date,raw,policy,policy.get('late_exempt',False),work is not False)
            if saved.get(fid,leave_map.get(fid))=='Half Day' and (fid,on_date) not in exceptions:
                timing.update(late_minutes=None,early_minutes=None,needs_schedule_review=True,policy_status='Half-day schedule requires review')
            scan=face.get(fid,{})
            status=saved.get(fid,leave_map.get(fid,'Holiday' if work is False else 'Unmarked'))
            rows.append({**f,**timing,'attendance_status':status,'eligible':is_eligible,
                'attendance_source':origins.get((fid,on_date),'manual') if fid in saved else 'approved_leave' if fid in leave_map else 'calendar' if work is False else 'unmarked',
                'approved_leave_status':leave_map.get(fid),'leave_conflict':fid in saved and fid in leave_map and saved[fid]!=leave_map[fid],
                'working_day':work,'pending_corrections':pending.get(fid,0),'remarks':correction.get('remarks',''),
                'face_scan_count':int(scan.get('face_scan_count') or 0),'face_first_scan':str(scan.get('first_face_scan') or '')[:8],
                'face_last_scan':str(scan.get('last_face_scan') or '')[:8],'face_devices':scan.get('face_devices',''),
                'latest_face_scan':str(scan.get('latest_face_scan') or ''),'face_attendance_status':'Synced' if scan else 'No Scan'})
        return dict(status='success',on_date=on_date,rows=rows,revision=snapshot(cursor,on_date),can_mark=user.get('role')=='admin')


def finalized(cursor, fid, on_date):
    cursor.execute('SELECT IsLocked,PayrollStatus FROM faculty_salary_slips WHERE FacultyID=%s AND SalaryMonth=%s FOR UPDATE', (fid,on_date[:7]))
    return any(r['IsLocked'] or r['PayrollStatus'] in ('Approved','Paid') for r in cursor.fetchall())


def assert_payroll_ready(cursor,fid,month):
    first,last=hr().get_month_date_range(month)
    cursor.execute('''SELECT id FROM faculty_attendance_corrections WHERE FacultyID=%s
        AND OnDate BETWEEN %s AND %s AND (Status='Pending' OR
        (Status='Approved' AND PayrollReview=1 AND PayrollResolvedOn IS NULL)) LIMIT 1''',
        (fid,str(first),str(last)))
    if cursor.fetchone():
        raise HTTPException(409,'Resolve pending attendance corrections and payroll reconciliation before generating this salary slip')


def put_day(cursor, fid, on_date, status):
    cursor.execute('DELETE FROM facultyattendance WHERE FacultyID=%s AND OnDate=%s',(fid,on_date))
    if status != 'Unmarked':
        next_id=hr().get_next_id(cursor,'facultyattendance')
        cursor.execute('INSERT INTO facultyattendance(ID,FacultyID,OnDate,`Leave`) VALUES(%s,%s,%s,%s)',(next_id,fid,on_date,status))


def person_snapshots(cursor, on_date):
    saved=records(cursor,on_date)
    cursor.execute('SELECT FacultyID,PeriodNo,Status,Remarks FROM faculty_attendance_periods WHERE OnDate=%s ORDER BY PeriodNo',(on_date,))
    periods={}
    for r in cursor.fetchall():
        fid=str(r.pop('FacultyID'));periods.setdefault(fid,[]).append(r)
    corrections=effective_times(cursor,on_date);bio=punches(cursor,on_date,on_date)
    policies=policy_data(cursor);exceptions=overrides(cursor,on_date,on_date);cal=calendar_data(cursor,on_date,on_date)
    leave_map={str(r['FacultyID']):approved_status(r,on_date) for r in approved(cursor,on_date,on_date) if approved_status(r,on_date)}
    result={}
    for f in hr().get_faculty_list(cursor):
        fid=str(f['Facultyid']);times=corrections.get(fid,{})
        policy=policy_for(fid,on_date,policies,exceptions)
        timing=lateness(on_date,bio.get((fid,on_date),[]),policy)
        work=working_day(f,iso(on_date),cal,policy)
        result[fid]={'status':saved.get(fid,leave_map.get(fid,'Holiday' if work is False else 'Unmarked')),
            'stored_status':saved.get(fid),'periods':periods.get(fid,[]),
            'in_time':times.get('in_time') if times.get('time_override') else timing['first_punch'],
            'out_time':times.get('out_time') if times.get('time_override') else timing['last_punch'],
            'remarks':times.get('remarks',''),'time_override':bool(times.get('time_override'))}
    return result


def person_snapshot(cursor, fid, on_date):
    people=person_snapshots(cursor,on_date)
    if fid not in people:raise HTTPException(404,'Faculty not found')
    return people[fid]


def queue_correction(cursor,user,fid,on_date,proposal,reason,key,original=None):
    if not reason or not reason.strip():
        raise HTTPException(422,'A correction reason is required')
    original=original if original is not None else person_snapshot(cursor,fid,on_date)
    proposed={**original,**proposal}
    if proposed['status'] not in STATUSES:
        raise HTTPException(422,'Unsupported attendance status')
    for field in ('in_time','out_time'):
        if proposed.get(field) is not None and clock(proposed[field]) is None:
            raise HTTPException(422,'Corrected punches must be valid local HH:MM[:SS] times or null')
        if proposed.get(field) is not None:
            proposed[field]=clock(proposed[field]).strftime('%H:%M:%S')
    proposed['time_override']=original.get('time_override',False) or any(proposed.get(k)!=original.get(k) for k in ('in_time','out_time'))
    cursor.execute('SELECT id,ProposedJSON,Reason FROM faculty_attendance_corrections WHERE RequestedBy=%s AND ClientKey=%s',(user['username'],key))
    existing=cursor.fetchone()
    if existing:
        if decode(existing['ProposedJSON'])!=proposed or existing['Reason']!=reason:
            raise HTTPException(409,'This retry key was already used for a different correction')
        return existing['id']
    cursor.execute("SELECT id FROM faculty_attendance_corrections WHERE FacultyID=%s AND OnDate=%s AND Status='Pending'",(fid,on_date))
    if cursor.fetchone():
        raise HTTPException(409,'A correction for this faculty/date is already pending')
    payroll=finalized(cursor,fid,on_date)
    cursor.execute('''INSERT INTO faculty_attendance_corrections
        (FacultyID,OnDate,OriginalJSON,ProposedJSON,Reason,RequestedBy,ClientKey,PayrollReview)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',(fid,on_date,encode(original),encode(proposed),reason,user['username'],key,payroll))
    correction_id=cursor.lastrowid
    audit(cursor,user,'correction_requested',reason,fid,original,dict(id=correction_id,on_date=on_date,**proposed,payroll_review=payroll))
    return correction_id


def save_day(payload,user,face_only=False):
    admin(user);on_date=str(iso(payload.on_date))
    with write(user) as cursor:
        check_revision(payload.expected_revision,snapshot(cursor,on_date))
        saved=records(cursor,on_date)
        leave_map={str(r['FacultyID']):approved_status(r,on_date) for r in approved(cursor,on_date,on_date) if approved_status(r,on_date)}
        faculty={str(r['Facultyid']) for r in hr().get_faculty_list(cursor)}
        if face_only:
            scans=hr().get_faculty_face_attendance_map(cursor,on_date)
            selected=payload.faculty_ids or list(scans)
            rows=[dict(faculty_id=fid,status='Present') for fid in selected if fid in scans]
        else:
            rows=[r.model_dump() for r in payload.rows]
        if len({r['faculty_id'] for r in rows})!=len(rows):
            raise HTTPException(422,'Duplicate faculty in attendance payload')
        queued=[];written=0
        originals=None
        for row in rows:
            fid,status=row['faculty_id'],row['status']
            if fid not in faculty or status not in STATUSES:
                raise HTTPException(422,'Unknown faculty or attendance status')
            old=saved.get(fid,leave_map.get(fid,'Unmarked'))
            if status==old:
                continue
            # Saved marks, leave overlaps and finalized payroll always require review.
            if fid in saved or fid in leave_map or finalized(cursor,fid,on_date):
                if originals is None:originals=person_snapshots(cursor,on_date)
                queued.append(queue_correction(cursor,user,fid,on_date,dict(status=status),payload.reason or ('Face scan conflicts with recorded attendance' if face_only else ''),uuid4().hex,original=originals[fid]))
                continue
            if on_date<today().isoformat() and not payload.reason.strip():
                raise HTTPException(422,'A reason is required for backdated attendance')
            put_day(cursor,fid,on_date,status);written+=1
            audit(cursor,user,'face_applied' if face_only else 'marked',payload.reason or 'Initial daily submission',fid,dict(on_date=on_date,status=old),dict(on_date=on_date,status=status))
        return dict(status='success',written=written,updated=written,correction_ids=queued,revision=snapshot(cursor,on_date),message=f'{written} attendance rows saved; {len(queued)} corrections pending approval.')


def corrections(user, faculty_id=None, on_date=None):
    with read() as cursor:
        if user.get('role')!='admin':
            faculty_id=leaves.identity(cursor,user)
            if not faculty_id:
                raise HTTPException(403,'Faculty identity required')
        sql='SELECT * FROM faculty_attendance_corrections WHERE 1=1';args=[]
        if faculty_id:sql+=' AND FacultyID=%s';args.append(faculty_id)
        if on_date:sql+=' AND OnDate=%s';args.append(str(iso(on_date)))
        cursor.execute(sql+' ORDER BY id DESC LIMIT 200',tuple(args))
        return dict(status='success',rows=cursor.fetchall())


def request_correction(payload,user):
    on_date=str(iso(payload.on_date))
    with write(user) as cursor:
        leaves.own_or_admin(cursor,user,payload.faculty_id)
        cursor.execute('SELECT id,FacultyID,OnDate,ProposedJSON,Reason FROM faculty_attendance_corrections WHERE RequestedBy=%s AND ClientKey=%s',(user['username'],payload.client_key))
        retry=cursor.fetchone()
        if retry:
            proposal=payload.model_dump(include={'status','in_time','out_time','remarks'},exclude_unset=True)
            saved=decode(retry['ProposedJSON'])
            for key in ('in_time','out_time'):
                if proposal.get(key) and clock(proposal[key]):proposal[key]=clock(proposal[key]).strftime('%H:%M:%S')
            if retry['FacultyID']!=payload.faculty_id or str(retry['OnDate'])!=on_date or retry['Reason']!=payload.reason or any(saved.get(k)!=v for k,v in proposal.items()):
                raise HTTPException(409,'Retry key already used for another correction')
            return dict(status='success',id=retry['id'])
        check_revision(payload.expected_revision,snapshot(cursor,on_date))
        fid=payload.faculty_id
        if not any(str(r['Facultyid'])==fid for r in hr().get_faculty_list(cursor)):
            raise HTTPException(404,'Faculty not found')
        proposal=payload.model_dump(include={'status','in_time','out_time','remarks'},exclude_unset=True)
        return dict(status='success',id=queue_correction(cursor,user,fid,on_date,proposal,payload.reason,payload.client_key))


def decide(correction_id,payload,user):
    admin(user)
    with write(user) as cursor:
        cursor.execute('SELECT * FROM faculty_attendance_corrections WHERE id=%s FOR UPDATE',(correction_id,))
        row=cursor.fetchone()
        if not row:raise HTTPException(404,'Correction not found')
        if row['Status']!='Pending' or row['Revision']!=payload.expected_revision:
            raise HTTPException(409,'Correction already decided or changed; reload')
        if row['RequestedBy']==user['username']:
            raise HTTPException(403,'A different administrator must review this correction')
        original,proposed=decode(row['OriginalJSON']),decode(row['ProposedJSON'])
        on_date=str(row['OnDate']);fid=str(row['FacultyID'])
        payroll=(bool(row['PayrollReview']) or finalized(cursor,fid,on_date)) if payload.status=='Approved' else False
        if payload.status=='Approved':
            if person_snapshot(cursor,fid,on_date)!=original:
                raise HTTPException(409,'Underlying attendance or punches changed; reject and request a fresh correction')
            put_day(cursor,fid,on_date,proposed['status'])
            if proposed.get('periods')!=original.get('periods'):
                cursor.execute('DELETE FROM faculty_attendance_periods WHERE FacultyID=%s AND OnDate=%s',(fid,on_date))
                for period in proposed['periods']:
                    cursor.execute('INSERT INTO faculty_attendance_periods(FacultyID,OnDate,PeriodNo,Status,Remarks) VALUES(%s,%s,%s,%s,%s)',(fid,on_date,period['PeriodNo'],period['Status'],period.get('Remarks')))
        cursor.execute('''UPDATE faculty_attendance_corrections SET Status=%s,Revision=Revision+1,
            DecidedBy=%s,DecisionReason=%s,DecidedOn=UTC_TIMESTAMP(6),PayrollReview=%s WHERE id=%s''',
            (payload.status,user['username'],payload.reason,payroll,correction_id))
        audit(cursor,user,'correction_'+payload.status.lower(),payload.reason,fid,original,dict(id=correction_id,on_date=on_date,**proposed,payroll_review=payroll))
        return dict(status='success',payroll_review=payroll,message='Correction '+payload.status.lower()+('. Payroll reconciliation required; salary records unchanged.' if payroll else '.'))


def resolve_payroll(correction_id,payload,user):
    admin(user)
    with write(user) as cursor:
        cursor.execute('SELECT * FROM faculty_attendance_corrections WHERE id=%s FOR UPDATE',(correction_id,))
        row=cursor.fetchone()
        if not row:raise HTTPException(404,'Correction not found')
        if row['Status']!='Approved' or not row['PayrollReview'] or row['PayrollResolvedOn'] or row['Revision']!=payload.expected_revision:
            raise HTTPException(409,'No unresolved approved payroll review at this revision')
        cursor.execute('UPDATE faculty_attendance_corrections SET Revision=Revision+1,PayrollResolution=%s,PayrollResolvedBy=%s,PayrollResolvedOn=UTC_TIMESTAMP(6) WHERE id=%s',(payload.reason,user['username'],correction_id))
        audit(cursor,user,'payroll_reconciled',payload.reason,row['FacultyID'],dict(id=correction_id),dict(resolution=payload.reason,on_date=str(row['OnDate'])))
        return dict(status='success',message='Reconciliation recorded. No salary values were changed.')


def timetable(cursor,on_date):
    if not hr()._table_exists(cursor,'timetable2_saved_slots') or not hr()._table_exists(cursor,'timetable2_teachers'):
        return {}
    cursor.execute('''SELECT t.faculty_ref_id,s.period_index,s.subject_name,s.class_client_id,s.day_label
        FROM timetable2_saved_slots s JOIN timetable2_teachers t ON t.client_id=s.teacher_id
        WHERE LOWER(s.day_label) IN (%s,%s) ORDER BY s.period_index''',
        (iso(on_date).strftime('%A').lower(),iso(on_date).strftime('%a').lower()))
    result={}
    for r in cursor.fetchall():
        result.setdefault(str(r['faculty_ref_id']),{}).setdefault(str(int(r['period_index'])+1),[]).append(r)
    return result


def periods(on_date,period_count,user):
    # Daily response establishes a consistent eligibility/scope convention.
    with read() as cursor:
        result=build_day(cursor,on_date,user)
        cursor.execute('SELECT FacultyID,PeriodNo,Status,Remarks FROM faculty_attendance_periods WHERE OnDate=%s ORDER BY FacultyID,PeriodNo',(on_date,))
        saved={}
        for r in cursor.fetchall():saved.setdefault(str(r['FacultyID']),{})[str(r['PeriodNo'])]=r
        schedule=timetable(cursor,on_date)
        for row in result['rows']:
            fid=str(row['Facultyid']);values=saved.get(fid,{})
            # Unscheduled teaching slots are labelled, never used as absence marks.
            row['periods']={str(p):values.get(str(p),{}).get('Status','Unmarked') for p in range(1,period_count+1)}
            row['period_sources']={str(p):'manual' if str(p) in values else 'unmarked' for p in range(1,period_count+1)}
            row['schedule']=schedule.get(fid,{})
            row['remarks']=next((r['Remarks'] for r in values.values() if r.get('Remarks')),'')
        # This cursor supplies both saved marks and revision from one DB snapshot.
        result['revision']=snapshot(cursor,on_date)
        result['period_count']=period_count
    return result


def save_periods(payload,user):
    admin(user);on_date=str(iso(payload.on_date))
    with write(user) as cursor:
        check_revision(payload.expected_revision,snapshot(cursor,on_date))
        valid={str(r['Facultyid']) for r in hr().get_faculty_list(cursor)}
        leave_ids={str(r['FacultyID']) for r in approved(cursor,on_date,on_date) if approved_status(r,on_date)}
        if len({r.faculty_id for r in payload.rows})!=len(payload.rows):
            raise HTTPException(422,'Duplicate faculty in period register')
        queued=[];written=0
        originals=person_snapshots(cursor,on_date)
        for row in payload.rows:
            if row.faculty_id not in valid:raise HTTPException(422,'Unknown faculty')
            original=originals[row.faculty_id]
            old={str(r['PeriodNo']):r for r in original['periods']}
            marks=[]
            # Merge the selected range; periods beyond period_count remain untouched.
            for key,value in row.periods.items():
                if not key.isdigit() or not 1<=int(key)<=payload.period_count or value not in STATUSES:
                    raise HTTPException(422,'Invalid period or attendance status')
                if value!='Unmarked':
                    marks.append(dict(PeriodNo=int(key),Status=value,Remarks=row.remarks or None))
            marks.extend(r for r in original['periods'] if int(r['PeriodNo'])>payload.period_count)
            marks.sort(key=lambda r:r['PeriodNo'])
            if marks==original['periods']:continue
            # Incomplete sessions cannot imply a complete day.
            statuses=[row.periods.get(str(p),'Unmarked') for p in range(1,payload.period_count+1)]
            derived=derive_periods(statuses)
            proposal=dict(periods=marks,status=derived or original['status'])
            if original['periods'] or original['status']!='Unmarked' or row.faculty_id in leave_ids or finalized(cursor,row.faculty_id,on_date):
                queued.append(queue_correction(cursor,user,row.faculty_id,on_date,proposal,payload.reason,uuid4().hex,original=original))
                continue
            if on_date<today().isoformat() and not payload.reason.strip():
                raise HTTPException(422,'A reason is required for backdated periods')
            for r in marks:
                cursor.execute('INSERT INTO faculty_attendance_periods(FacultyID,OnDate,PeriodNo,Status,Remarks) VALUES(%s,%s,%s,%s,%s)',(row.faculty_id,on_date,r['PeriodNo'],r['Status'],r.get('Remarks')))
            if derived:put_day(cursor,row.faculty_id,on_date,derived)
            written+=1
            audit(cursor,user,'period_marked',payload.reason or 'Initial period submission',row.faculty_id,dict(on_date=on_date,**original),dict(on_date=on_date,**proposal))
        return dict(status='success',written=written,correction_ids=queued,revision=snapshot(cursor,on_date),message=f'{written} period rows saved; {len(queued)} corrections pending approval.')


def monthly_revision(cursor,year,start_month):
    months=hr().build_academic_months(year,start_month)
    start=months[0]['key']+'-01';last=months[-1]
    end=last['key']+'-'+str(last['max_days'])
    return snapshot(cursor,start,end,year)


def save_monthly(payload,user):
    admin(user)
    with write(user) as cursor:
        check_revision(payload.expected_revision,monthly_revision(cursor,payload.academic_year,payload.start_month))
        valid={str(r['Facultyid']) for r in hr().get_faculty_list(cursor)}
        months=hr().build_academic_months(payload.academic_year,payload.start_month)
        maximum={m['key']:m['max_days'] for m in months}
        changed=0
        for fid,values in payload.faculty_months.items():
            if fid not in valid:raise HTTPException(422,'Unknown faculty')
            for month,value in values.items():
                working=payload.working_days.get(month)
                if month not in maximum or working is None or not 0<=value<=working<=maximum[month] or int(value*2)!=value*2 or int(working*2)!=working*2:
                    raise HTTPException(422,'Monthly totals must be within working days, in half-day steps')
                cursor.execute('SELECT WorkingDays,PresentDays FROM faculty_monthly_attendance WHERE FacultyID=%s AND AcademicYear=%s AND MonthKey=%s',(fid,payload.academic_year,month))
                old=cursor.fetchone()
                if old and float(old['WorkingDays'])==working and float(old['PresentDays'])==value:continue
                if finalized(cursor,fid,month+'-01'):
                    raise HTTPException(409,'Finalized payroll: use dated corrections and controlled payroll reconciliation; monthly totals cannot overwrite this month')
                if old and not payload.reason.strip():raise HTTPException(422,'A reason is required to revise saved monthly totals')
                cursor.execute('''INSERT INTO faculty_monthly_attendance(FacultyID,AcademicYear,MonthKey,WorkingDays,PresentDays)
                    VALUES(%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE WorkingDays=VALUES(WorkingDays),PresentDays=VALUES(PresentDays),UpdatedOn=CURRENT_TIMESTAMP''',
                    (fid,payload.academic_year,month,working,value))
                audit(cursor,user,'monthly_saved',payload.reason or 'Initial monthly aggregate',fid,dict(month=month,values=old),dict(month=month,working_days=working,present_days=value))
                changed+=1
        return dict(status='success',written=changed,revision=monthly_revision(cursor,payload.academic_year,payload.start_month))


def late_register(month,user):
    start,end=hr().get_month_date_range(month)
    with read() as cursor:
        faculty=visible(cursor,user,hr().get_faculty_list(cursor));by_id={str(f['Facultyid']):f for f in faculty}
        bio=punches(cursor,str(start),str(end));policies=policy_data(cursor);extra=overrides(cursor,str(start),str(end));cal=calendar_data(cursor,str(start),str(end))
        effective=timing_range(cursor,str(start),str(end),faculty)
        rows=[]
        for (fid,on_date),timing in effective.items():
            if fid not in by_id:continue
            f=by_id[fid];policy=policy_for(fid,on_date,policies,extra)
            work=working_day(f,iso(on_date),cal,policy)
            minutes=timing['late_minutes'] or 0
            rows.append(dict(FacultyID=fid,FacultyName=f['FullName'],department=f['department'],Designation=f['Designation'],OnDate=on_date,
                FirstPunch=timing['first_punch'],LastPunch=timing['last_punch'],LateMinutes=timing['late_minutes'],
                GraceTime=f"{policy['shift_start']} + {policy['grace_minutes']}m",Severity='Needs Review' if timing['late_minutes'] is None else 'Critical' if minutes>=31 else 'Late' if minutes else 'On Time',
                Notes='; '.join(text for flag,text in [(timing['missing_checkin'],'Missing check-in'),(timing['checkout_overdue'],'Missing checkout'),(timing['duplicate_punches'],'Duplicate punches'),(timing['invalid_punches'],'Invalid punches'),(timing.get('needs_schedule_review'),'Half-day schedule requires review'),(bool(timing['early_minutes']),'Early departure')] if flag),**timing))
        rows.sort(key=lambda r:(r['OnDate'],r['LateMinutes'] or 0),reverse=True)
        return dict(status='success',month=month,rows=rows,summary=dict(late_days=sum((r['LateMinutes'] or 0)>0 for r in rows),critical_days=sum(r['Severity']=='Critical' for r in rows),avg_late_minutes=round(sum(r['LateMinutes'] or 0 for r in rows)/len(rows),1) if rows else 0))


def analytics(start,end,user,department='',designation='',category='',source='',status='',search=''):
    first,last=iso(start),iso(end)
    if last<first or (last-first).days>366:raise HTTPException(422,'Select an ordered range of at most 367 days')
    with read() as cursor:
        faculty=visible(cursor,user,hr().get_faculty_list(cursor))
        faculty=[f for f in faculty if (not department or f['department']==department) and (not designation or f['Designation']==designation) and (not category or f.get('Teaching_Nonteaching')==category) and (not search or search.lower() in (str(f['Facultyid'])+' '+f['FullName']).lower())]
        cursor.execute('SELECT FacultyID,OnDate,`Leave` FROM facultyattendance WHERE OnDate BETWEEN %s AND %s ORDER BY ID',(start,end))
        saved={(str(r['FacultyID']),str(r['OnDate'])):r['Leave'] for r in cursor.fetchall()}
        applications=approved(cursor,start,end);cal=calendar_data(cursor,start,end);extra=overrides(cursor,start,end);origins=sources(cursor,start,end)
        history=roster(cursor);timings=timing_range(cursor,start,end,faculty)
        cursor.execute("SELECT FacultyID,OnDate,COUNT(*) AS n FROM faculty_attendance_corrections WHERE Status='Pending' AND OnDate BETWEEN %s AND %s GROUP BY FacultyID,OnDate",(start,end))
        pending={(str(r['FacultyID']),str(r['OnDate'])):r['n'] for r in cursor.fetchall()}
        # One batched read for the full date range; no per-day API requests.
        cells=[];trend=[];current=first
        while current<=last:
            daystr=current.isoformat();daycells=[]
            for f in faculty:
                fid=str(f['Facultyid'])
                if not roster_eligible(f,current,history):continue
                work=working_day(f,current,cal,extra.get((fid,daystr),{}))
                leave=next((approved_status(a,daystr) for a in applications if str(a['FacultyID'])==fid and approved_status(a,daystr)),None)
                mark=saved.get((fid,daystr),leave or ('Holiday' if work is False else 'Unmarked'))
                origin=origins.get((fid,daystr),'manual') if (fid,daystr) in saved else 'approved_leave' if leave else 'calendar' if work is False else 'unmarked'
                if status and mark!=status or source and origin!=source:continue
                timing=timings.get((fid,daystr),{})
                cell=dict(faculty_id=fid,name=f['FullName'],department=f['department'],on_date=daystr,status=mark,source=origin,working_day=work,pending=pending.get((fid,daystr),0),leave_conflict=bool(leave and (fid,daystr) in saved and mark!=leave),late_minutes=timing.get('late_minutes'),missing_checkout=bool(timing.get('first_punch') and timing.get('checkout_overdue')),duplicate_punches=timing.get('duplicate_punches',0),needs_schedule_review=timing.get('needs_schedule_review',False))
                daycells.append(cell);cells.append(cell)
            eligible=[c for c in daycells if c['working_day'] is True]
            present=sum(1 if c['status'] in ('Present','On Duty','Work From Home') else .5 if c['status']=='Half Day' else 0 for c in eligible)
            trend.append(dict(on_date=daystr,eligible=len(eligible),present=present,percentage=round(present/len(eligible)*100,2) if eligible else None,unknown_calendar=sum(c['working_day'] is None for c in daycells)))
            current+=timedelta(days=1)
        totals=[]
        for f in faculty:
            group=[c for c in cells if c['faculty_id']==str(f['Facultyid'])]
            counts={s:sum(c['status']==s for c in group) for s in STATUSES}
            eligible=[c for c in group if c['working_day'] is True]
            present=sum(1 if c['status'] in ('Present','On Duty','Work From Home') else .5 if c['status']=='Half Day' else 0 for c in eligible)
            totals.append(dict(faculty_id=f['Facultyid'],name=f['FullName'],working_days=len(eligible),present_days=present,counts=counts,late_days=sum((c['late_minutes'] or 0)>0 for c in group),percentage=round(present/len(eligible)*100,2) if eligible else None,calendar_unknown=sum(c['working_day'] is None for c in group)))
        ids={str(f['Facultyid']) for f in faculty}
        cursor.execute("SELECT id,FacultyID,Actor,Action,Reason,PreviousJSON,UpdatedJSON,CreatedOn FROM faculty_leave_audit WHERE LEFT(Action,11)='attendance_' ORDER BY id DESC LIMIT 300")
        activity=[r for r in cursor.fetchall() if str(r['FacultyID']) in ids and start<=str((decode(r['UpdatedJSON']) or {}).get('on_date',(decode(r['UpdatedJSON']) or {}).get('month','')))[:10]<=end][:30]
        insights=[]
        for summary in totals:
            own=[c for c in cells if c['faculty_id']==str(summary['faculty_id'])]
            late=[c for c in own if (c['late_minutes'] or 0)>0]
            if len(late)>=2:insights.append(dict(kind='Repeated lateness',faculty_id=summary['faculty_id'],name=summary['name'],dates=[c['on_date'] for c in late],evidence=f'{len(late)} late arrivals using configured shift policies'))
            absent=[]
            for c in own:
                if c['working_day'] is False:continue
                if c['status']=='Absent' and c['working_day'] is True:absent.append(c['on_date'])
                else:
                    if len(absent)>=2:insights.append(dict(kind='Consecutive absence',faculty_id=summary['faculty_id'],name=summary['name'],dates=absent,evidence=f'{len(absent)} consecutive configured working days marked absent'))
                    absent=[]
            if len(absent)>=2:insights.append(dict(kind='Consecutive absence',faculty_id=summary['faculty_id'],name=summary['name'],dates=absent,evidence=f'{len(absent)} consecutive configured working days marked absent'))
        for kind,predicate in [('Unmarked attendance',lambda c:c['status']=='Unmarked'),('Missing checkout',lambda c:c['missing_checkout']),('Duplicate biometric punches',lambda c:c['duplicate_punches']>0),('Pending correction',lambda c:c['pending']>0),('Leave conflict',lambda c:c['leave_conflict']),('Half-day schedule',lambda c:c['needs_schedule_review'])]:
            for cell in [c for c in cells if predicate(c)][:10]:insights.append(dict(kind=kind,faculty_id=cell['faculty_id'],name=cell['name'],dates=[cell['on_date']],evidence=kind+' in recorded attendance evidence'))
        departments=[]
        for department_name in sorted({c['department'] or 'Unassigned' for c in cells}):
            group=[c for c in cells if (c['department'] or 'Unassigned')==department_name and c['working_day'] is True]
            present=sum(1 if c['status'] in ('Present','On Duty','Work From Home') else .5 if c['status']=='Half Day' else 0 for c in group)
            departments.append(dict(name=department_name,eligible_days=len(group),present_days=present,percentage=round(present/len(group)*100,2) if group else None))
        if hr()._table_exists(cursor,'face_attendance_records'):
            cursor.execute('''SELECT student_id,attendance_date,attendance_time,device_name,sync_status FROM face_attendance_records
                WHERE attendance_date BETWEEN %s AND %s ORDER BY attendance_time DESC LIMIT 100''',(start,end))
            for r in cursor.fetchall():
                if str(r['student_id']) in ids:activity.append(dict(FacultyID=r['student_id'],Actor=r['device_name'] or 'Device record',Action='face_scan_'+r['sync_status'],Reason='Recorded Android face scan; sync status '+r['sync_status'],CreatedOn=str(r['attendance_time']),time_zone='Asia/Kolkata'))
        activity.sort(key=lambda r:str(r['CreatedOn']),reverse=True)
        return dict(status='success',cells=cells,trend=trend,summary=totals,activity=activity[:30],insights=insights,departments=departments,calendar_note='Percentages include only explicitly configured working days. Unknown calendar dates are excluded; no payable-day inference is made.')
