function summarize(records, dutyCounts) {
    const counts = { held: 0, present: 0, absent: 0, duty_leave: 0, attended: 0 };
    for (const record of records) {
        if (record.status !== 'held' || !record.mark) continue;
        counts.held++;
        counts[record.mark]++;
        if (record.mark === 'present' || (dutyCounts && record.mark === 'duty_leave')) counts.attended++;
    }
    return { ...counts, percent: counts.held ? counts.attended * 100 / counts.held : null };
}

export function attendanceAnalysis(rows, details, { from, to, cutoff, today }) {
    const marks = new Map(details.marks.map(mark => [`${mark.enrolment_id}:${mark.session_id}`, mark.status]));
    const bySubject = new Map();
    for (const session of details.sessions) {
        if (!bySubject.has(session.subject_id)) bySubject.set(session.subject_id, []);
        bySubject.get(session.subject_id).push(session);
    }
    const totals = new Map();
    const analytics = rows.map(row => {
        const records = [];
        for (const session of bySubject.get(row.subject_id) || []) {
            const mark = marks.get(`${row.enrolment_id}:${session.id}`);
            const inGroup = (session.lab_batch_id == null || session.lab_batch_id === row.lab_batch_id)
                && (!session.target_section || session.target_section === row.section);
            if (session.status === 'held' ? mark : inGroup || mark) records.push({ ...session, mark });
        }
        const window = records.filter(item => (!from || item.session_date >= from) && (!to || item.session_date <= to));
        const cutoffTotals = summarize(records.filter(item => !cutoff || item.session_date <= cutoff), row.duty_leave_counts);
        if (row.calculation_scope === 'aggregate') {
            const total = totals.get(row.enrolment_id) || { held: 0, attended: 0 };
            total.held += cutoffTotals.held;
            total.attended += cutoffTotals.attended;
            totals.set(row.enrolment_id, total);
        }
        let missed = 0;
        for (const item of window.slice().reverse()) {
            if (item.status !== 'held') continue;
            if (item.mark !== 'absent') break;
            missed++;
        }
        const remaining = records.filter(item => item.status === 'scheduled' && item.session_date >= today
            && !item.mark && (!cutoff || item.session_date <= cutoff)).length;
        return { ...row, window, cutoffTotals, missed, remaining, ...summarize(window, row.duty_leave_counts) };
    });
    return analytics.map(row => {
        const eligibleCounts = totals.get(row.enrolment_id) || row.cutoffTotals;
        const eligibilityPercent = eligibleCounts.held ? eligibleCounts.attended * 100 / eligibleCounts.held : null;
        const threshold = row.minimum_percent == null ? null : Math.round(Number(row.minimum_percent) * 100);
        const meetsMinimum = eligibilityPercent != null && threshold != null
            && eligibleCounts.attended * 10000 >= threshold * eligibleCounts.held;
        const eligibility = cutoff
            ? row.decision || (eligibilityPercent == null || row.minimum_percent == null ? 'pending' : meetsMinimum ? 'eligible' : 'shortage')
            : row.eligibility;
        let needed = null;
        if (threshold != null && row.cutoffTotals.held) {
            const deficit = threshold * row.cutoffTotals.held - row.cutoffTotals.attended * 10000;
            if (deficit <= 0) needed = 0;
            else needed = threshold === 10000 ? Infinity : Math.ceil(deficit / (10000 - threshold));
        }
        return { ...row, eligibility, eligibilityPercent, needed };
    });
}

export function attendanceTrends(rows, groupBy) {
    const buckets = new Map();
    for (const row of rows) {
        const group = groupBy(row);
        for (const item of row.window) {
            if (item.status !== 'held' || !item.mark) continue;
            const day = new Date(`${item.session_date}T00:00:00Z`);
            day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
            const week = day.toISOString().slice(0, 10);
            const key = JSON.stringify([week, group]);
            if (!buckets.has(key)) buckets.set(key, { week, group, sessions: new Set(), marks: 0, attended: 0 });
            const bucket = buckets.get(key);
            bucket.sessions.add(item.id);
            bucket.marks++;
            if (item.mark === 'present' || (item.mark === 'duty_leave' && row.duty_leave_counts)) bucket.attended++;
        }
    }
    return [...buckets.values()].sort((a, b) => a.week.localeCompare(b.week) || a.group.localeCompare(b.group));
}
