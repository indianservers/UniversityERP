// Availability is separate from a genuine zero balance or zero attendance.
export function profileAvailability(profile = {}, reports = [], allExams = []) {
    const status = profile.data_status || {};
    const loaded = key => status[key] === undefined || status[key] === 'loaded';
    const attendanceKnown = loaded('attendance') && Number(profile.attendance?.total_days || 0) > 0;
    const marksKnown = loaded('marks') && (reports.some(row => Number(row.total_max || row.student_total_max || 0) > 0)
        || allExams.some(row => Number(row.total_max || 0) > 0));
    const feesKnown = loaded('fees') && ((profile.fee_structures || []).length > 0
        || (profile.fee_transactions || []).length > 0 || Number(profile.fees_summary?.total_expected || 0) > 0);
    return {attendanceKnown, marksKnown, feesKnown, feesLoaded: loaded('fees')};
}
