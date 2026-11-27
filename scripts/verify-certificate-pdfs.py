"""Inspect the actual PDFs produced by check-certificate-printing.cjs.
Run with the bundled PDF Python runtime (pypdf, PDFium and Pillow).
"""
from pathlib import Path
import json
from pypdf import PdfReader
import pypdfium2 as pdfium
from PIL import Image, ImageOps, ImageDraw, ImageFont

root=Path(__file__).resolve().parents[1]
source=root/'output/pdf'
rendered=root/'artifacts/certificate-print-qa'
rendered.mkdir(parents=True,exist_ok=True)
expected={
 'certificate-issued-snapshot-full-color.pdf':(1,297,210),
 'certificate-issued-snapshot-half-color.pdf':(1,210,297),
 'certificate-full-a4-color.pdf':(1,297,210),
 'certificate-half-a4-color.pdf':(1,210,297),
 'certificate-half-a4-print.pdf':(1,210,297),
 'certificate-bulk-partial.pdf':(1,210,297),
 'certificate-bulk-color-two-up.pdf':(2,210,297),
 'certificate-bulk-color-print.pdf':(2,210,297),
 'certificate-bulk-bw-two-up.pdf':(2,210,297),
 'certificate-bulk-bw-print.pdf':(2,210,297),
 'certificate-original-duplicate.pdf':(1,210,297),
 'certificate-selected-previews.pdf':(2,210,297),
 'certificate-modern-color.pdf':(1,297,210),
 'certificate-portrait-full-a4.pdf':(1,210,297),
 'certificate-portrait-half-a4.pdf':(1,297,210),
}
report=[];thumbnails=[]
for filename,(count,width,height) in expected.items():
 path=source/filename;reader=PdfReader(path)
 assert len(reader.pages)==count,(filename,'page count',len(reader.pages))
 document=pdfium.PdfDocument(str(path))
 for index,page in enumerate(reader.pages):
  actual=[float(page.mediabox.width)*25.4/72,float(page.mediabox.height)*25.4/72]
  assert all(abs(a-b)<.6 for a,b in zip(actual,[width,height])),(filename,actual)
  image=document[index].render(scale=1.5).to_pil().convert('RGB')
  image.save(rendered/(path.stem+f'-{index+1}.png'))
  pixel=image.load();colored=0;dark=0;bounds=[image.width,image.height,0,0]
  for y in range(image.height):
   for x in range(image.width):
    rgb=pixel[x,y]
    if max(rgb)-min(rgb)>12:colored+=1
    if min(rgb)<240:
     dark+=1;bounds=[min(bounds[0],x),min(bounds[1],y),max(bounds[2],x),max(bounds[3],y)]
  if '-bw-' in filename:assert colored<10,(filename,'unexpected color pixels',colored)
  else:assert colored>500,(filename,'color lost',colored)
  # Visible content must remain within the safe paper area, including the outer borders.
  assert bounds[0]>image.width*2/width and bounds[1]>image.height*2/height,(filename,'unsafe top/left',bounds)
  assert bounds[2]<image.width*(width-2)/width and bounds[3]<image.height*(height-2)/height,(filename,'unsafe bottom/right',bounds)
  half='half-a4' in filename or 'snapshot-half' in filename or ('bulk' in filename and index==count-1 and count==2) or (filename=='certificate-selected-previews.pdf' and index==1)
  if half:
   blank=image.crop((0,int(image.height*.51),image.width,image.height)) if height>width else image.crop((int(image.width*.51),0,image.width,image.height))
   assert all(channel[0]>=245 for channel in blank.getextrema()),(filename,'unused half is not blank')
  if index==0:thumbnails.append((filename,image.copy()))
  report.append({'file':filename,'page':index+1,'millimetres':actual,'color_pixels':colored,'content_bounds':bounds,'half_blank_verified':half})
 document.close()
# Compare PDF export with the native browser print pipeline at the same paper geometry.
for export_name,print_name in [('certificate-half-a4-color','certificate-half-a4-print'),('certificate-bulk-color-two-up','certificate-bulk-color-print'),('certificate-bulk-bw-two-up','certificate-bulk-bw-print')]:
 a=next(row for row in report if row['file']==export_name+'.pdf' and row['page']==1)
 b=next(row for row in report if row['file']==print_name+'.pdf' and row['page']==1)
 assert max(abs(x-y) for x,y in zip(a['content_bounds'],b['content_bounds']))<4,(export_name,'PDF/print placement mismatch',a,b)
try:font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',15)
except OSError:font=ImageFont.load_default()
cols=4;cellw=360;cellh=420;contact=Image.new('RGB',(cols*cellw,((len(thumbnails)+cols-1)//cols)*cellh),'#e9ecf3');draw=ImageDraw.Draw(contact)
for i,(name,image) in enumerate(thumbnails):
 x=(i%cols)*cellw;y=(i//cols)*cellh;thumb=ImageOps.contain(image,(cellw-28,cellh-60));contact.paste(thumb,(x+(cellw-thumb.width)//2,y+45+(cellh-60-thumb.height)//2));draw.text((x+12,y+12),name.replace('certificate-',''),fill='#172b4d',font=font)
contact.save(rendered/'contact-sheet.png')
(rendered/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps({'verified_pdfs':len(expected),'verified_pages':len(report),'paper_sizes':'A4','color_and_bw':'passed','safe_margins':'passed','blank_half_sheets':'passed','pdf_print_alignment':'passed'}))
