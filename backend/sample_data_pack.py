"""Versioned, local-only school demonstration records. No credentials or outbound jobs."""
from datetime import date, timedelta
import json

VERSION = 'school-tour-v2'
MODULES = ('students','admissions','attendance','exams','fees','transport','library','staff','parents','hostel','inventory','communications','campus','documents')

def build_pack(prefix, enabled=None, today=None, academic_year=None):
    day=today or date.today(); year=f'{day.year if day.month>=4 else day.year-1}-{str((day.year if day.month>=4 else day.year-1)+1)[-2:]}'
    year=academic_year or year
    enabled=set(enabled or MODULES); rows=[]
    def add(module,table,**data):
        if module in enabled: rows.append({'module':module,'table':table,'data':data})
    # References resolve to keys created earlier in this same import, never to existing rows.
    def ref(key): return {'$ref':key}
    def keyed(module,table,key,**data):
        add(module,table,**data)
        if module in enabled: rows[-1]['key']=key
    courses=[f'{prefix} Class {n}' for n in (6,7,8)]
    students=[f'{prefix}-S{i:03}' for i in range(1,61)]
    # Shared identities are required by every student-facing module.
    for course in courses:
        add('students','primarydata_courses',Course=course,Show=1)
        add('students','coursedetails',Course=course,Main_Subjects='English,Mathematics,Science',courseinwords=course)
        add('fees','fees_feestructure',Course=course,Type='Tuition Fee',Amount=12000,AddToDue=1,AcademicYear=year,StudSeatType='Regular')
        for section in ('A','B'):
            add('students','primarydata_sections',Course=course,Section=section)
            add('attendance','attendance_monthlyattendance_course',Course=course,Section=section,AcademicYear=year,June=23,July=23,August=23,September=23,October=22)
    for i,sid in enumerate(students):
        course=courses[i//20]; section='A' if i%20<10 else 'B'; name=f'Sample Student {i+1:03}'
        add('students','studfulldetails',Stud_ID=sid,AdmnNo=sid,Stud_Name=name,Sex=['Male','Female'][i%2],Course=course,Section=section,Seattype='Regular',Medium='English',Father_Name=f'Sample Guardian {i+1:03}',Mother_Name=f'Sample Guardian B {i+1:03}',DOB='2013-06-15',Doj=str(day-timedelta(days=45)),BloodGroup=['O+','A+','B+','AB+'][i%4],Hostler=1 if 'hostel' in enabled and i<12 else 0,Date_Of_Leaving='',Batch=year,Remarks='SAMPLE DATA',EmailId=f'sample{i+1}@example.invalid')
        add('attendance','attendance_monthlyattendance_student',Stud_ID=sid,Course=course,Section=section,AcademicYear=year,June=18+i%5,July=20,August=19+i%3,September=20,October=18)
        add('exams','exams_marks',Stud_ID=sid,Stud_Name=name,Course=course,Section=section,AcademicYear=year,Exam=prefix+' Unit Test',**{f'Paper-{p}':45+(i+p)%50 for p in range(1,4)})
        add('fees','fees_feestransactions',Stud_ID=sid,ST_Name=name,Course=course,Section=section,Amount_Paid=500+i*10,On_Date=day.strftime('%d-%m-%Y'),Type='Tuition Fee',Details='SAMPLE DATA - not a real payment',Time='10:00',PaidBy='Sample Guardian',AcademicYear=year)
        if i<20:
            username=f'{prefix}-P{i:03}'
            add('parents','erp_users',username=username,password=None,role='parent',is_active=0)
            add('parents','parent_details',username=username,first_name=f'Sample Guardian {i+1}',email=f'guardian{i+1}@example.invalid',address='Sample address - not real',is_active=0)
            add('parents','parent_student_map',parent_username=username,stud_id=sid)
        if i<24:
            add('students','student_health_notes',stud_id=sid,recorded_on=str(day-timedelta(days=i%6)),category=['Observation','Consultation','Medication','Allergy','Follow-up','Emergency'][i%6],notes='SAMPLE DATA: synthetic health observation for demonstration only.',follow_up_on=str(day+timedelta(days=7)),recorded_by='Sample import')
        if i<12:
            add('students','student_health_profiles',stud_id=sid,blood_group=['O+','A+','B+','AB+'][i%4],general_notes='SAMPLE DATA: fictional health profile')
            add('students','student_vaccination_records',stud_id=sid,vaccine_name='Sample vaccine',dose_label='Sample dose',date_administered=str(day-timedelta(days=30)),status=['completed','due','scheduled'][i%3],notes='SAMPLE DATA - no clinical meaning')
            add('students','student_sickroom_visits',stud_id=sid,visit_date=str(day-timedelta(days=i)),reason='Sample observation',staff_name='Sample Nurse',notes='SAMPLE DATA - no clinical meaning')
    for i in range(15):
        add('admissions','admissions_pipeline_leads',lead_code=f'{prefix}-L{i}',student_name=f'Sample Applicant {i+1}',parent_name='Sample Guardian',email=f'applicant{i}@example.invalid',class_interest=courses[i%3],academic_year=year,source=['Walk-in','Website','Existing Parent'][i%3],stage=['new','contacted','visit_scheduled','visit_done','application_started','closing'][i%6],priority=['warm','hot','cold'][i%3],status='open',follow_up_date=str(day+timedelta(days=i%7)),notes='SAMPLE DATA')
    for i in range(8):
        add('staff','faculty',Facultyid=f'{prefix}-F{i}',Faculty_Name=f'Sample Teacher {i+1}',Designation='Teacher',department=['Science','Mathematics','English'][i%3],Qualification='B.Ed',Gender=['Male','Female'][i%2],Teaching_Nonteaching='Teaching',Employment_Type='Full Time',Active=1,email=f'teacher{i}@example.invalid',Remarks='SAMPLE DATA')
    for course in courses:
        add('exams','exams_pd_exams_list',Course=course,AcademicYear=year,Exam=prefix+' Unit Test')
        add('exams','exams_pd_total_papers',Course=course,AcademicYear=year,Total_Papers=3)
        add('exams','exams_pd_papernamesandmaxpassmarks',Course=course,AcademicYear=year,Exam=prefix+' Unit Test',Paper1='English',Paper2='Mathematics',Paper3='Science',MaxMark1=100,MaxMark2=100,MaxMark3=100,PassMark1=35,PassMark2=35,PassMark3=35)
        for grade,minimum,maximum in [('A+',90,100),('A',75,90),('B',60,75),('C',35,60),('F',0,35)]:
            add('exams','exams_grades',Course=course,AcademicYear=year,Exam=prefix+' Unit Test',Grade=grade,Min=minimum,Max=maximum,Remark='Sample grading band')
    for i in range(3):
        route=f'{prefix}-Route-{i+1}';add('transport','transport_routeno',Route=route)
        for j in range(4):add('transport','transport_stoppings',RouteNo=route,Stop=f'Sample Stop {i+1}-{j+1}',StopOrder=j+1,PickupTime=f'07:{15+j*10:02}',DropTime=f'16:{15+j*10:02}')
    for i in range(4):keyed('library','library_v2_racks',f'rack{i}',code=f'{prefix}-R{i}',name=f'Sample Rack {i+1}',location='Sample Library')
    for i in range(24):
        keyed('library','library_v2_titles',f'title{i}',title=f'Sample {['Science','Mathematics','Literature','History'][i%4]} Volume {i+1}',authors=f'Sample Author {i%6+1}',isbn='',publisher='Sample Publisher',category=['Science','Mathematics','Literature','History'][i%4],edition='First',publication_year=2025,volume=str(i+1),language='English',pages=100+i*10,description='SAMPLE DATA - illustrative catalogue title')
        keyed('library','library_v2_copies',f'copy{i}',title_id=ref(f'title{i}'),rack_id=ref(f'rack{i%4}'),accession=f'{prefix}-B{i:03}',price=250,condition_name=['Good','Worn'][i%2],status='On loan' if i<6 else 'Available')
        if i<6:add('library','library_v2_loans',copy_id=ref(f'copy{i}'),stud_id=students[i],issued_on=str(day-timedelta(days=7 if i<3 else 20)),due_on=str(day+timedelta(days=7) if i<3 else day-timedelta(days=6)),active_copy_id=ref(f'copy{i}'),renewal_limit=2,loan_days=14,issued_by='Sample import',request_key=f'{prefix}-loan{i}',notes='SAMPLE DATA')
    for i in range(4):add('hostel','hostel_rooms',hostel_name=prefix+' Hostel',block_name='Sample A',room_number=str(101+i),bed_labels='["1","2","3","4"]',blocked_beds='[]')
    for i in range(12):add('hostel','hostel_profiles',stud_id=students[i],hostel_status='active',hostel_name=prefix+' Hostel',block_name='Sample A',room_number=str(101+i//4),bed_number=str(i%4+1),admission_date=str(day-timedelta(days=30)),local_guardian='Sample Guardian',warden_name='Sample Warden',mess_plan=['Regular','Vegetarian','Special Diet'][i%3],medical_notes='SAMPLE DATA - synthetic hostel note' if i==0 else '')
    for i in range(4):keyed('inventory','inventory_goods_types',f'goods{i}',name=f'{prefix} '+['Stationery','Uniforms','Sports','Laboratory'][i],description='SAMPLE DATA')
    for i in range(20):
        keyed('inventory','inventory_items',f'item{i}',sku=f'{prefix}-I{i:03}',item_name=f'Sample Item {i+1}',goods_type_id=ref(f'goods{i%4}'),unit='Nos',reorder_level=5,description='SAMPLE DATA')
        add('inventory','inventory_movements',item_id=ref(f'item{i}'),movement_date=str(day),kind='opening',quantity=2 if i%4==0 else 25,unit_cost=50,reason='SAMPLE DATA opening stock',created_by='Sample import')
    # Drafts only: no SMS, WhatsApp, email, portal notification or payment is dispatched.
    for i in range(12):add('communications','message_templates',template_name=f'{prefix} Notice {i+1}',body_text='SAMPLE DATA: school announcement draft. Do not send.',channel_type='multichannel',is_active=0)
    for i in range(10):
        add('campus','school_event_planner',title=f'{prefix} Sample Event {i+1}',event_type=['Academic','Sports','Cultural'][i%3],audience='All students',start_date=str(day+timedelta(days=i)),end_date=str(day+timedelta(days=i)),venue='Sample Hall',status=['planning','approval','active','completed','cancelled'][i%5],description='SAMPLE DATA')
        add('campus','school_visitors',visitor_name=f'Sample Visitor {i+1}',visitor_date=str(day),purpose='Sample visit',status=['expected','inside','completed','cancelled'][i%4],notes='SAMPLE DATA')
    for i in range(12):
        design={'schema':'certificate-studio','version':1,'width':794,'height':1123,'pages':[{'id':'sample','objects':[{'type':'textbox','left':60,'top':120,'width':670,'fontSize':34,'text':'SAMPLE ONLY - NOT VALID','fill':'#a02020'},{'type':'textbox','left':60,'top':240,'width':670,'fontSize':24,'text':f'Sample Student {i+1:03}\nDemonstration certificate.\nNot an official school document.'}]}]}
        add('documents','student_certificate_log',certificate_id=f'{prefix}-D{i}',stud_id=students[i],stud_name=f'Sample Student {i+1:03}',course=courses[i//20],section='A' if i%20<10 else 'B',certificate_type='custom_certificate',academic_year=year,issued_by='Sample import',status='sample',remarks='SAMPLE - not an issued document',design_snapshot=json.dumps(design),merged_snapshot='{}')
    return rows
