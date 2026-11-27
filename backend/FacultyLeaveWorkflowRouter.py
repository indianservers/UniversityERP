"""Leave policy, approval, adjustment and reconciliation API extensions."""
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field
from AuthRouter import require_roles
from faculty_leave_domain import LeavePolicy, StrictModel, iso, year_bounds
import faculty_leave_service as service

router=APIRouter(prefix='/leaves',tags=['Faculty leave workflows'])
auth=require_roles('admin','faculty')
admin_auth=require_roles('admin')


class Adjustment(StrictModel):
    faculty_id: str = Field(min_length=1,max_length=45)
    leave_type: str = Field(min_length=1,max_length=50)
    academic_year: str = Field(min_length=7,max_length=20)
    days: float = Field(ge=-366,le=366)
    kind: Literal['opening','grant','correction','carry_forward','reversal'] = 'correction'
    effective_on: date
    expires_on: date | None = None
    reverses_id: int | None = Field(default=None,ge=1)
    reason: str = Field(min_length=1,max_length=500)
    client_key: str = Field(min_length=8,max_length=80)


class Identity(StrictModel):
    username: str = Field(min_length=1,max_length=50)
    faculty_id: str = Field(min_length=1,max_length=45)
    reason: str = Field(min_length=1,max_length=500)


class Delegation(StrictModel):
    approver: str = Field(min_length=1,max_length=50)
    delegate: str = Field(min_length=1,max_length=50)
    valid_from: date
    valid_to: date
    department: str = Field(default='',max_length=100)
    reason: str = Field(min_length=1,max_length=500)


class Explanation(StrictModel):
    reason: str = Field(min_length=1,max_length=500)


class Estimate(StrictModel):
    faculty_id: str = Field(min_length=1,max_length=45)
    leave_type: str = Field(min_length=1,max_length=50)
    from_date: date
    to_date: date
    session_mode: Literal['Full Day','Half Day']='Full Day'


class BulkItem(StrictModel):
    application_id: int = Field(ge=1)
    expected_revision: int = Field(ge=0)


class BulkDecision(StrictModel):
    applications: list[BulkItem] = Field(min_length=1,max_length=100)
    status: Literal['Approved','Rejected']
    reason: str = Field(min_length=1,max_length=300)


@router.post('/approvals/bulk')
def bulk_decide(payload:BulkDecision,user:dict=Depends(auth)):
    from FacultyHRMRouter import LeaveDecisionPayload
    results=[]
    for item in payload.applications:
        try:
            with service.transaction() as c:
                row=service.request_row(c,item.application_id)
                policy=LeavePolicy.model_validate(service.decode(row['PolicyJSON'])) if row.get('PolicyJSON') else None
                if not policy or not policy.allow_bulk or not service.route_allowed(c,row,user):
                    raise HTTPException(403,'Bulk approval is not authorized by this request policy')
            result=service.decide(item.application_id,LeaveDecisionPayload(status=payload.status,approver_note=payload.reason,expected_revision=item.expected_revision),user)
            results.append(dict(id=item.application_id,ok=True,result=result))
        except HTTPException as exc:
            results.append(dict(id=item.application_id,ok=False,status=exc.status_code,error=exc.detail))
    return dict(status='success',results=results)


@router.post('/estimate')
def estimate(payload:Estimate,user:dict=Depends(auth)):
    with service.transaction() as c:
        service.own_or_admin(c,user,payload.faculty_id)
        c.execute('SELECT Facultyid,department,Designation FROM faculty WHERE Facultyid=%s',(payload.faculty_id,))
        faculty=c.fetchone()
        if not faculty:
            raise HTTPException(404,'Faculty not found')
        policy_id,policy=service.resolve_policy(c,faculty,payload.leave_type,payload.from_date)
        holidays,working=service.calendar(c,faculty,payload.from_date,payload.to_date)
        from faculty_leave_domain import calendar_days
        try:
            days=calendar_days(payload.from_date,payload.to_date,payload.session_mode,policy,holidays,working)
        except ValueError as exc:
            raise HTTPException(400,str(exc)) from exc
        return dict(status='success',policy_id=policy_id,total_days=sum(days.values()),calculation=days,
            holidays=holidays,working_overrides=working,approval_route=[level.model_dump() for level in policy.levels],
            reserve_pending=policy.reserve_pending)


