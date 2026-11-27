"""Hostel integrity helpers; all locks and audit records live in the tenant database."""
import json
from threading import RLock
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
import database
from AuthRouter import require_roles

SCHEMA_LOCK = RLock()

router = APIRouter(prefix='/api/hostel-management', tags=['Hostel'])

DDL = [
    """CREATE TABLE IF NOT EXISTS campus_operation_locks (
        name VARCHAR(40) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS campus_operation_audit (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, module VARCHAR(30) NOT NULL,
        record_key VARCHAR(180) NOT NULL, action VARCHAR(60) NOT NULL,
        actor VARCHAR(180) NOT NULL, details TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_campus_audit(module,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS hostel_rooms (
        id INT AUTO_INCREMENT PRIMARY KEY, hostel_name VARCHAR(120) NOT NULL,
        block_name VARCHAR(120) NOT NULL DEFAULT '', room_number VARCHAR(50) NOT NULL,
        bed_labels TEXT NOT NULL, blocked_beds TEXT NOT NULL,
        UNIQUE KEY uq_hostel_room(hostel_name,block_name,room_number)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
]

def ensure_tables(conn):
    if database.is_production_safe_mode():
        return
    with SCHEMA_LOCK:
        cur = conn.cursor()
        try:
            for sql in DDL:
                cur.execute(sql)
            cur.execute("INSERT IGNORE INTO campus_operation_locks(name) VALUES ('hostel')")
            conn.commit()
        finally:
            cur.close()

def connection():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'Database unavailable')
    try:
        ensure_tables(conn)
        return conn
    except Exception:
        conn.close()
        raise

def lock(cur):
    cur.execute("SELECT name FROM campus_operation_locks WHERE name='hostel' FOR UPDATE")
    if not cur.fetchone():
        raise HTTPException(503, 'Hostel migration is required')

def audit(cur, user, action, key, details=None):
    cur.execute("INSERT INTO campus_operation_audit(module,record_key,action,actor,details) VALUES ('hostel',%s,%s,%s,%s)",
                (str(key), action, str(user.get('username') or user.get('user_id') or user.get('id') or 'admin'), json.dumps(details, default=str)))

def active_student(cur, stud_id):
    cur.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
    eligible=' AND COALESCE(s.Deactive,0)=0' if cur.fetchone() else ''
    cur.execute("""SELECT s.Stud_ID FROM studfulldetails s LEFT JOIN hostel_profiles h ON h.stud_id=s.Stud_ID
        WHERE s.Stud_ID=%s AND COALESCE(h.hostel_status,IF(COALESCE(s.Hostler,0)=1,'active','day_scholar'))='active'"""+eligible+' FOR UPDATE', (stud_id,))
    if not cur.fetchone():
        raise HTTPException(400, 'Select an active hosteller')

def validate_allocation(cur, payload):
    status = payload.hostel_status.strip().lower()
    if status not in {'active', 'inactive', 'day_scholar'}:
        raise HTTPException(400, 'Invalid hostel status')
    if payload.checkout_date and payload.admission_date and payload.checkout_date < payload.admission_date:
        raise HTTPException(400, 'Checkout cannot precede admission')
    if status != 'active':
        cur.execute("SELECT id FROM hostel_outpasses WHERE stud_id=%s AND status IN ('Pending','Approved','Departed') LIMIT 1", (payload.stud_id.strip(),))
        if cur.fetchone():
            raise HTTPException(409, 'Return or cancel outstanding outpasses before checkout')
        cur.execute("SELECT id FROM hostel_inventory WHERE stud_id=%s AND return_date IS NULL LIMIT 1", (payload.stud_id.strip(),))
        if cur.fetchone():
            raise HTTPException(409, 'Return issued hostel items before checkout')
        return
    room_key = (payload.hostel_name.strip(), payload.block_name.strip(), payload.room_number.strip())
    if not room_key[0] or not room_key[2] or not payload.bed_number.strip():
        raise HTTPException(400, 'Active allocation requires hostel, room and bed')
    cur.execute("SELECT * FROM hostel_rooms WHERE hostel_name=%s AND block_name=%s AND room_number=%s", room_key)
    room = cur.fetchone()
    if not room:
        raise HTTPException(400, 'Configure this room and its beds in Rooms before allocation')
    bed = payload.bed_number.strip()
    labels=json.loads(room['bed_labels']); blocked=json.loads(room['blocked_beds'])
    canonical=next((label for label in labels if label.casefold()==bed.casefold()),None)
    if canonical is None or canonical.casefold() in {label.casefold() for label in blocked}:
        raise HTTPException(409, 'Bed does not exist or is blocked')
    payload.hostel_name=room['hostel_name']; payload.block_name=room['block_name']; payload.room_number=room['room_number']; payload.bed_number=canonical
    cur.execute("""SELECT stud_id FROM hostel_profiles WHERE hostel_name=%s AND block_name=%s AND room_number=%s
        AND bed_number=%s AND hostel_status='active' AND stud_id<>%s LIMIT 1""", (room['hostel_name'],room['block_name'],room['room_number'],canonical,payload.stud_id.strip()))
    if cur.fetchone():
        raise HTTPException(409, 'This bed is already occupied; choose another bed')

class RoomPayload(BaseModel):
    hostel_name: str = Field(min_length=1, max_length=120)
    block_name: str = Field(default='', max_length=120)
    room_number: str = Field(min_length=1, max_length=50)
    bed_labels: list[str] = Field(min_length=1, max_length=100)
    blocked_beds: list[str] = Field(default_factory=list, max_length=100)

class BedPayload(BaseModel):
    label:str=Field(min_length=1,max_length=50)
    blocked:bool=False

class BedStatusPayload(BaseModel):
    blocked:bool

def mutate_bed(room_id,user,action,label,blocked=False):
    label=label.strip()
    if not label:raise HTTPException(400,'Enter a bed label')
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True);lock(cur)
        cur.execute('SELECT * FROM hostel_rooms WHERE id=%s FOR UPDATE',(room_id,));room=cur.fetchone()
        if not room:raise HTTPException(404,'Configure a room before adding beds')
        labels=json.loads(room['bed_labels']);blocked_beds=json.loads(room['blocked_beds'])
        existing=next((bed for bed in labels if bed.casefold()==label.casefold()),None)
        if action=='add':
            if existing:raise HTTPException(409,'This bed already exists in the room')
            if len(labels)>=100:raise HTTPException(400,'A room can contain at most 100 beds')
            labels.append(label)
            if blocked:blocked_beds.append(label)
        else:
            if not existing:raise HTTPException(404,'Bed not found')
            label=existing
            if action=='delete' or blocked:
                cur.execute("SELECT stud_id FROM hostel_profiles WHERE hostel_status='active' AND hostel_name=%s AND block_name=%s AND room_number=%s AND bed_number=%s LIMIT 1",(room['hostel_name'],room['block_name'],room['room_number'],label))
                if cur.fetchone():raise HTTPException(409,'Transfer the occupant before blocking or removing this bed')
            if action=='delete':
                if len(labels)==1:raise HTTPException(409,'Keep at least one bed, or delete the empty room instead')
                labels.remove(label)
                if label in blocked_beds:blocked_beds.remove(label)
            elif blocked and label not in blocked_beds:blocked_beds.append(label)
            elif not blocked and label in blocked_beds:blocked_beds.remove(label)
        cur.execute('UPDATE hostel_rooms SET bed_labels=%s,blocked_beds=%s WHERE id=%s',(json.dumps(labels),json.dumps(blocked_beds),room_id))
        audit(cur,user,'bed_'+action,f'{room_id}/{label}',{'blocked':blocked,'bed_labels':labels})
        conn.commit();return {'status':'success','room_id':room_id,'label':label}
    except Exception:conn.rollback();raise
    finally:conn.close()

@router.post('/rooms/{room_id}/beds')
def add_bed(room_id:int,payload:BedPayload,user=Depends(require_roles('admin','warden'))):
    return mutate_bed(room_id,user,'add',payload.label,payload.blocked)

@router.put('/rooms/{room_id}/beds/{bed_label:path}')
def update_bed(room_id:int,bed_label:str,payload:BedStatusPayload,user=Depends(require_roles('admin','warden'))):
    return mutate_bed(room_id,user,'status',bed_label,payload.blocked)

@router.delete('/rooms/{room_id}/beds/{bed_label:path}')
def delete_bed(room_id:int,bed_label:str,user=Depends(require_roles('admin','warden'))):
    return mutate_bed(room_id,user,'delete',bed_label)

@router.get('/rooms')
def rooms(user=Depends(require_roles('admin','warden'))):
    conn = connection()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute('SELECT * FROM hostel_rooms ORDER BY hostel_name,block_name,room_number')
        rows = cur.fetchall()
        cur.execute("""SELECT h.*,s.Stud_ID AS stud_id,s.Stud_ID AS Stud_ID,s.Stud_Name,s.Course,s.Section,s.Father_Name AS FatherName,s.MobileNumber,
            COALESCE(h.hostel_status,IF(COALESCE(s.Hostler,0)=1,'active','day_scholar')) AS hostel_status
            FROM studfulldetails s LEFT JOIN hostel_profiles h ON h.stud_id=s.Stud_ID
            WHERE COALESCE(h.hostel_status,IF(COALESCE(s.Hostler,0)=1,'active','day_scholar'))='active'""")
        occupants = cur.fetchall()
        result = {}
        for row in rows:
            row['bed_labels'] = json.loads(row['bed_labels'])
            row['blocked_beds'] = json.loads(row['blocked_beds'])
            row['students'] = []
            row['configured'] = True
            result[(row['hostel_name'], row['block_name'], row['room_number'])] = row
        for student in occupants:
            key = tuple(student.get(k) or '' for k in ['hostel_name','block_name','room_number'])
            key = next((known for known in result if tuple(x.casefold() for x in known)==tuple(x.casefold() for x in key)),key)
            if key not in result:
                result[key] = dict(id=None,hostel_name=key[0],block_name=key[1],room_number=key[2],bed_labels=[],blocked_beds=[],students=[],configured=False)
            result[key]['students'].append(student)
        for room in result.values():
            occupied = {str(s['bed_number'] or '').casefold() for s in room['students']}
            blocked = {b.casefold() for b in room['blocked_beds']}
            room['vacant_beds'] = [b for b in room['bed_labels'] if b.casefold() not in occupied and b.casefold() not in blocked]
            room['conflicts'] = len(occupied)!=len(room['students']) or any(b not in {x.casefold() for x in room['bed_labels']} or b in blocked for b in occupied) if room['configured'] else False
        return {'rooms': list(result.values())}
    finally:
        conn.close()

@router.post('/rooms')
def save_room(payload: RoomPayload, user=Depends(require_roles('admin','warden'))):
    labels = [x.strip() for x in payload.bed_labels]
    blocked = [x.strip() for x in payload.blocked_beds]
    if not payload.hostel_name.strip() or not payload.room_number.strip() or any(not x or len(x)>50 for x in labels) or len({x.casefold() for x in labels}) != len(labels) or len(set(blocked))!=len(blocked) or not set(blocked)<=set(labels):
        raise HTTPException(400, 'Use unique nonempty bed labels; blocked beds must belong to the room')
    conn = connection()
    try:
        cur = conn.cursor(dictionary=True); lock(cur)
        key = (payload.hostel_name.strip(),payload.block_name.strip(),payload.room_number.strip())
        cur.execute("SELECT bed_number FROM hostel_profiles WHERE hostel_status='active' AND hostel_name=%s AND block_name=%s AND room_number=%s", key)
        if any(str(r['bed_number'] or '').casefold() not in {x.casefold() for x in labels} or str(r['bed_number'] or '').casefold() in {x.casefold() for x in blocked} for r in cur.fetchall()):
            raise HTTPException(409, 'Transfer occupants before removing or blocking their beds')
        cur.execute("""INSERT INTO hostel_rooms(hostel_name,block_name,room_number,bed_labels,blocked_beds) VALUES (%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE bed_labels=VALUES(bed_labels),blocked_beds=VALUES(blocked_beds)""", (*key,json.dumps(labels),json.dumps(blocked)))
        audit(cur,user,'room_saved',' / '.join(key),payload.model_dump())
        conn.commit()
        return {'status':'success'}
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()

@router.delete('/rooms/{record_id}')
def delete_room(record_id: int, user=Depends(require_roles('admin','warden'))):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True); lock(cur)
        cur.execute('SELECT * FROM hostel_rooms WHERE id=%s',(record_id,)); room=cur.fetchone()
        if not room: raise HTTPException(404,'Room not found')
        cur.execute("SELECT stud_id FROM hostel_profiles WHERE hostel_status='active' AND hostel_name=%s AND block_name=%s AND room_number=%s LIMIT 1",(room['hostel_name'],room['block_name'],room['room_number']))
        if cur.fetchone(): raise HTTPException(409,'Transfer occupants before deleting this room')
        cur.execute('DELETE FROM hostel_rooms WHERE id=%s',(record_id,)); audit(cur,user,'room_deleted',record_id,room); conn.commit()
        return {'status':'success'}
    except Exception: conn.rollback(); raise
    finally: conn.close()

@router.post('/visitors/{record_id}/checkout')
def checkout_visitor(record_id: int, user=Depends(require_roles('admin','warden'))):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True); lock(cur)
        cur.execute('SELECT * FROM hostel_visitors WHERE id=%s FOR UPDATE',(record_id,)); row=cur.fetchone()
        if not row: raise HTTPException(404,'Visitor not found')
        if row['status'].lower()=='left': return {'status':'success'}
        if row['status'].lower()!='inside': raise HTTPException(409,'Only visitors currently inside can check out')
        # Store full checkout instant in audit too, because legacy times are HH:MM strings.
        now=datetime.now()
        cur.execute("UPDATE hostel_visitors SET status='Left',out_time=%s WHERE id=%s",(now.strftime('%H:%M'),record_id))
        audit(cur,user,'visitor_checkout',record_id,{'at':now.isoformat()}); conn.commit()
        return {'status':'success'}
    except Exception: conn.rollback(); raise
    finally: conn.close()

@router.post('/visitors/{record_id}/checkin')
def checkin_visitor(record_id:int,user=Depends(require_roles('admin','warden'))):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True);lock(cur)
        cur.execute('SELECT * FROM hostel_visitors WHERE id=%s FOR UPDATE',(record_id,));row=cur.fetchone()
        if not row:raise HTTPException(404,'Visitor not found')
        status=row['status'].lower()
        if status=='inside':return {'status':'success'}
        if status!='expected':raise HTTPException(409,'Only expected visitors can check in')
        now=datetime.now()
        cur.execute("UPDATE hostel_visitors SET status='Inside',visit_date=%s,in_time=%s,out_time=NULL WHERE id=%s",(now.date(),now.strftime('%H:%M'),record_id))
        audit(cur,user,'visitor_checkin',record_id,{'previous':row,'at':now.isoformat()});conn.commit()
        return {'status':'success'}
    except Exception:conn.rollback();raise
    finally:conn.close()

@router.get('/report-totals')
def report_totals(from_date:date|None=None,to_date:date|None=None,user=Depends(require_roles('admin','warden'))):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True)
        totals={}
        if from_date and to_date and from_date>to_date: raise HTTPException(400,'Invalid date range')
        for key,table,column in [('Attendance','hostel_attendance','status'),('Outpass','hostel_outpasses','status'),('Visitors','hostel_visitors','status'),('Incidents','hostel_incidents','severity'),('Maintenance','hostel_maintenance','status'),('Inventory','hostel_inventory','condition_status'),('Safety','hostel_safety_inspections','status')]:
            where,params=report_range(table,from_date,to_date)
            cur.execute(f'SELECT {column} AS label,COUNT(*) AS total FROM {table}'+where+f' GROUP BY {column}',params)
            totals[key]={r['label'] or 'Unspecified':r['total'] for r in cur.fetchall()}
        cur.execute("SELECT COUNT(*) AS total FROM hostel_outpasses WHERE status='Departed' AND expected_return<NOW()")
        return {'totals':totals,'overdue_outpasses':cur.fetchone()['total']}
    finally: conn.close()

@router.post('/inventory/{record_id}/return')
def return_item(record_id:int,user=Depends(require_roles('admin','warden'))):
    return close_record('hostel_inventory',record_id,user)

@router.post('/incidents/{record_id}/close')
def close_incident(record_id:int,user=Depends(require_roles('admin','warden'))):
    return close_record('hostel_incidents',record_id,user)

def close_record(table,record_id,user):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True); lock(cur)
        cur.execute(f'SELECT * FROM {table} WHERE id=%s FOR UPDATE',(record_id,)); row=cur.fetchone()
        if not row: raise HTTPException(404,'Record not found')
        if table=='hostel_inventory':
            if row['return_date']: return {'status':'success'}
            cur.execute("UPDATE hostel_inventory SET condition_status='Returned',return_date=CURRENT_DATE WHERE id=%s",(record_id,))
        else:
            if row['status']=='Closed': return {'status':'success'}
            cur.execute("UPDATE hostel_incidents SET status='Closed' WHERE id=%s",(record_id,))
        audit(cur,user,'closed',f'{table}/{record_id}',row); conn.commit()
        return {'status':'success'}
    except Exception: conn.rollback(); raise
    finally: conn.close()


REGISTERS={
    'attendance':('hostel_attendance','attendance_date'),
    'outpasses':('hostel_outpasses','from_time'),
    'mess':('hostel_mess_menus','menu_date'),
    'inspections':('hostel_safety_inspections','inspection_date'),
    'visitors':('hostel_visitors','visit_date'),
    'incidents':('hostel_incidents','incident_date'),
    'maintenance':('hostel_maintenance','complaint_date'),
    'inventory':('hostel_inventory','issue_date'),
    'announcements':('hostel_announcements','publish_date'),
}

def report_range(table,from_date,to_date):
    if from_date and to_date and from_date>to_date: raise HTTPException(400,'Invalid date range')
    column=next(column for name,column in REGISTERS.values() if name==table)
    parts=[];params=[]
    if from_date: parts.append(f'{column}>=%s');params.append(from_date)
    if to_date: parts.append(f'{column}<DATE_ADD(%s,INTERVAL 1 DAY)');params.append(to_date)
    return (' WHERE '+' AND '.join(parts) if parts else ''),tuple(params)

@router.get('/registers/{register}')
def register_rows(register:str,from_date:date|None=None,to_date:date|None=None,limit:int=Query(100,ge=1,le=500),offset:int=Query(0,ge=0),user=Depends(require_roles('admin','warden'))):
    if register not in REGISTERS: raise HTTPException(404,'Unknown register')
    table,column=REGISTERS[register]
    where,params=report_range(table,from_date,to_date)
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True)
        cur.execute(f'SELECT COUNT(*) AS total FROM {table}'+where,params);total=cur.fetchone()['total']
        if register in {'attendance','outpasses','visitors','incidents','inventory'}:
            cur.execute(f'SELECT r.*,s.Stud_Name AS student_name FROM {table} r LEFT JOIN studfulldetails s ON s.Stud_ID=r.stud_id'+where+f' ORDER BY r.{column} DESC,r.id DESC LIMIT %s OFFSET %s',(*params,limit,offset))
        else:
            cur.execute(f'SELECT * FROM {table}'+where+f' ORDER BY {column} DESC,id DESC LIMIT %s OFFSET %s',(*params,limit,offset))
        return {'items':cur.fetchall(),'total':total,'offset':offset,'limit':limit}
    finally: conn.close()

@router.get('/audit')
def history(limit:int=Query(30,ge=1,le=100),offset:int=Query(0,ge=0),user=Depends(require_roles('admin','warden'))):
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True)
        cur.execute("SELECT COUNT(*) AS total FROM campus_operation_audit WHERE module='hostel'");total=cur.fetchone()['total']
        cur.execute("SELECT id,record_key,action,actor,created_at FROM campus_operation_audit WHERE module='hostel' ORDER BY id DESC LIMIT %s OFFSET %s",(limit,offset))
        return {'items':cur.fetchall(),'total':total}
    finally: conn.close()

def record_attendance(cur,user,stud_id,day,session_name,status,note):
    if status not in {'Present','Absent','Leave','Late'} or session_name not in {'Night Roll Call','Morning','Study Hour'}:
        raise HTTPException(400,'Invalid attendance status or session')
    active_student(cur,stud_id)
    cur.execute('SELECT * FROM hostel_attendance WHERE stud_id=%s AND attendance_date=%s AND session_name=%s ORDER BY id DESC',(stud_id,day,session_name))
    previous=cur.fetchall()
    if previous:
        record_id=previous[0]['id']
        cur.execute('UPDATE hostel_attendance SET status=%s,note=%s WHERE id=%s',(status,note,record_id))
        cur.execute('DELETE FROM hostel_attendance WHERE stud_id=%s AND attendance_date=%s AND session_name=%s AND id<>%s',(stud_id,day,session_name,record_id))
    else:
        cur.execute('INSERT INTO hostel_attendance(attendance_date,session_name,stud_id,status,note) VALUES (%s,%s,%s,%s,%s)',(day,session_name,stud_id,status,note));record_id=cur.lastrowid
    audit(cur,user,'attendance_saved',record_id,{'previous':previous,'current':{'stud_id':stud_id,'date':day,'session':session_name,'status':status,'note':note}})
    return record_id

class AttendanceMark(BaseModel):
    stud_id:str=Field(min_length=1,max_length=45)
    status:str
    note:str=Field(default='',max_length=2000)

class BulkAttendance(BaseModel):
    attendance_date:date
    session_name:str
    marks:list[AttendanceMark]=Field(min_length=1,max_length=1000)

@router.post('/attendance/bulk')
def bulk_attendance(payload:BulkAttendance,user=Depends(require_roles('admin','warden'))):
    if len({m.stud_id.strip() for m in payload.marks})!=len(payload.marks): raise HTTPException(400,'Duplicate student in attendance batch')
    conn=connection()
    try:
        cur=conn.cursor(dictionary=True);lock(cur)
        for mark in payload.marks:
            record_attendance(cur,user,mark.stud_id.strip(),payload.attendance_date,payload.session_name,mark.status,mark.note.strip())
        conn.commit();return {'status':'success','saved':len(payload.marks)}
    except Exception:conn.rollback();raise
    finally:conn.close()
