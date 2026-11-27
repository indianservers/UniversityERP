"""Populate the existing test-only QA02 tenant for visual UI verification. No new student identities."""
from pathlib import Path
from datetime import date,timedelta,datetime
import json,httpx
root=Path(__file__).resolve().parents[1];m=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())
school=m['schools'][1];assert school['tenant']['settings']['test_only'] and school['tenant']['database_name'].startswith('qa_')
c=httpx.Client(base_url='http://127.0.0.1:8013/api',headers={'Host':'school02.localhost'},timeout=40)
c.post('/auth/login',json={'username':'qa_admin','password':m['password']}).raise_for_status()
def post(path,payload):
 r=c.post('/hostel-management/'+path,json=payload);r.raise_for_status();return r.json()
existing=c.get('/hostel-management/rooms').json()['rooms']
if any(r['hostel_name']=='Campus Preview Hostel' for r in existing):print('Preview fixtures already exist');raise SystemExit(0)
before=len(c.get('/hostel-management/students').json()['students']);today=date.today()
for block in ['A','B']:
 for i in [1,2]:post('rooms',dict(hostel_name='Campus Preview Hostel',block_name='Block '+block,room_number=block+'-10'+str(i),bed_labels=['1','2','3','4'],blocked_beds=['4'] if i==2 else []))
for i in range(8):
 sid='C6A'+str(i+1).zfill(2);block='A' if i<4 else 'B';room=block+'-10'+str(1+(i%4)//2)
 post('students',dict(stud_id=sid,hostel_status='active',hostel_name='Campus Preview Hostel',block_name='Block '+block,room_number=room,bed_number=str(i%2+1),admission_date=str(today-timedelta(days=14+i)),guardian_contact='9000000000',local_guardian='QA Guardian',warden_name='Warden '+block,mess_plan=['Regular','Vegetarian','Special Diet','Regular'][i%4],medical_notes='Requires allergy-aware meal preparation' if i==2 else '',emergency_notes='Contact guardian before medication' if i==2 else ''))
 for d in range(7):post('attendance',dict(stud_id=sid,attendance_date=str(today-timedelta(days=d)),session_name='Night Roll Call',status=['Present','Present','Present','Leave','Present','Late','Present','Absent'][(i+d)%8],note='UI verification fixture'))
 post('inventory',dict(stud_id=sid,item_name=['Mattress','Blanket','Cupboard Key','Study Chair'][i%4],quantity=1,condition_status='Damaged' if i==7 else 'Good',issue_date=str(today-timedelta(days=10)),notes='UI verification fixture'))
for i in range(7):
 for meal,menu in [('Breakfast','Idli, sambar and seasonal fruit'),('Lunch','Vegetable rice, dal and curd'),('Dinner','Chapati, mixed vegetables and rice')]:post('mess',dict(menu_date=str(today-timedelta(days=i)),meal=meal,menu_items=menu,special_diet_count=2,kitchen_note='UI verification fixture'))
for i,status in enumerate(['Inside','Left','Expected']):post('visitors',dict(stud_id='C6A0'+str(i+1),visitor_name=['Rajesh Kumar','Deepa Sharma','Vivek Mehta'][i],relation_name='Guardian',visit_date=str(today),in_time='10:30' if status!='Expected' else '',out_time='11:30' if status=='Left' else '',status=status,purpose='Guardian visit — UI verification'))
for i,status in enumerate(['Open','In Progress','Resolved']):post('maintenance',dict(complaint_date=str(today-timedelta(days=i)),area='Block '+('A' if i<2 else 'B')+' / Room 101',category=['Electrical','Plumbing','Furniture'][i],priority=['High','Medium','Low'][i],status=status,assigned_to=['Ramesh K.','Suresh P.','Amit D.'][i],complaint=['Ceiling light flickering','Water leakage from tap','Study chair repair'][i]))
for i,status in enumerate(['Open','Under Review','Closed']):post('incidents',dict(stud_id='C6A0'+str(i+1),incident_date=str(today-timedelta(days=i)),incident_type=['Discipline','Room Issue','Late Entry'][i],severity=['Medium','Low','High'][i],status=status,reported_by='QA Warden',notes='UI verification fixture'))
for i in range(3):post('inspections',dict(inspection_date=str(today-timedelta(days=i*3)),area=['Block A / Kitchen','Block B / Corridor','Block A / Rooms'][i],status=['Safe','Needs Repair','Safe'][i],owner_name='QA Warden',observation='Scheduled safety and hygiene review'))
for i in range(3):post('announcements',dict(title=['Mess Timings Update','Water Supply Maintenance','Hostel Visitor Guidelines'][i],audience=['All Hostellers','Block A','Warden Team'][i],publish_date=str(today+timedelta(days=1 if i==1 else -i)),expiry_date=str(today+timedelta(days=3+i)),status='Active',message='Please review the latest hostel arrangements. Contact the warden for assistance. UI verification fixture.'))
for i in range(3):
 result=post('outpasses',dict(stud_id='C6A0'+str(i+4),outpass_type='Outpass',from_time=(datetime.now()+timedelta(hours=1)).isoformat(timespec='minutes'),expected_return=(datetime.now()+timedelta(hours=4)).isoformat(timespec='minutes'),reason='Guardian visit — UI verification fixture'))
 if i: c.put('/hostel-management/outpasses/'+str(result['id'])+'/status',json={'status':'Approved'}).raise_for_status()
after=len(c.get('/hostel-management/students').json()['students']);assert before==after
print(json.dumps({'school':'QA02','students_before':before,'students_after':after,'allocated_existing_students':8,'new_student_identities':0}))
