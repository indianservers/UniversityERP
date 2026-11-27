"""Isolated local QA reminder database checks; uses existing disposable QA registry."""
import importlib.util,json,sys,secrets
from pathlib import Path
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
import httpx
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('qa_setup',ROOT/'scripts/qa-ten-schools.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
qa.configure()
import database
from homework_reminders import run_school_reminders
from AssignmentTrackerRouter import ensure_assignment_tracker_tables
manifest=json.loads((qa.STATE/'manifest.json').read_text());tenant=manifest['schools'][0]['tenant'];assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
client=httpx.Client(base_url='http://127.0.0.1:8011',headers={'Host':'school01.localhost'},timeout=60)
def call(method,path,data=None,status=200):
 r=client.request(method,'/api'+path,json=data);assert r.status_code==status,(r.status_code,r.text[:300]);return r.json()
call('POST','/auth/login',dict(username='qa_admin',password=manifest['password']))
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=False,send_time='08:00',timezone_name='Asia/Kolkata'))
checks=[]
def ok(label):checks.append(label);print('PASS',label,flush=True)
for user in ['9000000196','9000000197']:
 r=client.post('/api/users/admin/create',json=dict(username=user,password=manifest['password'],role='parent'));assert r.status_code in (200,400,409)
conn=database.get_db_connection(overrides={'database':tenant['database_name']});ensure_assignment_tracker_tables(conn);c=conn.cursor(dictionary=True)
c.execute('SELECT Stud_ID,Course,Section FROM studfulldetails WHERE Stud_ID=%s',('BROWSERQA01',));child=c.fetchone();assert child
c.execute("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='Parent_Preferences'");assert c.fetchone()['n']
for user in ['9000000196','9000000197']:
 c.execute('INSERT IGNORE INTO Parent_Student_Map(parent_username,stud_id) VALUES(%s,%s)',(user,child['Stud_ID']))
 c.execute("INSERT INTO Parent_Preferences(parent_username,homework_alerts,quiet_hours) VALUES(%s,%s,'') ON DUPLICATE KEY UPDATE homework_alerts=VALUES(homework_alerts),quiet_hours=''",(user,int(user.endswith('196'))))
conn.commit()
c.execute("UPDATE Parent_Preferences SET quiet_hours='11 AM - 1 PM' WHERE parent_username='9000000196'");conn.commit()
local=datetime.now(ZoneInfo('Asia/Kolkata'));day=local.date();prefix='Reminder audit '+secrets.token_hex(3);trackers={}
for name,due,status in [('tomorrow',day+timedelta(days=1),'assigned'),('today',day,'assigned'),('overdue',day-timedelta(days=1),'needs_correction'),('submitted',day,'submitted'),('reviewed',day,'reviewed'),('paused',day,'on_hold'),('future',day+timedelta(days=3),'assigned')]:
 payload=dict(course=child['Course'],section=child['Section'],subject_name='Mathematics',title=prefix+' '+name,homework_text='Reminder verification task',assignment_date=min(day,due).isoformat(),due_date=due.isoformat(),student_ids=[child['Stud_ID']],status=status)
 a=call('POST','/assignment-tracker',payload)
 rows=call('GET',f'/assignment-tracker/studentwise?assignment_id={a["assignment_id"]}')['trackers'];trackers[name]=rows[0]['id']
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=True,send_time='00:00',timezone_name='Asia/Kolkata'));ok('admin can configure automatic reminders')
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=True,send_time='27:00',timezone_name='Asia/Kolkata'),400);ok('invalid reminder settings rejected')
# Use tomorrow's early clock for deterministic quiet-hour tests, no pending browser session required.
now=local.replace(hour=12,minute=0,second=0,microsecond=0)
c.execute("UPDATE Parent_Preferences SET quiet_hours='11 AM - 1 PM' WHERE parent_username='9000000196'");conn.commit()
run_school_reminders(conn,now=now)
def deliveries():
 c.execute("SELECT tracker_id,parent_username,reminder_kind,notification_id FROM homework_reminder_deliveries WHERE parent_username IN ('9000000196','9000000197') AND tracker_id IN ("+','.join(['%s']*len(trackers))+')',tuple(trackers.values()));return c.fetchall()
assert not deliveries();ok('quiet hours and homework opt-out suppress delivery')
c.execute("UPDATE Parent_Preferences SET quiet_hours='' WHERE parent_username='9000000196'");conn.commit()
run_school_reminders(conn,now=now);rows=deliveries();assert {r['tracker_id'] for r in rows}=={trackers[k] for k in ['today','tomorrow','overdue']};assert {r['parent_username'] for r in rows}=={'9000000196'};ok('tomorrow/today/overdue delivered, other states excluded')
run_school_reminders(conn,now=now);assert len(deliveries())==3;ok('repeat worker cycle creates no duplicates')
conn.close();conn=database.get_db_connection(overrides={'database':tenant['database_name']});c=conn.cursor(dictionary=True)
run_school_reminders(conn,now=now);assert len(deliveries())==3;ok('new worker connection preserves duplicate protection')
c.execute("SELECT GET_LOCK(CONCAT('hw-reminder:',LEFT(SHA2(DATABASE(),256),40)),0) AS acquired");assert c.fetchone()['acquired']==1
peer=database.get_db_connection(overrides={'database':tenant['database_name']})
assert run_school_reminders(peer,now=now)['skipped']=='another_worker';peer.close()
c.execute("SELECT RELEASE_LOCK(CONCAT('hw-reminder:',LEFT(SHA2(DATABASE(),256),40)))");c.fetchone()
ok('concurrent worker is excluded by database lock')
parent=httpx.Client(base_url='http://127.0.0.1:8011',headers={'Host':'school01.localhost'},timeout=30)
r=parent.post('/api/auth/login',json=dict(username='9000000196',password=manifest['password']));assert r.status_code==200
items=parent.get('/api/parent/notifications',params={'stud_id':child['Stud_ID']}).json()['notifications'];assert any(prefix in n['message'] for n in items);ok('parent inbox exposes automatic reminders')
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=False,send_time='08:00',timezone_name='Asia/Kolkata'))
assert run_school_reminders(conn,now=now)['skipped']=='disabled';ok('school can disable reminders')
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=True,send_time='23:59',timezone_name='Asia/Kolkata'))
assert run_school_reminders(conn,now=now)['skipped']=='before_send_time';ok('configured school-local send time enforced')
# Keep school enabled for the live automatic-worker browser audit.
call('PUT','/assignment-tracker/reminder-settings',dict(enabled=True,send_time='08:00',timezone_name='Asia/Kolkata'))
other=manifest['schools'][1]['tenant'];assert other['settings']['test_only']
second=database.get_db_connection(overrides={'database':other['database_name']});ensure_assignment_tracker_tables(second)
sc=second.cursor(dictionary=True);sc.execute('SELECT COUNT(*) AS n FROM Parent_Notifications WHERE message LIKE %s',('%'+prefix+'%',));assert sc.fetchone()['n']==0;second.close();ok('reminder inbox isolated from another school')
(ROOT/'artifacts/homework-qa/reminders.json').write_text(json.dumps(dict(checks=checks,prefix=prefix,trackers=trackers),indent=2),encoding='utf-8')
conn.close();print(len(checks),'reminder checks passed')
