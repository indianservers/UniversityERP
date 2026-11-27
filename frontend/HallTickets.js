import { decodeDocument } from "./certificate-domain.js";

import qrcode from 'qrcode-generator';

import { setCurrentAcademicYearField, apiClient, getSchoolProfileCached, getCurrentAcademicYearCached, showToast } from './common/common.js';



const state = {

    courses: [],

    sections: [],

    academicYears: [],

    exams: [],

    examPapers: [],

    subjects: [],

    students: [],

    batches: [],

    selectedBatch: null,

    tickets: [],

    schoolProfile: {},

};



let studioTemplate = null;

let templateChosenThisSession = false;

let studioTemplates = [];

let studioExportPromise = Promise.resolve();

let studioExportVersion = 0;

let studioPreviewVersion = 0;

const studioImageCache = new Map();

let linkedLoadVersion = 0;

let studentLoadVersion = 0;

let batchLoadVersion = 0;

const el = (id) => document.getElementById(id);

const STORAGE_KEYS = {

    ticketsPerPage: 'halltickets:ticketsPerPage',

};



function toList(value) {

    return (value || '')

        .split(/[,\n\r]+/)

        .map((item) => item.trim())

        .filter(Boolean);

}



function escapeHtml(value) {

    return String(value ?? '')

        .replace(/&/g, '&amp;')

        .replace(/</g, '&lt;')

        .replace(/>/g, '&gt;')

        .replace(/"/g, '&quot;')

        .replace(/'/g, '&#039;');

}



function initials(value = 'ST') {

    const parts = String(value || '').trim().split(/\s+/).filter(Boolean);

    if (!parts.length) return 'ST';

    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();

}



function imageSource(value) {

    const text = String(value || '').trim();

    if (!text) return '';

    if (/^(data:|https?:|blob:)/i.test(text)) return text;

    return `data:image/jpeg;base64,${text}`;

}



function downloadBlob(blob, filename) {

    const link = document.createElement('a');

    link.href = URL.createObjectURL(blob);

    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => URL.revokeObjectURL(link.href), 1000);

}



function toInputDate(value) {

    const text = String(value || '').trim();

    if (!text) return '';

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

    const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

    if (!match) return '';

    const [, day, month, year] = match;

    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

}



function formatDate(value) {

    const text = String(value || '').trim();

    if (!text) return '';

    const normalized = toInputDate(text);

    if (!normalized) return text;

    const [year, month, day] = normalized.split('-');

    return `${day}/${month}/${year}`;

}



function formatTime(value) {

    const text = String(value || '').trim();

    if (!text) return '';

    const match = text.match(/^(\d{1,2}):(\d{2})$/);

    if (!match) return text.toUpperCase();

    let hour = Number(match[1]);

    const minute = match[2];

    const suffix = hour >= 12 ? 'PM' : 'AM';

    hour = hour % 12 || 12;

    return `${hour}${minute === '00' ? '' : `:${minute}`}${suffix}`;

}



function formatTiming(row = {}) {

    if (row.time_from || row.time_to) {

        return [formatTime(row.time_from), formatTime(row.time_to)].filter(Boolean).join(' TO ');

    }

    return String(row.timing || '').trim().toUpperCase();

}



function buildPdfFilename() {

    const batch = state.selectedBatch || {};

    const pieces = ['HallTickets', batch.course, batch.section, batch.exam_name, batch.academic_year]

        .filter(Boolean)

        .map((part) => String(part).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, ''));

    return `${pieces.join('_') || 'HallTickets'}.pdf`;

}



function csvCell(value) {

    return `"${String(value ?? '').replace(/"/g, '""')}"`;

}



function setSelectOptions(select, items, placeholder = 'Select...') {

    if (!select) return;

    select.innerHTML = '';

    const first = document.createElement('option');

    first.value = '';

    first.textContent = placeholder;

    select.appendChild(first);

    for (const item of items) {

        const option = document.createElement('option');

        option.value = typeof item === 'string' ? item : (item.value ?? item.label ?? '');

        option.textContent = typeof item === 'string' ? item : (item.label ?? item.value ?? '');

        select.appendChild(option);

    }

}



function normalizeSubjectRows(rows = []) {

    return rows

        .map((row, index) => ({

            index: Number(row.index || index + 1),

            subject: String(row.subject || row.paper || row.Paper || '').trim(),

            date: toInputDate(row.date || ''),

            timing: String(row.timing || row.time || '').trim(),

            time_from: String(row.time_from || row.timeFrom || '').trim(),

            time_to: String(row.time_to || row.timeTo || '').trim(),

        }))

        .filter((row) => row.subject);

}



function getPapersForSelectedExam() {

    const exam = getSelectedExam();

    const match = state.examPapers.find((item) => String(item.exam || '').trim() === exam);

    return normalizeSubjectRows(match?.papers || []);

}



function renderSubjectGrid(subjects = []) {

    const tbody = el('ht-subjects-body');

    if (!tbody) return;

    state.subjects = normalizeSubjectRows(subjects);

    if (!state.subjects.length) {

        tbody.innerHTML = '<tr><td colspan="4" class="muted">Choose an exam to load subjects from database.</td></tr>';

        el('ht-subject-count').textContent = '0';

        return;

    }

    tbody.innerHTML = state.subjects.map((subject, index) => `

        <tr>

            <td>${index + 1}</td>

            <td>

                <input class="ht-subject-name" data-index="${index}" type="text" value="${escapeHtml(subject.subject)}" />

            </td>

            <td>

                <input class="ht-subject-date" data-index="${index}" type="date" value="${escapeHtml(subject.date)}" />

            </td>

            <td>

                <div class="schedule-time-pair">

                    <input class="ht-subject-time-from" data-index="${index}" type="time" value="${escapeHtml(subject.time_from)}" />

                    <input class="ht-subject-time-to" data-index="${index}" type="time" value="${escapeHtml(subject.time_to)}" />

                </div>

            </td>

        </tr>

    `).join('');

    el('ht-subject-count').textContent = String(state.subjects.length);

}



function getSubjectSchedule() {

    return Array.from(document.querySelectorAll('#ht-subjects-body tr')).map((row, index) => ({

        index: index + 1,

        subject: row.querySelector('.ht-subject-name')?.value.trim() || '',

        date: row.querySelector('.ht-subject-date')?.value.trim() || '',

        time_from: row.querySelector('.ht-subject-time-from')?.value.trim() || '',

        time_to: row.querySelector('.ht-subject-time-to')?.value.trim() || '',

    })).filter((row) => row.subject);

}



function applyCommonSchedule() {

    if (getSubjectSchedule().some(row => row.date || row.time_from) && !confirm('Replace existing schedule values with the common values?')) return;

    const date = el('ht-common-date')?.value.trim() || '';

    const timeFrom = el('ht-common-time-from')?.value.trim() || '';

    const timeTo = el('ht-common-time-to')?.value.trim() || '';

    document.querySelectorAll('.ht-subject-date').forEach((input) => {

        if (date) input.value = date;

    });

    document.querySelectorAll('.ht-subject-time-from').forEach((input) => {

        if (timeFrom) input.value = timeFrom;

    });

    document.querySelectorAll('.ht-subject-time-to').forEach((input) => {

        if (timeTo) input.value = timeTo;

    });

    showToast('Schedule applied to all subjects', 'success');

    updateScheduleHealth();

}



