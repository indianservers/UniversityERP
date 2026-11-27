import { StaticCanvas, FabricImage } from './certificate-fabric.js';
import { mergeText } from './certificate-domain.js';
import qrcode from 'qrcode-generator';

export function isHallTicketTemplate(template) {
  return /^hall[ _-]?ticket$/i.test(String(template.certificate_type || template.certificateType || '').trim());
}
export function hallTicketData(ticket = {}, batch = {}, school = {}) {
  const subjects = ticket.subjects?.length ? ticket.subjects : batch.subjects || [];
  return {
    subject_count: subjects.length,
    name: ticket.stud_name || '', student_id: ticket.stud_id || '',
    father_name: ticket.father_name || '', roll_no: ticket.roll_no || '',
    admission_no: ticket.stud_id || '', course: ticket.course || batch.course || '', section: ticket.section || batch.section || '',
    academic_year: ticket.academic_year || batch.academic_year || '',
    school_name: school.school_name || school.SchoolName || school.name || '',
    school_address: [school.address_line1, school.address_line2, school.address_line3].filter(Boolean).join(', ') || school.address || '',
    exam_name: ticket.exam_name || batch.exam_name || '', hall_ticket_number: ticket.hall_ticket_no || 'Assigned on generation',
    seat_number: ticket.seat_no || '', exam_center: ticket.exam_center || batch.exam_center || '',
    exam_timetable: subjects.map(s => `${s.subject || s.paper || ''}   |   ${s.date || 'Not set'}   |   ${s.time_from || ''} – ${s.time_to || s.timing || ''}`).join('\n'),
    ...Object.fromEntries(Array.from({length:20},(_,i)=>{const row=subjects[i] || {}, suffix=String.fromCharCode(97+i);return [[`subject_${suffix}`,row.subject || row.paper || ''],[`date_${suffix}`,row.date || ''],[`start_${suffix}`,row.time_from || ''],[`end_${suffix}`,row.time_to || row.timing || '']];}).flat()),
    instructions: (ticket.instructions || batch.instructions || []).join('\n') || 'No additional instructions configured.',
    student_photo: ticket.photo_base64 ? (/^(data:|https?:|blob:)/i.test(ticket.photo_base64) ? ticket.photo_base64 : `data:image/jpeg;base64,${ticket.photo_base64}`) : '',
    school_logo: school.logo_url || (school.logo_base64 ? `data:image/png;base64,${school.logo_base64}` : ''),
  };
}
export function createHallTicketDesign() {
  const text = (value,left,top,width,fontSize=22,extra={}) => ({type:'Textbox',text:value,left,top,width,fontSize,fontFamily:'Arial',fill:'#14254d',originX:'left',originY:'top',...extra});
  return {
    schema:'certificate-studio', version:1, certificateType:'hall ticket', linkedBranding:true,
    width:794,height:1123, pages:[{background:'#ffffff',objects:[
      {type:'Rect',left:25,top:25,width:744,height:1070,fill:'#ffffff',stroke:'#315a92',strokeWidth:2},
      text('{{school_logo}}',55,50,65,16,{label:'Institution logo'}),
      text('{{school_name}}',135,55,600,32,{textAlign:'center'}),
      text('{{school_address}}',55,105,684,15,{textAlign:'center'}),
      text('{{exam_name}} · {{academic_year}}',55,155,684,24,{textAlign:'center',fontWeight:'bold'}),
      text('HALL TICKET',55,205,684,28,{textAlign:'center',fontWeight:'bold'}),
      text('Hall ticket: {{hall_ticket_number}}\nStudent: {{name}}\nStudent ID: {{student_id}}\nClass / Section: {{course}} / {{section}}\nSeat: {{seat_number}}\nParent / Guardian: {{father_name}}\nCentre: {{exam_center}}',55,270,520,19,{lineHeight:1.5}),
      text('{{student_photo}}',620,275,110,16,{height:140,label:'Student photo'}),
      text('EXAMINATION TIMETABLE',55,550,680,22,{fontWeight:'bold'}),
      ...createTimetableCells(text),
      text('Instructions\n{{instructions}}',55,890,500,18,{lineHeight:1.4}),
      text('{{qr_code}}',625,905,100,16,{height:100,label:'Ticket QR code'}),
      text('Principal Signature',530,1045,205,16,{textAlign:'right'}),
    ]}], fieldRules:{school_address:{required:false},father_name:{required:false},instructions:{required:false},student_photo:{required:false},school_logo:{required:false},qr_code:{required:false}},
  };
}
export async function renderHallTicketDesign(doc, data) {
  if (!doc?.pages?.length) throw Error('This template has no editable design. Open it in the Templates Maker and save it.');
  if (doc.hallSubjectCapacity && data.subject_count>doc.hallSubjectCapacity) throw Error(`This design fits ${doc.hallSubjectCapacity} subjects. Add rows in the maker before printing.`);
  const output = [];
  for (const page of doc.pages) {
    const json = structuredClone(page);
    json.objects = await prepareHallTicketObjects(json.objects, data, doc);
    const canvas=new StaticCanvas(null,{width:doc.width,height:doc.height});
    try {await document.fonts.ready;await canvas.loadFromJSON(json);canvas.renderAll();output.push(canvas.toDataURL({format:'png',multiplier:1.5}));}
    finally {canvas.dispose();}
  }
  return output;
}

