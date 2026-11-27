import { apiFetch, getSchoolProfileCached, parseResponsePayload } from './common/common.js';

const $ = (id) => document.getElementById(id);
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const field = (name, label, value, attrs = '') =>
    `<label>${label}<input name="${name}" value="${escape(value)}" ${attrs}></label>`;
const option = (value, label, current) =>
    `<option value="${escape(value)}" ${value === current ? 'selected' : ''}>${escape(label)}</option>`;
const check = (name, label, checked, value = 'on') =>
    `<label><input name="${name}" type="checkbox" value="${escape(value)}" ${checked ? 'checked' : ''}> ${escape(label)}</label>`;
const action = (name, label) => `<button type="button" data-action="${name}">${label}</button>`;
const tokens = (value) => value.split(',').map((item) => item.trim()).filter(Boolean);
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join('-');
const ruleNames = { paper: 'Same paper', subject: 'Same subject', course: 'Same class', section: 'Same section' };
const zones = { bench: 'Same bench', side: 'Side by side', front: 'Front to back', diagonal: 'Diagonal' };
const defaults = {
    bench_limit: 2, seat_gap: 0, empty_benches: 0, spare: 0, spare_mode: 'off',
    room_use: 'compact', preserve: true, keep_class: false, nearby: false, spread_papers: false,
    paper: { mode: 'required', zones: ['bench'] },
};
const newGroup = () => ({ paper: '', subject: '', course: '', section: '', room: '', excluded: [] });
const newSession = () => ({
    id: newId(), name: '', start: '', end: '', room_ids: [],
    groups: [newGroup()], pairs: [], requirements: {}, locks: [], assignments: {},
});

let workspace;
let session = newSession();
let activeTab = 'rooms';
let result;
let showPublished = false;
let busy = false;
let inputVersion = 0;
let checkTimer;

function status(message, error = false) {
    $('status').textContent = message;
    $('status').toggleAttribute('data-error', error);
}

async function request(suffix = '', body) {
    const response = await apiFetch('/admin/exam-seating' + suffix, {
        signal: AbortSignal.timeout(30000),
        ...(body && {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        }),
    });
    const payload = await parseResponsePayload(response);
    if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Exam seating request failed.');
    return payload;
}

function drawBench(bench) {
    return `<div class="seating-row seating-fields" data-bench="${escape(bench.id)}">
        ${field('row', 'Row', bench.row, 'type="number" min="1" max="200" required')}
        ${field('position', 'Position', bench.position, 'type="number" min="1" max="200" required')}
        ${field('count', 'Seats', bench.count, 'type="number" min="1" max="10" required')}
        ${field('blocked', 'Blocked seats', bench.blocked.join(','), 'placeholder="e.g. 2"')}
        ${field('accessible', 'Accessible seats', bench.accessible.join(','))}
        ${field('reserved', 'Reserved seats', bench.reserved.join(','))}
        ${action('remove-bench', 'Remove bench')}
    </div>`;
}

function drawRoom(room) {
    return `<article class="seating-card" data-room="${escape(room.id)}">
        <div class="seating-fields">
            ${field('room-name', 'Classroom name', room.name, 'required maxlength="100"')}
            ${field('location', 'Location (optional)', room.location, 'maxlength="100" placeholder="e.g. Block A, floor 1"')}
            ${field('capacity', 'Exam capacity', room.capacity, 'type="number" min="1" max="500" required')}
            ${check('unavailable', 'Classroom unavailable', room.unavailable)}
        </div>
        <details ${room.benches.length ? '' : 'open'}><summary>Benches (${room.benches.length})</summary>
            <div data-benches>${room.benches.map(drawBench).join('')}</div>
            <div class="seating-actions">${action('add-bench', 'Add bench')}</div>
            <details><summary>Add benches in bulk</summary>
                <div class="seating-fields">
                    ${field('bulk-rows', 'Rows', 4, 'type="number" min="1" max="200"')}
                    ${field('bulk-columns', 'Benches per row', 5, 'type="number" min="1" max="200"')}
                    ${field('bulk-seats', 'Seats per bench', 2, 'type="number" min="1" max="10"')}
                    ${action('bulk-benches', 'Add bench rows')}
                </div>
            </details>
        </details>
        ${action('remove-room', 'Remove classroom')}
    </article>`;
}

