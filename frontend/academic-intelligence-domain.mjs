import { aggregate, percent, exactSum } from './fee-intelligence-model.mjs';
export const number = value => new Intl.NumberFormat('en-IN').format(value ?? 0);
export const pct = value => value == null || !Number.isFinite(value) ? '—' : `${value.toFixed(1)}%`;
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const scopeKey = (course, section = '') => JSON.stringify([course, section]);
export const matches = (row, filters) => (!filters.course || row.course === filters.course) && (!filters.section || row.section === filters.section);
export function approvedRows(browser) {
    return (browser?.students || []).filter(row => ['approved', 'locked'].includes(row.review_status) && ['Pass', 'Fail'].includes(row.result) && row.total_max > 0 && Number.isFinite(row.percentage));
}
export function mean(rows) {
    return rows.length ? rows.reduce((sum, row) => sum + row.percentage, 0) / rows.length : null;
}
export function buildIntelligence({ roster, attendance, accounts, transactions, results, examOrder, filters }) {
    const students = roster.filter(row => matches(row, filters));
    const ids = new Set(students.map(row => String(row.stud_id)));
    const feeAccounts = accounts?.filter(row => row.active && matches(row, filters)) ?? null;
    const fees = feeAccounts ? aggregate(feeAccounts) : null;
    const accountKeys = new Set((feeAccounts || []).map(row => row.key));
    const periodTransactions = (transactions || []).filter(row => accountKeys.has(row.account) && (!filters.from || row.date >= filters.from) && (!filters.to || row.date <= filters.to));
    const periodPaid = exactSum(periodTransactions.map(row => row.kind === 'Refund' ? -row.amount : row.amount));
    const selected = examOrder.at(-1);
    const marks = (results.get(selected) || []).filter(row => ids.has(String(row.stud_id)) && matches(row, filters));
    const attendanceStudents = attendance?.students || [];
    const risks = new Set([...(attendance?.atRisk || []).filter(row => ids.has(String(row.id))).map(row => String(row.id)), ...marks.filter(row => row.result === 'Fail').map(row => String(row.stud_id))]);
    const groups = new Map();
    for (const student of students) {
        const key = scopeKey(student.course, student.section);
        if (!groups.has(key)) groups.set(key, {course:student.course, section:student.section, students:[]});
        groups.get(key).students.push(student);
    }
    for (const group of groups.values()) {
        const groupIds = new Set(group.students.map(row => String(row.stud_id)));
        const att = attendanceStudents.filter(row => row.Course === group.course && (row.Section || '') === group.section);
        const groupAccounts = feeAccounts?.filter(row => row.course === group.course && (row.section || '') === group.section);
        group.total = group.students.length;
        group.males = group.students.filter(row => String(row.gender).toLowerCase() === 'male').length;
        group.females = group.students.filter(row => String(row.gender).toLowerCase() === 'female').length;
        group.attendance = percent(att.reduce((n,row)=>n+row.present,0), att.reduce((n,row)=>n+row.working,0));
        group.marks = marks.filter(row => groupIds.has(String(row.stud_id)));
        group.performance = mean(group.marks);
        group.fees = groupAccounts?.length ? aggregate(groupAccounts) : null;
        group.risks = group.students.filter(row => risks.has(String(row.stud_id))).length;
    }
    // Compare the same complete, reviewed student cohort across the explicitly ordered exams.
    const examSets = examOrder.map(exam => new Map((results.get(exam) || []).filter(row => ids.has(String(row.stud_id)) && matches(row,filters)).map(row=>[String(row.stud_id),row])));
    const common = examSets.length ? [...examSets[0].keys()].filter(id=>examSets.every(set=>set.has(id))) : [];
    const growth = examOrder.map((exam,index)=>({label:exam,value:mean(common.map(id=>examSets[index].get(id))),count:common.length}));
    return { students, groups:[...groups.values()], males:students.filter(row=>String(row.gender).toLowerCase()==='male').length, females:students.filter(row=>String(row.gender).toLowerCase()==='female').length, fees, periodPaid, marks, average:mean(marks), risks, growth, attendance, selected, feeAccounts };
}
export function severity(value, thresholds = {regular:95,watch:90,critical:75}) {
    return value == null ? 'missing' : value >= thresholds.regular ? 'good' : value >= thresholds.watch ? 'watch' : value >= thresholds.critical ? 'warning' : 'critical';
}
export function dailyAttendance(model) {
    const dates = new Map();
    if (!model?.period) return (model?.months || []).map(row=>({label:row.key,value:row.percent,count:row.working,absent:row.working-row.present}));
    for (const student of model.students) for (const observation of student.observations) {
        if (!dates.has(observation.date)) dates.set(observation.date,{label:observation.date,count:0,absent:0});
        const row=dates.get(observation.date);row.count+=observation.periods.length;row.absent+=observation.absent.length;
    }
    return [...dates.values()].sort((a,b)=>a.label.localeCompare(b.label)).map(row=>({...row,value:percent(row.count-row.absent,row.count)}));
}