export async function prepareHallTicketObjects(objects, data, doc) {
      objects = layoutHallTimetableRows(objects, data.subject_count, doc);
      const result = [];
      for (const object of objects || []) {
        if (object.visible === false) { result.push(object); continue; }
        if (object.objects) object.objects = await prepareHallTicketObjects(object.objects, data, doc);
        const binding = String(object.text || '').trim().match(/^\{\{\s*(student_photo|school_logo|qr_code)\s*\}\}$/)?.[1];
        if (binding) {
          if (binding==='qr_code' && data.omit_qr) continue;
          let source = data[binding];
          if (binding === 'qr_code') {
            const qr=qrcode(0,'M'); qr.addData(JSON.stringify({ticket:data.hall_ticket_number,student:data.student_id,exam:data.exam_name,year:data.academic_year}));qr.make();source=qr.createDataURL(4,2);
          }
          if (!source) continue;
          const image=await FabricImage.fromURL(source,{crossOrigin:'anonymous'});
          const width=(object.width || 100)*(object.scaleX || 1),height=(object.width || 100)*(binding==='student_photo' ? 1.3 : 1)*(object.scaleY || 1);
          const scale=Math.min(width/image.width,height/image.height);
          image.set({left:object.left,top:object.top,scaleX:scale,scaleY:scale,angle:object.angle || 0,opacity:object.opacity ?? 1,flipX:!!object.flipX,flipY:!!object.flipY,originX:object.originX || 'left',originY:object.originY || 'top'});
          result.push(image.toObject()); continue;
        }
        if (typeof object.text==='string') object.text=mergeText(object.text,data,doc.fieldRules);
        result.push(object);
      }
      return result;
}

function createTimetableCells(text) {
  const cells=[], left=55, top=595, widths=[238,170,136,136], rowHeight=37;
  for(let row=0;row<7;row++) {
    let x=left;
    const suffix=String.fromCharCode(96+row);
    const values=row===0 ? ['Subject','Exam date','Start time','End time'] : ['subject','date','start','end'].map(key=>`{{${key}_${suffix}}}`);
    widths.forEach((width,col)=>{
      cells.push({type:'Rect',left:x,top:top+row*rowHeight,width,height:rowHeight,fill:row===0?'#e8eff9':row%2?'#ffffff':'#f7f9fc',stroke:'#8398b6',strokeWidth:1,label:`Timetable row ${row} column ${col+1}`});
      cells.push(text(values[col],x+9,top+row*rowHeight+10,width-18,16,{fontWeight:row===0?'bold':'normal',lineHeight:1.1,label:row===0?values[col]:`Timetable ${suffix} ${col+1}`}));
      x+=width;
    });
  }
  return cells;
}

// Native editable rectangles and text, using the maker's existing canvas format.
export function createTwoTableHallTicketDesign(source) {
  const design=structuredClone(source);
  const rows=[['Hall Ticket No.','{{hall_ticket_number}}'],['Student Name','{{name}}'],['Student ID','{{student_id}}'],['Class / Section','{{course}} / {{section}}'],['Seat No.','{{seat_number}}'],['Parent / Guardian','{{father_name}}'],['Exam Centre','{{exam_center}}']];
  const page=design.pages[0];
  const original=page.objects.findIndex(o=>typeof o.text==='string' && o.text.startsWith('Hall ticket:'));
  if(original<0) throw Error('Student details block not found in the source design');
  const cells=[];
  rows.forEach(([label,value],index)=>{
    const top=270+index*34;
    [[55,150,label,true],[205,390,value,false]].forEach(([left,width,text,heading])=>{
      cells.push({type:'Rect',left,top,width,height:34,fill:heading?'#e8eff9':'#ffffff',stroke:'#8398b6',strokeWidth:1,originX:'left',originY:'top',label:`Student details row ${index+1} ${heading?'label':'value'}`});
      cells.push({type:'Textbox',text,left:left+8,top:top+9,width:width-16,fontSize:14,fontFamily:'Arial',fill:'#14254d',fontWeight:heading?'bold':'normal',lineHeight:1.1,originX:'left',originY:'top',label});
    });
  });
  page.objects.splice(original,1,...cells);
  return design;
}