function clearSchedule() {

    document.querySelectorAll('.ht-subject-date, .ht-subject-time-from, .ht-subject-time-to').forEach((input) => {

        input.value = '';

        input.classList.remove('input-warning');

    });

    updateScheduleHealth();

}



function resetSubjectsFromDb() {

    renderSubjectGrid(getPapersForSelectedExam());

    updateScheduleHealth();

}



function fillSequentialDates() {

    const firstDate = el('ht-common-date')?.value || document.querySelector('.ht-subject-date')?.value || '';

    if (!firstDate) {

        showToast('Choose a start date first', 'warning');

        return;

    }

    if (getSubjectSchedule().some(row => row.date) && !confirm('Replace manually entered subject dates?')) return;

    const next = new Date(`${firstDate}T00:00:00`);

    const gap = Math.max(1, Math.min(30, Number(el('ht-date-gap').value) || 1));

    document.querySelectorAll('.ht-subject-date').forEach((input, index) => {

        if (index) next.setDate(next.getDate() + gap);

        while ((el('ht-skip-sunday').checked && next.getDay() === 0) || (el('ht-skip-saturday').checked && next.getDay() === 6)) next.setDate(next.getDate() + 1);

        input.value = `${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,'0')}-${String(next.getDate()).padStart(2,'0')}`;

    });

    updateScheduleHealth();

}



function updateScheduleHealth() {

    const rows = getSubjectSchedule();

    let missing = 0;

    document.querySelectorAll('#ht-subjects-body tr').forEach((row) => {

        const inputs = [

            row.querySelector('.ht-subject-name'),

            row.querySelector('.ht-subject-date'),

            row.querySelector('.ht-subject-time-from'),

            row.querySelector('.ht-subject-time-to'),

        ].filter(Boolean);

        const incomplete = inputs.some((input) => !input.value.trim()) || (row.querySelector('.ht-subject-time-from')?.value >= row.querySelector('.ht-subject-time-to')?.value);

        inputs.forEach((input) => input.classList.toggle('input-warning', incomplete));

        if (incomplete && row.querySelector('.ht-subject-name')) missing += 1;

    });

    const health = el('ht-schedule-health');

    if (health) {

        health.textContent = rows.length

            ? `${rows.length} subjects, ${missing} incomplete schedule rows`

            : 'No subjects loaded';

    }

    const names = rows.map(row => row.subject.toLowerCase());

    if (new Set(names).size !== names.length) { missing++; if (health) health.textContent += ' · Duplicate subjects'; }

    refreshLivePreview();

    return { rows, missing };

}



function applyTicketsPerPage(value) {

    const count = ['1','2','3'].includes(String(value)) ? String(value) : '3';

    document.body.classList.toggle('ht-tickets-per-page-1',count === '1');

    document.body.classList.toggle('ht-tickets-per-page-2', count === '2');

    document.body.classList.toggle('ht-tickets-per-page-3', count === '3');

    localStorage.setItem(STORAGE_KEYS.ticketsPerPage, count);

    if (el('ht-tickets-per-page')) el('ht-tickets-per-page').value = count;

}



function setExportButtonsState() {

    const disabled = !state.tickets.length;

    ['btnPrintPreview', 'btnSavePdf', 'btnShareWhatsApp', 'btnExportCsv'].forEach((id) => {

        if (el(id)) el(id).disabled = disabled;

    });

    if (el('btnLoadSelectedBatch')) el('btnLoadSelectedBatch').disabled = !el('ht-saved-batch-select')?.value;

    if (el('btnLoadLatestBatch')) el('btnLoadLatestBatch').disabled = !state.batches.length;

}



function getSelectedCourse() {

    return el('ht-course')?.value || '';

}



function getSelectedSection() {

    return el('ht-section')?.value || '';

}



function getSelectedYear() {

    return el('ht-academic-year')?.value || '';

}



function getSelectedExam() {

    return el('ht-exam')?.value || '';

}



function renderHeroLabels(profile = {}) {

    if (profile.school_name) el('ht-school-name').textContent = `Institute: ${profile.school_name}`;

    if (getSelectedYear()) el('ht-current-year').textContent = `Academic Year: ${getSelectedYear()}`;

    if (getSelectedCourse()) el('ht-active-course').textContent = `Course: ${getSelectedCourse()}`;

}



function renderStudents() {

    const tbody = el('ht-students-body');

    if (!tbody) return;

    if (!state.students.length) {

        tbody.innerHTML = '<tr><td colspan="7" class="muted">No students loaded.</td></tr>';

        el('ht-student-count').textContent = '0';

        return;

    }



    tbody.innerHTML = state.students.map((student, index) => `

        <tr>

            <td><input type="checkbox" class="ht-student-check" data-student-id="${String(student.Stud_ID || '').replace(/"/g, '&quot;')}" checked></td>

            <td>${escapeHtml(student.Stud_ID || '')}</td>

            <td>${escapeHtml(student.Stud_Name || '')}</td>

            <td>${escapeHtml(student.Course || '')}</td>

            <td>${escapeHtml(student.Section || '')}</td>

            <td>${escapeHtml(student.Father_Name || '')}</td>

            <td>${student.existing_ticket_no ? '<span class="ht-status-issued">Issued</span>' : 'Pending'}</td>

        </tr>

    `).join('');

    el('ht-student-count').textContent = String(state.students.length);

    el('ht-selected-count').textContent = String(state.students.length);

}



function renderBatchSummary(batch = null) {

    if (!batch) {

        el('ht-summary-batch').textContent = '--';

        el('ht-summary-exam').textContent = '--';

        el('ht-summary-course').textContent = '--';

        el('ht-batch-card').innerHTML = `

            <div class="ticket-head">

                <div>

                    <div class="ticket-title">No batch selected</div>

                    <div class="ticket-meta">Generate tickets or choose a batch from the list.</div>

                </div>

            </div>

            <div class="muted">Ticket preview will appear here.</div>

        `;

        renderPrintableTickets([]);

        setExportButtonsState();

        return;

    }

    el('ht-summary-batch').textContent = batch.batch_code || `#${batch.id}`;

    el('ht-summary-exam').textContent = batch.exam_name || '--';

    el('ht-summary-course').textContent = `${batch.course || '--'} ${batch.section ? `(${batch.section})` : ''}`.trim();

    const instructions = Array.isArray(batch.instructions) ? batch.instructions : [];

    const subjects = normalizeSubjectRows(batch.subjects || []);

    el('ht-batch-card').innerHTML = `

        <div class="ticket-head">

            <div>

                <div class="ticket-title">${batch.exam_name || 'Hall Ticket Batch'}</div>

                <div class="ticket-meta">${batch.batch_code || ''}</div>

            </div>

            <div class="ticket-meta">Generated: ${batch.generated_at || ''}</div>

        </div>

        <div class="ticket-grid">

            <div class="ticket-item"><strong>Course</strong>${batch.course || ''}</div>

            <div class="ticket-item"><strong>Section</strong>${batch.section || 'All'}</div>

            <div class="ticket-item"><strong>Academic Year</strong>${batch.academic_year || ''}</div>

            <div class="ticket-item"><strong>Exam Date</strong>${batch.exam_date || '-'}</div>

            <div class="ticket-item"><strong>Exam Time</strong>${batch.exam_time || '-'}</div>

            <div class="ticket-item"><strong>Center</strong>${batch.exam_center || '-'}</div>

        </div>

        ${subjects.length ? `

            <div class="batch-subjects">

                <strong>Subject Schedule</strong>

                <div>${subjects.map((item) => `${escapeHtml(item.subject)}: ${escapeHtml([formatDate(item.date), formatTiming(item)].filter(Boolean).join(' | ') || '-')}`).join('<br>')}</div>

            </div>

        ` : ''}

        ${instructions.length ? `

            <div style="margin-top:14px;">

                <strong>Instructions</strong>

                <ul style="margin-top:8px;padding-left:18px;">

                    ${instructions.map((item) => `<li>${item}</li>`).join('')}

                </ul>

            </div>

        ` : ''}

    `;

}



