// Keep official marks, grades, class averages and rank from /progress-report/generate.
export function reportMetrics(report, selectedSubjects = []) {
 const exams = report.exam_reports || [];
 const subjects = exams.flatMap(exam => exam.subjects || []).filter(row => !selectedSubjects.length || selectedSubjects.includes(row.name));
 const scope = selectedSubjects.length ? subjects : exams;
 const percentages = scope.map(row => Number(row.student_percentage)).filter(Number.isFinite);
 const missing = !scope.length || (selectedSubjects.length ? subjects.some(row => ['Incomplete','Absent','Exempt'].includes(row.status)) : exams.some(row => ['Incomplete','N/A','Absent','Exempt'].includes(row.result)));
 return {percentage: percentages.length ? percentages.reduce((a,b)=>a+b,0)/percentages.length : null, marks: selectedSubjects.length ? subjects.reduce((sum,row)=>sum+(Number(row.student_mark)||0),0) : exams.reduce((sum,row)=>sum+(Number(row.student_total)||0),0), missing, subjects, exams};
}
export function reportMatches(report, filters = {}) {
 const metric = reportMetrics(report, filters.subjects || []);
 if (!metric.exams.length || (filters.subjects?.length && filters.subjects.some(name => !metric.subjects.some(row => row.name === name)))) return false;
 const numeric = ['minPercent','maxPercent','minMarks','maxMarks'].some(key=>filters[key] !== '' && filters[key] != null);
 if (numeric && metric.missing) return false;
 if (filters.result && !(filters.subjects?.length ? metric.subjects.some(row=>row.status === filters.result) : metric.exams.some(row=>row.result === filters.result || (row.subjects || []).some(subject=>subject.status === filters.result)))) return false;
 for (const [key,value,lower] of [['minPercent',metric.percentage,true],['maxPercent',metric.percentage,false],['minMarks',metric.marks,true],['maxMarks',metric.marks,false]]) {
  if (filters[key] !== '' && filters[key] != null && (value == null || (lower ? value < Number(filters[key]) : value > Number(filters[key])))) return false;
 }
 return true;
}
export function validateMarkFilters(filters) {
 for (const [minimum,maximum,limit] of [['minPercent','maxPercent',100],['minMarks','maxMarks',Infinity]]) {
  for(const key of [minimum,maximum]) if(filters[key] !== '' && filters[key] != null && (!Number.isFinite(Number(filters[key])) || Number(filters[key]) < 0 || Number(filters[key]) > limit)) throw new Error('Enter valid nonnegative marks and percentages between 0 and 100.');
  if(filters[minimum] !== '' && filters[maximum] !== '' && Number(filters[minimum]) > Number(filters[maximum])) throw new Error('The minimum must not exceed the maximum.');
 }
}
export function progressReportText(report, {schoolName = '', includeAttendance = true} = {}) {
 const student=report.student || {};
 const lines=[schoolName,'PROGRESS REPORT',`${student.name || student.stud_id} (${student.stud_id || ''})`,[student.course,student.section,student.academic_year || report.academic_year].filter(Boolean).join(' / ')];
 for(const exam of report.exam_reports || []) {
  lines.push('',`${exam.exam}: ${exam.student_total}/${exam.total_max} (${exam.student_percentage}%)`,`Grade: ${exam.student_grade || '-'} | Result: ${exam.result || '-'}`);
  if(exam.student_rank && exam.class_strength) lines.push(`Rank: ${exam.student_rank}/${exam.class_strength}`);
  if(exam.class_average_percentage != null) lines.push(`Class average: ${exam.class_average_percentage}%`);
  for(const row of exam.subjects || []) lines.push(`${row.name}: ${row.student_mark ?? '-'}/${row.max_mark ?? '-'} | ${row.student_grade || row.status || '-'}`);
 }
 if(includeAttendance && report.attendance?.percentage != null) lines.push('',`Attendance (academic year): ${report.attendance.percentage}%`);
 return lines.filter(line=>line !== undefined && line !== null).join('\n');
}