function readRooms() {
    return [...$('room-list').querySelectorAll('[data-room]')].map((room) => ({
        id: room.dataset.room,
        name: room.querySelector('[name=room-name]').value.trim(),
        location: room.querySelector('[name=location]').value.trim(),
        capacity: Number(room.querySelector('[name=capacity]').value),
        unavailable: room.querySelector('[name=unavailable]').checked,
        benches: [...room.querySelectorAll('[data-bench]')].map((bench) => ({
            id: bench.dataset.bench,
            ...Object.fromEntries(['row', 'position', 'count'].map((key) => [key, Number(bench.querySelector(`[name=${key}]`).value)])),
            ...Object.fromEntries(['blocked', 'accessible', 'reserved'].map((key) => [key, tokens(bench.querySelector(`[name=${key}]`).value).map(Number)])),
        })),
    }));
}

function drawRules() {
    const rules = { ...defaults, ...workspace.rules };
    for (const [key, value] of Object.entries(rules)) {
        const input = $('rule-form').elements.namedItem(key);
        if (input) {
            if (input.type === 'checkbox') input.checked = value;
            else input.value = value;
        }
    }
    $('separation').innerHTML = Object.entries(ruleNames).map(([key, label]) => {
        const rule = rules[key] || { mode: 'off', zones: ['bench'] };
        return `<fieldset><legend>${label}</legend>
            <label>Separation policy<select name="${key}">${['off', 'preferred', 'required'].map((mode) =>
                option(mode, mode[0].toUpperCase() + mode.slice(1), rule.mode)).join('')}</select></label>
            <div class="seating-checks">${Object.entries(zones).map(([zone, name]) =>
                check(`${key}-zones`, name, rule.zones.includes(zone), zone)).join('')}</div>
        </fieldset>`;
    }).join('');
}

function readRules() {
    const form = new FormData($('rule-form'));
    return {
        ...Object.fromEntries(['bench_limit', 'seat_gap', 'empty_benches', 'spare'].map((key) => [key, Number(form.get(key))])),
        room_use: form.get('room_use'), spare_mode: form.get('spare_mode'),
        keep_class: form.has('keep_class'), preserve: form.has('preserve'),
        nearby: form.has('nearby'), spread_papers: form.has('spread_papers'),
        ...Object.fromEntries(Object.keys(ruleNames).map((key) => [key, {
            mode: form.get(key), zones: form.getAll(`${key}-zones`),
        }])),
    };
}

function roomOptions(current) {
    const rooms = workspace.rooms.filter((room) => !room.unavailable || room.id === current);
    return option('', 'Any selected classroom', current) +
        rooms.map((room) => option(room.id, room.name, current)).join('') +
        (current && !rooms.some((room) => room.id === current) ? option(current, 'Removed classroom', current) : '');
}

function choices(values, current, placeholder) {
    const items = new Set(values);
    if (current) items.add(current);
    return option('', placeholder, current) + [...items].filter(Boolean).sort()
        .map((item) => option(item, item, current)).join('');
}

function sectionOptions(course, current) {
    return choices(workspace.roster.filter((student) => student.course === course)
        .map((student) => student.section), current, 'All sections');
}

function drawGroup(group) {
    return `<div class="seating-row seating-fields" data-group>
        <label>Class<select name="course" required>${choices(workspace.roster.map((student) => student.course), group.course, 'Choose class')}</select></label>
        <label>Section<select name="section">${sectionOptions(group.course, group.section)}</select></label>
        ${field('paper', 'Paper name', group.paper, 'required maxlength="100"')}
        ${field('subject', 'Subject (optional)', group.subject, 'maxlength="100"')}
        <label>Designated classroom<select name="room">${roomOptions(group.room)}</select></label>
        ${field('excluded', 'Excluded student IDs', group.excluded.join(','), 'placeholder="Separate IDs with commas"')}
        ${action('remove-group', 'Remove paper group')}
    </div>`;
}