function renderPrintableTickets(tickets = []) {

    ++studioExportVersion;

    if (studioTemplate) { studioExportPromise = renderStudioExports(tickets, studioExportVersion); studioExportPromise.catch(()=>{}); return; }

    const host = el('ht-print-tickets');

    if (!host) return;

    if (!tickets.length) {

        host.innerHTML = '';

        setExportButtonsState();

        return;

    }



    const profile = state.schoolProfile || {};

    const schoolName = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';

    const logo = imageSource(

        profile.logo_base64

        || profile.LogoBase64

        || profile.logoBase64

        || profile.logo_url

        || profile.logoUrl

        || '',

    );

    const address = [

        profile.sub_line || profile.SubLine,

        profile.address_line1 || profile.AddressLine1,

        profile.address_line2 || profile.AddressLine2,

        profile.address_line3 || profile.AddressLine3,

        profile.contact_info || profile.ContactInfo,

    ].filter(Boolean);

    const batch = state.selectedBatch || {};

    const batchInstructions = Array.isArray(batch.instructions) ? batch.instructions : [];

    const batchSubjects = normalizeSubjectRows(batch.subjects || state.subjects || []);



    host.innerHTML = tickets.map((ticket) => {

        const instructions = Array.isArray(ticket.instructions) && ticket.instructions.length ? ticket.instructions : batchInstructions;

        const printInstructions = instructions.length ? instructions : ['Hall Ticket is must to attend Exam.'];

        const subjects = normalizeSubjectRows(ticket.subjects && ticket.subjects.length ? ticket.subjects : batchSubjects);

        const photo = imageSource(ticket.photo_base64 || '');

        return `

            <article class="hall-ticket-print">

                <div class="ht-print-head">

                    <div class="ht-school-logo${logo ? ' has-image' : ''}">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(schoolName)} logo">` : escapeHtml(initials(schoolName))}</div>

                    <div class="ht-school-copy">

                        <h3>${escapeHtml(schoolName)}</h3>

                        ${address.slice(0, 3).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}

                        <h4>${escapeHtml(ticket.exam_name || batch.exam_name || '')}</h4>

                    </div>

                    <div class="ht-student-photo">${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(ticket.stud_name || 'Student')}">` : escapeHtml(initials(ticket.stud_name || ticket.stud_id))}</div>

                </div>

                <div class="ht-student-strip">

                    <div><span>Ticket No.</span><b>${escapeHtml(ticket.hall_ticket_no || "")}</b></div>

                    <div><span>Seat</span><b>${escapeHtml(ticket.seat_no || "")}</b></div>

                    <div><span>Centre</span><b>${escapeHtml(ticket.exam_center || batch.exam_center || "")}</b></div>

                    <div><span>STID</span><b>${escapeHtml(ticket.stud_id || '')}</b></div>

                    <div><span>Class</span><b>${escapeHtml(ticket.course || '')}</b></div>

                    <div><span>St Name:</span><b>${escapeHtml(ticket.stud_name || '')}</b></div>

                    <div><span>Sec</span><b>${escapeHtml(ticket.section || '')}</b></div>

                    <div><span>Father Name:</span><b>${escapeHtml(ticket.father_name || '')}</b></div>

                </div>

                <table class="ht-subject-print">

                    <tbody>

                        <tr>

                            <th>Subject</th>

                            ${subjects.map((item) => `<td>${escapeHtml(item.subject)}</td>`).join('')}

                        </tr>

                        <tr>

                            <th>Date & Timings</th>

                            ${subjects.map((item) => `<td>${escapeHtml([formatDate(item.date), formatTiming(item)].filter(Boolean).join('  ') || '-')}</td>`).join('')}

                        </tr>

                        <tr>

                            <th>Sign</th>

                            ${subjects.map(() => '<td></td>').join('')}

                        </tr>

                    </tbody>

                </table>

                <div class="ht-instructions">

                    ${printInstructions.map((item) => `<span>${escapeHtml(item)}</span>`).join(' ')}

                </div>

                <div class="ht-signatures">

                    <span>${escapeHtml(profile.signature_left || 'Class Teacher Signature')}</span>

                    <span>${escapeHtml(profile.signature_center || 'Principal Signature')}</span>

                </div>

            </article>

        `;

    }).join('');

    decoratePrintTickets(tickets);

    setExportButtonsState();

}



function renderTickets(tickets = []) {

    const tbody = el('ht-tickets-body');

    if (!tbody) return;

    if (!tickets.length) {

        tbody.innerHTML = '<tr><td colspan="6" class="muted">No tickets in this batch.</td></tr>';

        el('ht-ticket-count').textContent = '0';

        renderPrintableTickets([]);

        return;

    }



    tbody.innerHTML = tickets.map((ticket) => `

        <tr>

            <td>${ticket.seat_no || ''}</td>

            <td>${ticket.hall_ticket_no || ''}</td>

            <td>${ticket.stud_name || ''} <div class="muted">${ticket.stud_id || ''}</div></td>

            <td>${ticket.course || ''}</td>

            <td>${ticket.section || ''}</td>

            <td>${ticket.father_name || ''}</td>

        </tr>

    `).join('');

    el('ht-ticket-count').textContent = String(tickets.length);

    renderPrintableTickets(getExportTickets(tickets));

}



function filterTicketsForPreview(tickets = state.tickets) {

    const query = (el('ht-ticket-search')?.value || '').trim().toLowerCase();

    if (!query) return tickets;

    return tickets.filter((ticket) => [

        ticket.stud_id,

        ticket.stud_name,

        ticket.hall_ticket_no,

        ticket.father_name,

        ticket.seat_no,

    ].some((value) => String(value || '').toLowerCase().includes(query)));

}



async function buildHallTicketPdfBlob() {

    if (studioTemplate) await studioExportPromise;

    const host = el('ht-print-tickets');

    if (!host || !getExportTickets().length) {

        showToast('Generate or load hall tickets first', 'warning');

        return null;

    }

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    const perPage = Number(el('ht-tickets-per-page')?.value || 3);

    const slots = [1,2,3].includes(perPage) ? perPage : 3;

    const slotHeight = 283 / slots;

    const renderRoot = document.createElement('div');

    renderRoot.dataset.tableTools = 'off';

    renderRoot.dataset.skipEmptyState = 'true';

    Object.assign(renderRoot.style, { position: 'absolute', top: '0', left: '0', width: '196mm', background: '#fff', zIndex: '2147483647' });

    document.body.appendChild(renderRoot);

    try {

        if (document.fonts?.ready) await document.fonts.ready;

        const tickets = [...host.querySelectorAll('.hall-ticket-print')];

        for (let index = 0; index < tickets.length; index += 1) {

            const clone = tickets[index].cloneNode(true);

            clone.querySelectorAll('.erp-table-tools, .erp-column-resizer, .erp-table-empty-state').forEach(node => node.remove());

            clone.style.boxShadow = 'none';

            renderRoot.replaceChildren(clone);

            const canvas = await html2canvas(clone, { scale: 2, useCORS: true, backgroundColor: '#fff', scrollX: 0, scrollY: 0, logging: false });

            if (index > 0 && index % slots === 0) pdf.addPage();

            const height = Math.min(slotHeight - 2, canvas.height * 196 / canvas.width);

            const width = height * canvas.width / canvas.height;

            pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 7 + (196 - width) / 2, 7 + (index % slots) * slotHeight, width, height);

        }

        return { blob: pdf.output('blob'), filename: buildPdfFilename() };

    } finally {

        renderRoot.remove();

    }

}



async function savePdf() {

    el('btnSavePdf').disabled = true;

    try {

        const bundle = await buildHallTicketPdfBlob();

        if (!bundle) return;

        downloadBlob(bundle.blob, bundle.filename);

        showToast('Hall tickets PDF saved', 'success');

    } catch (error) {

        console.error(error);

        showToast(`PDF save failed: ${error.message}`, 'error');

    } finally {

        setExportButtonsState();

    }

}



async function shareWhatsApp() {

    el('btnShareWhatsApp').disabled = true;

    try {

        const bundle = await buildHallTicketPdfBlob();

        const batch = state.selectedBatch || {};

        const text = `Hall tickets ready for ${batch.exam_name || 'exam'} ${batch.course || ''}${batch.section ? `-${batch.section}` : ''}.`;

        if (bundle) {

            const file = new File([bundle.blob], bundle.filename, { type: 'application/pdf' });

            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {

                await navigator.share({ title: bundle.filename, text, files: [file] });

                showToast('PDF shared. Choose WhatsApp in the share sheet.', 'success');

                return;

            }

            downloadBlob(bundle.blob, bundle.filename);

        }

        window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n\nPDF downloaded. Please attach it in WhatsApp.`)}`, '_blank', 'noopener');

        showToast('WhatsApp draft opened. Attach the downloaded PDF.', 'warning', 6000);

    } catch (error) {

        if (error?.name === 'AbortError') {

            showToast('Sharing cancelled', 'warning');

            return;

        }

        console.error(error);

        showToast(`WhatsApp share failed: ${error.message}`, 'error');

    } finally {

        setExportButtonsState();

    }

}



function exportTicketCsv() {

    if (!state.tickets.length) {

        showToast('Generate or load hall tickets first', 'warning');

        return;

    }

    const rows = [

        ['Seat No', 'Hall Ticket No', 'Student ID', 'Student Name', 'Class', 'Section', 'Father Name', 'Exam', 'Academic Year'],

        ...getExportTickets().map((ticket) => [

            ticket.seat_no,

            ticket.hall_ticket_no,

            ticket.stud_id,

            ticket.stud_name,

            ticket.course,

            ticket.section,

            ticket.father_name,

            ticket.exam_name,

            ticket.academic_year,

        ]),

    ];

    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), buildPdfFilename().replace(/\.pdf$/i, '.csv'));

    showToast('Ticket list exported', 'success');

}



function renderBatches(batches = []) {

    const box = el('ht-batches');

    if (!box) return;

    const query = (el('ht-batch-search')?.value || '').trim().toLowerCase();

    const visibleBatches = query

        ? batches.filter((batch) => [

            batch.batch_code,

            batch.exam_name,

            batch.academic_year,

            batch.course,

            batch.section,

            batch.generated_at,

        ].some((value) => String(value || '').toLowerCase().includes(query)))

        : batches;

    el('ht-batch-count').textContent = String(batches.length);

    renderSavedBatchSelect(batches);

    if (!visibleBatches.length) {

        box.innerHTML = '<div class="muted">No batches found yet.</div>';

        setExportButtonsState();

        return;

    }

    box.innerHTML = visibleBatches.map((batch) => `

        <div class="batch-item ${state.selectedBatch?.id === batch.id ? 'active' : ''}" data-batch-id="${batch.id}">

            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">

                <div>

                    <strong>${batch.batch_code || `#${batch.id}`}</strong>

                    <div class="muted">${batch.exam_name || ''} ${batch.academic_year ? `| ${batch.academic_year}` : ''}</div>

                    <div class="muted">${batch.course || ''}${batch.section ? ` / ${batch.section}` : ''}</div>

                </div>

                <div class="muted" style="text-align:right;">

                    <div>${batch.ticket_count || 0} tickets</div>

                    <div>${batch.status || ''}</div>

                    <button class="btn-outline ht-load-batch-btn" data-batch-id="${batch.id}" type="button" style="margin-top:8px;">Load</button>

                </div>

            </div>

        </div>

    `).join('');



    box.querySelectorAll('.batch-item').forEach((item) => {

        item.addEventListener('click', async () => {

            const batchId = item.getAttribute('data-batch-id');

            if (batchId) {

                await loadBatch(batchId);

            }

        });

    });

    box.querySelectorAll('.ht-load-batch-btn').forEach((button) => {

        button.addEventListener('click', async (event) => {

            event.stopPropagation();

            const batchId = button.getAttribute('data-batch-id');

            if (batchId) await loadBatch(batchId);

        });

    });

    setExportButtonsState();

}



function renderSavedBatchSelect(batches = state.batches) {

    const select = el('ht-saved-batch-select');

    if (!select) return;

    const selected = state.selectedBatch?.id ? String(state.selectedBatch.id) : select.value;

    select.innerHTML = '<option value="">Choose previously generated batch</option>';

    batches.forEach((batch) => {

        const option = document.createElement('option');

        option.value = batch.id;

        option.textContent = [

            batch.batch_code || `#${batch.id}`,

            batch.exam_name,

            batch.course,

            batch.section,

            `${batch.ticket_count || 0} tickets`,

        ].filter(Boolean).join(' | ');

        select.appendChild(option);

    });

    if ([...select.options].some((option) => option.value === selected)) {

        select.value = selected;

    }

}



