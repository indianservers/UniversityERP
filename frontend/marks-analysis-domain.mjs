// Read-only analytics. Grades, results and competition ranks come from the ERP.
export const round = value => Math.round(value * 10) / 10;
export const mean = values => { const valid = values.filter(Number.isFinite); return valid.length ? valid.reduce((a,b)=>a+b,0)/valid.length : null; };
export const deviation = values => { const avg=mean(values); return avg === null ? null : Math.sqrt(mean(values.filter(Number.isFinite).map(v=>(v-avg)**2))); };
export const complete = row => ['Pass','Fail'].includes(row?.result) && Number(row.totalMax)>0;
export function normalizeExam(payload, exam) {
    return (payload.students || []).map(row => ({
        studentId:String(row.stud_id), name:row.name, admission:row.admn_no || row.stud_id,
        exam, total:Number(row.total), totalMax:Number(row.total_max), percentage:Number(row.percentage),
        grade:row.grade || '—', result:row.result, rank:row.rank ?? null,
        cohortSize:(payload.students || []).filter(r=>['Pass','Fail'].includes(r.result)).length,
        papers:(row.subjects || []).filter(p=>Number(p.max)>0).map(p=>({
            name:p.name, score:p.mark, max:Number(p.max), pass:Number(p.pass), grade:p.grade || '—', status:p.status,
            percentage:typeof p.mark === 'number' && Number.isFinite(p.mark) ? p.mark/Number(p.max)*100 : p.mark==='AB' ? 0 : null,
        })),
    }));
}
export function summarize(snapshots, ids, exams, cohort=[]) {
    const ordered = [...new Set(exams)];
    const rows=[...new Map(snapshots.map(r=>[`${r.studentId}\u0000${r.exam}`,r])).values()];
    const valid=rows.filter(complete);
    const students=ids.map(id=>{
        const history=ordered.map(exam=>rows.find(r=>r.studentId===String(id)&&r.exam===exam)).filter(Boolean);
        const entered=history.filter(complete);
        const latest=entered.at(-1), first=entered[0];
        return {id:String(id),name:rows.find(r=>r.studentId===String(id))?.name || String(id),history,latest,
            average:mean(entered.map(r=>r.percentage)), delta:entered.length>1?latest.percentage-first.percentage:null,
            deviation:entered.length>1?deviation(entered.map(r=>r.percentage)):null, first};
    });
    const subjectNames=[...new Set(rows.flatMap(r=>r.papers.map(p=>p.name)))];
    const subjects=subjectNames.map(name=>{
        const papers=rows.flatMap(row=>row.papers.filter(p=>p.name===name).map(p=>({...p,row})));
        const applicable=papers.filter(p=>Number.isFinite(p.percentage));
        const top=applicable.filter(p=>typeof p.score==='number').sort((a,b)=>b.percentage-a.percentage)[0];
        return {name,papers,average:mean(applicable.map(p=>p.percentage)),deviation:deviation(applicable.map(p=>p.percentage)),
            passRate:applicable.length?100*applicable.filter(p=>p.status==='Pass').length/applicable.length:null, top};
    });
    const examRows=ordered.map(exam=>{
        const selected=valid.filter(r=>r.exam===exam), classRows=cohort.filter(r=>r.exam===exam&&complete(r));
        return {exam,rows:selected,average:mean(selected.map(r=>r.percentage)), classAverage:mean(classRows.map(r=>r.percentage)),
            passRate:selected.length?100*selected.filter(r=>r.result==='Pass').length/selected.length:null,
            high:selected.length?Math.max(...selected.map(r=>r.percentage)):null, low:selected.length?Math.min(...selected.map(r=>r.percentage)):null};
    });
    return {rows,valid,students,subjects,exams:examRows,average:mean(valid.map(r=>r.percentage)),
        passRate:valid.length?100*valid.filter(r=>r.result==='Pass').length/valid.length:null,
        highest:valid.length?Math.max(...valid.map(r=>r.percentage)):null,delta:mean(students.map(s=>s.delta)),
        best:[...students].filter(s=>s.average!==null).sort((a,b)=>b.average-a.average)[0],
        improved:[...students].filter(s=>s.delta!==null).sort((a,b)=>b.delta-a.delta)[0],
        strongest:[...subjects].filter(s=>s.average!==null).sort((a,b)=>b.average-a.average)[0],
        weakest:[...subjects].filter(s=>s.average!==null).sort((a,b)=>a.average-b.average)[0]};
}
export function rollingAverage(values, window=3) {
    return values.map((_,i)=>i<window-1 || values.slice(i-window+1,i+1).some(v=>!Number.isFinite(v)) ? null : mean(values.slice(i-window+1,i+1)));
}
export function csvCell(value) {
    let text=String(value??'');
    if (/^[=+@\-\t\r]/.test(text)) text="'"+text;
    return /[",\n\r]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;
}