def validate_users(cursor,names):
    for name in set(names):
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role IN ('admin','faculty')",(name,))
        if not cursor.fetchone():
            raise HTTPException(400,f'Unknown ERP approver: {name}')


@router.get('/policies')
def policies(user:dict=Depends(auth)):
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_policies ORDER BY EffectiveFrom DESC,id DESC')
        return dict(status='success',policies=c.fetchall())


@router.post('/policies')
def save_policy(payload:LeavePolicy,user:dict=Depends(admin_auth)):
    service.admin(user)
    if payload.effective_from<service.today():
        raise HTTPException(400,'New policy versions must take effect today or later; use audited adjustments for history')
    with service.transaction() as c:
        # One metadata lock serializes policy changes without changing existing versions.
        c.execute('SELECT LeaveType FROM faculty_leave_types ORDER BY id FOR UPDATE')
        kinds=[r['LeaveType'] for r in c.fetchall()]
        if payload.leave_type!='*' and payload.leave_type not in kinds:
            raise HTTPException(400,'Choose an existing leave type')
        validate_users(c,[name for level in payload.levels for name in level.approvers+level.escalate_to])
        c.execute('''SELECT id FROM faculty_leave_policies WHERE LeaveType=%s AND Department=%s AND Designation=%s
            AND EffectiveFrom=%s LIMIT 1''',(payload.leave_type,payload.department,payload.designation,payload.effective_from))
        if c.fetchone():
            raise HTTPException(409,'A version already starts on this date; choose a later effective date')
        c.execute('''INSERT INTO faculty_leave_policies (EffectiveFrom,EffectiveTo,LeaveType,Department,Designation,PolicyJSON,Actor)
            VALUES(%s,%s,%s,%s,%s,%s,%s)''',(payload.effective_from,payload.effective_to,payload.leave_type,payload.department,payload.designation,service.encode(payload.model_dump(mode='json')),user['username']))
        policy_id=c.lastrowid
        service.audit(c,user,'policy_created',payload.name,updated=dict(id=policy_id,policy=payload.model_dump(mode='json')))
        return dict(status='success',id=policy_id)


@router.post('/identities')
def bind_identity(payload:Identity,user:dict=Depends(admin_auth)):
    service.admin(user)
    if not payload.reason.strip():
        raise HTTPException(400,'A reason is required')
    with service.transaction() as c:
        validate_users(c,[payload.username]);service.lock_faculty(c,payload.faculty_id)
        c.execute('SELECT * FROM faculty_leave_identity WHERE Username=%s OR FacultyID=%s FOR UPDATE',(payload.username,payload.faculty_id))
        previous=c.fetchall()
        if any(r['Username']!=payload.username or str(r['FacultyID'])!=payload.faculty_id for r in previous):
            raise HTTPException(409,'This account or faculty is already bound; identity reassignment requires a reviewed migration')
        c.execute('INSERT IGNORE INTO faculty_leave_identity(Username,FacultyID) VALUES(%s,%s)',(payload.username,payload.faculty_id))
        service.audit(c,user,'identity_bound',payload.reason,payload.faculty_id,previous=previous,updated=payload.model_dump())
        return dict(status='success')


@router.get('/identities')
def identities(user:dict=Depends(admin_auth)):
    service.admin(user)
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_identity ORDER BY Username')
        return dict(status='success',identities=c.fetchall())


@router.post('/delegations')
def delegate(payload:Delegation,user:dict=Depends(admin_auth)):
    service.admin(user)
    if payload.approver==payload.delegate or payload.valid_to<payload.valid_from or not payload.reason.strip():
        raise HTTPException(400,'Choose different users, an ordered validity range and a reason')
    with service.transaction() as c:
        validate_users(c,[payload.approver,payload.delegate])
        c.execute('''INSERT INTO faculty_leave_delegations (Approver,Delegate,ValidFrom,ValidTo,Department)
            VALUES(%s,%s,%s,%s,%s)''',(payload.approver,payload.delegate,payload.valid_from,payload.valid_to,payload.department))
        result=c.lastrowid
        service.audit(c,user,'delegation_created',payload.reason,updated=dict(id=result,**payload.model_dump(mode='json')))
        return dict(status='success',id=result)