async function loadMeta() {

    const [coursesRes, year] = await Promise.all([

        apiClient.get('/halltickets/courses'),

        getCurrentAcademicYearCached(),

    ]);



    state.courses = coursesRes.courses || [];

    state.academicYears = [year];

    setSelectOptions(el('ht-course'), state.courses, 'Choose course');

    setCurrentAcademicYearField('ht-academic-year', year);

    if (!el('ht-course').value && state.courses.length) {

        el('ht-course').value = state.courses[0];

    }



    await loadCourseLinkedData();

    const profile = await getSchoolProfileCached().catch(() => ({}));

    state.schoolProfile = profile || {};

    renderHeroLabels(profile);

}



async function loadCourseLinkedData() {

    const version = ++linkedLoadVersion;

    ++studentLoadVersion; state.students = []; renderStudents(); refreshLivePreview();

    const course = getSelectedCourse();

    const year = getSelectedYear();

    if (!course) {

        setSelectOptions(el('ht-section'), [], 'Choose section');

        setSelectOptions(el('ht-exam'), [], 'Choose exam');

        return;

    }



    const [sectionsRes, examsRes] = await Promise.all([

        apiClient.get(`/halltickets/sections?course=${encodeURIComponent(course)}`),

        apiClient.get(`/halltickets/exams?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(year || '')}`),

    ]);



    if (version !== linkedLoadVersion) return;

    state.sections = sectionsRes.sections || [];

    state.exams = examsRes.exams || [];

    state.examPapers = examsRes.papers || [];

    setSelectOptions(el('ht-section'), state.sections, 'All sections');

    setSelectOptions(el('ht-exam'), state.exams.map((row) => row.Exam || row.exam || row.exam_name || row.ExamName).filter(Boolean), 'Choose exam');

    if (!getSelectedExam() && el('ht-exam')?.options?.length > 1) {

        el('ht-exam').selectedIndex = 1;

    }

    renderSubjectGrid(getPapersForSelectedExam());

    updateScheduleHealth();

    renderHeroLabels();

}



