"""Transactional leave workflows on the existing tenant-local HRM database.

Request code never provisions schema. Run faculty_leave_schema.sql during setup.
All audit entries and notifications commit in the same transaction as their action.
"""
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import json

from fastapi import HTTPException
import database
from faculty_leave_domain import LeavePolicy, approval_actor, accrued, calendar_days, iso, slice_days, year_bounds, expiring_credits


def today():
    return datetime.now(ZoneInfo('Asia/Kolkata')).date()


def decode(value, default=None):
    return json.loads(value) if isinstance(value, (str, bytes)) else (value if value is not None else default)


def encode(value):
    return json.dumps(value, default=str, ensure_ascii=False)


def admin(user):
    if user.get('role') != 'admin':
        raise HTTPException(403, 'Administrator permission required')


@contextmanager
def transaction():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'Database unavailable')
    try:
        # Discard connection bootstrap reads before opening our owned transaction.
        conn.rollback()
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        # A request can read identity/application data before waiting for the
        # faculty lock. After that wait, validation must see the prior writer's
        # committed approvals/reservations, not an earlier repeatable-read view.
        cursor.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
        # Consistent UTC timestamps across workers, including SLA comparisons.
        cursor.execute("SET time_zone = '+00:00'")
        yield cursor
        conn.commit()
    except Exception as exc:
        conn.rollback()
        if getattr(exc,'errno',None) in (1062,1205,1213):
            raise HTTPException(409,'A concurrent leave change conflicted with this action; reload and retry') from exc
        raise
    finally:
        conn.close()


def audit(cursor, user, action, reason='', faculty=None, application=None, previous=None, updated=None):
    cursor.execute('''INSERT INTO faculty_leave_audit
        (ApplicationID,FacultyID,Actor,Action,Reason,PreviousJSON,UpdatedJSON)
        VALUES(%s,%s,%s,%s,%s,%s,%s)''',
        (application, faculty, user['username'], action, reason or '', encode(previous), encode(updated)))


def identity(cursor, user):
    cursor.execute('SELECT FacultyID FROM faculty_leave_identity WHERE Username=%s', (user.get('username'),))
    row = cursor.fetchone()
    return str(row['FacultyID']) if row else None


def own_or_admin(cursor, user, faculty):
    if user.get('role') != 'admin' and identity(cursor, user) != str(faculty):
        raise HTTPException(403, 'This faculty record is outside your leave scope')


