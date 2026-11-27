export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const scopeKey = scope => JSON.stringify([scope.course || '', scope.section || '']);
export const recordKey = (scope, value) => `${scopeKey(scope)}|${value}`;
export const daysInMonth = (year, month) => new Date(year, month, 0).getDate();
export const dateKey = (year, month, day) => `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
export function yearMonths(academicYear, startMonth = 6) {
    const year = Number(String(academicYear).slice(0,4));
    return Array.from({length:12}, (_, offset) => {const month = (startMonth - 1 + offset) % 12 + 1, y = year + (month < startMonth ? 1 : 0); return {year:y,month,column:MONTHS[month-1],label:`${MONTHS[month-1]} ${y}`,max_days:daysInMonth(y,month)};});
}
export function effectiveDay(records, scope, date) {
    const levels = [scope];
    if (scope.section) levels.push({course:scope.course,section:''});
    levels.push({course:'',section:''});
    for (const candidate of levels) {const row = records.get(recordKey(candidate,date)); if (row) return {...row,inherited:scopeKey(scope)!==scopeKey(candidate),override:!!candidate.course};}
    return {status:'unmarked',hours:null,periods:null,note:'',inherited:!!scope.course,override:false};
}
export function calendarTotals(records, scope, month) {
    let working=0,holidays=0,unmarked=0,hours=0,missingHours=0;
    for(let d=1;d<=month.max_days;d++) {const row=effectiveDay(records,scope,dateKey(month.year,month.month,d));if(row.status==='working'){working++;if(row.hours==null)missingHours++;else hours+=Number(row.hours);}else if(row.status==='holiday')holidays++;else unmarked++;}
    return {working,holidays,unmarked,hours:missingHours?null:hours,knownHours:hours,missingHours};
}
export function effectiveMonth(records, daily, scope, month) {
    const calendar=calendarTotals(daily,scope,month);
    function manual(row,sourceScope,sourceCalendar=calendar,sectionAggregate=false){
        const holidays=row.holidays==null?sourceCalendar.holidays:Number(row.holidays),working=Number(row.working||0);
        return {...row,working,holidays,unmarked:month.max_days-working-holidays,calendar:sourceCalendar,manual:true,inherited:scopeKey(sourceScope)!==scopeKey(scope),difference:working-sourceCalendar.working,sectionAggregate};
    }
    if(scope.course&&!scope.section){
        const sections=[...records.values()].filter(row=>row.course===scope.course&&row.section&&row.column===month.column&&!row.restore);
        if(sections.length){
            const base=records.get(recordKey(scope,month.column));
            const candidates=[...sections,...(base&&!base.restore&&base.source!=='draft-class'?[base]:[])];
            const row=candidates.reduce((a,b)=>Number(a.working)>=Number(b.working)?a:b);
            return {...manual(row,scope,calendarTotals(daily,{course:scope.course,section:row.section||''},month),!!row.section),inherited:false};
        }
    }
    const candidates=[scope,...(scope.section?[{course:scope.course,section:''}]:[])];
    for(const candidate of candidates){const row=records.get(recordKey(candidate,month.column));if(row&&!row.restore)return manual(row,candidate);}
    const fallback=scope.course?records.get(recordKey({course:'',section:''},month.column)):null;
    if(fallback&&!fallback.restore)return manual(fallback,{course:'',section:''});
    return {...calendar,calendar,manual:false,inherited:!!scope.course,difference:0};
}
export function monthlyIssue(row, month) {
    if(!Number.isFinite(Number(row.working)) || row.working<0 || row.working>month.max_days || row.working*2!==Math.round(row.working*2))return 'Working days must use whole or half days within the month.';
    if(row.holidays<0 || row.holidays*2!==Math.round(row.holidays*2) || row.working+row.holidays>month.max_days)return 'Working days and holidays exceed calendar days or use invalid half days.';
    if(row.hours!=null && (!Number.isFinite(Number(row.hours)) || row.hours<0 || row.hours>row.working*24))return 'Hours must be between zero and 24 per working day.';
    return '';
}
