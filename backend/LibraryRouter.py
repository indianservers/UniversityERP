"""Tenant-local catalog and physical circulation. Legacy library tables are untouched."""
import json
from threading import RLock
from contextlib import contextmanager
from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from mysql.connector import IntegrityError
import database
from AuthRouter import require_roles

router=APIRouter(prefix='/api/library',tags=['Library'],dependencies=[Depends(require_roles('librarian'))])

DDL=[
"""CREATE TABLE IF NOT EXISTS library_v2_policy (
 id INT PRIMARY KEY, loan_days INT NOT NULL DEFAULT 14, max_loans INT NOT NULL DEFAULT 3,
 max_renewals INT NOT NULL DEFAULT 2) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
"""CREATE TABLE IF NOT EXISTS library_v2_racks (
 id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE,
 name VARCHAR(180) NOT NULL, location VARCHAR(180) NOT NULL DEFAULT '') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
"""CREATE TABLE IF NOT EXISTS library_v2_titles (
 id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(255) NOT NULL, authors VARCHAR(255) NOT NULL DEFAULT '',
 isbn VARCHAR(32) NOT NULL DEFAULT '', publisher VARCHAR(180) NOT NULL DEFAULT '', category VARCHAR(100) NOT NULL DEFAULT '',
 edition VARCHAR(80) NOT NULL DEFAULT '', publication_year INT NULL, volume VARCHAR(80) NOT NULL DEFAULT '', language VARCHAR(80) NOT NULL DEFAULT '', pages INT NULL, description TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_library_title(title)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
"""CREATE TABLE IF NOT EXISTS library_v2_copies (
 id INT AUTO_INCREMENT PRIMARY KEY, title_id INT NOT NULL, accession VARCHAR(80) NOT NULL UNIQUE,
 rack_id INT NULL, price DECIMAL(12,2) NOT NULL DEFAULT 0, condition_name VARCHAR(30) NOT NULL DEFAULT 'Good',
 status VARCHAR(30) NOT NULL DEFAULT 'Available', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_lib_copy_title FOREIGN KEY(title_id) REFERENCES library_v2_titles(id),
 CONSTRAINT fk_lib_copy_rack FOREIGN KEY(rack_id) REFERENCES library_v2_racks(id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
"""CREATE TABLE IF NOT EXISTS library_v2_loans (
 id INT AUTO_INCREMENT PRIMARY KEY, copy_id INT NOT NULL, stud_id VARCHAR(45) NOT NULL,
 issued_on DATE NOT NULL, due_on DATE NOT NULL, returned_on DATETIME NULL,
 active_copy_id INT NULL UNIQUE, renewals INT NOT NULL DEFAULT 0, renewal_limit INT NOT NULL,
 loan_days INT NOT NULL, issued_by VARCHAR(180) NOT NULL, returned_by VARCHAR(180) NULL,
 return_condition VARCHAR(30) NULL, notes TEXT, request_key VARCHAR(80) NOT NULL UNIQUE,
 CONSTRAINT fk_lib_loan_copy FOREIGN KEY(copy_id) REFERENCES library_v2_copies(id),
 KEY idx_lib_loan_student(stud_id,returned_on),KEY idx_lib_loan_due(returned_on,due_on)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
"""CREATE TABLE IF NOT EXISTS library_v2_audit (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, action VARCHAR(40) NOT NULL, record_key VARCHAR(80) NOT NULL,
 actor VARCHAR(180) NOT NULL, details TEXT, request_key VARCHAR(80) NULL UNIQUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
]

CATALOG_COLUMNS={'publication_year':'INT NULL','volume':"VARCHAR(80) NOT NULL DEFAULT ''",'language':"VARCHAR(80) NOT NULL DEFAULT ''",'pages':'INT NULL'}
_schema_lock=RLock()

def ensure_library_tables(conn):
    if database.is_production_safe_mode(): return
    cur=conn.cursor()
    try:
        with _schema_lock:
            for sql in DDL: cur.execute(sql)
            cur.execute('SHOW COLUMNS FROM library_v2_titles')
            existing={row[0] for row in cur.fetchall()}
            for column,definition in CATALOG_COLUMNS.items():
                if column not in existing: cur.execute(f'ALTER TABLE library_v2_titles ADD COLUMN {column} {definition}')
        cur.execute('INSERT IGNORE INTO library_v2_policy(id) VALUES (1)')
        conn.commit()
    finally: cur.close()

@contextmanager
def session(write=False):
    conn=database.get_db_connection()
    if not conn: raise HTTPException(503,'Database unavailable')
    try:
        ensure_library_tables(conn)
        cur=conn.cursor(dictionary=True)
        if write:
            # One short tenant-local circulation lock gives deterministic copy/borrower/rack integrity.
            cur.execute('SELECT * FROM library_v2_policy WHERE id=1 FOR UPDATE')
            if not cur.fetchone(): raise HTTPException(503,'Library migration is required')
        yield cur
        if write: conn.commit()
    except IntegrityError as exc:
        conn.rollback()
        raise HTTPException(409,'Duplicate accession/rack code/request, or record is still referenced') from exc
    except Exception:
        conn.rollback(); raise
    finally: conn.close()

def actor(user): return str(user.get('username') or user.get('user_id') or user.get('id') or 'staff')

def audit(cur,user,action,key,details=None,request_key=None):
    cur.execute('INSERT INTO library_v2_audit(action,record_key,actor,details,request_key) VALUES (%s,%s,%s,%s,%s)',
                (action,str(key),actor(user),json.dumps(details,default=str),request_key))

def get(cur,table,record_id):
    cur.execute(f'SELECT * FROM {table} WHERE id=%s',(record_id,)); row=cur.fetchone()
    if not row: raise HTTPException(404,'Record not found')
    return row

class CleanModel(BaseModel):
    @field_validator('*',mode='before')
    @classmethod
    def trim(cls,value): return value.strip() if isinstance(value,str) else value

class TitlePayload(CleanModel):
    title:str=Field(min_length=1,max_length=255)
    authors:str=Field(default='',max_length=255)
    isbn:str=Field(default='',max_length=32)
    publisher:str=Field(default='',max_length=180)
    category:str=Field(default='',max_length=100)
    edition:str=Field(default='',max_length=80)
    publication_year:int|None=Field(default=None,ge=1,le=9999)
    volume:str=Field(default='',max_length=80)
    language:str=Field(default='',max_length=80)
    pages:int|None=Field(default=None,ge=1,le=100000)
    description:str=Field(default='',max_length=10000)

    @field_validator('publication_year','pages',mode='before')
    @classmethod
    def optional_number(cls,value): return None if value=='' else value

class RackPayload(CleanModel):
    code:str=Field(min_length=1,max_length=50)
    name:str=Field(min_length=1,max_length=180)
    location:str=Field(default='',max_length=180)

class CopyPayload(CleanModel):
    title_id:int=Field(gt=0)
    accession:str=Field(min_length=1,max_length=80)
    rack_id:int|None=Field(default=None,gt=0)
    price:Decimal=Field(default=Decimal('0'),ge=0,max_digits=12,decimal_places=2)
    condition_name:str='Good'
    status:str='Available'

class IssuePayload(CleanModel):
    copy_id:int=Field(gt=0)
    stud_id:str=Field(min_length=1,max_length=45)
    due_on:date|None=None
    notes:str=Field(default='',max_length=2000)
    request_key:str=Field(min_length=8,max_length=80)

class ReturnPayload(CleanModel):
    condition_name:str='Good'

class RenewPayload(CleanModel):
    request_key:str=Field(min_length=8,max_length=80)

class PolicyPayload(CleanModel):
    loan_days:int=Field(ge=1,le=365)
    max_loans:int=Field(ge=1,le=100)
    max_renewals:int=Field(ge=0,le=20)

def page(cur,sql,params,limit,offset):
    cur.execute('SELECT COUNT(*) AS total FROM ('+sql+') AS counted',params)
    total=cur.fetchone()['total']
    cur.execute(sql+' LIMIT %s OFFSET %s',(*params,limit,offset))
    return {'items':cur.fetchall(),'total':total,'limit':limit,'offset':offset}

@router.get('/titles')
def titles(q:str=Query('',max_length=255),limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0),category:str=Query('',max_length=100)):
    with session() as cur:
        term='%'+q.strip()+'%'
        return page(cur,"""SELECT t.*,(SELECT COUNT(*) FROM library_v2_copies c WHERE c.title_id=t.id AND c.status<>'Archived') AS copies,(SELECT COUNT(*) FROM library_v2_copies c LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id WHERE c.title_id=t.id AND c.status='Available' AND l.id IS NULL) AS available
            FROM library_v2_titles t WHERE (t.title LIKE %s OR t.authors LIKE %s OR t.isbn LIKE %s OR t.publisher LIKE %s OR t.category LIKE %s OR t.edition LIKE %s OR t.volume LIKE %s OR t.language LIKE %s OR CAST(t.publication_year AS CHAR) LIKE %s OR REPLACE(REPLACE(t.isbn,'-',''),' ','') LIKE %s) AND (%s='' OR t.category=%s) ORDER BY t.title,t.id""",(*([term]*9),'%'+q.strip().replace('-','').replace(' ','')+'%',category,category),limit,offset)

@router.post('/titles')
def create_title(payload:TitlePayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        data=payload.model_dump()
        cur.execute('INSERT INTO library_v2_titles(title,authors,isbn,publisher,category,edition,publication_year,volume,language,pages,description) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',tuple(data.values()))
        record_id=cur.lastrowid; audit(cur,user,'title_created',record_id,data)
        return {'id':record_id}

@router.put('/titles/{record_id}')
def update_title(record_id:int,payload:TitlePayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_titles',record_id)
        cur.execute('UPDATE library_v2_titles SET title=%s,authors=%s,isbn=%s,publisher=%s,category=%s,edition=%s,publication_year=%s,volume=%s,language=%s,pages=%s,description=%s WHERE id=%s',(*payload.model_dump().values(),record_id))
        audit(cur,user,'title_updated',record_id,{'previous':previous,'current':payload.model_dump()})
        return {'status':'success'}

@router.delete('/titles/{record_id}')
def delete_title(record_id:int,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_titles',record_id)
        cur.execute('SELECT id FROM library_v2_copies WHERE title_id=%s LIMIT 1',(record_id,))
        if cur.fetchone(): raise HTTPException(409,'This title has copies. Retain the title to preserve their history')
        cur.execute('DELETE FROM library_v2_titles WHERE id=%s',(record_id,)); audit(cur,user,'title_deleted',record_id,previous)
        return {'status':'success'}

@router.get('/racks')
def racks(q:str=Query('',max_length=180),limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0)):
    with session() as cur:
        term='%'+q.strip()+'%'
        return page(cur,"SELECT r.*,(SELECT COUNT(*) FROM library_v2_copies c WHERE c.rack_id=r.id) AS copies FROM library_v2_racks r WHERE code LIKE %s OR name LIKE %s OR location LIKE %s ORDER BY code,id",(term,term,term),limit,offset)

@router.post('/racks')
def create_rack(payload:RackPayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        cur.execute('INSERT INTO library_v2_racks(code,name,location) VALUES (%s,%s,%s)',tuple(payload.model_dump().values()))
        record_id=cur.lastrowid; audit(cur,user,'rack_created',record_id,payload.model_dump())
        return {'id':record_id}

@router.put('/racks/{record_id}')
def update_rack(record_id:int,payload:RackPayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_racks',record_id)
        cur.execute('UPDATE library_v2_racks SET code=%s,name=%s,location=%s WHERE id=%s',(*payload.model_dump().values(),record_id))
        audit(cur,user,'rack_updated',record_id,{'previous':previous,'current':payload.model_dump()})
        return {'status':'success'}

@router.delete('/racks/{record_id}')
def delete_rack(record_id:int,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_racks',record_id)
        cur.execute('SELECT id FROM library_v2_copies WHERE rack_id=%s LIMIT 1',(record_id,))
        if cur.fetchone(): raise HTTPException(409,'Move copies to another rack before deleting this rack')
        cur.execute('DELETE FROM library_v2_racks WHERE id=%s',(record_id,)); audit(cur,user,'rack_deleted',record_id,previous)
        return {'status':'success'}

COPY_SQL="""SELECT c.*,t.title,t.authors,t.isbn,t.edition,t.publication_year,t.volume,t.language,r.code AS rack_code,l.id AS loan_id,
    CASE WHEN l.id IS NOT NULL THEN 'On loan' ELSE c.status END AS availability
    FROM library_v2_copies c JOIN library_v2_titles t ON t.id=c.title_id
    LEFT JOIN library_v2_racks r ON r.id=c.rack_id LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id"""

@router.get('/copies')
def copies(q:str=Query('',max_length=255),status:str='',title_id:int|None=None,limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0),category:str=Query('',max_length=100)):
    term='%'+q.strip()+'%';params=[term]*11+['%'+q.strip().replace('-','').replace(' ','')+'%']
    sql=COPY_SQL+""" WHERE (t.title LIKE %s OR c.accession LIKE %s OR t.authors LIKE %s OR t.isbn LIKE %s OR r.code LIKE %s OR t.publisher LIKE %s OR t.category LIKE %s OR t.volume LIKE %s OR t.language LIKE %s OR CAST(t.publication_year AS CHAR) LIKE %s OR t.edition LIKE %s OR REPLACE(REPLACE(t.isbn,'-',''),' ','') LIKE %s)"""
    if category:
        sql+=' AND t.category=%s';params.append(category)
    if status:
        sql+=" AND CASE WHEN l.id IS NOT NULL THEN 'On loan' ELSE c.status END=%s";params.append(status)
    else: sql+=" AND c.status<>'Archived'"
    if title_id: sql+=' AND c.title_id=%s';params.append(title_id)
    with session() as cur: return page(cur,sql+' ORDER BY t.title,c.accession',tuple(params),limit,offset)

def validate_copy(cur,payload):
    if not payload.rack_id: raise HTTPException(400,'Add or select a rack before registering a physical book copy')
    if payload.condition_name not in {'Good','Worn','Damaged','Lost'} or payload.status not in {'Available','Damaged','Lost','Archived'}:
        raise HTTPException(400,'Invalid copy status or condition')
    if payload.status=='Available' and payload.condition_name in {'Damaged','Lost'}:
        raise HTTPException(400,'Damaged or lost copies cannot be available')
    get(cur,'library_v2_titles',payload.title_id)
    if payload.rack_id: get(cur,'library_v2_racks',payload.rack_id)

@router.post('/copies')
def create_copy(payload:CopyPayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        validate_copy(cur,payload)
        cur.execute('INSERT INTO library_v2_copies(title_id,accession,rack_id,price,condition_name,status) VALUES (%s,%s,%s,%s,%s,%s)',tuple(payload.model_dump().values()))
        record_id=cur.lastrowid; audit(cur,user,'copy_created',record_id,payload.model_dump())
        return {'id':record_id}

@router.put('/copies/{record_id}')
def update_copy(record_id:int,payload:CopyPayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_copies',record_id);validate_copy(cur,payload)
        cur.execute('SELECT id FROM library_v2_loans WHERE active_copy_id=%s',(record_id,))
        if cur.fetchone(): raise HTTPException(409,'Return this copy before editing it')
        if previous['title_id']!=payload.title_id:
            cur.execute('SELECT id FROM library_v2_loans WHERE copy_id=%s LIMIT 1',(record_id,))
            if cur.fetchone(): raise HTTPException(409,'A copy with loan history cannot be reassigned to another title')
        cur.execute('UPDATE library_v2_copies SET title_id=%s,accession=%s,rack_id=%s,price=%s,condition_name=%s,status=%s WHERE id=%s',(*payload.model_dump().values(),record_id))
        audit(cur,user,'copy_updated',record_id,{'previous':previous,'current':payload.model_dump()})
        return {'status':'success'}

@router.delete('/copies/{record_id}')
def delete_copy(record_id:int,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_copies',record_id)
        cur.execute('SELECT id FROM library_v2_loans WHERE active_copy_id=%s',(record_id,))
        if cur.fetchone(): raise HTTPException(409,'Return this copy before archiving it')
        cur.execute("UPDATE library_v2_copies SET status='Archived' WHERE id=%s",(record_id,))
        audit(cur,user,'copy_archived',record_id,previous)
        return {'status':'success','message':'Copy archived; lending history retained'}

def eligible_clause(cur):
    cur.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
    return ' AND COALESCE(Deactive,0)=0' if cur.fetchone() else ''

@router.get('/students')
def students(q:str=Query('',max_length=180),limit:int=Query(30,ge=1,le=100),offset:int=Query(0,ge=0)):
    with session() as cur:
        term='%'+q.strip()+'%'
        clause=eligible_clause(cur)
        return page(cur,'SELECT Stud_ID,Stud_Name,Course,Section FROM studfulldetails WHERE (Stud_ID LIKE %s OR Stud_Name LIKE %s)'+clause+' ORDER BY Stud_Name,Stud_ID',(term,term),limit,offset)

LOAN_SQL="""SELECT l.*,c.accession,t.title,s.Stud_Name,s.Course,s.Section,
    CASE WHEN l.returned_on IS NOT NULL THEN 'Returned' WHEN l.due_on<CURRENT_DATE THEN 'Overdue' ELSE 'On loan' END AS status,
    GREATEST(DATEDIFF(COALESCE(DATE(l.returned_on),CURRENT_DATE),l.due_on),0) AS overdue_days
    FROM library_v2_loans l JOIN library_v2_copies c ON c.id=l.copy_id JOIN library_v2_titles t ON t.id=c.title_id
    LEFT JOIN studfulldetails s ON s.Stud_ID=l.stud_id"""

@router.get('/loans')
def loans(q:str=Query('',max_length=255),status:str='',from_date:date|None=None,to_date:date|None=None,limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0)):
    term='%'+q.strip()+'%';params=[term,term,term,term]
    sql=LOAN_SQL+' WHERE (c.accession LIKE %s OR t.title LIKE %s OR l.stud_id LIKE %s OR s.Stud_Name LIKE %s)'
    if status=='active': sql+=' AND l.returned_on IS NULL'
    elif status=='overdue': sql+=' AND l.returned_on IS NULL AND l.due_on<CURRENT_DATE'
    elif status=='returned': sql+=' AND l.returned_on IS NOT NULL'
    elif status: raise HTTPException(400,'Invalid loan filter')
    if from_date and to_date and from_date>to_date: raise HTTPException(400,'Invalid date range')
    if from_date: sql+=' AND l.issued_on>=%s';params.append(from_date)
    if to_date: sql+=' AND l.issued_on<=%s';params.append(to_date)
    with session() as cur: return page(cur,sql+' ORDER BY l.id DESC',tuple(params),limit,offset)

@router.get('/loans/{record_id}')
def loan(record_id:int):
    with session() as cur:
        cur.execute(LOAN_SQL+' WHERE l.id=%s',(record_id,));row=cur.fetchone()
        if not row: raise HTTPException(404,'Loan not found')
        return row

@router.post('/loans')
def issue(payload:IssuePayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        cur.execute('SELECT * FROM library_v2_loans WHERE request_key=%s',(payload.request_key,));previous=cur.fetchone()
        if previous:
            if previous['copy_id']!=payload.copy_id or previous['stud_id']!=payload.stud_id: raise HTTPException(409,'Request key already used for another loan')
            return {'id':previous['id'],'due_on':previous['due_on']}
        clause=eligible_clause(cur)
        cur.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s'+clause+' FOR UPDATE',(payload.stud_id,))
        if not cur.fetchone(): raise HTTPException(400,'Student is missing or inactive; select an active student')
        cur.execute('SELECT COUNT(*) AS total FROM library_v2_racks')
        if not cur.fetchone()['total']: raise HTTPException(409,'Complete Library setup: add at least one rack')
        copy=get(cur,'library_v2_copies',payload.copy_id)
        if copy['status']!='Available': raise HTTPException(409,'This copy is not available')
        cur.execute('SELECT id FROM library_v2_loans WHERE active_copy_id=%s',(payload.copy_id,))
        if cur.fetchone(): raise HTTPException(409,'This copy is already on loan')
        cur.execute('SELECT * FROM library_v2_policy WHERE id=1');policy=cur.fetchone()
        cur.execute('SELECT COUNT(*) AS total FROM library_v2_loans WHERE stud_id=%s AND returned_on IS NULL',(payload.stud_id,))
        if cur.fetchone()['total']>=policy['max_loans']: raise HTTPException(409,'Student has reached the borrowing limit')
        today=date.today();due=payload.due_on or today+timedelta(days=policy['loan_days'])
        if due<today or due>today+timedelta(days=365): raise HTTPException(400,'Due date must be today or within the next 365 days')
        cur.execute('INSERT INTO library_v2_loans(copy_id,stud_id,issued_on,due_on,active_copy_id,renewal_limit,loan_days,issued_by,notes,request_key) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',
                    (payload.copy_id,payload.stud_id,today,due,payload.copy_id,policy['max_renewals'],policy['loan_days'],actor(user),payload.notes,payload.request_key))
        record_id=cur.lastrowid;audit(cur,user,'issued',record_id,{'copy_id':payload.copy_id,'stud_id':payload.stud_id,'due_on':due})
        return {'id':record_id,'due_on':due}

@router.post('/loans/{record_id}/return')
def return_loan(record_id:int,payload:ReturnPayload,user=Depends(require_roles('librarian'))):
    if payload.condition_name not in {'Good','Worn','Damaged','Lost'}: raise HTTPException(400,'Invalid return condition')
    with session(True) as cur:
        row=get(cur,'library_v2_loans',record_id)
        if row['returned_on']: return {'status':'success','message':'Already returned'}
        cur.execute('UPDATE library_v2_loans SET returned_on=NOW(),active_copy_id=NULL,returned_by=%s,return_condition=%s WHERE id=%s',(actor(user),payload.condition_name,record_id))
        status=payload.condition_name if payload.condition_name in {'Damaged','Lost'} else 'Available'
        cur.execute('UPDATE library_v2_copies SET status=%s,condition_name=%s WHERE id=%s',(status,payload.condition_name,row['copy_id']))
        audit(cur,user,'returned',record_id,{'condition':payload.condition_name});return {'status':'success'}

@router.post('/loans/{record_id}/renew')
def renew(record_id:int,payload:RenewPayload,user=Depends(require_roles('librarian'))):
    with session(True) as cur:
        cur.execute('SELECT action,record_key FROM library_v2_audit WHERE request_key=%s',(payload.request_key,));previous=cur.fetchone()
        if previous:
            if previous['action']!='renewed' or previous['record_key']!=str(record_id): raise HTTPException(409,'Request key already used')
            return {'status':'success'}
        row=get(cur,'library_v2_loans',record_id)
        if row['returned_on']: raise HTTPException(409,'Returned loans cannot be renewed')
        if row['renewals']>=row['renewal_limit']: raise HTTPException(409,'Renewal limit reached')
        due=max(row['due_on'],date.today())+timedelta(days=row['loan_days'])
        cur.execute('UPDATE library_v2_loans SET due_on=%s,renewals=renewals+1 WHERE id=%s',(due,record_id))
        audit(cur,user,'renewed',record_id,{'previous_due_on':row['due_on'],'due_on':due},payload.request_key)
        return {'status':'success','due_on':due}

@router.get('/policy')
def policy():
    with session() as cur: return get(cur,'library_v2_policy',1)

@router.put('/policy')
def save_policy(payload:PolicyPayload,user=Depends(require_roles('admin'))):
    with session(True) as cur:
        previous=get(cur,'library_v2_policy',1)
        cur.execute('UPDATE library_v2_policy SET loan_days=%s,max_loans=%s,max_renewals=%s WHERE id=1',tuple(payload.model_dump().values()))
        audit(cur,user,'policy_updated',1,{'previous':previous,'current':payload.model_dump()});return {'status':'success'}

@router.get('/summary')
def summary():
    with session() as cur:
        cur.execute('SELECT COUNT(*) AS titles FROM library_v2_titles');result=cur.fetchone()
        cur.execute("SELECT COUNT(*) AS copies,SUM(c.status='Available' AND l.id IS NULL) AS available,SUM(c.status='Damaged') AS damaged,SUM(c.status='Lost') AS lost FROM library_v2_copies c LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id WHERE c.status<>'Archived'")
        result.update({k:int(v or 0) for k,v in cur.fetchone().items()})
        cur.execute('SELECT COUNT(*) AS on_loan,COALESCE(SUM(due_on<CURRENT_DATE),0) AS overdue FROM library_v2_loans WHERE returned_on IS NULL')
        result.update(cur.fetchone());return result

@router.get('/members')
def members(q:str=Query('',max_length=180),limit:int=Query(25,ge=1,le=100),offset:int=Query(0,ge=0)):
    with session() as cur:
        eligible=eligible_clause(cur)
        term='%'+q.strip()+'%'
        return page(cur,"""SELECT Stud_ID,Stud_Name,Course,Section,
            (SELECT COUNT(*) FROM library_v2_loans l WHERE l.stud_id=studfulldetails.Stud_ID AND l.returned_on IS NULL) AS active_loans,
            (SELECT max_loans FROM library_v2_policy WHERE id=1) AS loan_limit
            FROM studfulldetails WHERE (Stud_ID LIKE %s OR Stud_Name LIKE %s OR Course LIKE %s OR Section LIKE %s)"""+eligible+' ORDER BY Stud_Name,Stud_ID',(term,)*4,limit,offset)

@router.get('/analytics')
def analytics():
    with session() as cur:
        cur.execute("SELECT issued_on AS day,COUNT(*) AS count FROM library_v2_loans WHERE issued_on>=DATE_SUB(CURRENT_DATE,INTERVAL 29 DAY) GROUP BY issued_on ORDER BY issued_on")
        issued=cur.fetchall()
        cur.execute("SELECT DATE(returned_on) AS day,COUNT(*) AS count FROM library_v2_loans WHERE returned_on>=DATE_SUB(CURRENT_DATE,INTERVAL 29 DAY) GROUP BY DATE(returned_on) ORDER BY day")
        returned=cur.fetchall()
        cur.execute("SELECT COALESCE(NULLIF(category,''),'Uncategorized') AS label,COUNT(*) AS count FROM library_v2_titles GROUP BY label ORDER BY count DESC,label")
        categories=cur.fetchall()
        eligible=eligible_clause(cur)
        cur.execute('SELECT COUNT(*) AS total FROM studfulldetails WHERE 1=1'+eligible)
        member_count=cur.fetchone()['total']
        return {'issued':issued,'returned':returned,'categories':categories,'members':member_count}

@router.get('/audit')
def history(limit:int=Query(50,ge=1,le=200),offset:int=Query(0,ge=0)):
    with session() as cur: return page(cur,'SELECT * FROM library_v2_audit ORDER BY id DESC',(),limit,offset)