def lock_faculty(cursor, faculty):
    # Every leave write and salary generation uses this lock before other locks.
    cursor.execute('SELECT Facultyid,department,Designation,Employment_Type,doj FROM faculty WHERE Facultyid=%s FOR UPDATE', (faculty,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, 'Faculty not found')
    return row


def resolve_policy(cursor, faculty, kind, on_date):
    cursor.execute('''SELECT id,PolicyJSON FROM faculty_leave_policies WHERE
        EffectiveFrom<=%s AND (EffectiveTo IS NULL OR EffectiveTo>=%s)
        AND LeaveType IN (%s,'*') AND Department IN (%s,'') AND Designation IN (%s,'')
        ORDER BY (LeaveType=%s) DESC,(Department<>'') DESC,(Designation<>'') DESC,EffectiveFrom DESC,id DESC LIMIT 1''',
        (on_date,on_date,kind,faculty.get('department') or '',faculty.get('Designation') or '',kind))
    row = cursor.fetchone()
    return (row['id'], LeavePolicy.model_validate(decode(row['PolicyJSON']))) if row else (None, LeavePolicy(effective_from=date(1900,1,1)))


def classification(kind, config, policy):
    if policy.classification:
        return policy.classification
    if kind.lower() in ('on duty','on-duty','work from home','wfh'):
        return 'attendance'
    if kind.lower() in ('loss of pay','lop') or not config.get('IsPaid', 1):
        return 'unpaid'
    return 'paid'


def calendar(cursor, faculty, start, end):
    cursor.execute('''SELECT HolidayDate, HolidayType FROM faculty_holidays
        WHERE HolidayDate BETWEEN %s AND %s AND AppliesTo IN ('All Faculty','All',%s,%s)''',
        (str(start),str(end),faculty.get('department') or '',str(faculty.get('Facultyid',''))))
    rows = cursor.fetchall()
    return ([r['HolidayDate'] for r in rows if r['HolidayType'] != 'Working Day'],
            [r['HolidayDate'] for r in rows if r['HolidayType'] == 'Working Day'])


def balance_data(cursor, year, faculty_id=None, as_of=None):
    """Batch aggregate applications and adjustment events; never save a second balance."""
    import FacultyHRMRouter as hr
    as_of = iso(as_of or today())
    year_bounds(year)
    year=f'{year[:4]}-{str(int(year[:4])+1)[-2:]}'
    aliases=(year,f'{year[:4]}-{int(year[:4])+1}')
    faculty = hr.get_faculty_list(cursor)
    if faculty_id:
        faculty = [f for f in faculty if str(f['Facultyid']) == str(faculty_id)]
    configs = hr.get_leave_type_configs(cursor, active_only=False)
    cursor.execute('SELECT FacultyID,Casual_Leaves,Sick_Leaves,Earned_Leaves FROM faculty_leave_settings')
    settings = {str(r['FacultyID']): r for r in cursor.fetchall()}
    cursor.execute('SELECT * FROM faculty_leave_allotments WHERE AcademicYear IN (%s,%s)', aliases)
    allotments = cursor.fetchall()
    cursor.execute('SELECT * FROM faculty_leave_adjustments WHERE AcademicYear IN (%s,%s)', aliases)
    adjustments = cursor.fetchall()
    cursor.execute('''SELECT a.*,s.DaysJSON,s.PolicyJSON,s.AcademicYear FROM faculty_leave_applications a
        LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        WHERE a.Status IN ('Approved','Pending') AND a.FromDate<=%s AND a.ToDate>=%s''',
        (f'{int(year[:4])+2}-01-01',f'{year[:4]}-01-01'))
    applications = cursor.fetchall()
    cursor.execute('SELECT * FROM faculty_leave_policies ORDER BY EffectiveFrom DESC,id DESC')
    policies = cursor.fetchall()
    result = []
    for f in faculty:
        fid = str(f['Facultyid']); items = []
        for cfg in configs:
            kind = cfg['LeaveType']
            candidates = [p for p in policies if p['LeaveType'] in ('*',kind) and p['Department'] in ('',f.get('department')) and p['Designation'] in ('',f.get('Designation')) and str(p['EffectiveFrom'])[:10]<=as_of.isoformat() and (not p['EffectiveTo'] or str(p['EffectiveTo'])[:10]>=as_of.isoformat())]
            candidates.sort(key=lambda p:(p['LeaveType']==kind,bool(p['Department']),bool(p['Designation']),str(p['EffectiveFrom']),p['id']),reverse=True)
            policy = LeavePolicy.model_validate(decode(candidates[0]['PolicyJSON'])) if candidates else LeavePolicy(effective_from=date(1900,1,1))
            first,last = year_bounds(year,policy.academic_start_month)
            setting_key = {'Casual Leave':'Casual_Leaves','Sick Leave':'Sick_Leaves','Earned Leave':'Earned_Leaves'}.get(kind)
            entitlement = policy.annual_entitlement if policy.annual_entitlement is not None else float(settings.get(fid,{}).get(setting_key,cfg['DefaultDays']) or 0)
            earned = accrued(entitlement,policy,year,as_of)
            grants=[dict(amount=float(a['AllottedDays']),start=a['ValidFrom'] or first,end=a['ValidTo'],category='special') for a in allotments if str(a['FacultyID'])==fid and a['LeaveType']==kind]
            active = [a for a in adjustments if str(a['FacultyID'])==fid and a['LeaveType']==kind and iso(a['EffectiveOn'])<=as_of]
            reversed_ids = {a['ReversesID'] for a in active if a['ReversesID']}
            valid_adjustments=[a for a in active if not a['ReversesID'] and a['id'] not in reversed_ids]
            grants.extend(dict(amount=float(a['Days']),start=a['EffectiveOn'],end=a['ExpiresOn'],category='manual') for a in valid_adjustments if float(a['Days'])>0)
            corrections=sum(float(a['Days']) for a in valid_adjustments if float(a['Days'])<0 and (not a['ExpiresOn'] or iso(a['ExpiresOn'])>=as_of))
            used = pending = reserved = entitlement_used = 0.0
            usage={}
            for a in applications:
                if str(a['FacultyID'])!=fid or a['LeaveType']!=kind:
                    continue
                if a.get('AcademicYear') and a['AcademicYear'] not in aliases:
                    continue
                days = sum(decode(a['DaysJSON']).values()) if a.get('AcademicYear') else slice_days(a,first,last,decode(a.get('DaysJSON')))
                historical_class=decode(a.get('PolicyJSON'),{}).get('classification') or classification(kind,cfg,LeavePolicy(effective_from=date(1900,1,1)))
                if a['Status']=='Approved':
                    used += days
                    if historical_class=='paid':
                        entitlement_used+=days
                        charged=decode(a.get('DaysJSON')) or legacy_days(a)
                        for day,n in charged.items():
                            if a.get('AcademicYear') or first<=iso(day)<=last:
                                usage[day]=usage.get(day,0)+float(n)
                else:
                    pending += days
                    if historical_class=='paid' and decode(a.get('PolicyJSON'),{}).get('reserve_pending',False):
                        reserved += days
            credits=expiring_credits(grants,usage,as_of)
            special=credits['special'];manual=credits['manual']+corrections
            kind_class=classification(kind,cfg,policy)
            remaining = round(earned+special+manual-entitlement_used,2)
            items.append(dict(leave_type=kind,default_allotted=earned,annual_entitlement=entitlement,special_allotted=special,
                adjustments=manual,expired=credits['expired'],allotted=round(earned+special+manual,2),used=used,entitlement_used=entitlement_used,pending=pending,
                reserved=reserved,balance=remaining,
                available=round(remaining-reserved,2),classification=kind_class))
        row = dict(faculty_id=fid,faculty_name=f.get('FullName') or fid,department=f.get('department'),designation=f.get('Designation'),leave_balances=items)
        for prefix,kind in [('casual','Casual Leave'),('sick','Sick Leave'),('earned','Earned Leave')]:
            item = next((b for b in items if b['leave_type']==kind),{})
            for suffix,key in [('allotted','allotted'),('used','used'),('balance','balance')]:
                row[f'{prefix}_{suffix}'] = item.get(key,0)
        result.append(row)
    return result


def request_row(cursor, application, lock=False):
    cursor.execute('''SELECT a.*,s.Revision,s.AcademicYear,s.PolicyJSON,s.DaysJSON,s.CurrentLevel,s.LevelStarted,
        s.SubmittedBy,s.OwnerUsername,s.NeedsClarification,f.department,f.Designation
        FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        LEFT JOIN faculty f ON f.Facultyid=a.FacultyID WHERE a.id=%s''' + (' FOR UPDATE' if lock else ''), (application,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404,'Application not found')
    return row


def route_allowed(cursor, row, user):
    policy = LeavePolicy.model_validate(decode(row.get('PolicyJSON'))) if row.get('PolicyJSON') else LeavePolicy(effective_from=date(1900,1,1))
    index = row.get('CurrentLevel') or 0
    level = policy.levels[min(index,len(policy.levels)-1)]
    cursor.execute('''SELECT Delegate FROM faculty_leave_delegations WHERE Active=1
        AND ValidFrom<=%s AND ValidTo>=%s AND Department IN ('',%s)
        AND Approver IN (''' + ','.join(['%s']*max(1,len(level.approvers))) + ')',
        (today(),today(),row.get('department') or '',*(level.approvers or [''])))
    delegates = [r['Delegate'] for r in cursor.fetchall()]
    started = row.get('LevelStarted')
    escalated = bool(started and level.escalate_after_hours and datetime.now(timezone.utc).replace(tzinfo=None)-datetime.fromisoformat(str(started)) >= timedelta(hours=level.escalate_after_hours))
    return approval_actor(level,user,row.get('OwnerUsername'),policy.allow_self_approval,delegates,escalated)


def can_read(cursor, row, user):
    if user.get('role')=='admin' or identity(cursor,user)==str(row['FacultyID']) or route_allowed(cursor,row,user):
        return True
    cursor.execute('SELECT id FROM faculty_leave_audit WHERE ApplicationID=%s AND Actor=%s LIMIT 1',(row['id'],user['username']))
    return bool(cursor.fetchone())


def notify(cursor, row, event, revision):
    policy = LeavePolicy.model_validate(decode(row['PolicyJSON']))
    if policy.notifications.get(event,True) is False:
        return
    recipients = {row.get('OwnerUsername'),row.get('SubmittedBy')}
    if row.get('Status')=='Pending':
        recipients.update(policy.levels[min(row.get('CurrentLevel') or 0,len(policy.levels)-1)].approvers)
        if policy.levels[min(row.get('CurrentLevel') or 0,len(policy.levels)-1)].admin:
            cursor.execute("SELECT username FROM ERP_Users WHERE role='admin'")
            recipients.update(r['username'] for r in cursor.fetchall())
    for recipient in recipients - {None,''}:
        cursor.execute('''INSERT IGNORE INTO faculty_leave_notifications
            (ApplicationID,Recipient,Event,Revision) VALUES(%s,%s,%s,%s)''',(row['id'],recipient,event,revision))


def payroll_review(cursor, row, revision, reason):
    # Save review requests for existing slips. Never mutate a locked/paid salary.
    cursor.execute('''SELECT SalaryMonth,IsLocked,PayrollStatus FROM faculty_salary_slips
        WHERE FacultyID=%s AND SalaryMonth BETWEEN %s AND %s FOR UPDATE''',
        (row['FacultyID'],str(row['FromDate'])[:7],str(row['ToDate'])[:7]))
    slips = cursor.fetchall()
    for slip in slips:
        cursor.execute('''INSERT IGNORE INTO faculty_leave_payroll_reviews
            (ApplicationID,FacultyID,SalaryMonth,Revision,Reason) VALUES(%s,%s,%s,%s,%s)''',
            (row['id'],row['FacultyID'],slip['SalaryMonth'],revision,reason))
    return slips


def create(payload,user):
    import FacultyHRMRouter as hr
    start,end=hr.parse_date(payload.from_date),hr.parse_date(payload.to_date)
    if not start or not end:
        raise HTTPException(400,'Use valid dates in YYYY-MM-DD or DD-MM-YYYY format')
    with transaction() as c:
        own_or_admin(c,user,payload.faculty_id)
        faculty = lock_faculty(c,payload.faculty_id)
        if payload.client_key:
            c.execute('''SELECT s.ApplicationID,a.FacultyID,a.LeaveType,a.FromDate,a.ToDate,a.SessionMode,a.Reason
                FROM faculty_leave_request_state s JOIN faculty_leave_applications a ON a.id=s.ApplicationID
                WHERE s.SubmittedBy=%s AND s.ClientKey=%s''',(user['username'],payload.client_key))
            existing=c.fetchone()
            if existing:
                if any(str(existing[key] or '')!=str(value or '') for key,value in
                    [('FacultyID',payload.faculty_id),('LeaveType',payload.leave_type),('FromDate',start),
                     ('ToDate',end),('SessionMode',payload.session_mode),('Reason',payload.reason)]):
                    raise HTTPException(409,'Retry key was already used for a different application')
                return dict(status='success',id=existing['ApplicationID'],replayed=True)
        configs = hr.get_leave_type_configs(c,active_only=True)
        config = next((r for r in configs if r['LeaveType']==payload.leave_type),None)
        if not config:
            raise HTTPException(400,'Choose an active configured leave type')
        try:
            if payload.leave_type=='Half Day' and payload.session_mode!='Half Day':
                raise ValueError('Choose Half Day session for the Half Day leave type')
            policy_id,policy=resolve_policy(c,faculty,payload.leave_type,start)
            joined=hr.parse_date(str(faculty.get('doj') or ''))
            if policy.minimum_service_days and (not joined or (start-joined).days<policy.minimum_service_days):
                raise ValueError('Faculty has not completed the required service period')
            if policy.eligible_employment_types and faculty.get('Employment_Type') not in policy.eligible_employment_types:
                raise ValueError('This employment type is not eligible for the selected leave policy')
            if not policy.allow_backdated and start<today():
                raise ValueError('Backdated leave is not permitted')
            if start>=today() and (start-today()).days<policy.advance_days:
                raise ValueError('Insufficient advance notice')
            holidays,working=calendar(c,faculty,start,end)
            days=calendar_days(start,end,payload.session_mode,policy,holidays,working)
            year=payload.academic_year or hr.get_current_academic_year(c)
            first,last=year_bounds(year,policy.academic_start_month)
            year=f'{first.year}-{str(first.year+1)[-2:]}'
            if start<first or end>last:
                raise ValueError('Split requests at the academic-year boundary')
        except ValueError as exc:
            raise HTTPException(400,str(exc)) from exc
        c.execute("SELECT id FROM faculty_leave_applications WHERE FacultyID=%s AND Status IN ('Pending','Approved') AND FromDate<=%s AND ToDate>=%s LIMIT 1",(payload.faculty_id,end.isoformat(),start.isoformat()))
        if c.fetchone():
            raise HTTPException(409,'Leave overlaps an existing pending or approved request')
        kind_class=classification(payload.leave_type,config,policy)
        if kind_class=='paid' and policy.enforce_balance and not policy.allow_negative:
            available=next(b['available'] for b in balance_data(c,year,payload.faculty_id,start)[0]['leave_balances'] if b['leave_type']==payload.leave_type)
            if sum(days.values())>available:
                raise HTTPException(409,'Insufficient available leave balance')
        c.execute('SELECT Username FROM faculty_leave_identity WHERE FacultyID=%s',(payload.faculty_id,))
        owner=c.fetchone();owner=owner['Username'] if owner else None
        # Every new application receives a frozen policy/calendar calculation.
        snapshot=policy.model_dump(mode='json');snapshot['classification']=kind_class
        status='Pending' if config.get('RequiresApproval',1) else 'Approved'
        if status=='Approved' and owner==user['username'] and not policy.allow_self_approval:
            status='Pending'
        c.execute('''INSERT INTO faculty_leave_applications (FacultyID,LeaveType,FromDate,ToDate,TotalDays,SessionMode,Reason,Status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',(payload.faculty_id,payload.leave_type,start.isoformat(),end.isoformat(),sum(days.values()),payload.session_mode,payload.reason,status))
        application=c.lastrowid
        c.execute('''INSERT INTO faculty_leave_request_state
            (ApplicationID,AcademicYear,PolicyID,PolicyJSON,DaysJSON,SubmittedBy,OwnerUsername,ClientKey)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s)''',(application,year,policy_id,encode(snapshot),encode(days),user['username'],owner,payload.client_key))
        row=dict(id=application,FacultyID=payload.faculty_id,FromDate=start,ToDate=end,PolicyJSON=snapshot,SubmittedBy=user['username'],OwnerUsername=owner,Status=status,CurrentLevel=0)
        audit(c,user,'submitted',payload.reason,payload.faculty_id,application,updated=dict(status=status,days=days,policy_id=policy_id))
        notify(c,row,'submitted',1)
        if status=='Approved':
            payroll_review(c,row,1,'Auto-approved leave requires payroll review')
        return dict(status='success',id=application,revision=1,application_status=status,total_days=sum(days.values()),calculation=days)


def decide(application,payload,user):
    with transaction() as c:
        row=request_row(c,application)
        lock_faculty(c,row['FacultyID'])
        row=request_row(c,application,True)
        if row.get('PolicyJSON'):
            policy=LeavePolicy.model_validate(decode(row['PolicyJSON']))
        else:
            from FacultyHRMRouter import get_leave_type_configs
            config=next((r for r in get_leave_type_configs(c) if r['LeaveType']==row['LeaveType']),{'IsPaid':1})
            policy=LeavePolicy(name='Legacy calendar-day policy',effective_from=date(1900,1,1),
                enforce_balance=False,allow_negative=True,
                classification=classification(row['LeaveType'],config,LeavePolicy(effective_from=date(1900,1,1))))
        revision=row.get('Revision') or 0
        if payload.expected_revision is None or payload.expected_revision!=revision:
            raise HTTPException(409,dict(message='Application changed; reload before deciding',revision=revision))
        action=payload.status; note=(payload.approver_note or '').strip()
        if action in ('Rejected','Cancelled','Clarification') and not note:
            raise HTTPException(400,'A decision reason is required')
        owner=identity(c,user)==str(row['FacultyID'])
        if action!='Cancelled' and owner and not policy.allow_self_approval:
            raise HTTPException(403,'Policy does not permit self approval')
        if action=='Cancelled':
            if not (user.get('role')=='admin' or owner):
                raise HTTPException(403,'Only the owner or administrator may cancel leave')
            if row['Status']=='Approved' and not policy.allow_cancel_approved:
                raise HTTPException(403,'Approved cancellation is not permitted by policy')
            if row['Status'] not in ('Pending','Approved'):
                raise HTTPException(409,'Only pending or approved requests can be cancelled')
        else:
            if row['Status']!='Pending':
                raise HTTPException(409,'This request has already been decided')
            if not route_allowed(c,row,user):
                if not (payload.override and user.get('role')=='admin' and policy.allow_admin_override and note and (not owner or policy.allow_self_approval)):
                    raise HTTPException(403,'You are not an authorized approver at this level')
            if row.get('NeedsClarification') and action!='Clarification':
                raise HTTPException(409,'Wait for the applicant clarification response')
        if action not in ('Approved','Rejected','Cancelled','Clarification'):
            raise HTTPException(400,'Invalid approval action')
        level=row.get('CurrentLevel') or 0
        next_status=action
        if action=='Approved':
            level+=1
            if level<len(policy.levels):
                next_status='Pending'
            elif policy.enforce_balance and not policy.allow_negative:
                # Pending reservations include this request; add its own reservation back.
                from FacultyHRMRouter import get_current_academic_year
                year_start=iso(row['FromDate']);year_start=year_start.year-(year_start.month<policy.academic_start_month)
                year=f'{year_start}-{str(year_start+1)[-2:]}'
                item=next((b for b in balance_data(c,year,row['FacultyID'],row['FromDate'])[0]['leave_balances'] if b['leave_type']==row['LeaveType']),{})
                if policy.classification not in ('unpaid','attendance') and item.get('classification')=='paid' and float(row['TotalDays'])>item.get('available',0)+(float(row['TotalDays']) if policy.reserve_pending else 0):
                    raise HTTPException(409,'Balance no longer covers this request')
        if action=='Clarification':
            next_status='Pending'
        if not row.get('PolicyJSON'):
            c.execute('SELECT Username FROM faculty_leave_identity WHERE FacultyID=%s',(row['FacultyID'],))
            owner_row=c.fetchone()
            row['PolicyJSON']=policy.model_dump(mode='json')
            row['OwnerUsername']=owner_row['Username'] if owner_row else None
            start=iso(row['FromDate']);academic=start.year-(start.month<policy.academic_start_month)
            c.execute('''INSERT INTO faculty_leave_request_state
                (ApplicationID,AcademicYear,Revision,PolicyJSON,DaysJSON,SubmittedBy,OwnerUsername) VALUES(%s,%s,0,%s,%s,%s,%s)''',
                (application,f'{academic}-{str(academic+1)[-2:]}',encode(row['PolicyJSON']),encode(legacy_days(row)),'',row['OwnerUsername']))
        new_revision=revision+1
        c.execute('''UPDATE faculty_leave_request_state SET Revision=%s,CurrentLevel=%s,
            NeedsClarification=%s,LevelStarted=UTC_TIMESTAMP(6) WHERE ApplicationID=%s AND Revision=%s''',
            (new_revision,level,int(action=='Clarification'),application,revision))
        if c.rowcount!=1:
            raise HTTPException(409,'Conflicting simultaneous decision')
        c.execute('''UPDATE faculty_leave_applications SET Status=%s,ApproverID=%s,ApproverNote=%s,
            DecisionOn=CASE WHEN %s='Pending' THEN NULL ELSE UTC_TIMESTAMP() END WHERE id=%s''',
            (next_status,user['username'],note,next_status,application))
        audit(c,user,'override' if payload.override else action.lower(),note,row['FacultyID'],application,
            previous=dict(status=row['Status'],revision=revision,level=row.get('CurrentLevel') or 0,approver=row.get('ApproverID'),note=row.get('ApproverNote'),decision_on=row.get('DecisionOn')),updated=dict(status=next_status,revision=new_revision,level=level))
        previous_status=row['Status']
        row.update(Status=next_status,CurrentLevel=level)
        notify(c,row,'clarification' if action=='Clarification' else 'decision',new_revision)
        if next_status=='Approved' and policy.classification not in ('unpaid','attendance') and policy.notifications.get('balance_low',True):
            start=iso(row['FromDate']);start_year=start.year-(start.month<policy.academic_start_month)
            year=row.get('AcademicYear') or f'{start_year}-{str(start_year+1)[-2:]}'
            account=balance_data(c,year,row['FacultyID'],max(today(),start))
            item=next((b for b in account[0]['leave_balances'] if b['leave_type']==row['LeaveType']),None) if account else None
            if item and item['classification']=='paid' and item['available']<=0:
                notify(c,row,'balance_low',new_revision)
        reviews=[]
        if next_status=='Approved' or (action=='Cancelled' and previous_status=='Approved'):
            reviews=payroll_review(c,row,new_revision,note or 'Leave decision changed')
        return dict(status='success',application_status=next_status,revision=new_revision,current_level=level,payroll_reviews=len(reviews))


def legacy_days(row):
    day,end=iso(row['FromDate']),iso(row['ToDate']);days={}
    while day<=end:
        days[day.isoformat()]=.5 if row.get('SessionMode')=='Half Day' and day==end else 1.0
        day+=timedelta(days=1)
    return days


def freeze_legacy_type(cursor,kind,config,user):
    """Preserve known pre-change metadata without inventing submission history."""
    if not config:
        return
    cursor.execute('''SELECT a.*,i.Username AS OwnerUsername FROM faculty_leave_applications a
        LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        LEFT JOIN faculty_leave_identity i ON i.FacultyID=a.FacultyID
        WHERE a.LeaveType=%s AND s.ApplicationID IS NULL''',(kind,))
    rows=cursor.fetchall()
    for row in rows:
        policy=LeavePolicy(name='Legacy calendar-day policy',effective_from=date(1900,1,1),enforce_balance=False,
            allow_negative=True,classification=classification(kind,config,LeavePolicy(effective_from=date(1900,1,1))))
        start=iso(row['FromDate']);year=start.year-(start.month<6)
        cursor.execute('''INSERT IGNORE INTO faculty_leave_request_state
            (ApplicationID,AcademicYear,Revision,PolicyJSON,DaysJSON,SubmittedBy,OwnerUsername)
            VALUES(%s,%s,0,%s,%s,'',%s)''',
            (row['id'],f'{year}-{str(year+1)[-2:]}',encode(policy.model_dump(mode='json')),encode(legacy_days(row)),row['OwnerUsername']))
        if cursor.rowcount:
            audit(cursor,user,'legacy_metadata_preserved','Preserved known policy before leave-type edit',row['FacultyID'],row['id'],
                previous=dict(type_config=config),updated=dict(classification=policy.classification,submission_actor='Not recorded'))


def applications(user, *, faculty_id=None, status=None, search='', department='', designation='',
                 leave_type='', from_date=None, to_date=None, academic_year=None,
                 page=1, page_size=50, sort='recent', queue=False):
    """Filter, count, summarize and page on the server using identical scope predicates."""
    if status and status not in ('Pending','Approved','Rejected','Cancelled'):
        raise HTTPException(400,'Invalid leave application status')
    with transaction() as c:
        where=['1=1'];args=[]
        joins=''' FROM faculty_leave_applications a LEFT JOIN faculty f ON f.Facultyid=a.FacultyID
            LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id'''
        if user.get('role')!='admin' or queue:
            # Route membership is evaluated in SQL before LIMIT, never by fetching all requests.
            level="JSON_EXTRACT(s.PolicyJSON,CONCAT('$.levels[',COALESCE(s.CurrentLevel,0),']'))"
            route=f'''(JSON_CONTAINS(JSON_EXTRACT({level},'$.approvers'),JSON_QUOTE(%s)) OR
                (%s='admin' AND JSON_EXTRACT({level},'$.admin')=true) OR
                (TIMESTAMPDIFF(HOUR,s.LevelStarted,UTC_TIMESTAMP())>=JSON_EXTRACT({level},'$.escalate_after_hours')
                 AND JSON_CONTAINS(JSON_EXTRACT({level},'$.escalate_to'),JSON_QUOTE(%s))) OR EXISTS (
                    SELECT 1 FROM faculty_leave_delegations d WHERE d.Delegate=%s AND d.Active=1
                    AND d.ValidFrom<=%s AND d.ValidTo>=%s AND d.Department IN ('',f.department)
                    AND JSON_CONTAINS(JSON_EXTRACT({level},'$.approvers'),JSON_QUOTE(d.Approver))))'''
            params=[user['username'],user.get('role'),user['username'],user['username'],today(),today()]
            if user.get('role')=='admin':
                route=f'(s.ApplicationID IS NULL OR {route})'
            if queue:
                where.append(f"({route} OR (a.Status<>'Pending' AND EXISTS(SELECT 1 FROM faculty_leave_audit e WHERE e.ApplicationID=a.id AND e.Actor=%s)))");args.extend([*params,user['username']])
            else:
                where.append(f'''(a.FacultyID=(SELECT FacultyID FROM faculty_leave_identity WHERE Username=%s)
                    OR {route} OR EXISTS(SELECT 1 FROM faculty_leave_audit e WHERE e.ApplicationID=a.id AND e.Actor=%s))''')
                args.extend([user['username'],*params,user['username']])
        for field,value in [('a.FacultyID',faculty_id),('a.Status',status),('f.department',department),('f.Designation',designation),('a.LeaveType',leave_type)]:
            if value:
                where.append(field+'=%s');args.append(value)
        if search:
            where.append("(CONCAT_WS(' ',f.Faculty_Name,f.Last_Name,a.FacultyID,a.Reason) LIKE %s)");args.append('%'+search+'%')
        if academic_year:
            try:
                first,last=year_bounds(academic_year)
            except ValueError as exc:
                raise HTTPException(400,str(exc)) from exc
            where.append("(s.AcademicYear IN (%s,%s) OR ((s.ApplicationID IS NULL OR s.AcademicYear='') AND a.FromDate<=%s AND a.ToDate>=%s))")
            args.extend([f'{first.year}-{str(first.year+1)[-2:]}',f'{first.year}-{first.year+1}',last.isoformat(),first.isoformat()])
        try:
            if from_date:
                where.append('a.ToDate>=%s');args.append(iso(from_date).isoformat())
            if to_date:
                where.append('a.FromDate<=%s');args.append(iso(to_date).isoformat())
            if from_date and to_date and iso(from_date)>iso(to_date):
                raise ValueError('Date range is reversed')
        except ValueError as exc:
            raise HTTPException(400,str(exc)) from exc
        sql=joins+' WHERE '+' AND '.join(where)
        c.execute('''SELECT COUNT(*) AS total,
            COALESCE(SUM(a.Status='Approved'),0) AS approved,COALESCE(SUM(a.Status='Pending'),0) AS pending,
            COALESCE(SUM(a.Status='Rejected'),0) AS rejected,
            COUNT(DISTINCT CASE WHEN a.Status='Approved' AND a.FromDate<=%s AND a.ToDate>=%s
                AND (s.ApplicationID IS NULL OR JSON_EXTRACT(s.DaysJSON,CONCAT('$.”',%s,'”')) IS NOT NULL) THEN a.FacultyID END) AS today,
            AVG(CASE WHEN a.Status IN ('Approved','Rejected') AND a.DecisionOn>=a.AppliedOn
                AND EXISTS(SELECT 1 FROM faculty_leave_audit ev WHERE ev.ApplicationID=a.id AND ev.Action IN ('approved','rejected','override'))
                THEN TIMESTAMPDIFF(SECOND,a.AppliedOn,a.DecisionOn)/3600 END) AS hours,
            COALESCE(SUM(a.Status IN ('Approved','Rejected') AND a.DecisionOn>=a.AppliedOn
                AND JSON_EXTRACT(s.PolicyJSON,'$.sla_hours') IS NOT NULL
                AND JSON_TYPE(JSON_EXTRACT(s.PolicyJSON,'$.sla_hours'))<>'NULL'),0) AS sla_eligible,
            COALESCE(SUM(a.Status IN ('Approved','Rejected') AND a.DecisionOn>=a.AppliedOn
                AND TIMESTAMPDIFF(SECOND,a.AppliedOn,a.DecisionOn)<=JSON_EXTRACT(s.PolicyJSON,'$.sla_hours')*3600),0) AS sla_met,
            COALESCE(SUM(a.Status='Pending' AND TIMESTAMPDIFF(SECOND,s.LevelStarted,UTC_TIMESTAMP())>
                JSON_EXTRACT(s.PolicyJSON,'$.sla_hours')*3600),0) AS overdue
            '''.replace('”','"')+sql,tuple([today().isoformat()]*3+args))
        summary=c.fetchone()
        orders={'recent':'a.AppliedOn DESC,a.id DESC','date':'a.FromDate,a.id','name':'f.Faculty_Name,f.Last_Name,a.id'}
        c.execute('''SELECT a.*,CONCAT_WS(' ',f.Faculty_Name,f.Last_Name) AS FacultyName,
            f.department AS Department,f.Designation,COALESCE(s.Revision,0) AS Revision,
            s.CurrentLevel,s.NeedsClarification,s.LevelStarted,s.PolicyJSON,s.OwnerUsername
            '''+sql+' ORDER BY '+orders.get(sort,orders['recent'])+' LIMIT %s OFFSET %s',tuple(args+[page_size,(page-1)*page_size]))
        rows=c.fetchall()
        for row in rows:
            row['CanDecide']=row['Status']=='Pending' and not row.get('NeedsClarification') and route_allowed(c,row,user)
            row['CanRespond']=row['Status']=='Pending' and bool(row.get('NeedsClarification')) and (user.get('role')=='admin' or identity(c,user)==str(row['FacultyID']))
            policy=LeavePolicy.model_validate(decode(row['PolicyJSON'])) if row.get('PolicyJSON') else LeavePolicy(effective_from=date(1900,1,1))
            row['CanCancel']=row['Status'] in ('Pending','Approved') and (row['Status']!='Approved' or policy.allow_cancel_approved) and (user.get('role')=='admin' or identity(c,user)==str(row['FacultyID']))
        return dict(status='success',applications=rows,total=int(summary['total']),summary=summary,page=page,page_size=page_size)


def month_classification(cursor,faculty,month):
    from FacultyHRMRouter import get_month_date_range
    first,last=get_month_date_range(month)
    cursor.execute('''SELECT a.*,s.DaysJSON,s.PolicyJSON,t.IsPaid FROM faculty_leave_applications a
        LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        LEFT JOIN faculty_leave_types t ON t.LeaveType=a.LeaveType
        WHERE a.FacultyID=%s AND a.Status='Approved' AND a.FromDate<=%s AND a.ToDate>=%s''',
        (faculty,last.isoformat(),first.isoformat()))
    totals={'paid':0.0,'unpaid':0.0,'attendance':0.0}
    for row in cursor.fetchall():
        snapshot=decode(row.get('PolicyJSON'),{})
        kind=snapshot.get('classification') or ('unpaid' if row['LeaveType'] in ('Loss Of Pay','LOP') or row.get('IsPaid')==0 else 'attendance' if row['LeaveType'] in ('On Duty','Work From Home') else 'paid')
        totals[kind]+=slice_days(row,first,last,decode(row.get('DaysJSON')))
    return totals


def dispatch_reminders(cursor):
    next_day=(today()+timedelta(days=1)).isoformat()
    cursor.execute('''SELECT a.*,s.PolicyJSON,s.CurrentLevel,s.Revision,s.SubmittedBy,s.OwnerUsername,s.LevelStarted
        FROM faculty_leave_applications a JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        WHERE (a.Status='Pending' AND TIMESTAMPDIFF(SECOND,s.LevelStarted,UTC_TIMESTAMP())>
            JSON_EXTRACT(s.PolicyJSON,'$.sla_hours')*3600)
        OR (a.Status='Approved' AND (a.FromDate=%s OR a.ToDate=%s))''',(next_day,next_day))
    rows=cursor.fetchall();processed=0
    for row in rows:
        events=['overdue'] if row['Status']=='Pending' else [event for event,key in [('starting','FromDate'),('ending','ToDate')] if str(row[key])[:10]==next_day]
        for event in events:
            notify(cursor,row,event,row['Revision']);processed+=1
    return dict(status='success',processed=processed)


def run_school_reminders(connection):
    """Reuse the ERP worker's already tenant-resolved connection, never a fallback."""
    cursor=connection.cursor(dictionary=True)
    try:
        connection.autocommit=False
        cursor.execute("SET time_zone = '+00:00'")
        result=dispatch_reminders(cursor)
        connection.commit()
        return result
    except Exception as exc:
        connection.rollback()
        if getattr(exc,'errno',None)==1146:
            return dict(status='not_provisioned',processed=0)
        raise
    finally:
        cursor.close()
