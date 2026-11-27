export function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
export function isOverdue(action, today = new Date().toLocaleDateString('en-CA')) { return Boolean(action.due_date && action.due_date < today && !['completed','cancelled'].includes(action.status)); }

export const agendaTemplates = {
    academic: 'Celebrate recent progress\nReview subject performance\nDiscuss learning difficulties\nAgree home and school support\nSet a review date',
    attendance: 'Review attendance and punctuality\nUnderstand barriers\nAgree attendance support\nAssign actions and a review date',
    wellbeing: 'Discuss student strengths and wellbeing\nListen to parent and student concerns\nAgree support and responsible staff\nSet a confidential review date',
    appreciation: 'Celebrate achievements\nCollect parent and student feedback\nDiscuss next learning goals\nAgree enrichment opportunities',
};

function calendarEscape(value) {
    return String(value ?? '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function foldCalendarLine(line) {
    const encoder = new TextEncoder();
    let result = '', current = '', bytes = 0;
    for (const character of line) {
        const size = encoder.encode(character).length;
        if (bytes + size > 75) { result += current + '\r\n'; current = ' '; bytes = 1; }
        current += character; bytes += size;
    }
    return result + current;
}

export function buildCalendar(record, now = new Date()) {
    if (record.kind !== 'meeting' || !record.start_time) throw new Error('Add a meeting start time before downloading a calendar entry.');
    const date = String(record.meeting_date).slice(0,10).replaceAll('-', '');
    const time = record.start_time.slice(0,5).replace(':', '') + '00';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//School ERP//Parent Teacher Meetings//EN', 'BEGIN:VEVENT',
        `UID:student-support-${record.id}@school.local`, `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
        `DTSTART:${date}T${time}`, `DURATION:PT${record.duration_minutes || 15}M`,
        `SUMMARY:${calendarEscape(record.title)}`, `LOCATION:${calendarEscape(record.location)}`,
        `DESCRIPTION:${calendarEscape(record.parent_summary || record.agenda || '')}`,
        `STATUS:${record.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT', 'END:VCALENDAR'];
    return lines.map(foldCalendarLine).join('\r\n') + '\r\n';
}

export function parentSummaryHtml(record) {
    const esc = escapeHtml;
    const paragraphs = [['Summary', record.parent_summary], ['Strengths', record.strengths], ['Concerns', record.concerns], ['Next review', record.next_review]];
    return `<h2>${esc(record.title)}</h2><p>${esc(record.student_name || record.stud_id)} · ${esc(String(record.meeting_date).slice(0,10))} ${esc(record.start_time?.slice(0,5) || '')}</p><p>Teacher: ${esc(record.teacher)} · Location: ${esc(record.location || record.mode)}</p>` +
        paragraphs.filter(([,value]) => value).map(([label,value]) => `<h3>${label}</h3><p>${esc(value)}</p>`).join('') +
        '<h3>Agreed actions</h3>' + (record.actions || []).map(a => `<p>${esc(a.text)} — ${esc(a.owner)}, due ${esc(a.due_date)} · ${esc(a.status)} ${esc(a.outcome || '')}</p>`).join('') +
        (record.acknowledged_on ? `<p>Parent acknowledgement recorded by staff: ${esc(record.acknowledged_by)} on ${esc(record.acknowledged_on)}</p>` : '');
}