async function loadStudents() {

    const version = ++studentLoadVersion;

    const course = getSelectedCourse();

    const section = getSelectedSection();

    if (!course) {

        showToast('Please choose a course first', 'error');

        return;

    }

    const params = new URLSearchParams({ course, exam_name: getSelectedExam(), academic_year: getSelectedYear() });

    if (section) params.set('section', section);





    const data = await apiClient.get(`/halltickets/students?${params.toString()}`);

    if (version !== studentLoadVersion) return;

    state.students = data.students || [];

    state.tickets = [];

    state.selectedBatch = null;

    renderStudents();

    refreshLivePreview();

    el('ht-student-hint').textContent = section ? `Loaded ${state.students.length} students for ${course} / ${section}` : `Loaded ${state.students.length} students for ${course}`;

}



function getSelectedStudentIds() {

    const manualIds = toList(el('ht-student-filter').value);

    if (el('ht-selection-mode')?.value === 'ids') return [...new Set(manualIds)];

    if (el('ht-selection-mode')?.value === 'all') return state.students.map(s => String(s.Stud_ID));

    const ids = [];

    document.querySelectorAll('.ht-student-check:checked').forEach((item) => {

        const studentId = item.getAttribute('data-student-id');

        if (studentId) ids.push(studentId);

    });

    return ids;

}



async function generateTickets() {

    const course = getSelectedCourse();

    const exam = getSelectedExam();

    const academicYear = getSelectedYear();

    if (!course || !exam || !academicYear) {

        showToast('Course, exam and academic year are required', 'error');

        return;

    }



    const selectedStudentIds = getSelectedStudentIds();

    const available = new Set(state.students.map(s => String(s.Stud_ID)));

    const unmatched = selectedStudentIds.filter(id => !available.has(id));

    if (!selectedStudentIds.length || unmatched.length) {

        showToast(unmatched.length ? `Unmatched IDs: ${unmatched.join(', ')}` : 'Select at least one eligible student', 'error');

        return;

    }

    const scheduleHealth = updateScheduleHealth();

    if (!scheduleHealth.rows.length) {

        showToast('No subjects found for this exam. Check exam master subjects.', 'error');

        return;

    }

    if (scheduleHealth.missing) {

        showToast('Please complete subject date and time rows before generating.', 'error');

        return;

    }

    const payload = {

        course,

        section: getSelectedSection() || null,

        exam_name: exam,

        academic_year: academicYear,

        exam_date: el('ht-exam-date').value.trim() || null,

        exam_time: el('ht-exam-time').value.trim() || null,

        exam_center: el('ht-exam-center').value.trim() || null,

        hall_ticket_prefix: el('ht-hall-ticket-prefix').value.trim() || 'HT',

        seat_start: Number(el('ht-seat-start').value || 1),

        instructions: el('ht-instructions').value.split('\n').map((line) => line.trim()).filter(Boolean),

        subjects: getSubjectSchedule(),

        overwrite_existing: el('ht-overwrite').value === 'true',

    };

    if (selectedStudentIds.length) payload.student_ids = selectedStudentIds;



    if (!window.confirm(`Generate ${selectedStudentIds.length} hall tickets?\n${exam} · ${academicYear}\n${course} / ${getSelectedSection() || 'All sections'}\n${payload.overwrite_existing ? 'Regeneration enabled. Existing historical records will be retained.' : 'Existing tickets will be skipped.'}`)) return;

    el('btnGenerate').disabled = true;

    let result;

    try { result = await apiClient.post('/halltickets/generate', payload); }

    finally { el('btnGenerate').disabled = false; }

    state.selectedBatch = result.batch || null;

    state.tickets = result.tickets || [];

    for (const ticket of state.tickets) { const student = state.students.find(s => String(s.Stud_ID) === String(ticket.stud_id)); if (student) student.existing_ticket_no = ticket.hall_ticket_no; }

    if (state.selectedBatch?.subjects?.length) renderSubjectGrid(state.selectedBatch.subjects);

    renderBatchSummary(state.selectedBatch);

    renderTickets(state.tickets);

    showToast(`Generated ${result.count ?? state.tickets.length} hall tickets · ${result.skipped_count || 0} already existing`, 'success');

    refreshLivePreview();

    await loadBatches();

}



async function loadBatches() {

    const version = ++batchLoadVersion;

    const course = getSelectedCourse();

    const year = getSelectedYear();

    const exam = getSelectedExam();

    const params = new URLSearchParams();

    if (getSelectedSection()) params.set('section',getSelectedSection());

    if (course) params.set('course', course);

    if (year) params.set('academic_year', year);

    if (exam) params.set('exam_name', exam);



    const data = await apiClient.get(`/halltickets/batches${params.toString() ? `?${params.toString()}` : ''}`);

    if (version !== batchLoadVersion) return;

    state.batches = data.batches || [];

    renderBatches(state.batches);

    el('ht-batches-hint').textContent = state.batches.length ? `Showing ${state.batches.length} matching batches` : 'No matching batches';

    setExportButtonsState();

}



async function loadBatch(batchId) {

    if (!batchId) {

        showToast('Choose a generated batch first', 'warning');

        return;

    }

    const data = await apiClient.get(`/halltickets/batches/${batchId}`);

    state.selectedBatch = data.batch || null;

    state.tickets = data.tickets || [];

    if (state.selectedBatch?.subjects?.length) {

        renderSubjectGrid(state.selectedBatch.subjects);

        updateScheduleHealth();

    }

    renderBatchSummary(state.selectedBatch);

    renderTickets(state.tickets);

    renderBatches(state.batches);

    if (el('ht-saved-batch-select') && state.selectedBatch?.id) {

        el('ht-saved-batch-select').value = String(state.selectedBatch.id);

    }

    refreshLivePreview();

    el('ht-ticket-hint').textContent = state.tickets.length ? `Loaded ${state.tickets.length} tickets` : 'Batch has no tickets';

    showToast(`Loaded ${state.tickets.length} previously generated hall tickets`, 'success');

}



