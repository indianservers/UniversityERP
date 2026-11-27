export const categories = ['payments', 'edits', 'refunds', 'concessions', 'master', 'other'];
export const labels = { payments: 'Payments processed', edits: 'Edits / modifications', refunds: 'Refunds', concessions: 'Concessions', master: 'Master changes', other: 'Other actions' };
export const colors = { payments: '#168cf5', edits: '#8b4fe9', refunds: '#ff9f25', concessions: '#ee4996', master: '#7046df', other: '#b5bfd3' };
export const ruleLabels = {
    high_edit: 'High-value transaction edits', cancellation: 'Cancellation / deletion events',
    missing: 'Incomplete actor, IP or record reference', repeat_edit: 'Transactions edited more than once',
    outside_hours: 'Activity outside your review hours',
};
export const ruleDescriptions = {
    high_edit: 'The logged updated transaction amount meets your review threshold; this is not the amount of the change.',
    cancellation: 'A deletion, cancellation or reversal action was logged. Current transaction status is not inferred.',
    missing: 'At least one actor username, IP address or entity ID was not logged.',
    repeat_edit: 'Another update exists for this entity, student and academic year anywhere in audit history.',
    outside_hours: 'The stored timestamp falls outside the review hours you entered.',
};
export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
export function payload(value) {
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
}
export function changeRows(value) {
    const data = payload(value);
    if (!data.before || !data.after || typeof data.before !== 'object' || typeof data.after !== 'object') return [];
    // These aliases reflect the transaction SQL column and update model names.
    const aliases = { amount_paid: 'Amount_Paid', on_date: 'On_Date', fee_type: 'Type', details: 'Details', time: 'Time', paid_by: 'PaidBy', academic_year: 'AcademicYear', fee_receipt_no: 'Fee_Reciept_No' };
    return Object.entries(data.after).map(([key, after]) => {
        const original = Object.hasOwn(data.before, key) ? key : aliases[key];
        const available = original !== undefined && Object.hasOwn(data.before, original);
        const before = available ? data.before[original] : undefined;
        return { key, before, after, available, changed: available && String(before) !== String(after) };
    });
}
export function trendDelta(current, previous, available) {
    if (!available) return 'Choose a bounded date range to compare';
    if (!previous) return current ? 'No events in previous period' : 'No change vs previous period';
    const delta = (current - previous) / previous * 100;
    return `${delta > 0 ? '+' : ''}${delta.toFixed(1)}% vs previous period`;
}
export function periodBounds(period, bucket) {
    // Calendar arithmetic without converting stored database dates to browser UTC.
    const start = String(period).slice(0, 10);
    const d = new Date(`${start}T12:00:00Z`);
    if (bucket === 'monthly') { d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); }
    else if (bucket === 'weekly') d.setUTCDate(d.getUTCDate() + 6);
    return [start, d.toISOString().slice(0, 10)];
}
