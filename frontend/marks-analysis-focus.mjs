// Paper-level focus must not depend on the completeness of unrelated papers.
export function focusedSeries(students,exams,subject,{marks=false}={}) {
 return students.map(student=>{
  const observations=exams.map(exam=>{
   const row=student.history.find(row=>row.exam===exam),paper=row?.papers.find(paper=>paper.name===subject);
   if(!paper)return {value:null,details:[exam,subject+': Not applicable']};
   const unavailable=['Not Entered','Exempt'].includes(paper.status);
   const value=unavailable?null:marks?(typeof paper.score==='number'&&Number.isFinite(paper.score)?paper.score:paper.score==='AB'?0:null):Number.isFinite(paper.percentage)?paper.percentage:null;
   return {value,details:[exam,`${subject}: ${paper.score??'Not entered'}/${paper.max} · Grade ${paper.grade||'—'}`,`Paper: ${paper.status} · Exam: ${row.result}`]};
  });
  return {label:student.name,studentId:student.id,data:observations.map(o=>o.value),details:observations.map(o=>o.details)};
 });
}
