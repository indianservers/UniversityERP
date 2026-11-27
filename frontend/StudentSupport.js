import { apiClient } from './common/common.js';
import { escapeHtml as esc, isOverdue, agendaTemplates, buildCalendar, parentSummaryHtml } from './student-support-domain.js';
const $ = id => document.getElementById(id);
const editor = $('support-editor');
const filters = $('support-filters');
let records = [], editingId = null, editingVersion = null, sections = {};
const field = name => editor.elements.namedItem(name);
function message(text, error = false) { $('support-message').textContent = text; $('support-message').classList.toggle('support-error', error); }
function guard(fn) { return async event => { try { await fn(event); } catch (e) { message(e.message || 'Unable to complete request', true); } }; }
function historyDetails(snapshot) {
    if (snapshot.response) {
        const r = snapshot.response;
        return `<p>${esc(snapshot.audience)} · ${esc(r.username)}</p><p>${esc(r.feedback || 'No feedback text')}${r.parent_rating ? ` · Rating ${Number(r.parent_rating)}/5` : ''}${r.parent_response ? ` · ${esc(r.parent_response)}` : ''}</p>${r.acknowledged_at ? `<p>Acknowledged notes revision ${Number(r.acknowledged_revision)} on ${esc(r.acknowledged_at)}</p>` : ''}`;
    }
    if (snapshot.action) return `<p>${esc(snapshot.audience)} follow-up update: ${esc(snapshot.action.text)} · ${esc(snapshot.action.status)}</p><p>${esc(snapshot.action.outcome || '')}</p>`;
    return `${parentSummaryHtml(snapshot)}<p>Staff notes: ${esc(snapshot.internal_notes || '')}</p><p>Parent feedback: ${esc(snapshot.parent_feedback || '')}</p><p>Student feedback: ${esc(snapshot.student_feedback || '')}</p>`;
}
function addAction(action = {}) {
    const node = document.createElement('div'); node.className = 'support-action support-grid';
    node.innerHTML = `<label>Action<input data-field="text" required maxlength="1000" value="${esc(action.text || '')}"></label><label>Owner<input data-field="owner" required maxlength="180" value="${esc(action.owner || '')}"></label><label>Due date<input data-field="due_date" type="date" required value="${esc(action.due_date || '')}"></label><label>Status<select data-field="status">${['open','in_progress','awaiting_parent','completed','cancelled'].map(s => `<option ${s === action.status ? 'selected' : ''} value="${s}">${s.replaceAll('_',' ')}</option>`).join('')}</select></label><label>Progress / outcome<textarea data-field="outcome" maxlength="4000">${esc(action.outcome || '')}</textarea></label><button type="button" class="btn btn-secondary">Remove action</button>`;
    node.querySelector('button').onclick = () => node.remove(); $('support-actions').append(node);
    const assignment = document.createElement('div'); assignment.className = 'support-grid';
    assignment.innerHTML = `<label>Portal follow-up owner<select data-field="owner_role">${['staff','teacher','parent','student'].map(role => `<option value="${role}" ${role === action.owner_role ? 'selected' : ''}>${role}</option>`).join('')}</select></label><label>Assigned login (optional)<input data-field="owner_username" maxlength="90" value="${esc(action.owner_username || '')}" placeholder="Blank: meeting teacher or linked guardians"></label>`;
    node.append(assignment);
}
function addContact(contact = {}) {
    const node = document.createElement('div'); node.className = 'support-contact support-action support-grid';
    const local = new Date(); local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
    node.innerHTML = `<label>Contact date and time<input data-contact="occurred_at" type="datetime-local" required value="${esc(contact.occurred_at?.slice(0,16) || local.toISOString().slice(0,16))}"></label><label>Channel<select data-contact="channel">${['phone','email','in_person','portal','other'].map(s => `<option value="${s}" ${s === contact.channel ? 'selected' : ''}>${s.replaceAll('_',' ')}</option>`).join('')}</select></label><label>Result<select data-contact="result">${['contacted','no_answer','callback_requested','message_left','declined'].map(s => `<option value="${s}" ${s === contact.result ? 'selected' : ''}>${s.replaceAll('_',' ')}</option>`).join('')}</select></label><label>Contact notes<textarea data-contact="notes" maxlength="4000" required>${esc(contact.notes || '')}</textarea></label><button type="button" class="btn btn-secondary">Remove attempt</button>`;
    node.querySelector('button').onclick = () => node.remove(); $('support-contacts').append(node);
}
async function loadGrievances(selected = '') {
    const id = field('stud_id').value.trim();
    field('grievance_id').innerHTML = '<option value="">None</option>'; $('support-grievances').replaceChildren();
    if (!id) return;
    const res = await apiClient.get(`/wellbeing/grievances/tickets?student=${encodeURIComponent(id)}`);
    if (field('stud_id').value.trim() !== id) return;
    const tickets = (res.tickets || []).filter(t => String(t.stud_id) === id);
    field('grievance_id').innerHTML += tickets.map(t => `<option value="${Number(t.id)}">#${Number(t.id)} ${esc(t.title)} (${esc(t.status)})</option>`).join('');
    if (selected && !tickets.some(t => Number(t.id) === Number(selected))) field('grievance_id').add(new Option(`#${selected} (archived linked ticket)`, selected));
    field('grievance_id').value = selected;
    $('support-grievances').innerHTML = tickets.map(t => `<article class="support-entry"><strong>#${Number(t.id)} ${esc(t.title)}</strong><p>${esc(t.description || '')}</p><p>${esc(t.status)} | ${esc(t.assigned_to || 'Unassigned')} | Due: ${esc(t.due_date || '—')}</p><a href="GrievanceManagement.html?ticket_id=${Number(t.id)}">Manage grievance</a></article>`).join('') || '<p>No active grievances for this student.</p>';
}
function render() {
    const view = filters.elements.view.value;
    const visible = records.filter(r => view === 'all' || (view === 'overdue' ? (r.actions || []).some(a => isOverdue(a)) : r.kind === view));
    const grouped = new Map();
    for (const r of visible) {
        const key = $('support-group').value === 'teacher' ? r.teacher : $('support-group').value === 'classroom' ? `${r.course} / ${r.section}` : `${r.student_name} (${r.stud_id})`;
        const group = grouped.get(key) || {count: 0, pending: 0}; group.count++;
        group.pending += (r.actions || []).filter(a => !['completed','cancelled'].includes(a.status)).length; grouped.set(key, group);
    }
    $('support-groups').innerHTML = [...grouped].map(([name, g]) => `<div class="support-action"><strong>${esc(name)}</strong><p>${g.count} records · ${g.pending} pending actions</p></div>`).join('');
    $('support-counts').textContent = `${visible.length} records · ${records.reduce((n,r) => n + (r.actions || []).filter(a => isOverdue(a)).length, 0)} overdue actions`;
    $('support-records').innerHTML = visible.map(r => {
        const inactive = r.deleted_at || r.archived_at;
        const id = Number(r.id);
        return `<article class="support-entry"><strong>${esc(r.title)}</strong><p class="support-meta">${esc(r.student_name)} (${esc(r.stud_id)}) · ${esc(r.course)} / ${esc(r.section)} · ${esc(r.teacher)} · ${esc(String(r.meeting_date).slice(0,10))} ${esc(r.start_time?.slice(0,5) || '')} · ${esc(r.kind)} · ${esc(r.status)} · ${esc(r.priority || 'medium')}</p><p>Parent: ${esc(r.parent_response || 'invited')} · Attendance: ${esc(r.attendance || 'unmarked')} · ${(r.contacts || []).length} contact attempts</p><p>${esc(r.parent_summary || r.concerns || r.student_feedback || r.strengths || '')}</p>${(r.actions || []).map(a => `<p${isOverdue(a) ? ' class="support-error"' : ''}>${esc(a.text)} — ${esc(a.owner)} · ${esc(a.due_date)} · ${esc(a.status)} ${esc(a.outcome || '')}</p>`).join('')}${(r.portal_responses || []).map(p => `<div class="support-action"><strong>${esc(p.audience)} portal · ${esc(p.username)}</strong><p>${esc(p.feedback || '')}${p.parent_rating ? ` · Rating ${Number(p.parent_rating)}/5` : ''}${p.parent_response ? ` · ${esc(p.parent_response)}` : ''}${p.acknowledged_at ? ` · Acknowledged revision ${Number(p.acknowledged_revision)}${p.acknowledged_revision === r.notes_revision ? ' (current)' : ' (notes changed)'}` : ''}</p></div>`).join('')}<div class="support-toolbar">${inactive ? `<button type="button" class="btn btn-secondary" data-restore="${id}">Restore</button>` : `<button type="button" class="btn btn-secondary" data-edit="${id}">Open / update</button><button type="button" class="btn btn-secondary" data-archive="${id}">Archive</button>`}${!r.deleted_at ? `<button type="button" class="btn btn-secondary" data-delete="${id}">Move to trash</button>` : ''}<button type="button" class="btn btn-secondary" data-history="${id}">History</button><button type="button" class="btn btn-secondary" data-summary="${id}">Parent summary</button>${r.kind === 'meeting' && r.start_time && !inactive ? `<button type="button" class="btn btn-secondary" data-calendar="${id}">Calendar</button>` : ''}<a href="StudentDetailedView.html?stud_id=${encodeURIComponent(r.stud_id)}">Student 360</a></div></article>`;
    }).join('') || '<p>No matching records.</p>';
}
async function loadRecords() {
    const params = new URLSearchParams(new FormData(filters)); params.delete('view');
    for (const [key, value] of [...params]) if (!value) params.delete(key);
    const res = await apiClient.get(`/student-support/records?${params}`, {fresh:true}); records = res.records || []; render();
}
function reset() { editingId = null; editingVersion = null; editor.reset(); field('grievance_id').innerHTML = '<option value="">None</option>'; $('support-grievances').replaceChildren(); $('support-actions').replaceChildren(); $('support-contacts').replaceChildren(); field('meeting_date').value = new Date().toLocaleDateString('en-CA'); $('support-editor-title').textContent = 'New meeting / feedback'; }
$('support-add-action').onclick = () => addAction();
$('support-add-contact').onclick = () => addContact();
$('support-print').onclick = () => window.print();
$('support-template').onchange = () => {
    const template = $('support-template').value;
    if (!template || !agendaTemplates[template]) return;
    if (field('agenda').value.trim() && !window.confirm('Replace the current agenda with this template?')) return;
    field('agenda').value = agendaTemplates[template]; field('category').value = template;
};
$('support-new').onclick = () => { reset(); guard(loadGrievances)(); };
field('stud_id').addEventListener('change', guard(() => loadGrievances()));
filters.onsubmit = guard(async e => { e.preventDefault(); await loadRecords(); });
filters.elements.view.onchange = render;
$('support-group').onchange = render;
filters.elements.course.onchange = () => { $('support-students').replaceChildren(); filters.elements.section.innerHTML = '<option value="">All sections</option>' + (sections[filters.elements.course.value] || []).map(s => `<option>${esc(s)}</option>`).join(''); };
filters.elements.section.onchange = guard(async () => {
    const course = filters.elements.course.value, section = filters.elements.section.value;
    $('support-students').replaceChildren(); if (!course || !section) return;
    const res = await apiClient.get(`/studentDetailedView/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
    if (filters.elements.course.value !== course || filters.elements.section.value !== section) return;
    $('support-students').innerHTML = (res.data || []).map(s => `<option value="${esc(s.Stud_ID)}">${esc(s.Stud_Name)}</option>`).join('');
});
$('support-records').onclick = guard(async e => {
    const button = e.target.closest('button'); if (!button || button.disabled) return;
    const [action, id] = Object.entries(button.dataset)[0] || [];
    const r = records.find(r => Number(r.id) === Number(id)); if (!r) return;
    button.disabled = true;
    try {
        if (action === 'edit') {
            const latest = await apiClient.get(`/student-support/records/${r.id}`, {fresh:true});
            reset(); editingId = r.id; editingVersion = latest.record.version;
            for (const el of editor.elements) if (el.name && el.name in latest.record && el.name !== 'grievance_id') {
                const value = latest.record[el.name];
                el.value = value == null ? '' : String(value).slice(0, el.type === 'date' ? 10 : el.type === 'time' ? 5 : undefined);
            }
            (latest.record.actions || []).forEach(addAction); (latest.record.contacts || []).forEach(addContact);
            await loadGrievances(String(latest.record.grievance_id || ''));
            $('support-editor-title').textContent = `Update record #${r.id}`; editor.scrollIntoView({ behavior: 'smooth' });
        } else if (action === 'summary') {
            $('support-summary-body').innerHTML = parentSummaryHtml(r); $('support-summary').showModal();
        } else if (action === 'calendar') {
            const url = URL.createObjectURL(new Blob([buildCalendar(r)], {type:'text/calendar;charset=utf-8'}));
            const link = document.createElement('a'); link.href = url; link.download = `meeting-${r.id}.ics`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else if (action === 'history') {
            const result = await apiClient.get(`/student-support/records/${r.id}/history`, {fresh:true});
            $('support-history-body').innerHTML = (result.history || []).map(h => `<article class="support-entry"><strong>${esc(h.action)} · ${esc(h.actor)}</strong><p>${esc(h.created_at)}${h.snapshot.version ? ` · Record revision ${Number(h.snapshot.version)}` : h.snapshot.notes_revision ? ` · Notes revision ${Number(h.snapshot.notes_revision)}` : ''}</p><details><summary>Recorded details</summary>${historyDetails(h.snapshot)}</details></article>`).join('') || '<p>No recorded changes yet.</p>';
            $('support-history').showModal();
        } else if (['archive','restore','delete'].includes(action)) {
            if (action === 'delete' && !window.confirm('Move this record to trash? It will disappear from Student 360 and can be restored.')) return;
            if (action === 'delete') await apiClient.delete(`/student-support/records/${r.id}?version=${r.version}`);
            else await apiClient.post(`/student-support/records/${r.id}/${action}`, {version:r.version});
            if (editingId === r.id) reset();
            await loadRecords(); message(action === 'delete' ? 'Record moved to trash. History is preserved.' : `Record ${action === 'archive' ? 'archived' : 'restored'}.`);
        }
    } finally { button.disabled = false; }
});
editor.onsubmit = guard(async e => {
    e.preventDefault(); const payload = Object.fromEntries(new FormData(editor));
    payload.next_review ||= null; payload.grievance_id = payload.grievance_id ? Number(payload.grievance_id) : null;
    payload.start_time ||= null; payload.duration_minutes = Number(payload.duration_minutes);
    payload.acknowledged_on ||= null; payload.parent_rating = payload.parent_rating ? Number(payload.parent_rating) : null;
    if (editingId) payload.version = editingVersion;
    payload.contacts = [...$('support-contacts').children].map(node => Object.fromEntries([...node.querySelectorAll('[data-contact]')].map(el => [el.dataset.contact, el.value.trim()])));
    payload.actions = [...$('support-actions').children].map(node => Object.fromEntries([...node.querySelectorAll('[data-field]')].map(el => [el.dataset.field, el.value.trim()])));
    if (payload.actions.some(a => a.status === 'completed' && !a.outcome)) throw new Error('Add an outcome for each completed action.');
    $('support-save').disabled = true;
    try { const url = '/student-support/records'; const result = await (editingId ? apiClient.put(`${url}/${editingId}`, payload) : apiClient.post(url, payload)); editingId = result.record_id; editingVersion = result.version; message('Saved. Notes and actions are available in Student 360.'); await loadRecords(); reset(); }
    finally { $('support-save').disabled = false; }
});
await guard(async () => {
    reset(); const meta = await apiClient.get('/wellbeing/grievances/filters'); sections = meta.data?.sections || {};
    $('support-staff').innerHTML = (meta.data?.staff || []).map(s => `<option value="${esc(s)}"></option>`).join('');
    filters.elements.course.innerHTML += (meta.data?.courses || []).map(c => `<option>${esc(c)}</option>`).join('');
    const id = new URLSearchParams(location.search).get('stud_id') || ''; field('stud_id').value = id; filters.elements.stud_id.value = id;
    await Promise.all([loadRecords(), loadGrievances(new URLSearchParams(location.search).get('grievance_id') || '')]);
})();