function drawRequirement(id, needs) {
    return `<div class="seating-row seating-fields" data-requirement>
        ${field('student', 'Student ID', id, 'required')}
        <label>Designated classroom<select name="room">${roomOptions(needs.room)}</select></label>
        ${check('accessible', 'Accessible seat', needs.accessible)}
        ${check('front', 'Front row', needs.front)}
        ${check('exclusive', 'Separate classroom', needs.exclusive)}
        ${action('remove-requirement', 'Remove accommodation')}
    </div>`;
}

function drawPicker() {
    $('session-picker').innerHTML = option(session.id, session.name || 'Unsaved session', session.id) +
        Object.values(workspace.sessions).map(({ draft }) => draft).filter((draft) => draft.id !== session.id)
            .sort((left, right) => right.start.localeCompare(left.start))
            .map((draft) => option(draft.id, `${draft.start.replace('T', ' ')} · ${draft.name}`, session.id)).join('');
}

function drawSession() {
    drawPicker();
    const form = $('session-form');
    for (const key of ['name', 'start', 'end']) form.elements.namedItem(key).value = session[key];
    form.elements.pairs.value = session.pairs.map((pair) => pair.join(', ')).join('\n');
    $('session-rooms').innerHTML = workspace.rooms.length ? workspace.rooms.map((room) =>
        check('room-id', room.name + (room.unavailable ? ' (unavailable)' : ''), session.room_ids.includes(room.id), room.id))
        .join('') : '<p>Add classrooms in the first tab.</p>';
    $('group-list').innerHTML = session.groups.map(drawGroup).join('');
    $('requirements-list').innerHTML = Object.entries(session.requirements).map(([id, needs]) => drawRequirement(id, needs)).join('');
    drawPlan();
}

function readSession() {
    const form = new FormData($('session-form'));
    const read = (node, key) => node.querySelector(`[name=${key}]`).value.trim();
    const requirements = Object.create(null);
    for (const row of $('requirements-list').children) {
        const id = read(row, 'student');
        if (!id) continue;
        if (Object.hasOwn(requirements, id)) throw new Error(`Student ${id} has multiple accommodation rows.`);
        requirements[id] = {
            room: read(row, 'room'), accessible: row.querySelector('[name=accessible]').checked,
            front: row.querySelector('[name=front]').checked, exclusive: row.querySelector('[name=exclusive]').checked,
        };
    }
    return {
        ...session, name: form.get('name').trim(), start: form.get('start'), end: form.get('end'),
        room_ids: form.getAll('room-id'), pairs: form.get('pairs').split('\n').map(tokens).filter((pair) => pair.length),
        requirements,
        groups: [...$('group-list').children].map((row) => ({
            paper: read(row, 'paper'), subject: read(row, 'subject'), course: read(row, 'course'),
            section: read(row, 'section'), room: read(row, 'room'), excluded: tokens(read(row, 'excluded')),
        })),
    };
}

function drawRoster() {
    const query = $('roster-search').value.trim().toLowerCase();
    const matches = workspace.roster.filter((student) => [student.name, student.id, student.course, student.section]
        .some((value) => String(value).toLowerCase().includes(query)));
    $('roster').innerHTML = `<p>${matches.length} matching students${matches.length > 100 ? ' · Showing the first 100' : ''}</p>
        <table class="seating-table"><thead><tr><th>Student ID</th><th>Name</th><th>Class</th><th>Section</th></tr></thead><tbody>
        ${matches.slice(0, 100).map((student) => `<tr><td>${escape(student.id)}</td><td>${escape(student.name)}</td>
        <td>${escape(student.course)}</td><td>${escape(student.section)}</td></tr>`).join('')}</tbody></table>`;
}