@router.post('/delegations/{delegation_id}/revoke')
def revoke(delegation_id:int,payload:Explanation,user:dict=Depends(admin_auth)):
    service.admin(user)
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_delegations WHERE id=%s FOR UPDATE',(delegation_id,))
        row=c.fetchone()
        if not row:
            raise HTTPException(404,'Delegation not found')
        c.execute('UPDATE faculty_leave_delegations SET Active=0 WHERE id=%s',(delegation_id,))
        service.audit(c,user,'delegation_revoked',payload.reason,previous=row,updated=dict(Active=0))
        return dict(status='success')


@router.get('/delegations')
def delegations(user:dict=Depends(admin_auth)):
    service.admin(user)
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_delegations ORDER BY id DESC')
        return dict(status='success',delegations=c.fetchall())


@router.post('/balances/adjustments')
def adjust(payload:Adjustment,user:dict=Depends(admin_auth)):
    service.admin(user)
    if not payload.reason.strip() or not payload.days:
        raise HTTPException(400,'A nonzero adjustment and reason are required')
    try:
        first,last=year_bounds(payload.academic_year)
    except ValueError as exc:
        raise HTTPException(400,str(exc)) from exc
    payload=payload.model_copy(update=dict(academic_year=f'{first.year}-{str(first.year+1)[-2:]}'))
    with service.transaction() as c:
        faculty=service.lock_faculty(c,payload.faculty_id)
        c.execute('SELECT * FROM faculty_leave_adjustments WHERE Actor=%s AND ClientKey=%s',(user['username'],payload.client_key))
        prior=c.fetchone()
        if prior:
            if any(str(prior[key] or '')!=str(value or '') for key,value in [('FacultyID',payload.faculty_id),('LeaveType',payload.leave_type),('AcademicYear',payload.academic_year),('Kind',payload.kind),('Reason',payload.reason),('EffectiveOn',payload.effective_on),('ExpiresOn',payload.expires_on),('ReversesID',payload.reverses_id)]) or float(prior['Days'])!=payload.days:
                raise HTTPException(409,'Retry key was already used for a different adjustment')
            return dict(status='success',id=prior['id'],replayed=True)
        c.execute('SELECT LeaveType,CarryForward FROM faculty_leave_types WHERE LeaveType=%s',(payload.leave_type,))
        config=c.fetchone()
        if not config:
            raise HTTPException(400,'Unknown leave type')
        _,policy=service.resolve_policy(c,faculty,payload.leave_type,payload.effective_on)
        first,last=year_bounds(payload.academic_year,policy.academic_start_month)
        if not first<=payload.effective_on<=last or (payload.expires_on and payload.expires_on<payload.effective_on):
            raise HTTPException(400,'Adjustment dates must match the academic year and expiry must follow its start')
        if payload.kind=='reversal':
            c.execute('SELECT * FROM faculty_leave_adjustments WHERE id=%s FOR UPDATE',(payload.reverses_id,))
            original=c.fetchone()
            if not original or original['ReversesID'] or str(original['FacultyID'])!=payload.faculty_id or original['LeaveType']!=payload.leave_type or original['AcademicYear']!=payload.academic_year or float(original['Days'])!=-payload.days:
                raise HTTPException(400,'A reversal must negate an original adjustment in the same faculty, type and year')
            c.execute('SELECT id FROM faculty_leave_adjustments WHERE ReversesID=%s',(payload.reverses_id,))
            if c.fetchone():
                raise HTTPException(409,'Adjustment was already reversed')
        elif payload.reverses_id:
            raise HTTPException(400,'Only a reversal may reference another adjustment')
        if payload.kind=='carry_forward':
            if not config['CarryForward'] or not 0<payload.days<=policy.carry_forward_limit:
                raise HTTPException(400,'Carry-forward exceeds policy limit or is not enabled')
            previous=f'{first.year-1}-{str(first.year)[-2:]}'
            prior_balance=next(b for b in service.balance_data(c,previous,payload.faculty_id,first-timedelta(days=1))[0]['leave_balances'] if b['leave_type']==payload.leave_type)
            c.execute("SELECT COALESCE(SUM(Days),0) AS total FROM faculty_leave_adjustments WHERE FacultyID=%s AND LeaveType=%s AND AcademicYear=%s AND Kind='carry_forward' AND id NOT IN (SELECT ReversesID FROM faculty_leave_adjustments WHERE ReversesID IS NOT NULL)",(payload.faculty_id,payload.leave_type,payload.academic_year))
            carried=float(c.fetchone()['total'])
            if payload.days+carried>min(policy.carry_forward_limit,max(0,prior_balance['balance'])):
                raise HTTPException(409,'Carry-forward exceeds remaining prior-year balance')
            if policy.carry_expiry_months:
                month=first.month+policy.carry_expiry_months
                expiry=date(first.year+(month-1)//12,(month-1)%12+1,1)-timedelta(days=1)
                if payload.expires_on!=expiry:
                    raise HTTPException(400,f'Policy requires expiry on {expiry.isoformat()}')
        c.execute('''INSERT INTO faculty_leave_adjustments
            (FacultyID,LeaveType,AcademicYear,Days,Kind,EffectiveOn,ExpiresOn,ReversesID,ClientKey,Reason,Actor)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',(payload.faculty_id,payload.leave_type,payload.academic_year,payload.days,payload.kind,payload.effective_on,payload.expires_on,payload.reverses_id,payload.client_key,payload.reason,user['username']))
        adjustment=c.lastrowid
        if payload.days<0 and not policy.allow_negative:
            # Evaluate the actual ledger after the proposed event. Reversing an
            # expired grant removes only its consumed contribution, not its full
            # original amount; a simple subtraction would reject valid reversals.
            item=next(b for b in service.balance_data(c,payload.academic_year,payload.faculty_id,payload.effective_on)[0]['leave_balances'] if b['leave_type']==payload.leave_type)
            if item['available']<0:
                raise HTTPException(409,'Adjustment would create a negative available balance')
        service.audit(c,user,'balance_'+payload.kind,payload.reason,payload.faculty_id,updated=dict(id=adjustment,**payload.model_dump(mode='json')))
        return dict(status='success',id=adjustment)


@router.get('/balances/{faculty_id}/history')
def balance_history(faculty_id:str,academic_year:str, page:int=Query(1,ge=1),page_size:int=Query(50,ge=1,le=200),user:dict=Depends(auth)):
    with service.transaction() as c:
        service.own_or_admin(c,user,faculty_id)
        try:
            first,last=year_bounds(academic_year)
        except ValueError as exc:
            raise HTTPException(400,str(exc)) from exc
        c.execute('SELECT * FROM faculty_leave_adjustments WHERE FacultyID=%s AND AcademicYear=%s ORDER BY id DESC LIMIT %s OFFSET %s',(faculty_id,academic_year,page_size,(page-1)*page_size))
        adjustments=c.fetchall()
        c.execute('SELECT * FROM faculty_leave_audit WHERE FacultyID=%s ORDER BY id DESC LIMIT %s OFFSET %s',(faculty_id,page_size,(page-1)*page_size))
        events=c.fetchall()
        c.execute('''SELECT a.*,s.DaysJSON FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
            WHERE a.FacultyID=%s AND a.FromDate<=%s AND a.ToDate>=%s ORDER BY a.id DESC LIMIT %s OFFSET %s''',(faculty_id,last,first,page_size,(page-1)*page_size))
        applications=c.fetchall()
        return dict(status='success',balances=service.balance_data(c,academic_year,faculty_id),adjustments=adjustments,events=events,applications=applications,page=page,page_size=page_size)


@router.get('/applications/{application_id}/history')
def history(application_id:int,user:dict=Depends(auth)):
    with service.transaction() as c:
        row=service.request_row(c,application_id)
        if not service.can_read(c,row,user):
            raise HTTPException(403,'Application outside your leave scope')
        c.execute('SELECT * FROM faculty_leave_audit WHERE ApplicationID=%s ORDER BY id',(application_id,))
        events=c.fetchall()
        policy=LeavePolicy.model_validate(service.decode(row['PolicyJSON'])) if row.get('PolicyJSON') else LeavePolicy(effective_from=date(1900,1,1))
        start=service.iso(row['FromDate']);year=start.year-(start.month<policy.academic_start_month)
        balances=service.balance_data(c,f'{year}-{str(year+1)[-2:]}',row['FacultyID'])
        c.execute('''SELECT a.id,a.FacultyID,a.FromDate,a.ToDate,a.Status FROM faculty_leave_applications a
            JOIN faculty f ON f.Facultyid=a.FacultyID WHERE f.department=%s AND a.id<>%s
            AND a.Status IN ('Pending','Approved') AND a.FromDate<=%s AND a.ToDate>=%s ORDER BY a.FromDate LIMIT 100''',
            (row['department'],application_id,row['ToDate'],row['FromDate']))
        conflicts=c.fetchall()
        holidays,_=service.calendar(c,dict(Facultyid=row['FacultyID'],department=row['department']),row['FromDate'],row['ToDate'])
        approver=user.get('role')=='admin' or service.route_allowed(c,row,user)
        return dict(status='success',application=row,events=events,current_balances=balances[0]['leave_balances'] if balances else [],
            department_overlaps=conflicts if approver else [],department_overlap_count=len(conflicts),holidays=holidays,approval_route=[level.model_dump() for level in policy.levels],
            can_decide=row['Status']=='Pending' and not row.get('NeedsClarification') and service.route_allowed(c,row,user))


@router.post('/applications/{application_id}/respond')
def respond(application_id:int,payload:Explanation,user:dict=Depends(auth)):
    with service.transaction() as c:
        row=service.request_row(c,application_id);service.own_or_admin(c,user,row['FacultyID']);service.lock_faculty(c,row['FacultyID']);row=service.request_row(c,application_id,True)
        if row['Status']!='Pending' or not row['NeedsClarification'] or not payload.reason.strip():
            raise HTTPException(409,'No clarification is awaiting a response')
        c.execute('UPDATE faculty_leave_request_state SET NeedsClarification=0,Revision=Revision+1,LevelStarted=UTC_TIMESTAMP(6) WHERE ApplicationID=%s',(application_id,))
        service.audit(c,user,'clarification_response',payload.reason,row['FacultyID'],application_id)
        service.notify(c,row,'submitted',row['Revision']+1)
        return dict(status='success',revision=row['Revision']+1)


@router.get('/payroll-reviews')
def payroll_reviews(page:int=Query(1,ge=1),page_size:int=Query(50,ge=1,le=200),user:dict=Depends(admin_auth)):
    service.admin(user)
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_payroll_reviews WHERE Status=\'Pending\' ORDER BY id DESC LIMIT %s OFFSET %s',(page_size,(page-1)*page_size))
        return dict(status='success',reviews=c.fetchall())


@router.post('/payroll-reviews/{review_id}/resolve')
def resolve_review(review_id:int,payload:Explanation,user:dict=Depends(admin_auth)):
    service.admin(user)
    if not payload.reason.strip():
        raise HTTPException(400,'Describe the payroll recalculation or compensating adjustment')
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_payroll_reviews WHERE id=%s FOR UPDATE',(review_id,))
        row=c.fetchone()
        if not row or row['Status']!='Pending':
            raise HTTPException(409,'Review not pending')
        c.execute("UPDATE faculty_leave_payroll_reviews SET Status='Resolved',Resolution=%s,ResolvedBy=%s WHERE id=%s",(payload.reason,user['username'],review_id))
        service.audit(c,user,'payroll_review_resolved',payload.reason,row['FacultyID'],row['ApplicationID'],previous=row,updated=dict(Status='Resolved'))
        return dict(status='success')


@router.get('/notifications')
def notifications(page:int=Query(1,ge=1),page_size:int=Query(50,ge=1,le=200),user:dict=Depends(auth)):
    with service.transaction() as c:
        c.execute('SELECT * FROM faculty_leave_notifications WHERE Recipient=%s ORDER BY id DESC LIMIT %s OFFSET %s',(user['username'],page_size,(page-1)*page_size))
        return dict(status='success',notifications=c.fetchall())


@router.post('/notifications/{notification_id}/read')
def read_notification(notification_id:int,user:dict=Depends(auth)):
    with service.transaction() as c:
        c.execute('UPDATE faculty_leave_notifications SET ReadOn=UTC_TIMESTAMP() WHERE id=%s AND Recipient=%s',(notification_id,user['username']))
        return dict(status='success')


@router.post('/notifications/reminders/run')
def reminders(user:dict=Depends(admin_auth)):
    """Idempotent in-app reminder dispatcher, callable by existing ERP scheduled jobs."""
    service.admin(user)
    with service.transaction() as c:
        return service.dispatch_reminders(c)
