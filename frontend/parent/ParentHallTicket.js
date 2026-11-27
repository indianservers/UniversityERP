import { API_BASE, showToast } from '../common/common.js';
import { parentHallTicketEndpoint } from './hall-ticket-link.mjs';

function node(tag, text) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = String(text);
    return element;
}

function showTicket({ ticket, school_profile: school }) {
    const dialog = node('dialog');
    dialog.id = 'parentHallTicketDialog';
    dialog.setAttribute('aria-labelledby', 'parentHallTicketTitle');
    const title = node('h2', 'Hall Ticket');
    title.id = 'parentHallTicketTitle';
    dialog.append(title, node('p', school?.school_name || 'Institution'));
    const details = node('dl');
    for (const [label, value] of [
        ['Ticket number', ticket.hall_ticket_no], ['Student', ticket.stud_name],
        ['Class / Section', [ticket.course, ticket.section].filter(Boolean).join(' / ')],
        ['Seat number', ticket.seat_no], ['Examination', ticket.exam_name], ['Academic year', ticket.academic_year],
        ['Exam centre', ticket.exam_center],
    ]) details.append(node('dt', label), node('dd', value || '—'));
    dialog.append(details);
    if (Array.isArray(ticket.subjects) && ticket.subjects.length) {
        const table = node('table');
        const head = table.createTHead().insertRow();
        for (const label of ['Subject', 'Date', 'Time']) head.append(node('th', label));
        const body = table.createTBody();
        for (const subject of ticket.subjects) {
            const from = subject.from_time || subject.from || '';
            const to = subject.to_time || subject.to || '';
            const values = [subject.subject, subject.date, subject.timing || subject.time || [from, to].filter(Boolean).join(' – ')];
            const row = body.insertRow();
            for (const value of values) row.append(node('td', value || '—'));
        }
        dialog.append(table);
    } else if (ticket.exam_date || ticket.exam_time) {
        dialog.append(node('p', [ticket.exam_date, ticket.exam_time].filter(Boolean).join(' · ')));
    }
    if (Array.isArray(ticket.instructions) && ticket.instructions.length) {
        const list = node('ul');
        for (const instruction of ticket.instructions) list.append(node('li', instruction));
        dialog.append(node('h3', 'Instructions'), list);
    }
    const actions = node('div');
    actions.className = 'parent-hall-ticket-actions';
    const print = node('button', 'Print');
    const close = node('button', 'Close');
    print.className = 'action-btn';
    close.className = 'action-btn secondary';
    print.onclick = () => {
        document.body.classList.add('printing-parent-hall-ticket');
        window.print();
    };
    const afterPrint = () => document.body.classList.remove('printing-parent-hall-ticket');
    window.addEventListener('afterprint', afterPrint);
    close.onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
        window.removeEventListener('afterprint', afterPrint);
        afterPrint();
        dialog.remove();
    }, { once: true });
    actions.append(print, close);
    dialog.append(actions);
    document.body.append(dialog);
    dialog.showModal();
}

export async function openParentHallTicket(studentId, exam, year, button, stillSelected) {
    const endpoint = parentHallTicketEndpoint(studentId, exam, year);
    if (!endpoint) {
        showToast('Select a linked student, examination and academic year.', 'warning');
        return;
    }
    button.disabled = true;
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
        });
        if (!stillSelected()) return;
        if (response.status === 404) throw new Error('No hall ticket has been issued for this student and exam.');
        if ([401, 403].includes(response.status)) throw new Error('Sign in with the parent account linked to this student.');
        if (!response.ok) throw new Error('Unable to load the hall ticket right now.');
        const payload = await response.json();
        if (stillSelected() && payload.ticket) showTicket(payload);
    } catch (error) {
        if (stillSelected()) showToast(error.message || 'Unable to load the hall ticket.', 'error');
    } finally {
        button.disabled = false;
    }
}