async function loadSelectedBatch() {

    await loadBatch(el('ht-saved-batch-select')?.value || '');

}



async function loadLatestBatch() {

    if (!state.batches.length) {

        await loadBatches();

    }

    await loadBatch(state.batches[0]?.id || '');

}



function wireEvents() {

    el('btnReloadMeta').addEventListener('click', loadMeta);

    el('btnLoadStudents').addEventListener('click', loadStudents);

    el('btnLoadBatches').addEventListener('click', loadBatches);

    el('btnLoadSelectedBatch').addEventListener('click', loadSelectedBatch);

    el('btnLoadLatestBatch').addEventListener('click', loadLatestBatch);

    el('btnGenerate').addEventListener('click', generateTickets);

    el('btnApplySchedule').addEventListener('click', applyCommonSchedule);

    el('btnClearSchedule').addEventListener('click', clearSchedule);

    el('btnResetSubjects').addEventListener('click', resetSubjectsFromDb);

    el('btnSequentialDates').addEventListener('click', fillSequentialDates);

    el('btnSavePdf').addEventListener('click', savePdf);

    el('btnShareWhatsApp').addEventListener('click', shareWhatsApp);

    el('btnExportCsv').addEventListener('click', exportTicketCsv);

    el('btnSelectAll').addEventListener('click', () => {

        document.querySelectorAll('.ht-student-check').forEach((item) => item.checked = true);

        el('ht-selected-count').textContent = String(document.querySelectorAll('.ht-student-check:checked').length);

    });

    el('btnClearSelection').addEventListener('click', () => {

        document.querySelectorAll('.ht-student-check').forEach((item) => item.checked = false);

        el('ht-selected-count').textContent = '0';

    });

    el('btnToggleAll').addEventListener('click', () => {

        const checks = Array.from(document.querySelectorAll('.ht-student-check'));

        const shouldCheck = checks.some((item) => !item.checked);

        checks.forEach((item) => item.checked = shouldCheck);

        el('ht-selected-count').textContent = String(document.querySelectorAll('.ht-student-check:checked').length);

    });

    el('btnPrintPreview').addEventListener('click', async () => { if (studioTemplate) { try { await studioExportPromise; } catch(error) { return showToast(error.message,'error'); } } if (!getExportTickets().length) return showToast('No tickets match this export selection','warning'); window.print(); });

    el('ht-tickets-per-page').addEventListener('change', (event) => { applyTicketsPerPage(event.target.value); renderPrintableTickets(getExportTickets()); refreshLivePreview(); });

    el('ht-ticket-search').addEventListener('input', () => renderPrintableTickets(getExportTickets()));

    el('ht-batch-search').addEventListener('input', () => renderBatches(state.batches));

    el('ht-saved-batch-select').addEventListener('change', setExportButtonsState);



    el('ht-course').addEventListener('change', async () => { await loadCourseLinkedData(); await loadStudents(); });

    el('ht-academic-year').addEventListener('change', async () => { await loadCourseLinkedData(); await loadStudents(); });

    el('ht-exam').addEventListener('change', () => {

        renderSubjectGrid(getPapersForSelectedExam());

        updateScheduleHealth();

        renderHeroLabels();

        state.tickets = []; state.selectedBatch = null; loadStudents().catch(error=>showToast(error.message,'error')); refreshLivePreview();

    });

    el('ht-section').addEventListener('change', () => {

        loadStudents().catch(error => showToast(error.message, 'error'));

        if (getSelectedCourse() && getSelectedSection()) {

            el('ht-student-hint').textContent = `${getSelectedCourse()} / ${getSelectedSection()}`;

        }

    });



    document.addEventListener('change', (event) => {

        if (event.target?.classList?.contains('ht-student-check')) {

            el('ht-selected-count').textContent = String(document.querySelectorAll('.ht-student-check:checked').length);

        }

        if (event.target?.closest?.('#ht-subjects-body')) updateScheduleHealth();

    });

}



document.addEventListener('DOMContentLoaded', async () => {

    wireEvents();

    applyTicketsPerPage(localStorage.getItem(STORAGE_KEYS.ticketsPerPage) || '3');

    renderBatchSummary(null);

    await loadMeta();

    await Promise.all([loadBatches(), loadStudents()]);

    refreshLivePreview();

});



let previewIndex = 0;

let activeTemplate = 'classic';

function refreshLivePreview() {

    if (!el('ht-live-preview')) return;

    ++studioPreviewVersion;

    const ids = new Set(getSelectedStudentIds());

    const draft = !state.tickets.length;

    const pool = draft ? state.students.filter(s => ids.has(String(s.Stud_ID))).map((s, i) => ({

        stud_id: s.Stud_ID, stud_name: s.Stud_Name, course: s.Course, section: s.Section,

        father_name: s.Father_Name, photo_base64: s.photo_base64,

        hall_ticket_no: 'Assigned on generation', seat_no: String((Number(el('ht-seat-start').value) || 1) + i),

    })) : filterTicketsForPreview();

    previewIndex = Math.max(0, Math.min(previewIndex, pool.length - 1));

    const ticket = pool[previewIndex];

    el('ht-metric-subjects').textContent = String(getSubjectSchedule().filter(r => r.date && r.time_from && r.time_to).length);

    el('ht-selected-count').textContent = String(ids.size);

    el('ht-pending-count').textContent = String(state.students.filter(s=>!s.existing_ticket_no).length);

    el('ht-preview-position').textContent = pool.length ? `${previewIndex + 1} / ${pool.length} · ${draft ? 'Unsaved preview' : 'Generated ticket'}` : 'Select students to preview';

    el('ht-prev').disabled = previewIndex === 0;

    el('ht-next').disabled = previewIndex >= pool.length - 1;

    if (!ticket) { el('ht-live-preview').innerHTML = '<p class="muted">Choose a class and load students to preview a hall ticket. No records are created until you generate.</p>'; return; }

    const batch = draft ? {} : (state.selectedBatch || {});

    const profile = state.schoolProfile || {};

    const name = profile.school_name || profile.SchoolName || profile.name || 'Institution';

    const logo = imageSource(profile.logo_base64 || profile.logo_url || '');

    const photo = imageSource(ticket.photo_base64);

    const subjects = draft ? getSubjectSchedule() : normalizeSubjectRows(ticket.subjects?.length ? ticket.subjects : batch.subjects || []);

    const instructions = draft ? el('ht-instructions').value.split('\n').filter(Boolean) : ticket.instructions || batch.instructions || [];

    if (studioTemplate) {

        renderStudioPreview({...ticket, subjects, instructions, exam_name:batch.exam_name || getSelectedExam(), academic_year:batch.academic_year || getSelectedYear(), exam_center:draft ? el('ht-exam-center').value : ticket.exam_center || batch.exam_center}, studioPreviewVersion);

        return;

    }

    const qr = qrcode(0, 'M');

    qr.addData(JSON.stringify({institution:name, student:ticket.stud_id, ticket:ticket.hall_ticket_no, exam:batch.exam_name || getSelectedExam(), year:batch.academic_year || getSelectedYear()})); qr.make();

    const show = key => el(`ht-show-${key}`).checked;

    el('ht-live-preview').innerHTML = `<article class="ht-live-ticket ${activeTemplate}">

        <header>${logo ? `<img src="${escapeHtml(logo)}" alt="Institution logo">` : ''}<h3>${escapeHtml(name)}</h3><p>${escapeHtml([profile.address_line1,profile.address_line2,profile.sub_line].filter(Boolean).join(', '))}</p></header>

        <h4>${escapeHtml(batch.exam_name || getSelectedExam())} · ${escapeHtml(batch.academic_year || getSelectedYear())}</h4><h5>HALL TICKET</h5>

        <div class="ht-live-student"><dl>${[['Hall Ticket No.',ticket.hall_ticket_no],['Student Name',ticket.stud_name],['Student ID',ticket.stud_id],['Class / Section',`${ticket.course} / ${ticket.section || '—'}`],['Seat No.',ticket.seat_no],['Parent / Guardian',ticket.father_name],['Exam Centre',draft ? el('ht-exam-center').value : ticket.exam_center || batch.exam_center]].map(([k,v])=>`<dt>${k}</dt><dd>${escapeHtml(v || '—')}</dd>`).join('')}</dl>${show('photo') ? (photo ? `<img class="ht-live-photo" src="${escapeHtml(photo)}" alt="Student photo">` : `<span class="ht-live-photo">${escapeHtml(initials(ticket.stud_name))}</span>`) : ''}</div>

        <table><thead><tr><th>Subject</th><th>Exam date</th><th>Timing</th></tr></thead><tbody>${subjects.map(s=>`<tr><td>${escapeHtml(s.subject)}</td><td>${escapeHtml(formatDate(s.date) || 'Not set')}</td><td>${escapeHtml(formatTiming(s) || 'Not set')}</td></tr>`).join('')}</tbody></table>

        <footer><div>${show('instructions') ? `<b>Instructions</b><ul>${instructions.map(i=>`<li>${escapeHtml(i)}</li>`).join('')}</ul>` : ''}</div>${show('qr') ? qr.createSvgTag({scalable:true,margin:0}) : ''}</footer>${show('signatures') ? '<p style="text-align:right;margin-top:24px">Principal Signature</p>' : ''}</article>`;

}

