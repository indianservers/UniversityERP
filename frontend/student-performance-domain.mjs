// Assessment percentages are normalized independently; no cross-exam weightage is inferred.
export const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
export const deviation = xs => xs.length ? Math.sqrt(mean(xs.map(x=>(x-mean(xs))**2))) : null;
export function validPaper(p) {
    return p.mark !== null && p.mark !== '' && p.mark !== undefined && Number.isFinite(Number(p.mark)) && Number(p.mark)>=0 && Number(p.max)>0 && !/absent|exempt|missing|unpublished/i.test(p.status || '');
}
export function journey(results, threshold=75) {
    const exams=results.map(r=>{
        const papers=r.detail.papers.filter(validPaper).map(p=>({...p, mark:Number(p.mark),max:Number(p.max), percentage:Number(p.mark)/Number(p.max)*100}));
        const total=papers.reduce((s,p)=>s+p.mark,0), max=papers.reduce((s,p)=>s+p.max,0);
        return {name:r.entry.exam,papers,total,max,score:max?total/max*100:null,grade:r.detail.grade,incomplete:!!r.detail.incomplete};
    });
    const subjects=[...new Set(exams.flatMap(e=>e.papers.map(p=>p.name)))].map(name=>{
        const points=exams.map(e=>e.papers.find(p=>p.name===name)?.percentage ?? null), values=points.filter(x=>x!==null);
        const first=values[0],latest=values.at(-1),delta=values.length>1?latest-first:null,volatility=deviation(values);
        const severity=latest<threshold-20?'Critical':delta!==null&&delta<=-10?'High':mean(values)<threshold?'Medium':'Low';
        return {name,points,latest,average:mean(values),high:Math.max(...values),low:Math.min(...values),delta,volatility,severity};
    });
    const scores=exams.map(e=>e.score).filter(x=>x!==null);
    const structures=exams.map(e=>e.papers.map(p=>`${p.name}:${p.max}`).sort().join('|'));
    return {exams,subjects,scores,latest:scores.at(-1)??null,average:mean(scores),delta:scores.length>1?scores.at(-1)-scores[0]:null,volatility:deviation(scores),compatible:structures.length>0&&structures.every(s=>s===structures[0])};
}
export function forecast(data) {
    if(data.scores.length<3||!data.compatible||data.scores.length!==data.exams.length||data.exams.some(e=>e.incomplete)) return null;
    const ys=data.scores,n=ys.length,xbar=(n-1)/2,ybar=mean(ys);
    const slope=ys.reduce((sum,y,i)=>sum+(i-xbar)*(y-ybar),0)/ys.reduce((sum,_,i)=>sum+(i-xbar)**2,0);
    return {score:Math.max(0,Math.min(100,ybar+slope*(n-xbar))),slope,n};
}
export function scenario(exam, subject, target) {
    const p=exam?.papers.find(p=>p.name===subject);
    if(!p||!exam.max||!Number.isFinite(target)||target<0||target>100) return null;
    return (exam.total-p.mark+p.max*target/100)/exam.max*100;
}

// Competition rank (1, 1, 3); percentile is the midrank empirical distribution.
// Cohorts contain complete, present results with the identical subject/max-mark signature.
export function cohortSummary(rows, studentId, section='') {
    const target=rows.find(r=>String(r.stud_id)===String(studentId));
    const signature=r=>(r.subjects||[]).map(p=>`${p.name}:${Number(p.max)}`).sort().join('|');
    const eligible=r=>['Pass','Fail'].includes(r.result)&&(r.subjects||[]).length>0&&r.subjects.every(p=>validPaper(p)&&['Pass','Fail'].includes(p.status));
    if(!target||!eligible(target))return null;
    const members=rows.filter(r=>(!section||r.section===section)&&eligible(r)&&signature(r)===signature(target));
    const percentage=r=>r.subjects.reduce((s,p)=>s+Number(p.mark),0)/r.subjects.reduce((s,p)=>s+Number(p.max),0)*100;
    const score=percentage(target),scores=members.map(percentage),less=scores.filter(x=>x<score-1e-7).length,equal=scores.filter(x=>Math.abs(x-score)<=1e-7).length;
    return {count:members.length,rank:1+scores.filter(x=>x>score+1e-7).length,percentile:(less+equal/2)/members.length*100,average:mean(scores),score,
        topAverage:mean([...scores].sort((a,b)=>b-a).slice(0,Math.max(1,Math.ceil(scores.length*.1)))),
        subjects:target.subjects.map(p=>{const values=members.map(r=>r.subjects.find(s=>s.name===p.name)).map(s=>Number(s.mark)/Number(s.max)*100),own=Number(p.mark)/Number(p.max)*100;return {name:p.name,average:mean(values),rank:1+values.filter(v=>v>own+1e-7).length,count:values.length,topAverage:mean([...values].sort((a,b)=>b-a).slice(0,Math.max(1,Math.ceil(values.length*.1))))};})};
}

export function goalProgress(plan, exams) {
    const baseline=exams.find(e=>e.name===plan.baseline_exam),target=exams.find(e=>e.name===plan.target_exam);
    const complete=target&&!target.incomplete&&target.score!==null;
    return {baseline:baseline?.score??plan.baseline_score,target:complete?target.score:null,
        delta:complete&&(baseline?.score??plan.baseline_score)!==null?target.score-(baseline?.score??plan.baseline_score):null,
        achieved:complete?target.score>=plan.overall_target:null,
        subjects:Object.entries(plan.subject_targets||{}).map(([name,goal])=>{const p=target?.papers.find(p=>p.name===name),value=p?.percentage??null;return {name,goal,value,achieved:value===null?null:value>=goal};})};
}