function drawPlan() {
    const published = workspace.sessions[session.id]?.published;
    const current = showPublished ? published : result;
    const displaySession = showPublished ? published?.session : session;
    $('plan-tools').hidden = !current && !published;
    $('plan-title').textContent = showPublished ? 'Published seating' : 'Draft seating';
    const toggle = document.querySelector('[data-action=published]');
    toggle.textContent = showPublished ? 'View draft' : 'View published';
    toggle.disabled = !published;
    $('publish').disabled = busy || showPublished || !result || !!(result.issues.length || result.unseated.length);
    if (!current) {
        $('plan').innerHTML = '';
        return;
    }
    const occupants = new Map(Object.entries(current.assignments).map(([id, seat]) => [seat, id]));
    const classrooms = new Map();
    for (const [seatId, seat] of Object.entries(current.seats)) {
        if (showPublished && !published.used_rooms.includes(seat.room)) continue;
        if (!classrooms.has(seat.room)) classrooms.set(seat.room, { name: seat.classroom, rows: new Map() });
        const rows = classrooms.get(seat.room).rows;
        if (!rows.has(seat.row)) rows.set(seat.row, new Map());
        const row = rows.get(seat.row);
        if (!row.has(seat.position)) row.set(seat.position, []);
        const id = occupants.get(seatId);
        const student = current.students[id];
        const locked = displaySession.locks.includes(id);
        row.get(seat.position).push(`<p>Seat ${seat.number} · ${student ?
            `<strong>${escape(student.name)}</strong> (${escape(id)})<br><small>${escape(student.paper)}${locked ? ' · Locked' : ''}</small>` :
            seat.reserved ? 'Reserved' : 'Empty'}${seat.accessible ? ' · Accessible' : ''}</p>`);
    }
    const issues = [...current.issues, ...current.warnings];
    const unseated = current.unseated;
    const missingIds = Object.keys(displaySession.assignments).filter((id) => !Object.hasOwn(current.students, id));
    const studentOptions = Object.values(current.students).map((student) =>
        option(student.id, `${student.name} · ${student.id}`, '')).concat(
        missingIds.map((id) => option(id, `${id} · Outside the roster`, ''))).join('');
    const changed = published && !showPublished ? new Set([
        ...Object.keys(current.assignments), ...Object.keys(published.assignments),
    ].filter((id) => current.assignments[id] !== published.assignments[id])).size : 0;
    $('plan').innerHTML = `<article class="seating-card">
        <h3>${escape(displaySession.name || 'Exam session')}</h3>
        <p>${escape(displaySession.start.replace('T', ' '))} – ${escape(displaySession.end.replace('T', ' '))}</p>
        <p><strong>${occupants.size}</strong> assigned · <strong>${unseated.length}</strong> unseated · ${current.capacity} regular seats before spacing rules</p>
        ${changed ? `<p>${changed} student assignments differ from the published plan.</p>` : ''}
        ${issues.length ? `<ul class="seating-alert">${issues.map((issue) => `<li>${escape(issue)}</li>`).join('')}</ul>` : ''}
        ${unseated.length ? `<details><summary>Unseated students (${unseated.length})</summary><ul>${unseated.map((student) =>
            `<li>${escape(student.name)} (${escape(student.id)}) · ${escape(student.reason)}</li>`).join('')}</ul></details>` : ''}
        ${showPublished ? '' : `<form id="move-form">
            <div class="seating-fields">
                <label>Student<select name="student" required>${option('', 'Choose student', '')}${studentOptions}</select></label>
                <label>Seat<select name="seat"><option value="">Unassign student</option></select></label>
                ${check('lock', 'Lock assignment on regeneration', false)}
            </div>
            <button type="submit">Apply manual assignment</button>
        </form>`}
    </article>${[...classrooms.values()].map(({ name, rows }) => `<article class="seating-card">
        <h3>${escape(name)}</h3>${[...rows].map(([row, benches]) => `<strong>Row ${row}</strong>
        <div class="seating-bench-grid">${[...benches].map(([position, items]) =>
            `<div class="seating-bench"><strong>Bench ${position}</strong>${items.join('')}</div>`).join('')}</div>`).join('')}
    </article>`).join('')}`;
}

function fillMove(form) {
    const id = form.elements.student.value;
    const selected = session.assignments[id] || '';
    form.elements.lock.checked = session.locks.includes(id);
    form.elements.seat.innerHTML = option('', 'Unassign student', selected) + Object.entries(result.seats)
        .filter(() => Object.hasOwn(result.students, id))
        .map(([key, seat]) => option(key, `${seat.classroom} · Row ${seat.row} · Bench ${seat.position} · Seat ${seat.number}`, selected)).join('');
}