function openWorkspaceTab(key) {

    document.querySelectorAll('.ht-pane').forEach(p => p.hidden = p.id !== `pane-${key}`);

    document.querySelectorAll('.ht-tabs [role=tab]').forEach(b => { b.setAttribute('aria-selected',String(b.dataset.openTab === key)); b.tabIndex = b.dataset.openTab === key ? 0 : -1; });

}

document.addEventListener('DOMContentLoaded', () => {

    el('ht-refresh-designs').onclick = loadStudioTemplates;

    loadStudioTemplates();

    window.addEventListener('focus', () => { if (!el('pane-templates').hidden) loadStudioTemplates(); });

    document.querySelectorAll('[data-open-tab]').forEach(b => b.addEventListener('click', () => openWorkspaceTab(b.dataset.openTab)));

    document.querySelector('.ht-tabs').addEventListener('keydown', event => {

        const tabs = [...document.querySelectorAll('.ht-tabs button')];

        const i = tabs.indexOf(document.activeElement);

        if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {

            event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (i + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;

            tabs[next].focus(); openWorkspaceTab(tabs[next].dataset.openTab);

        }

    });

    el('ht-prev').onclick = () => { previewIndex--; refreshLivePreview(); renderPrintableTickets(getExportTickets()); };

    el('ht-next').onclick = () => { previewIndex++; refreshLivePreview(); renderPrintableTickets(getExportTickets()); };

    el('ht-export-scope').onchange = () => renderPrintableTickets(getExportTickets());

    el('ht-expand').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.querySelector('.ht-preview').requestFullscreen().catch(e=>showToast(e.message,'error')); };

    el('ht-selection-mode').onchange = () => { if (el('ht-selection-mode').value === 'all') document.querySelectorAll('.ht-student-check').forEach(c=>c.checked=true); el('ht-id-field').hidden = el('ht-selection-mode').value !== 'ids'; refreshLivePreview(); };

    el('ht-student-search').oninput = event => {

        const query = event.target.value.toLowerCase();

        document.querySelectorAll('#ht-students-body tr').forEach(row => row.hidden = !row.textContent.toLowerCase().includes(query));

    };

    el('ht-select-visible').onclick = () => {

        el('ht-selection-mode').value = 'selected';

        document.querySelectorAll('#ht-students-body tr:not([hidden]) .ht-student-check').forEach(c => c.checked = true); refreshLivePreview();

    };

    document.querySelectorAll('[data-template]').forEach(button => button.onclick = () => {

        templateChosenThisSession = true; studioTemplate = null; ++studioPreviewVersion;

        document.querySelectorAll('[data-studio-id]').forEach(b=>b.setAttribute('aria-pressed','false'));

        activeTemplate = button.dataset.template;

        document.querySelectorAll('[data-template]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));

        document.body.dataset.htTemplate = activeTemplate;

        renderPrintableTickets(getExportTickets()); refreshLivePreview(); showToast(`${button.querySelector('strong').textContent} selected`, 'success');

    });

    document.addEventListener('input',event => {

        if (!event.target.closest('.hall-shell')) return;

        if (event.target.id === 'ht-student-filter') {

            const valid = new Set(state.students.map(s=>String(s.Stud_ID)));

            const invalid = toList(event.target.value).filter(id=>!valid.has(id));

            el('ht-id-errors').textContent = invalid.length ? `Unmatched IDs: ${invalid.join(', ')}` : '';

        }

        refreshLivePreview();

    });

    document.addEventListener('change', event => {

        if (event.target.matches('.ht-student-check')) el('ht-selection-mode').value = 'selected';

        if (event.target.id?.startsWith('ht-show-')) renderPrintableTickets(getExportTickets());

        refreshLivePreview();

    });

    ['btnClearSelection','btnSelectAll','btnToggleAll'].forEach(id=>el(id).addEventListener('click',()=>{el('ht-selection-mode').value='selected';refreshLivePreview();}));

    // Existing API handlers report errors consistently, including asynchronous event failures.

    window.addEventListener('unhandledrejection',event=>{showToast(event.reason?.message || 'Unable to complete the request. Please retry.','error');});

});



function decoratePrintTickets(tickets) {

    const show = key => el(`ht-show-${key}`)?.checked !== false;

    document.querySelectorAll('#ht-print-tickets .hall-ticket-print').forEach((article, index) => {

        const schedule=normalizeSubjectRows(tickets[index]?.subjects?.length?tickets[index].subjects:state.selectedBatch?.subjects || []);
        if(schedule.length>6){
            article.classList.add('ht-many-subjects');
            const table=article.querySelector('.ht-subject-print');
            if(table){table.classList.add('ht-timetable-rows');table.innerHTML='<thead><tr><th>Subject</th><th>Exam date</th><th>Timing</th><th>Sign</th></tr></thead><tbody>'+schedule.map(row=>`<tr><td>${escapeHtml(row.subject)}</td><td>${escapeHtml(formatDate(row.date))}</td><td>${escapeHtml(formatTiming(row))}</td><td></td></tr>`).join('')+'</tbody>';}
        }
        if (!show('photo')) article.querySelector('.ht-student-photo')?.remove();

        if (!show('instructions')) article.querySelector('.ht-instructions')?.remove();

        if (!show('signatures')) article.querySelector('.ht-signatures')?.remove();

        if (show('qr')) {

            const ticket = tickets[index];

            const qr = qrcode(0,'M');

            qr.addData(JSON.stringify({ticket:ticket.hall_ticket_no, student:ticket.stud_id, exam:ticket.exam_name, year:ticket.academic_year})); qr.make();

            const footer = document.createElement('div'); footer.className = 'ht-ticket-qr';

            footer.innerHTML = `<span>${escapeHtml(ticket.academic_year || '')}</span>${qr.createSvgTag({scalable:true,margin:0})}`;

            article.append(footer);

        }

    });

}



function getExportTickets(tickets = state.tickets) {

    const pool = filterTicketsForPreview(tickets);

    const scope = el('ht-export-scope')?.value;

    if (scope === 'current') return pool[previewIndex] ? [pool[previewIndex]] : [];

    if (scope === 'selected') {

        const ids = new Set(getSelectedStudentIds());

        return pool.filter(ticket => ids.has(String(ticket.stud_id)));

    }

    return pool;

}



async function loadStudioTemplates() {

    const host = el('ht-studio-designs');

    try {

        const response = await apiClient.get('/admin/templates/certificates');

        const {isHallTicketTemplate} = await import('./hall-ticket-design.js');

        studioTemplates = (response.data || []).filter(t=>t.is_active && isHallTicketTemplate(t) && decodeDocument(t.body_html));

        if (!templateChosenThisSession && !studioTemplate) {

            studioTemplate=studioTemplates.find(t=>t.is_default) || null;

            if(studioTemplate){

                const doc=decodeDocument(studioTemplate.body_html);

                applyTicketsPerPage(doc.recommendedTicketsPerPage || '1');

                document.querySelectorAll('[data-template]').forEach(b=>b.setAttribute('aria-pressed','false'));

                renderPrintableTickets(getExportTickets());refreshLivePreview();

            }

        }

        host.replaceChildren();

        if (!studioTemplates.length) { host.textContent = 'No active hall ticket designs saved yet. Create one in the maker, save it, then refresh designs.'; return; }

        for (const template of studioTemplates) {

            const card=document.createElement('div'); card.className='ht-template ht-studio-card';

            const select=document.createElement('button');select.type='button';select.className='btn-outline';select.dataset.studioId=String(template.id);select.setAttribute('aria-pressed',String(studioTemplate?.id===template.id));select.textContent=template.template_name+(template.is_default?' · Default':'');

            select.onclick=()=>{

                templateChosenThisSession=true; studioTemplate=template;

                document.querySelectorAll('[data-template],[data-studio-id]').forEach(b=>b.setAttribute('aria-pressed',String(b===select)));

                applyTicketsPerPage(decodeDocument(template.body_html)?.recommendedTicketsPerPage || '1');renderPrintableTickets(getExportTickets());refreshLivePreview();

                showToast('Maker design selected. Print and PDF use this design.','success');

            };

            const edit=document.createElement('a');edit.textContent='Edit in Templates Maker ↗';edit.href=`CertificateTemplates.html?document=hall-ticket&template=${encodeURIComponent(template.id)}`;edit.target='_blank';edit.rel='noopener';

            const makeDefault=document.createElement('button');makeDefault.type='button';makeDefault.className='btn-outline';makeDefault.textContent=template.is_default?'Default template':'Set as default';makeDefault.disabled=!!template.is_default;

            makeDefault.onclick=async()=>{try{await apiClient.post(`/admin/templates/certificates/${template.id}/default`,{});await loadStudioTemplates();showToast('School default hall ticket template saved','success');}catch(error){showToast(error.message,'error');}};

            card.append(select,edit,makeDefault);host.append(card);

        }

        if (studioTemplate) {

            const latest=studioTemplates.find(t=>t.id===studioTemplate.id);

            if (!latest) {studioTemplate=null;renderPrintableTickets(getExportTickets());refreshLivePreview();showToast('This maker design is no longer active. The original template is available.','warning');}

            else if (latest.revision!==studioTemplate.revision) {studioTemplate=latest;renderPrintableTickets(getExportTickets());refreshLivePreview();}

        }

    } catch(error) {host.textContent='Could not load maker designs. Use Refresh designs to retry.';}

}

async function studioImages(template,ticket) {

    const {hallTicketData,renderHallTicketDesign,createHallTicketVariant}=await import('./hall-ticket-design.js');

    const data=hallTicketData(ticket,state.selectedBatch || {},state.schoolProfile);

    data.omit_qr = !el('ht-show-qr').checked;

    if (!el('ht-show-photo').checked) data.student_photo='';

    if (!el('ht-show-instructions').checked) data.instructions='';

    const density=Number(el('ht-tickets-per-page').value);

    let doc=decodeDocument(template.body_html);
    if(!doc.hallSubjectCapacity && doc.pages.some(p=>p.objects.some(o=>o.text==='{{subject_a}}' || o.text==='{{exam_timetable}}')))doc=createHallTicketVariant(doc,'formal');

    if(density>=2 && doc.hallSubjectCapacity===12 && doc.height>doc.width)doc=createHallTicketVariant(doc,'compact');

    const key=JSON.stringify([template.id,template.revision,density,data]);

    if (!studioImageCache.has(key)) {

        const pending=renderHallTicketDesign(doc,data);

        studioImageCache.set(key,pending);

        pending.catch(()=>studioImageCache.delete(key));

        if (studioImageCache.size>60) studioImageCache.delete(studioImageCache.keys().next().value);

    }

    return studioImageCache.get(key);

}

async function renderStudioPreview(ticket,version) {

    const selected=studioTemplate;

    el('ht-live-preview').textContent='Rendering maker design…';

    try {

        const images=await studioImages(selected,ticket);

        if (version!==studioPreviewVersion || studioTemplate?.id!==selected.id) return;

        el('ht-live-preview').replaceChildren();

        for (const source of images) {const img=document.createElement('img');img.src=source;img.alt=`${selected.template_name} — ${ticket.stud_name || ticket.stud_id}`;img.className='ht-studio-preview-image';el('ht-live-preview').append(img);}

    } catch(error) {if (version===studioPreviewVersion) el('ht-live-preview').textContent='Design could not be rendered: '+error.message;}

}

async function renderStudioExports(tickets,version) {

    const selected=studioTemplate, host=el('ht-print-tickets');host.replaceChildren();

    try {

        const fragment=document.createDocumentFragment();

        for (const ticket of tickets) {

            const images=await studioImages(selected,ticket);

            if (version!==studioExportVersion) return;

            for (const source of images) {const article=document.createElement('article');article.className='hall-ticket-print ht-studio-output';const img=document.createElement('img');img.src=source;img.alt=`Hall ticket ${ticket.hall_ticket_no}`;article.append(img);fragment.append(article);}

        }

        if (version===studioExportVersion) host.replaceChildren(fragment);

    } catch(error) {if (version===studioExportVersion) {host.replaceChildren();showToast('Maker design export failed: '+error.message,'error');} throw error;}

}

