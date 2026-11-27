export const PERIODS = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
export const percentage = (present, eligible) => eligible > 0 ? present / eligible * 100 : null;
export function studentTotals(row, mode) {
    const cells=Object.values(row.months || {}).filter(cell=>mode!=='month_wise'||cell.recorded!==false);
    const daysWorking=cells.reduce((n,c)=>n+Number(c.working||0),0);
    const daysPresent=cells.reduce((n,c)=>n+Number(c.present||0),0);
    const daysAbsent=cells.reduce((n,c)=>n+Number(c.absent||0),0);
    const working=mode==='period_wise'?cells.reduce((n,c)=>n+Number(c.working_periods||0),0):daysWorking;
    const absent=mode==='period_wise'?cells.reduce((n,c)=>n+Number(c.eligible_absent_period_marks??c.absent_period_marks??0),0):daysAbsent;
    const present=mode==='period_wise'?Math.max(0,working-absent):daysPresent;
    return {working,present,absent,marks:mode==='period_wise'?absent:0,percent:percentage(present,working),daysWorking,daysPresent,daysAbsent};
}
export function periodStatus(row, index) {
    // The period register stores absences only, just like StudentAttendance.
    // is_working_day reports whether a class/date row was saved; it is not
    // an individual student's marking state. Unchecked configured periods are present.
    if (index < 0 || index >= Number(row.hours || 0)) return 'non_working';
    return (row.absent_periods || []).includes(PERIODS[index]) ? 'absent' : 'present';
}
export function sessionTotals(rows, index) {
    const statuses = rows.map(row => periodStatus(row, index));
    const present = statuses.filter(s => s === 'present').length;
    const absent = statuses.filter(s => s === 'absent').length;
    return { present, absent, unmarked: 0, percent: percentage(present, present + absent) };
}
export function matchesTransition(row, from, to, pattern) {
    const states = Array.from({length:row.hours}, (_, i) => periodStatus(row,i));
    if (pattern === 'all') return states.length > 0 && states.every(s => s === 'absent');
    if (pattern === 'consecutive') return states.some((s,i) => i > 0 && s === 'absent' && states[i-1] === 'absent');
    if (pattern === 'pa') return periodStatus(row,from) === 'present' && periodStatus(row,to) === 'absent';
    if (pattern === 'ap') return periodStatus(row,from) === 'absent' && periodStatus(row,to) === 'present';
    if (pattern === 'specific') return periodStatus(row,from) === 'absent' && periodStatus(row,to) === 'absent';
    return true;
}
export function aggregateMonths(students, months, mode) {
    return months.map(month => {
        let present = 0, absent = 0, eligible = 0, working = 0, count = 0;
        for (const student of students) {
            const cell = student.months?.[month.key];
            if (!cell || mode === 'month_wise' && cell.recorded === false) continue;
            const opportunities = Number(mode === 'period_wise' ? cell.working_periods : cell.working) || 0;
            const missed = Number(mode === 'period_wise' ? (cell.eligible_absent_period_marks ?? cell.absent_period_marks) : cell.absent) || 0;
            eligible += opportunities; absent += missed; present += Math.max(0, opportunities - missed);
            working = Math.max(working, Number(cell.working) || 0);
            if (opportunities) count++;
        }
        return {...month, present, absent, eligible, working, students:count, percent:percentage(present,eligible)};
    });
}
