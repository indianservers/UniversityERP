"""Create a clearly labelled synthetic student report for the authorized WhatsApp test."""
import json, urllib.request, http.cookiejar
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from xml.sax.saxutils import escape
root=Path(__file__).resolve().parents[1]
client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def api(path,data=None):
 req=urllib.request.Request('http://localhost:5173/api/'+path,data=json.dumps(data).encode() if data is not None else None,headers={'Content-Type':'application/json'})
 with client.open(req,timeout=30) as response:return json.load(response)
pw=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())['password']
user=api('auth/login',{'username':'qa_admin','password':pw,'school_code':'QA01'})
assert user.get('tenant_id','').startswith('qa_'),'Only synthetic test-school data is allowed'
report=api('progress-report/generate',{'course':'Class 6','section':'A','stud_id':'C6A01','academic_year':'2026-27','exams':['Midterm QA']})
assert report['student']['stud_id']=='C6A01' and report['exam_reports']
styles=getSampleStyleSheet();parts=[Paragraph('TEST PROGRESS REPORT',styles['Title']),Paragraph('Synthetic QA school data - for WhatsApp connection testing only',styles['Normal']),Spacer(1,18),Paragraph('QA School 01 | Academic year 2026-27',styles['Heading2']),Paragraph(escape(report['student'].get('name','QA Student'))+' | C6A01 | Class 6 / A',styles['Normal']),Spacer(1,12)]
for exam in report['exam_reports']:
 parts += [Paragraph(escape(exam['exam']),styles['Heading2'])]
 rows=[['Subject','Marks','Maximum','Grade / status']]+[[row['name'],str(row['student_mark']),str(row['max_mark']),row.get('student_grade') or row.get('status','')] for row in exam['subjects']]
 table=Table(rows,colWidths=[2.6*inch,.8*inch,.8*inch,1.8*inch],repeatRows=1)
 table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#008069')),('TEXTCOLOR',(0,0),(-1,0),colors.white),('FONTNAME',(0,0),(-1,0),'Helvetica-Bold'),('BOTTOMPADDING',(0,0),(-1,-1),10),('TOPPADDING',(0,0),(-1,-1),10),('LINEBELOW',(0,0),(-1,-1),.5,colors.HexColor('#dce5e0')),('ALIGN',(1,0),(2,-1),'CENTER')]))
 parts += [table,Spacer(1,12),Paragraph('Overall: '+str(exam['student_percentage'])+'% | Result: '+escape(exam.get('result','')),styles['Heading3'])]
parts += [Spacer(1,24),Paragraph('This report is a test document. It is not an official student record.',styles['Normal'])]
output=root/'output/pdf/whatsapp-test-progress-report.pdf';output.parent.mkdir(parents=True,exist_ok=True)
SimpleDocTemplate(str(output),rightMargin=42,leftMargin=42,topMargin=42,bottomMargin=42).build(parts)
print(output)
