import {complete} from './marks-analysis-domain.mjs';
import {studentTotals} from './attendance-analysis-domain.mjs';

const pct = n => `${n.toFixed(1)}%`;
export function academicWarnings(students) {
    return students.map(s => {
        const history = (s.history || []).filter(r => complete(r) && Number.isFinite(r.percentage) && r.percentage >= 0 && r.percentage <= 100);
        const latest = history.at(-1), reasons = [];
        let level = 'Review';
        if (latest?.result === 'Fail') { reasons.push(`Failed result in ${latest.exam}. Review failed papers with subject teachers.`); level = 'Priority'; }
        if (latest && latest.percentage < 50) reasons.push(`Latest complete score is ${pct(latest.percentage)} (below the 50% support threshold). Arrange targeted practice.`);
        if (history.length >= 2 && history.at(-2).percentage - latest.percentage >= 10) reasons.push(`Score fell ${(history.at(-2).percentage - latest.percentage).toFixed(1)} percentage points between the last two complete selected exams. Discuss recent learning difficulties.`);
        if (history.length >= 3 && history.slice(-3).every((r,i,a) => !i || r.percentage < a[i-1].percentage)) reasons.push('Scores declined across three complete selected exams. Agree a teacher-led revision plan.');
        const missing = (s.history || []).length - history.length;
        if (missing) reasons.push(`${missing} incomplete or unavailable result(s) excluded. Verify marks before drawing conclusions.`);
        if (!latest) reasons.push('Insufficient complete results for an academic warning.');
        return {id:s.id, name:s.name, level, reasons};
    }).filter(s => s.reasons.length).sort((a,b) => (b.level === 'Priority') - (a.level === 'Priority'));
}

export function attendanceWarnings(students, mode) {
    return students.map(s => {
        const reasons = [], totals = studentTotals(s, mode);
        const months = Object.entries(s.months || {}).sort(([a],[b]) => a.localeCompare(b)).flatMap(([key, cell]) => {
            const t = studentTotals({months:{[key]:cell}}, mode);
            return t.working > 0 && Number.isFinite(t.percent) && t.percent >= 0 && t.percent <= 100 ? [{key, ...t}] : [];
        });
        let level = 'Review';
        if (totals.working > 0 && Number.isFinite(totals.percent) && totals.percent >= 0 && totals.percent < 75) {
            reasons.push(`Attendance is ${pct(totals.percent)} across ${totals.working} eligible ${mode === 'period_wise' ? 'periods' : 'days'} (below 75%). Contact the class teacher to understand barriers.`);
            level = 'Priority';
        }
        if (months.length >= 2) {
            const previous = months.at(-2), latest = months.at(-1), drop = previous.percent - latest.percent;
            if (drop >= 10) reasons.push(`Attendance fell ${drop.toFixed(1)} percentage points from ${previous.key} to ${latest.key}. Compare coverage before following up; the latest month may be partial.`);
        }
        const low = months.filter(m => m.percent < 75);
        if (low.length >= 2) reasons.push(`Attendance below 75% in ${low.length} recorded months. Plan a supportive attendance review.`);
        return {id:s.Stud_Id, name:s.Stud_Name, level, reasons};
    }).filter(s => s.reasons.length).sort((a,b) => (b.level === 'Priority') - (a.level === 'Priority'));
}