async function checkDraft() {
    if (busy || showPublished || activeTab !== 'generate' || !session.start || !session.end
        || session.groups.some((group) => !group.course || !group.paper)) return;
    const version = ++inputVersion;
    try {
        const next = await request('/check', session);
        if (version === inputVersion && !busy && !showPublished && JSON.stringify(result) !== JSON.stringify(next)) {
            const move = $('move-form');
            const id = move?.elements.student.value;
            const seat = move?.elements.seat.value;
            const lock = move?.elements.lock.checked;
            result = next;
            drawPlan();
            if (id && next.students[id]) {
                const form = $('move-form');
                form.elements.student.value = id;
                fillMove(form);
                if ([...form.elements.seat.options].some((item) => item.value === seat)) form.elements.seat.value = seat;
                form.elements.lock.checked = lock;
            }
        }
    } catch (error) {
        if (version === inputVersion && !busy) {
            result = null;
            drawPlan();
            status(error.message, true);
        }
    }
}

function queueCheck() {
    inputVersion++;
    clearTimeout(checkTimer);
    $('publish').disabled = true;
    try {
        session = readSession();
        checkTimer = setTimeout(checkDraft, 300);
    } catch (error) {
        status(error.message, true);
    }
}

async function save(actionName, nextSession = session, settings = {}) {
    if (busy) return;
    busy = true;
    inputVersion++;
    clearTimeout(checkTimer);
    document.querySelector('[data-workspace]').inert = true;
    status(actionName === 'generate' ? 'Generating seating…' : 'Saving…');
    try {
        const next = await request('', {
            revision: workspace.revision, action: actionName, rooms: settings.rooms || [],
            rules: settings.rules || {}, session: actionName === 'setup' ? null : nextSession,
        });
        workspace = { ...workspace, ...next };
        if (actionName === 'setup') {
            result = null;
            drawSession();
        } else {
            session = structuredClone(workspace.sessions[nextSession.id].draft);
            showPublished = actionName === 'publish';
            result = next.result;
            drawPicker();
        }
        status({
            setup: 'Setup saved.', save: 'Draft saved.', generate: 'Draft generated.',
            move: 'Manual assignment saved.', publish: 'Seating plan published.',
        }[actionName]);
    } catch (error) {
        status(error.message, true);
    } finally {
        busy = false;
        document.querySelector('[data-workspace]').inert = false;
        drawPlan();
    }
}

document.querySelector('.seating-tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    activeTab = tab.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((item) => {
        if (item === tab) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.id !== activeTab; });
    if (activeTab === 'generate') checkDraft();
});

function replaceSession(next) {
    session = structuredClone(next);
    showPublished = false;
    result = null;
    drawSession();
    queueCheck();
}

document.querySelector('[data-workspace]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const room = button.closest('[data-room]');
    const name = button.dataset.action;
    switch (name) {
        case 'new-room':
            $('room-list').insertAdjacentHTML('beforeend', drawRoom({
                id: newId(), name: '', capacity: 30, benches: [],
            }));
            break;
        case 'remove-room':
            room.remove();
            break;
        case 'add-bench': {
            const benches = room.querySelector('[data-benches]');
            const position = Math.max(0, ...[...benches.querySelectorAll('[name=position]')].map((input) => Number(input.value))) + 1;
            benches.insertAdjacentHTML('beforeend', drawBench({
                id: newId(), row: 1, position, count: 2, blocked: [], accessible: [], reserved: [],
            }));
            room.querySelector('summary').textContent = `Benches (${benches.children.length})`;
            break;
        }
        case 'bulk-benches': {
            const benches = room.querySelector('[data-benches]');
            const rows = Number(room.querySelector('[name=bulk-rows]').value);
            const columns = Number(room.querySelector('[name=bulk-columns]').value);
            const count = Number(room.querySelector('[name=bulk-seats]').value);
            const firstRow = Math.max(0, ...[...benches.querySelectorAll('[name=row]')].map((input) => Number(input.value))) + 1;
            if (![rows, columns, count].every((n) => Number.isInteger(n) && n > 0)
                || count > 10 || firstRow + rows - 1 > 200 || rows * columns + benches.children.length > 200) {
                status('Enter a valid bench layout with up to 200 benches and 10 seats per bench.', true);
                return;
            }
            for (let row = firstRow; row < firstRow + rows; row++) {
                for (let position = 1; position <= columns; position++) {
                    benches.insertAdjacentHTML('beforeend', drawBench({
                        id: newId(), row, position, count, blocked: [], accessible: [], reserved: [],
                    }));
                }
            }
            room.querySelector('summary').textContent = `Benches (${benches.children.length})`;
            break;
        }
        case 'remove-bench': {
            button.closest('[data-bench]').remove();
            room.querySelector('summary').textContent = `Benches (${room.querySelector('[data-benches]').children.length})`;
            break;
        }
        case 'new-session':
            replaceSession(newSession());
            return;
        case 'add-group':
            $('group-list').insertAdjacentHTML('beforeend', drawGroup(newGroup()));
            break;
        case 'remove-group':
            button.closest('[data-group]').remove();
            break;
        case 'add-requirement':
            $('requirements-list').insertAdjacentHTML('beforeend', drawRequirement('', {}));
            break;
        case 'remove-requirement':
            button.closest('[data-requirement]').remove();
            break;
        case 'published':
            showPublished = !showPublished;
            drawPlan();
            if (!showPublished) checkDraft();
            return;
        case 'print':
            window.print();
            return;
    }
    if (activeTab === 'generate') queueCheck();
});

