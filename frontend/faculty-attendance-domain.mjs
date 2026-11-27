export function normalizeDay(rows) {
 return rows.map(row => {
  const status=row.attendance_source === 'default' || !row.attendance_status ? 'Unmarked' : row.attendance_status;
  return {...row,attendance_status:status,confirmed_status:status};
 });
}
export const confirmedStatus=row=>row.confirmed_status??row.attendance_status;
export const needsReview=r=>!!(r.leave_conflict || r.needs_schedule_review || Number(r.pending_corrections)>0 || Number(r.duplicate_punches)>0 || Number(r.invalid_punches)>0 || (r.first_punch && (r.checkout_overdue ?? r.missing_checkout)) || (Number(r.face_scan_count)>0 && ['Absent','On Leave'].includes(confirmedStatus(r))));
export function summarize(rows) {
 rows=rows.filter(r=>r.eligible!==false).map(r=>({...r,attendance_status:confirmedStatus(r)}));
 const count = predicate => rows.filter(predicate).length;
 const total = rows.length;
 const present = count(r => ['Present','On Duty','Work From Home'].includes(r.attendance_status));
 const absent = count(r => r.attendance_status === 'Absent');
 const leave = count(r => /leave/i.test(r.attendance_status));
 const half = count(r => r.attendance_status === 'Half Day');
 const holiday = count(r => r.attendance_status === 'Holiday');
 const unmarked = count(r => r.attendance_status === 'Unmarked');
 const face = count(r => Number(r.face_scan_count)>0);
 const late = count(r => Number(r.late_minutes)>0);
 const review = count(needsReview);
 return {total,present,absent,leave,half,holiday,unmarked,face,late,review,coverage:total?Math.round(face/total*100):0,percentage:total?present/total*100:0};
}
export function dailyPayload(rows) {
 return rows.filter(r => r.attendance_status && r.attendance_status !== 'Unmarked').map(r => ({faculty_id:r.Facultyid,status:r.attendance_status}));
}
