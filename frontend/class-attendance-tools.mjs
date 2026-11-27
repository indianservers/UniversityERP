import {MONTHS,yearMonths,dateKey,monthlyIssue} from './class-attendance-domain.mjs';
export function parseCSV(text){
    const rows=[];let row=[],cell='',quoted=false;
    text=String(text).replace(/^\uFEFF/,'');
    for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}else if(ch==='"'){if(cell)throw Error('Unexpected quote in CSV');quoted=true;}else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(value=>value.trim()))rows.push(row);row=[];cell='';}else cell+=ch;}
    if(quoted)throw Error('CSV has an unclosed quoted field');row.push(cell);if(row.some(value=>value.trim()))rows.push(row);
    if(rows.length<2)throw Error('Include column headers and at least one data row');
    const headers=rows.shift().map(value=>value.trim().toLowerCase().replaceAll(' ','_'));
    if(new Set(headers).size!==headers.length)throw Error('Column headers must be unique');
    return rows.map((values,index)=>{if(values.length!==headers.length)throw Error(`Row ${index+2}: column count differs from the header`);return Object.fromEntries(headers.map((header,i)=>[header,values[i].trim()]));});
}
const safeCell=value=>{const raw=String(value??'');return /^[=+@-]/.test(raw)?"'"+raw:raw;};
export function toCSV(rows){if(!rows.length)return '';const headers=Object.keys(rows[0]);const cell=value=>'"'+safeCell(value).replaceAll('"','""')+'"';return '\uFEFF'+[headers.map(cell).join(','),...rows.map(row=>headers.map(header=>cell(row[header])).join(','))].join('\r\n');}
export function validateImport(rows,{academicYear,startMonth,classes,sections,targets}){
    const months=yearMonths(academicYear,startMonth),validMonths=new Map(months.map(month=>[`${month.year}-${String(month.month).padStart(2,'0')}`,month])),errors=[],entries=[],seen=new Set();
    const number=(value,label,required=false)=>{if(value==null||value===''){if(required)throw Error(`${label} is required`);return null;}const n=Number(value);if(!Number.isFinite(n))throw Error(`${label} must be a number`);return n;};
    rows.forEach((row,index)=>{try{
        const type=String(row.type|| (row.date?'date':'month')).toLowerCase();
        const scopes=row.course!==undefined&&row.course!==''?[{course:row.course==='Institute'?'':String(row.course),section:String(row.section||'')}]:targets;
        if(!scopes.length)throw Error('Select at least one class');
        for(const scope of scopes){if(scope.course&&!classes.includes(scope.course))throw Error(`Unknown class: ${scope.course}`);if(scope.section&&!(sections[scope.course]||[]).includes(scope.section))throw Error(`Unknown section: ${scope.section}`);}
        let value,key;
        if(type==='date'||type==='day'){
            const date=row.date instanceof Date?dateKey(row.date.getUTCFullYear(),row.date.getUTCMonth()+1,row.date.getUTCDate()):String(row.date||'');
            const month=validMonths.get(date.slice(0,7));if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!month||Number(date.slice(-2))<1||Number(date.slice(-2))>month.max_days)throw Error('Date must be valid ISO YYYY-MM-DD within the academic year');
            const status=String(row.status||'').toLowerCase().replaceAll(' day','');if(!['working','holiday','unmarked'].includes(status))throw Error('Status must be working, holiday, or unmarked');
            const hours=number(row.hours,'Hours'),periods=number(row.periods,'Periods');if(hours!=null&&(hours<0||hours>24))throw Error('Hours must be from 0 to 24');if(periods!=null&&(!Number.isInteger(periods)||periods<0||periods>24))throw Error('Periods must be whole numbers from 0 to 24');
            const note=String(row.note||'');if(note.length>250)throw Error('Note exceeds 250 characters');
            const start_time=String(row.start_time||'')||null,end_time=String(row.end_time||'')||null;
            if([start_time,end_time].some(t=>t&&!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t)))throw Error('Use HH:MM for start/end times');
            if(start_time&&end_time&&end_time<=start_time)throw Error('End time must be after start time');
            const holiday_type=String(row.holiday_type||'Institute');if(!['National','State','Institute','Class-specific','Other'].includes(holiday_type))throw Error('Unknown holiday type');
            value={on_date:date,status,hours:status==='working'?hours:0,periods:status==='working'?periods:0,note,start_time:status==='working'?start_time:null,end_time:status==='working'?end_time:null,holiday_type};key=date;
        }else if(type==='month'){
            let raw=String(row.month||'');if(MONTHS.includes(raw)){const m=months.find(m=>m.column===raw);raw=`${m.year}-${String(m.month).padStart(2,'0')}`;}
            const month=validMonths.get(raw);if(!month)throw Error('Month must be YYYY-MM within the academic year');
            value={year:month.year,month:month.month,column:month.column,working:number(row.working,'Working days',true),holidays:number(row.holidays,'Holidays',true),hours:number(row.hours,'Hours')};
            const issue=monthlyIssue(value,month);if(issue)throw Error(issue);key=raw;
        }else throw Error('Type must be date or month');
        for(const scope of scopes){const id=JSON.stringify([type==='day'?'date':type,scope.course,scope.section,key]);if(seen.has(id))throw Error(`Duplicate ${type} for ${scope.course||'institute'} ${key}`);seen.add(id);entries.push({type:type==='day'?'date':type,scope,value,row:index+2});}
    }catch(error){errors.push({row:index+2,message:error.message});}});
    return {entries,errors};
}
const escapeICS=value=>String(value??'').replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(',','\\,').replaceAll(';','\\;').replaceAll('\r','');
export function calendarICS(rows,namespace='institute'){
    const output=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//School ERP//Working Days//EN','CALSCALE:GREGORIAN'];
    for(const row of rows){if(!['working','holiday'].includes(row.status))continue;const [y,m,d]=row.date.split('-').map(Number),end=new Date(Date.UTC(y,m-1,d+1));const endDate=dateKey(end.getUTCFullYear(),end.getUTCMonth()+1,end.getUTCDate()).replaceAll('-','');
        const uid=encodeURIComponent(`${namespace}-${row.course}-${row.section}-${row.date}`);
        output.push('BEGIN:VEVENT',`UID:${uid}@school-erp.local`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')}`,`DTSTART;VALUE=DATE:${row.date.replaceAll('-','')}`,`DTEND;VALUE=DATE:${endDate}`,`SUMMARY:${escapeICS((row.course||'Institute')+' · '+(row.status==='working'?'Working Day':row.note||'Holiday'))}`,`DESCRIPTION:${escapeICS(`Hours: ${row.hours??'Not set'}; Periods: ${row.periods??'Not set'}; ${row.note||''}`)}`,'TRANSP:TRANSPARENT','END:VEVENT');
    }output.push('END:VCALENDAR');
    // RFC 5545 content lines are folded at 75 UTF-8 octets, without splitting a code point.
    return output.map(line=>{let part='',length=0,parts=[];for(const ch of line){const bytes=new TextEncoder().encode(ch).length;if(length+bytes>74){parts.push(part);part=' ';length=1;}part+=ch;length+=bytes;}parts.push(part);return parts.join('\r\n');}).join('\r\n')+'\r\n';
}
export function comparableDay(row){return JSON.stringify([row.status,row.hours??null,row.periods??null,row.note||'',row.start_time||null,row.end_time||null]);}
export function mixedValue(rows,field){const values=rows.map(row=>row[field]??null);return values.some(value=>value!==values[0]);}