$('session-picker').addEventListener('change', (event) => {
    const saved = workspace.sessions[event.target.value];
    if (saved) replaceSession(saved.draft);
});
$('session-form').addEventListener('input', (event) => {
    if (event.target.id === 'session-picker') return;
    if (event.target.name === 'course') {
        event.target.closest('[data-group]').querySelector('[name=section]').innerHTML = sectionOptions(event.target.value, '');
    }
    queueCheck();
});
$('session-form').addEventListener('submit', (event) => {
    event.preventDefault();
    try {
        save(event.submitter?.value || 'save', readSession());
    } catch (error) {
        status(error.message, true);
    }
});
$('room-form').addEventListener('submit', (event) => {
    event.preventDefault();
    save('setup', null, { rooms: readRooms(), rules: workspace.rules });
});
$('rule-form').addEventListener('submit', (event) => {
    event.preventDefault();
    save('setup', null, { rooms: workspace.rooms, rules: readRules() });
});
$('plan').addEventListener('change', (event) => {
    if (event.target.name === 'student') fillMove(event.target.form);
});
$('plan').addEventListener('submit', (event) => {
    event.preventDefault();
    try {
        const next = readSession();
        next.assignments = { ...next.assignments };
        const data = new FormData(event.target);
        const id = data.get('student');
        const seat = data.get('seat');
        next.locks = next.locks.filter((locked) => locked !== id);
        if (seat) next.assignments[id] = seat;
        else delete next.assignments[id];
        if (seat && data.has('lock')) next.locks.push(id);
        save('move', next);
    } catch (error) {
        status(error.message, true);
    }
});
$('roster-search').addEventListener('input', drawRoster);

try {
    const [loadedWorkspace, profile] = await Promise.all([request(), getSchoolProfileCached()]);
    workspace = loadedWorkspace;
    if (profile?.institution_profile && profile.institution_profile !== 'school') {
        document.body.classList.add('college-seating');
        const back = document.querySelector('.seating-header a');
        back.href = './CollegeMasteringExams.html';
        back.textContent = '← College examinations';
    }
    $('room-list').innerHTML = workspace.rooms.map(drawRoom).join('');
    drawRules();
    drawSession();
    drawRoster();
    status('');
    document.querySelector('[data-workspace]').inert = false;
    setInterval(async () => {
        if (document.hidden || busy || activeTab !== 'generate') return;
        try {
            const latest = await request();
            if (busy) return;
            if (latest.revision !== workspace.revision) {
                status('Another administrator saved changes. Reload to edit the latest workspace.', true);
            }
            workspace.roster = latest.roster;
            if ($('roster-details').open) drawRoster();
            checkDraft();
        } catch (error) {
            status(error.message, true);
        }
    }, 10000);
} catch (error) {
    status(error.message, true);
}