export function createHallTicketVariant(source, style='formal') {
  const doc=structuredClone(source);
  const text=(value,left,top,width,fontSize=14,extra={})=>({type:'Textbox',text:value,left,top,width,fontSize,fontFamily:'Arial',fill:'#14254d',originX:'left',originY:'top',...extra});
  const objects=doc.pages[0].objects;
  doc.pages[0].objects=objects.filter(o=>!(o.top>=595 && o.top<855));
  const cells=[];
  for(let row=0;row<=12;row++) {
    let x=55;const suffix=String.fromCharCode(96+row);
    const values=row===0?['Subject','Exam date','Start time','End time']:['subject','date','start','end'].map(k=>`{{${k}_${suffix}}}`);
    [238,170,136,136].forEach((width,col)=>{
      cells.push({type:'Rect',left:x,top:595+row*20,width,height:20,fill:row===0?'#e8eff9':'#ffffff',stroke:'#8398b6',strokeWidth:1,originX:'left',originY:'top',label:`Timetable row ${row} column ${col+1}`});
      cells.push(text(values[col],x+6,598+row*20,width-12,13,{fontWeight:row===0?'bold':'normal',label:`Timetable cell ${row} ${col}`}));x+=width;
    });
  }
  doc.pages[0].objects.push(...cells);
  doc.hallSubjectCapacity=12;
  doc.fieldRules ||= {};
  for(let i=0;i<20;i++)for(const key of ['subject','date','start','end'])doc.fieldRules[`${key}_${String.fromCharCode(97+i)}`]={required:false};
  if(style==='blue') for(const o of doc.pages[0].objects) {if(o.type==='Rect' && o.fill==='#e8eff9')o.fill='#dbeafe';if(o.text==='HALL TICKET'){o.fill='#0864ef';o.fontSize=30;}}
  if(style==='compact' || style==='mono') {
    doc.width=1123;doc.height=794;doc.recommendedTicketsPerPage=2;
    for(const o of doc.pages[0].objects){
      const oldTop=o.top;
      if(o.type==='Rect' && o.left===25 && oldTop===25){o.left=15;o.top=12;o.width=1093;o.height=770;continue;}
      o.left*=1.414; if(o.width)o.width*=1.414;
      if(oldTop<250){o.top=oldTop*.65;if(o.fontSize)o.fontSize*=1.05;}
      else if(oldTop<510){o.top=175+(oldTop-270)*.9;if(o.height)o.height*=.9;if(o.fontSize)o.fontSize=17;}
      else if(oldTop===550){o.top=410;o.fontSize=20;}
      else if(oldTop>=595 && oldTop<855){o.top=445+(oldTop-595)*.9;if(o.height)o.height*=.9;if(o.fontSize)o.fontSize=15;}
      else if(oldTop===890){o.top=695;o.fontSize=13;o.width=900;o.lineHeight=1.15;}
      else if(oldTop===905){o.top=680;o.left=998;o.width=95;}
      else if(oldTop===1045){o.top=765;o.left=780;o.width=200;o.fontSize=13;}
      if(o.text==='{{student_photo}}'){o.left=930;o.top=180;o.width=135;}
    }
  }
  if(style==='mono')for(const o of doc.pages[0].objects){if(o.fill && o.fill!=='#ffffff')o.fill=o.type==='Rect'?'#f0f0f0':'#111111';if(o.stroke)o.stroke='#555555';}
  return doc;
}

// Apply only at merge time: the maker retains its editable maximum row capacity.
export function layoutHallTimetableRows(objects, count, doc) {
  if (!doc.hallSubjectCapacity || !Number.isInteger(count)) return objects;
  if (count<0 || count>doc.hallSubjectCapacity) throw Error(`Timetable supports up to ${doc.hallSubjectCapacity} subjects`);
  const rowOf=o=>String(o.label || '').match(/^Timetable (?:row|cell) (\d+) /)?.[1];
  const cells=(objects || []).filter(o=>rowOf(o)!==undefined);
  const header=cells.find(o=>Number(rowOf(o))===0 && o.type==='Rect');
  if(!header)return objects;
  const oldHeight=header.height, top=header.top;
  const rowHeight=Math.min(oldHeight*(doc.hallSubjectCapacity+1)/(count+1),doc.width>doc.height?33:37);
  return objects.filter(o=>rowOf(o)===undefined || Number(rowOf(o))<=count).map(o=>{
    const row=rowOf(o);if(row===undefined)return o;
    const updated={...o}, index=Number(row);
    updated.top=top+index*rowHeight+(o.type==='Rect'?0:Math.max(2,(rowHeight-(o.fontSize || 13)*1.15)/2));
    if(o.type==='Rect')updated.height=rowHeight;
    return updated;
  });
}
