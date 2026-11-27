export function readHallTicketLink(search) {
    const params = new URLSearchParams(search);
    const exam = params.get('hall_ticket_exam') || '';
    const year = params.get('hall_ticket_year') || '';
    return exam.trim() && year.trim() && exam.length <= 160 && year.length <= 45 ? { exam, year } : null;
}

export function hallTicketPage(page, search) {
    const ticket = readHallTicketLink(search);
    if (!ticket) return page;
    const params = new URLSearchParams({ hall_ticket_exam: ticket.exam, hall_ticket_year: ticket.year });
    return `${page}?${params}`;
}

export function parentHallTicketEndpoint(studentId, exam, year) {
    if (!studentId || !String(exam || '').trim() || !String(year || '').trim()) return null;
    return `/halltickets/parent/students/${encodeURIComponent(studentId)}/ticket?${new URLSearchParams({
        exam_name: exam, academic_year: year,
    })}`;
}
