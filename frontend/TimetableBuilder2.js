import { apiClient, showToast as commonShowToast } from './common/common.js';

const defaultScheduleDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
let stateHydrated = false;
let pendingSyncTimer = null;
let syncRequest = Promise.resolve();

function showToast(message, type = 'success') {
    commonShowToast(message, type === 'error' ? 'error' : 'success');
}

function buildDefaultState() {
    return {
        classes: [],
        rooms: [],
        subjects: [],
        teachers: [],
        mappings: [],
        timetable: {},
        savedTimetables: {},
        variants: [],
        currentStep: 1,
        teacherDraftSubjects: [],
        teacherDraftUnavailable: [],
        editingTeacherId: null,
        generationClassIds: [],
        constraints: {
            breakPeriods: [3],
            defaultLabBlock: 3,
            maxFacultyConsecutive: 3,
            avoidLabFirstPeriod: true,
            avoidLabLastPeriod: true,
            avoidClassGaps: true,
            optimizerMode: 'greedy',
            optimizerPasses: 30,
        },
        scheduleDays: defaultScheduleDays.map((label, index) => ({ id: `day-${index + 1}`, label, active: true })),
    };
}

const state = buildDefaultState();

state.classes ||= [];
state.rooms ||= [];
state.subjects ||= [];
state.teachers ||= [];
state.mappings ||= [];
state.timetable ||= {};
state.savedTimetables ||= {};
state.currentStep ||= 1;
state.teacherDraftSubjects ||= [];
state.teacherDraftUnavailable ||= [];
state.editingTeacherId ||= null;
state.generationClassIds ||= [];
state.constraints ||= { breakPeriods: [3], defaultLabBlock: 3, maxFacultyConsecutive: 3, avoidLabFirstPeriod: true, avoidLabLastPeriod: true, avoidClassGaps: true, optimizerMode: 'greedy', optimizerPasses: 30 };
state.constraints.breakPeriods ||= [3];
state.constraints.defaultLabBlock ||= 3;
state.constraints.maxFacultyConsecutive ||= 3;
state.constraints.avoidLabFirstPeriod ??= true;
state.constraints.avoidLabLastPeriod ??= true;
state.constraints.avoidClassGaps ??= true;
state.constraints.optimizerMode ||= 'greedy';
state.constraints.optimizerPasses ||= 30;
state.scheduleDays ||= defaultScheduleDays.map((label, index) => ({ id: `day-${index + 1}`, label, active: true }));

const el = (id) => document.getElementById(id);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2, 9));

function saveState() {
    if (!stateHydrated) return;
    if (pendingSyncTimer) window.clearTimeout(pendingSyncTimer);
    pendingSyncTimer = window.setTimeout(() => {
        syncRequest = syncRequest
            .catch(() => {})
            .then(async () => {
                await apiClient.put('/timetable-builder-v2/state', { state: getExportPayload().state });
            })
            .catch((error) => {
                console.error('Timetable 2.0 sync failed:', error);
                showToast('Unable to sync Timetable Builder 2.0 to database right now.', 'error');
            });
    }, 220);
}

async function loadStateFromServer() {
    try {
        const notice = el('timetable-load-status');
        if (notice) notice.hidden = true;
        const response = await apiClient.get('/timetable-builder-v2/state', { onError: () => {} });
        syncImportedState(response?.state || {});
        return true;
    } catch (error) {
        console.error('Timetable 2.0 load failed:', error);
        const notice = el('timetable-load-status');
        if (notice) {
            notice.hidden = false;
            notice.replaceChildren();
            const message = document.createElement('p');
            message.textContent = 'The saved workspace could not be loaded. Saving remains disabled until it is available. Reload to retry; your saved timetable has not been changed.';
            const retry = document.createElement('button');
            retry.type = 'button'; retry.className = 'btn secondary'; retry.textContent = 'Reload workspace';
            retry.addEventListener('click', () => location.reload());
            notice.append(message, retry);
        }
        return false;
    }
}

async function refreshStateFromServer(successMessage = '') {
    const loaded = await loadStateFromServer();
    renderAll();
    stateHydrated = loaded;
    if (loaded && successMessage) showToast(successMessage);
}

function getClassLabel(cls) {
    return `${cls.name}${cls.section ? ` - ${cls.section}` : ''}`;
}

function getActiveDays() {
    return state.scheduleDays.filter((day) => day.active).map((day) => day.label.trim()).filter(Boolean);
}

function getBreakPeriods() {
    return [...state.constraints.breakPeriods].sort((a, b) => a - b);
}

function resetTeacherDraft(clearEdit = true) {
    state.teacherDraftSubjects = [];
    state.teacherDraftUnavailable = [];
    if (clearEdit) state.editingTeacherId = null;
}

function getExportPayload() {
    return {
        version: 1,
        exportedAt: new Date().toISOString(),
        app: 'erp-timetable-builder',
        state: {
            classes: state.classes,
            rooms: state.rooms,
            subjects: state.subjects,
            teachers: state.teachers,
            mappings: state.mappings,
            timetable: state.timetable,
            savedTimetables: state.savedTimetables,
            variants: state.variants,
            currentStep: state.currentStep,
            generationClassIds: state.generationClassIds,
            constraints: state.constraints,
            scheduleDays: state.scheduleDays,
        },
    };
}

function syncImportedState(payloadState) {
    state.variants = Array.isArray(payloadState.variants) ? payloadState.variants : [];
    const normalizedClasses = Array.isArray(payloadState.classes) ? payloadState.classes : [];
    const normalizedRooms = Array.isArray(payloadState.rooms) ? payloadState.rooms : [];
    const normalizedSubjects = Array.isArray(payloadState.subjects) ? payloadState.subjects : [];
    const normalizedTeachers = Array.isArray(payloadState.teachers) ? payloadState.teachers : [];
    const normalizedMappings = Array.isArray(payloadState.mappings) ? payloadState.mappings : [];

    state.classes = normalizedClasses.map((cls, index) => ({
        id: cls?.id || `import-class-${index + 1}`,
        name: cls?.name || `Class ${index + 1}`,
        section: cls?.section || '',
        periods: Math.max(1, Number(cls?.periods) || 6),
        size: Math.max(1, Number(cls?.size) || 40),
    }));

    state.rooms = normalizedRooms.map((room, index) => ({
        id: room?.id || `import-room-${index + 1}`,
        name: room?.name || `Room ${index + 1}`,
        type: ['classroom', 'lab', 'shared'].includes(room?.type) ? room.type : 'classroom',
        capacity: Math.max(1, Number(room?.capacity) || 40),
    }));

    state.subjects = normalizedSubjects.map((subject, index) => ({
        id: subject?.id || `import-subject-${index + 1}`,
        name: subject?.name || `Subject ${index + 1}`,
        type: subject?.type === 'lab' ? 'lab' : 'theory',
        priority: ['core', 'soft', 'flexible'].includes(subject?.priority) ? subject.priority : 'flexible',
        min: Math.max(1, Number(subject?.min) || 1),
        max: Math.max(1, Number(subject?.max) || Math.max(1, Number(subject?.min) || 1)),
        perDay: Math.max(1, Number(subject?.perDay) || 1),
        blockSize: Math.max(1, Number(subject?.blockSize) || (subject?.type === 'lab' ? 3 : 1)),
    }));

    state.teachers = normalizedTeachers.map((teacher, index) => ({
        id: teacher?.id || `import-teacher-${index + 1}`,
        name: teacher?.name || `Faculty ${index + 1}`,
        maxDay: Math.max(1, Number(teacher?.maxDay) || 6),
        expertise: Array.isArray(teacher?.expertise) ? [...new Set(teacher.expertise.filter(Boolean).map(value => state.subjects.find(subject => subject.id === value)?.name || value))] : [],
        unavailable: Array.isArray(teacher?.unavailable)
            ? teacher.unavailable
                .filter((slot) => slot && typeof slot.day === 'string')
                .map((slot) => ({ day: slot.day, period: Math.max(0, Number(slot.period) || 0) }))
            : [],
    }));

    state.mappings = normalizedMappings.map((mapping, index) => ({
        id: mapping?.id || `import-mapping-${index + 1}`,
        classId: mapping?.classId || '',
        subjectId: mapping?.subjectId || '',
        teacherId: mapping?.teacherId || '',
        roomId: mapping?.roomId || '',
        primary: mapping?.primary !== false,
    }));
    state.currentStep = Number(payloadState.currentStep) || 1;
    state.generationClassIds = Array.isArray(payloadState.generationClassIds) ? payloadState.generationClassIds : [];
    state.constraints = {
        breakPeriods: Array.isArray(payloadState.constraints?.breakPeriods) ? payloadState.constraints.breakPeriods : [3],
        defaultLabBlock: Number(payloadState.constraints?.defaultLabBlock) || 3,
        maxFacultyConsecutive: Number(payloadState.constraints?.maxFacultyConsecutive) || 3,
        avoidLabFirstPeriod: payloadState.constraints?.avoidLabFirstPeriod ?? true,
        avoidLabLastPeriod: payloadState.constraints?.avoidLabLastPeriod ?? true,
        avoidClassGaps: payloadState.constraints?.avoidClassGaps ?? true,
        optimizerMode: payloadState.constraints?.optimizerMode || 'greedy',
        optimizerPasses: Number(payloadState.constraints?.optimizerPasses) || 30,
    };
    state.scheduleDays = Array.isArray(payloadState.scheduleDays) && payloadState.scheduleDays.length
        ? payloadState.scheduleDays.map((day, index) => ({
            id: day?.id || `day-${index + 1}`,
            label: String(day?.label || `Day ${index + 1}`),
            active: day?.active !== false,
        }))
        : defaultScheduleDays.map((label, index) => ({ id: `day-${index + 1}`, label, active: true }));
    const activeDayLabels = state.scheduleDays.filter((day) => day.active).map((day) => day.label);
    const rawTimetable = payloadState.timetable && typeof payloadState.timetable === 'object' ? payloadState.timetable : {};
    state.timetable = {};
    state.savedTimetables = {};
    state.classes.forEach((cls) => {
        state.timetable[cls.id] = {};
        activeDayLabels.forEach((day) => {
            const rawRow = Array.isArray(rawTimetable?.[cls.id]?.[day]) ? rawTimetable[cls.id][day] : [];
            const normalizedRow = Array.from({ length: cls.periods }, (_, index) => {
                const slot = rawRow[index];
                if (!slot || typeof slot !== 'object') return null;
                return {
                    subjectId: slot.subjectId || '',
                    subjectName: slot.subjectName || '',
                    teacherId: slot.teacherId || '',
                    teacherName: slot.teacherName || '',
                    roomId: slot.roomId || '',
                    roomName: slot.roomName || '',
                };
            });
            state.timetable[cls.id][day] = normalizedRow;
        });
    });
    const rawSavedTimetables = payloadState.savedTimetables && typeof payloadState.savedTimetables === 'object' ? payloadState.savedTimetables : {};
    state.classes.forEach((cls) => {
        const saved = rawSavedTimetables[cls.id];
        if (!saved || typeof saved !== 'object') return;
        const savedWeek = saved.week && typeof saved.week === 'object' ? saved.week : {};
        state.savedTimetables[cls.id] = {
            savedAt: saved.savedAt || '',
            classLabel: saved.classLabel || getClassLabel(cls),
            week: {},
        };
        activeDayLabels.forEach((day) => {
            const rawRow = Array.isArray(savedWeek?.[day]) ? savedWeek[day] : [];
            state.savedTimetables[cls.id].week[day] = Array.from({ length: cls.periods }, (_, index) => rawRow[index] || null);
        });
    });
    resetTeacherDraft(true);
}

function exportStateToJson() {
    const payload = JSON.stringify(getExportPayload(), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    link.href = url;
    link.download = `timetable-builder-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Timetable setup exported as JSON.');
}

function importStateFromJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const rawText = String(reader.result || '').replace(/^\uFEFF/, '').trim();
            if (!rawText) {
                throw new Error('empty_file');
            }
            const parsed = JSON.parse(rawText);
            const payloadState = parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
            if (!payloadState || typeof payloadState !== 'object') {
                throw new Error('missing_state');
            }
            syncImportedState(payloadState);
            saveState();
            renderAll();
            showToast('JSON imported. You can continue editing now.');
        } catch (error) {
            console.error('Timetable JSON import failed:', error);
            showToast('Import failed. The file was read, but some timetable data could not be processed.', 'error');
        } finally {
            el('import-json-input').value = '';
        }
    };
    reader.onerror = () => {
        showToast('Unable to read the selected JSON file.', 'error');
        el('import-json-input').value = '';
    };
    reader.readAsText(file);
}

function setStep(step) {
    state.currentStep = step;
    document.querySelectorAll('.step').forEach((node) => {
        const nodeStep = Number(node.dataset.step);
        node.classList.toggle('active', nodeStep === step);
        node.classList.toggle('done', nodeStep < step);
    });
    document.querySelectorAll('.wizard-panel').forEach((node) => {
        node.classList.toggle('active', Number(node.dataset.panel) === step);
    });
    saveState();
}

function ensureTimetableForClass(cls) {
    if (!state.timetable[cls.id]) state.timetable[cls.id] = {};
    getActiveDays().forEach((day) => {
        if (!Array.isArray(state.timetable[cls.id][day]) || state.timetable[cls.id][day].length !== cls.periods) {
            state.timetable[cls.id][day] = Array(cls.periods).fill(null);
        }
    });
}

function parseUnavailability(value) {
    if (!value.trim()) return [];
    return value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((entry) => {
            const [day, period] = entry.split('-');
            return { day: day.trim(), period: Number(period) - 1 };
        })
        .filter((slot) => getActiveDays().includes(slot.day) && Number.isInteger(slot.period) && slot.period >= 0);
}

function hasDraftUnavailable(day, period) {
    return state.teacherDraftUnavailable.some((slot) => slot.day === day && slot.period === period);
}

function updateSummary() {
    el('summary-classes').textContent = state.classes.length;
    el('summary-rooms').textContent = state.rooms.length;
    el('summary-subjects').textContent = state.subjects.length;
    el('summary-faculty').textContent = state.teachers.length;
    el('summary-mappings').textContent = state.mappings.length;
}

function renderGenerateClassPicker() {
    const wrap = el('generate-class-picker');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!state.classes.length) {
        wrap.innerHTML = '<span style="color:#9db0ce">Add classes first to enable batch generation.</span>';
        return;
    }
    state.classes.forEach((cls) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `generate-chip${state.generationClassIds.includes(cls.id) ? ' active' : ''}`;
        chip.dataset.classGenId = cls.id;
        chip.textContent = getClassLabel(cls);
        wrap.appendChild(chip);
    });
}

function renderBreakPicker() {
    const wrap = el('break-period-picker');
    if (!wrap) return;
    wrap.innerHTML = '';
    const maxPeriods = Math.max(12, ...state.classes.map((cls) => cls.periods || 0));
    for (let period = 1; period <= maxPeriods; period += 1) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `period-chip${getBreakPeriods().includes(period) ? ' active' : ''}`;
        chip.dataset.breakPeriod = String(period);
        chip.textContent = `Break after ${period}th Period`;
        wrap.appendChild(chip);
    }
    const input = el('global-lab-block');
    if (input) input.value = state.constraints.defaultLabBlock;
    const maxConsecutiveInput = el('max-faculty-consecutive');
    if (maxConsecutiveInput) maxConsecutiveInput.value = state.constraints.maxFacultyConsecutive;
    const avoidLabFirst = el('avoid-lab-first');
    if (avoidLabFirst) avoidLabFirst.checked = state.constraints.avoidLabFirstPeriod;
    const avoidLabLast = el('avoid-lab-last');
    if (avoidLabLast) avoidLabLast.checked = state.constraints.avoidLabLastPeriod;
    const avoidClassGaps = el('avoid-class-gaps');
    if (avoidClassGaps) avoidClassGaps.checked = state.constraints.avoidClassGaps;
    const optimizerMode = el('optimizer-mode');
    if (optimizerMode) optimizerMode.value = state.constraints.optimizerMode || 'greedy';
    const optimizerPasses = el('optimizer-passes');
    if (optimizerPasses) optimizerPasses.value = state.constraints.optimizerPasses || 30;
}

function renderClasses() {
    const wrap = el('class-list');
    wrap.innerHTML = '';
    state.classes.forEach((cls) => {
        const node = document.createElement('div');
        node.className = 'item';
        node.innerHTML = `
            <div>
                <strong>${getClassLabel(cls)}</strong>
                <small>${cls.periods} periods/day • ${cls.size} students</small>
            </div>
            <button class="remove" data-kind="class" data-id="${cls.id}"><i class="ph ph-trash"></i></button>
        `;
        wrap.appendChild(node);
    });

    [el('class-select'), el('map-class')].forEach((selectNode, index) => {
        const previous = selectNode.value;
        selectNode.innerHTML = `<option value="">${index === 0 ? 'Select class' : 'Select class for mapping'}</option>`;
        state.classes.forEach((cls) => {
            const option = document.createElement('option');
            option.value = cls.id;
            option.textContent = getClassLabel(cls);
            selectNode.appendChild(option);
        });
        if (state.classes.some((cls) => cls.id === previous)) selectNode.value = previous;
    });
    state.generationClassIds = state.generationClassIds.filter((id) => state.classes.some((cls) => cls.id === id));
    if (!state.generationClassIds.length && state.classes.length) {
        state.generationClassIds = state.classes.map((cls) => cls.id);
    }
    renderGenerateClassPicker();
    renderBreakPicker();
    renderTeacherUnavailableBoard();
    renderVariants();
    updateSummary();
}

function renderRooms() {
    const wrap = el('room-list');
    wrap.innerHTML = '';
    state.rooms.forEach((room) => {
        const node = document.createElement('div');
        node.className = 'item';
        node.innerHTML = `
            <div>
                <strong>${room.name}</strong>
                <small>${room.type || 'classroom'} • capacity ${room.capacity}</small>
            </div>
            <button class="remove" data-kind="room" data-id="${room.id}"><i class="ph ph-trash"></i></button>
        `;
        wrap.appendChild(node);
    });

    const select = el('map-room');
    const previous = select.value;
    select.innerHTML = '<option value="">Auto-pick suitable classroom</option>';
    state.rooms.forEach((room) => {
        const option = document.createElement('option');
        option.value = room.id;
        option.textContent = `${room.name} (${room.type || 'classroom'}, cap ${room.capacity})`;
        select.appendChild(option);
    });
    if (state.rooms.some((room) => room.id === previous)) select.value = previous;
    const roomTypeInput = el('room-type');
    if (roomTypeInput) roomTypeInput.value ||= 'classroom';
    renderVariants();
    updateSummary();
}

function renderDayConfig() {
    const wrap = el('day-config-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    state.scheduleDays.forEach((day, index) => {
        const node = document.createElement('div');
        node.className = 'day-item';
        node.draggable = true;
        node.dataset.dayId = day.id;
        node.innerHTML = `
            <i class="ph ph-dots-six-vertical drag-handle" title="Drag to reorder"></i>
            <input class="day-toggle" type="checkbox" data-day-toggle="${day.id}" ${day.active ? 'checked' : ''}>
            <input class="day-input" type="text" value="${day.label}" data-day-input="${day.id}">
            <span class="day-pill">Day ${index + 1}</span>
        `;
        wrap.appendChild(node);
    });
}

function renderSubjects() {
    const wrap = el('sub-list');
    wrap.innerHTML = '';
    state.subjects.forEach((subject) => {
        const node = document.createElement('div');
        node.className = 'item';
        node.innerHTML = `
            <div>
                <strong>${subject.name}</strong>
                <small>${subject.type === 'lab' ? `Lab • ${subject.blockSize} continuous periods` : 'Theory'} • weekly min ${subject.min} • max ${subject.max} • per day ${subject.perDay}</small>
            </div>
            <button class="remove" data-kind="subject" data-id="${subject.id}"><i class="ph ph-trash"></i></button>
        `;
        wrap.appendChild(node);
    });

    const subjectSelect = el('map-subject');
    const previous = subjectSelect.value;
    subjectSelect.innerHTML = '<option value="">Select subject</option>';
    state.subjects.forEach((subject) => {
        const option = document.createElement('option');
        option.value = subject.id;
        option.textContent = subject.name;
        subjectSelect.appendChild(option);
    });
    if (state.subjects.some((subject) => subject.id === previous)) subjectSelect.value = previous;

    renderTeacherSubjectPicker();
    renderTeacherSubjectPreview();
    renderTeacherUnavailableBoard();
    renderVariants();
    updateSummary();
}

function renderTeacherSubjectPicker() {
    const wrap = el('teacher-subject-picker');
    wrap.innerHTML = '';
    if (!state.subjects.length) {
        wrap.innerHTML = '<span style="color:#9db0ce">Add subjects first to enable faculty subject selection.</span>';
        return;
    }
    state.subjects.forEach((subject) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `pick-chip${state.teacherDraftSubjects.includes(subject.id) ? ' active' : ''}`;
        chip.dataset.subjectId = subject.id;
        chip.textContent = subject.name;
        wrap.appendChild(chip);
    });
}

function renderTeacherSubjectPreview() {
    const wrap = el('teacher-subject-preview');
    wrap.innerHTML = '';
    state.teacherDraftSubjects
        .map((id) => state.subjects.find((subject) => subject.id === id))
        .filter(Boolean)
        .forEach((subject) => {
            const node = document.createElement('span');
            node.textContent = subject.name;
            wrap.appendChild(node);
        });
}

function renderTeacherEditStatus() {
    const status = el('teacher-edit-status');
    const button = el('add-teacher-btn');
    const cancelButton = el('cancel-teacher-edit-btn');
    if (!status || !button || !cancelButton) return;
    const editingTeacher = state.teachers.find((teacher) => teacher.id === state.editingTeacherId);
    if (editingTeacher) {
        status.innerHTML = `Editing <strong>${editingTeacher.name}</strong>. Update the name, subjects, daily load, or unavailable slots, then click <strong>Update Faculty</strong>.`;
        button.textContent = 'Update Faculty';
        cancelButton.style.display = 'inline-flex';
        return;
    }
    status.textContent = 'Create a faculty profile here. You can later edit the same faculty member and keep their subject expertise and blocked slots.';
    button.textContent = 'Add Faculty';
    cancelButton.style.display = 'none';
}

function renderTeacherUnavailableCount() {
    const note = el('teacher-unavailable-count');
    if (!note) return;
    const count = state.teacherDraftUnavailable.length;
    note.textContent = count
        ? `${count} unavailable slot${count === 1 ? '' : 's'} selected for this faculty member.`
        : 'No unavailable slots selected.';
}

function renderTeacherUnavailableBoard() {
    const wrap = el('teacher-unavailable-board');
    if (!wrap) return;
    wrap.innerHTML = '';
    const activeDays = getActiveDays();
    if (!activeDays.length) {
        wrap.innerHTML = '<span style="color:#9db0ce">Enable working days in Step 3 to configure unavailable slots.</span>';
        renderTeacherUnavailableCount();
        return;
    }
    const maxPeriods = Math.max(1, ...state.classes.map((cls) => cls.periods || 0), 8);
    activeDays.forEach((day) => {
        const row = document.createElement('div');
        row.className = 'slot-row';
        row.innerHTML = `<div class="slot-day-label">${day}</div>`;
        for (let period = 0; period < maxPeriods; period += 1) {
            const slot = document.createElement('button');
            slot.type = 'button';
            slot.className = `slot-box${hasDraftUnavailable(day, period) ? ' active' : ''}`;
            slot.dataset.unavailableDay = day;
            slot.dataset.unavailablePeriod = String(period);
            slot.textContent = `P${period + 1}`;
            row.appendChild(slot);
        }
        wrap.appendChild(row);
    });
    renderTeacherUnavailableCount();
}

function renderTeachers() {
    const wrap = el('teacher-list');
    wrap.innerHTML = '';
    state.teachers.forEach((teacher) => {
        const unavailableText = teacher.unavailable.length
            ? `${teacher.unavailable.length} blocked slot${teacher.unavailable.length === 1 ? '' : 's'}`
            : 'No blocked slots';
        const node = document.createElement('div');
        node.className = 'item';
        node.innerHTML = `
            <div>
                <strong>${teacher.name}</strong>
                <small>${teacher.expertise.join(', ')} • max ${teacher.maxDay}/day${teacher.unavailable.length ? ` • unavailable ${teacher.unavailable.map((slot) => `${slot.day}-${slot.period + 1}`).join(', ')}` : ''}</small>
            </div>
            <button class="remove" data-kind="teacher" data-id="${teacher.id}"><i class="ph ph-trash"></i></button>
        `;
        wrap.appendChild(node);
    });
    state.teachers.forEach((teacher, index) => {
        const node = wrap.children[index];
        if (!node) return;
        const unavailableText = teacher.unavailable.length
            ? `${teacher.unavailable.length} blocked slot${teacher.unavailable.length === 1 ? '' : 's'}`
            : 'No blocked slots';
        const detail = node.querySelector('small');
        if (detail) {
            detail.textContent = `${teacher.expertise.join(', ')} | max ${teacher.maxDay}/day | ${unavailableText}`;
            if (teacher.unavailable.length) {
                detail.textContent += ` | ${teacher.unavailable.map((slot) => `${slot.day} P${slot.period + 1}`).join(', ')}`;
            }
        }
        const removeButton = node.querySelector('.remove');
        if (removeButton) {
            const actions = document.createElement('div');
            actions.className = 'inline-actions';
            actions.innerHTML = `<button class="edit-btn" data-edit-teacher="${teacher.id}"><i class="ph ph-pencil-simple"></i> Edit</button>`;
            removeButton.remove();
            actions.appendChild(removeButton);
            node.appendChild(actions);
        }
    });
    renderTeacherOptions();
    renderTeacherEditStatus();
    renderTeacherUnavailableCount();
    renderVariants();
    updateSummary();
}

function renderConstraints() {
    renderBreakPicker();
}

function renderTeacherOptions() {
    const subjectId = el('map-subject').value;
    const subject = state.subjects.find((item) => item.id === subjectId);
    const select = el('map-teacher');
    const previous = select.value;
    select.innerHTML = '<option value="">Select faculty</option>';

    state.teachers
        .filter((teacher) => !subject || teacher.expertise.includes(subject.name))
        .forEach((teacher) => {
            const option = document.createElement('option');
            option.value = teacher.id;
            option.textContent = teacher.name;
            select.appendChild(option);
        });

    if ([...select.options].some((option) => option.value === previous)) {
        select.value = previous;
    }
}

function getAlternateFacultyNames(subjectName, primaryTeacherId) {
    return state.teachers
        .filter((teacher) => teacher.id !== primaryTeacherId && teacher.expertise.includes(subjectName))
        .map((teacher) => teacher.name);
}

function getGenerationReadinessForClass(classId) {
    const cls = state.classes.find((item) => item.id === classId);
    if (!cls) {
        return {
            classLabel: 'Unknown class',
            status: 'bad',
            items: ['This class record no longer exists. Remove it from the selected generation list and choose another class.'],
        };
    }

    const mappings = getMappingRowsForClass(classId);
    const items = [];

    if (!state.subjects.length) {
        items.push('No subjects exist yet. Go to Step 4 and add subjects before generating any timetable.');
    }
    if (!state.rooms.length) {
        items.push(`No classrooms or labs exist. Go to Step 2 and add at least one room for ${getClassLabel(cls)}.`);
    }
    if (!state.teachers.length) {
        items.push(`No faculty profiles exist. Go to Step 6 and add faculty with subject expertise for ${getClassLabel(cls)}.`);
    }
    if (!mappings.length) {
        items.push(`No mappings exist for ${getClassLabel(cls)}. In Step 7, add class-subject-faculty mappings for this class.`);
    }

    const mappedSubjectIds = new Set(mappings.map((mapping) => mapping.subjectId));
    const unmappedSubjects = state.subjects.filter((subject) => !mappedSubjectIds.has(subject.id));
    if (unmappedSubjects.length) {
        items.push(`Add mappings for ${getClassLabel(cls)} for these subjects: ${unmappedSubjects.map((subject) => subject.name).join(', ')}.`);
    }

    state.subjects.forEach((subject) => {
        const expertFaculty = state.teachers.filter((teacher) => teacher.expertise.includes(subject.name));
        if (!expertFaculty.length) {
            items.push(`No faculty can handle ${subject.name}. Go to Step 6 and assign ${subject.name} to at least one faculty member.`);
        }
    });

    if (state.rooms.length && !state.rooms.some((room) => room.capacity >= cls.size)) {
        items.push(`No room can hold ${getClassLabel(cls)} (${cls.size} students). Add a larger room in Step 2 or reduce class strength if it is incorrect.`);
    }

    const labSubjects = state.subjects.filter((subject) => subject.type === 'lab');
    if (labSubjects.length && !state.rooms.some((room) => ['lab', 'shared'].includes(room.type))) {
        items.push(`Lab subjects exist, but there is no lab-capable room. Add a Lab or Shared room in Step 2.`);
    }

    mappings.forEach((mapping) => {
        if (mapping.room && mapping.room.capacity < cls.size) {
            items.push(`${mapping.room.name} is too small for ${getClassLabel(cls)}. Pick a larger preferred room or leave room blank for auto-allocation.`);
        }
        if (mapping.subject.type === 'lab' && mapping.room && !['lab', 'shared'].includes(mapping.room.type)) {
            items.push(`${mapping.subject.name} is a lab subject but ${mapping.room.name} is not a lab room. Change the room type in Step 2 or choose another room in Step 7.`);
        }
    });

    return {
        classLabel: getClassLabel(cls),
        status: items.length ? 'warn' : 'good',
        items: items.length ? items : [`${getClassLabel(cls)} is ready. You can generate now.`],
    };
}

function renderGenerationAdvice() {
    const wrap = el('generation-advice');
    if (!wrap) return;
    wrap.innerHTML = '';
    const targetClassIds = state.generationClassIds.length ? state.generationClassIds : [el('class-select').value].filter(Boolean);
    if (!targetClassIds.length) {
        wrap.innerHTML = '<div class="issue">Select one or more classes in Step 7 to see exactly what is needed before generation.</div>';
        return;
    }

    targetClassIds.forEach((classId) => {
        const advice = getGenerationReadinessForClass(classId);
        const node = document.createElement('div');
        node.className = `issue ${advice.status === 'good' ? 'good' : 'warn'}`;
        node.innerHTML = `<strong>${advice.classLabel}</strong><span class="fix">${advice.items.join('<br>')}</span>`;
        wrap.appendChild(node);
    });
}

function renderMappings() {
    const wrap = el('mapping-list');
    wrap.innerHTML = '';
    state.mappings.forEach((mapping) => {
        const cls = state.classes.find((item) => item.id === mapping.classId);
        const subject = state.subjects.find((item) => item.id === mapping.subjectId);
        const teacher = state.teachers.find((item) => item.id === mapping.teacherId);
        const room = state.rooms.find((item) => item.id === mapping.roomId);
        const alternates = subject && teacher ? getAlternateFacultyNames(subject.name, teacher.id) : [];
        const node = document.createElement('div');
        node.className = 'mapping-item';
        node.innerHTML = `
            <div class="tag">${cls ? getClassLabel(cls) : 'Missing class'}</div>
            <div>${subject ? subject.name : 'Missing subject'}</div>
            <div>${teacher ? `${teacher.name} (Primary)` : 'Missing faculty'}${alternates.length ? `<br><small style="color:#9db0ce">Alternates: ${alternates.join(', ')}</small>` : ''}</div>
            <div>${room ? room.name : 'Any suitable classroom'}</div>
            <button class="remove" data-kind="mapping" data-id="${mapping.id}"><i class="ph ph-trash"></i></button>
        `;
        wrap.appendChild(node);
    });
    renderVariants();
    updateSummary();
    renderGenerationAdvice();
}

function getMappingRowsForClass(classId) {
    return state.mappings
        .map((mapping) => ({
            ...mapping,
            subject: state.subjects.find((item) => item.id === mapping.subjectId),
            teacher: state.teachers.find((item) => item.id === mapping.teacherId),
            room: state.rooms.find((item) => item.id === mapping.roomId),
        }))
        .filter((mapping) => mapping.classId === classId && mapping.subject && mapping.teacher);
}

function roomBusy(roomId, classId, day, period) {
    return Object.entries(state.timetable).some(([otherClassId, week]) => otherClassId !== classId && week?.[day]?.[period]?.roomId === roomId);
}

function teacherBusy(teacherId, classId, day, period) {
    return Object.entries(state.timetable).some(([otherClassId, week]) => otherClassId !== classId && week?.[day]?.[period]?.teacherId === teacherId);
}

function teacherDailyLoad(teacherId, day) {
    let count = 0;
    Object.values(state.timetable).forEach((week) => {
        week?.[day]?.forEach((slot) => {
            if (slot?.teacherId === teacherId) count += 1;
        });
    });
    return count;
}

function getClassSubjectCount(classId, subjectId) {
    let count = 0;
    getActiveDays().forEach((day) => {
        state.timetable[classId]?.[day]?.forEach((slot) => {
            if (slot?.subjectId === subjectId) count += 1;
        });
    });
    return count;
}

function getClassSubjectCountForDay(classId, subjectId, day) {
    return (state.timetable[classId]?.[day] || []).filter((slot) => slot?.subjectId === subjectId).length;
}

function teacherConsecutiveLoad(teacherId, day, period) {
    const allPeriods = [];
    Object.values(state.timetable).forEach((week) => {
        if (!week?.[day]) return;
        week[day].forEach((slot, idx) => {
            if (slot?.teacherId === teacherId) allPeriods.push(idx);
        });
    });
    allPeriods.push(period);
    const sorted = [...new Set(allPeriods)].sort((a, b) => a - b);
    let best = 1;
    let run = 1;
    for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i] === sorted[i - 1] + 1) {
            run += 1;
            best = Math.max(best, run);
        } else {
            run = 1;
        }
    }
    return best;
}

function classHasGap(weekRow) {
    const teachingSlots = weekRow.map((slot, idx) => (!getBreakPeriods().includes(idx + 1) && slot ? idx : null)).filter((idx) => idx !== null);
    if (teachingSlots.length < 2) return false;
    const first = teachingSlots[0];
    const last = teachingSlots[teachingSlots.length - 1];
    for (let idx = first; idx <= last; idx += 1) {
        if (!getBreakPeriods().includes(idx + 1) && !weekRow[idx]) return true;
    }
    return false;
}

function getPreferredPeriods(classInfo, subject) {
    const periods = Array.from({ length: classInfo.periods }, (_, index) => index)
        .filter((period) => !getBreakPeriods().includes(period + 1));
    if (!periods.length) return [];
    const midpoint = Math.ceil(periods.length / 2);
    const morning = periods.slice(0, midpoint);
    const afternoon = periods.slice(midpoint);
    if (subject.type === 'lab') return periods;
    if (subject.priority === 'core') return [...morning, ...afternoon];
    if (subject.priority === 'soft') return [...afternoon, ...morning];
    return periods;
}

function shuffleArray(items) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
}

function createEmptyTimetableSnapshot(classIds, activeDays) {
    const snapshot = JSON.parse(JSON.stringify(state.timetable || {}));
    classIds.forEach((classId) => {
        const cls = state.classes.find((item) => item.id === classId);
        if (!cls) return;
        snapshot[classId] ||= {};
        activeDays.forEach((day) => {
            snapshot[classId][day] = Array(cls.periods).fill(null);
        });
    });
    return snapshot;
}

function getSortedMappingsForClass(classId, randomized = false) {
    const mappings = getMappingRowsForClass(classId);
    const priorityWeight = { core: 3, flexible: 2, soft: 1 };
    const sorted = [...mappings].sort((a, b) => {
        const priorityDiff = (priorityWeight[b.subject.priority || 'flexible'] || 0) - (priorityWeight[a.subject.priority || 'flexible'] || 0);
        if (priorityDiff !== 0) return priorityDiff;
        return b.subject.min - a.subject.min;
    });
    return randomized ? shuffleArray(sorted) : sorted;
}

function fillScheduleForClass(classId, activeDays, randomized = false) {
    const cls = state.classes.find((item) => item.id === classId);
    if (!cls) return;
    const mappings = getSortedMappingsForClass(classId, randomized);
    mappings.forEach((mapping) => {
        let remaining = mapping.subject.min - getClassSubjectCount(classId, mapping.subject.id);
        while (remaining > 0) {
            let placed = false;
            const candidateDays = randomized ? shuffleArray(activeDays) : activeDays;
            for (const day of candidateDays) {
                const basePeriods = getPreferredPeriods(cls, mapping.subject);
                const candidatePeriods = randomized
                    ? [...shuffleArray(basePeriods.slice(0, Math.ceil(basePeriods.length / 2))), ...shuffleArray(basePeriods.slice(Math.ceil(basePeriods.length / 2)))]
                    : basePeriods;
                for (const period of candidatePeriods) {
                    const result = canPlaceMapping(cls, mapping, day, period);
                    if (!result.ok) continue;
                    const blockSize = result.blockSize || 1;
                    for (let idx = 0; idx < blockSize; idx += 1) {
                        state.timetable[cls.id][day][period + idx] = {
                            subjectId: mapping.subject.id,
                            subjectName: mapping.subject.name,
                            teacherId: mapping.teacher.id,
                            teacherName: mapping.teacher.name,
                            roomId: result.room.id,
                            roomName: result.room.name,
                        };
                    }
                    remaining -= blockSize;
                    placed = true;
                    break;
                }
                if (placed) break;
            }
            if (!placed) break;
        }
    });
}

function scoreScheduleForClasses(classIds, activeDays) {
    let score = 0;
    classIds.forEach((classId) => {
        const cls = state.classes.find((item) => item.id === classId);
        if (!cls) return;
        const mappings = getMappingRowsForClass(classId);
        mappings.forEach((mapping) => {
            const placed = getClassSubjectCount(classId, mapping.subject.id);
            score += Math.min(placed, mapping.subject.min) * 100;
            if (placed < mapping.subject.min) score -= (mapping.subject.min - placed) * 180;
            if (placed > mapping.subject.max) score -= (placed - mapping.subject.max) * 140;
            activeDays.forEach((day) => {
                const row = state.timetable[classId]?.[day] || [];
                row.forEach((slot, periodIndex) => {
                    if (!slot || slot.subjectId !== mapping.subject.id) return;
                    const preferredPeriods = getPreferredPeriods(cls, mapping.subject);
                    const preferredHalf = preferredPeriods.slice(0, Math.ceil(preferredPeriods.length / 2));
                    if (mapping.subject.priority === 'core' && preferredHalf.includes(periodIndex)) score += 12;
                    if (mapping.subject.priority === 'soft' && !preferredHalf.includes(periodIndex)) score += 12;
                });
                if (classHasGap(row)) score -= 30;
            });
        });
        const freePenalty = activeDays.reduce((sum, day) => {
            const row = state.timetable[classId]?.[day] || [];
            return sum + row.filter((slot, index) => !slot && !getBreakPeriods().includes(index + 1)).length;
        }, 0);
        score -= freePenalty * 2;
    });
    return score;
}

function generateGreedySchedule(validClassIds, activeDays) {
    state.timetable = createEmptyTimetableSnapshot(validClassIds, activeDays);
    validClassIds.forEach((classId) => fillScheduleForClass(classId, activeDays, false));
}

function generateOptimizedSchedule(validClassIds, activeDays) {
    const originalTimetable = JSON.parse(JSON.stringify(state.timetable || {}));
    const passes = Math.max(5, Math.min(200, Number(state.constraints.optimizerPasses) || 30));
    let bestScore = -Infinity;
    let bestSnapshot = null;

    for (let pass = 0; pass < passes; pass += 1) {
        state.timetable = createEmptyTimetableSnapshot(validClassIds, activeDays);
        const classOrder = pass === 0 ? [...validClassIds] : shuffleArray(validClassIds);
        classOrder.forEach((classId) => fillScheduleForClass(classId, activeDays, true));
        const score = scoreScheduleForClasses(validClassIds, activeDays);
        if (score > bestScore) {
            bestScore = score;
            bestSnapshot = JSON.parse(JSON.stringify(state.timetable));
        }
    }

    state.timetable = bestSnapshot || createEmptyTimetableSnapshot(validClassIds, activeDays);
    if (!bestSnapshot) {
        state.timetable = originalTimetable;
        generateGreedySchedule(validClassIds, activeDays);
    }
}

function findRoomForSlot(classInfo, mapping, day, period) {
    const subjectType = mapping.subject?.type || 'theory';
    if (mapping.roomId) {
        const fixed = state.rooms.find((room) => room.id === mapping.roomId);
        if (!fixed || fixed.capacity < classInfo.size || roomBusy(fixed.id, classInfo.id, day, period)) return null;
        if (subjectType === 'lab' && !['lab', 'shared'].includes(fixed.type)) return null;
        return fixed;
    }
    return state.rooms.find((room) => {
        if (room.capacity < classInfo.size || roomBusy(room.id, classInfo.id, day, period)) return false;
        if (subjectType === 'lab') return ['lab', 'shared'].includes(room.type);
        return ['classroom', 'shared'].includes(room.type);
    }) || null;
}

function canPlaceMapping(classInfo, mapping, day, period) {
    const week = state.timetable[classInfo.id];
    if (!week || week[day][period]) return { ok: false, reason: 'slot filled' };

    const { subject, teacher } = mapping;
    if (!teacher.expertise.includes(subject.name)) return { ok: false, reason: 'faculty expertise missing' };
    const blockSize = subject.type === 'lab' ? (subject.blockSize || state.constraints.defaultLabBlock || 3) : 1;
    const breakPeriods = getBreakPeriods();

    if (breakPeriods.includes(period + 1)) return { ok: false, reason: 'break period' };
    if (subject.type === 'lab') {
        if (state.constraints.avoidLabFirstPeriod && period === 0) return { ok: false, reason: 'lab first period avoided' };
        if (period + blockSize > classInfo.periods) return { ok: false, reason: 'lab block exceeds day' };
        if (state.constraints.avoidLabLastPeriod && period + blockSize === classInfo.periods) return { ok: false, reason: 'lab last period avoided' };
        for (let idx = 0; idx < blockSize; idx += 1) {
            const currentPeriod = period + idx;
            if (week[day][currentPeriod]) return { ok: false, reason: 'lab slot filled' };
            if (breakPeriods.includes(currentPeriod + 1)) return { ok: false, reason: 'lab crosses break' };
            if ((teacher.unavailable || []).some((slot) => slot.day === day && slot.period === currentPeriod)) return { ok: false, reason: 'faculty unavailable' };
            if (teacherBusy(teacher.id, classInfo.id, day, currentPeriod)) return { ok: false, reason: 'faculty busy' };
        }
    }

    if (getClassSubjectCount(classInfo.id, subject.id) + blockSize > subject.max) return { ok: false, reason: 'subject max reached' };
    if (getClassSubjectCountForDay(classInfo.id, subject.id, day) + blockSize > subject.perDay) return { ok: false, reason: 'subject daily cap reached' };
    if (teacherBusy(teacher.id, classInfo.id, day, period)) return { ok: false, reason: 'faculty busy' };
    if (teacher.maxDay && teacherDailyLoad(teacher.id, day) + blockSize > teacher.maxDay) return { ok: false, reason: 'faculty daily load reached' };
    const occupied = new Set();
    Object.values(state.timetable).forEach((w) => (w[day] || []).forEach((s, i) => { if (s?.teacherId === teacher.id) occupied.add(i); }));
    for (let i = 0; i < blockSize; i++) occupied.add(period + i);
    let run = 0;
    for (let i = 0; i <= Math.max(...occupied); i++) {
        run = occupied.has(i) ? run + 1 : 0;
        if (run > state.constraints.maxFacultyConsecutive) return { ok: false, reason: 'faculty consecutive limit reached' };
    }
    if ((teacher.unavailable || []).some((slot) => slot.day === day && slot.period === period)) return { ok: false, reason: 'faculty unavailable' };

    const row = week[day];
    if (row[period - 1]?.subjectId === subject.id || row[period + blockSize]?.subjectId === subject.id) {
        return { ok: false, reason: 'adjacent same subject' };
    }

    const room = findRoomForSlot(classInfo, mapping, day, period);
    if (!room) return { ok: false, reason: 'no classroom available' };
    if (subject.type === 'lab') {
        for (let idx = 0; idx < blockSize; idx += 1) {
            if (roomBusy(room.id, classInfo.id, day, period + idx)) return { ok: false, reason: 'room busy in lab block' };
        }
    }
    if (state.constraints.avoidClassGaps) {
        const simulated = [...week[day]];
        for (let idx = 0; idx < blockSize; idx += 1) simulated[period + idx] = { subjectId: subject.id };
        if (classHasGap(simulated)) return { ok: false, reason: 'class gap avoided' };
    }
    return { ok: true, room, blockSize };
}

function cloneWeek(week = {}, cls) {
    const output = {};
    getActiveDays().forEach((day) => {
        const row = Array.isArray(week?.[day]) ? week[day] : [];
        output[day] = Array.from({ length: cls.periods }, (_, index) => {
            const slot = row[index];
            return slot ? { ...slot } : null;
        });
    });
    return output;
}

function getSavedOrCurrentWeek(cls) {
    ensureTimetableForClass(cls);
    const saved = state.savedTimetables[cls.id];
    const isSaved = saved && JSON.stringify(cloneWeek(saved.week, cls)) === JSON.stringify(cloneWeek(state.timetable[cls.id], cls));
    return { week: state.timetable[cls.id], savedAt: isSaved ? saved.savedAt : '', isSaved: Boolean(isSaved) };
}

async function saveGeneratedTimetable(classIds = []) {
    const ids = classIds.length ? classIds : [el('class-select').value].filter(Boolean);
    const validIds = ids.filter((classId) => state.classes.some((cls) => cls.id === classId));
    if (!validIds.length) {
        showToast('Select a class-section before saving the generated timetable.', 'error');
        return false;
    }
    const issues = validateTimetable(state.timetable, validIds);
    if (issues.length) { showToast(`Cannot save: ${issues[0]}`, 'error'); return false; }
    state.savedTimetables ||= {};
    const savedAt = new Date().toISOString();
    validIds.forEach((classId) => {
        const cls = state.classes.find((item) => item.id === classId);
        ensureTimetableForClass(cls);
        state.savedTimetables[classId] = {
            savedAt,
            classLabel: getClassLabel(cls),
            week: cloneWeek(state.timetable[classId], cls),
        };
    });
    try { await persistWorkspace(); } catch (error) { showToast('Save failed. Please retry.', 'error'); return false; }
    renderGrid();
    return true;
}

function periodStartTime(periodIndex) {
    return `${String(9 + periodIndex).padStart(2, '0')}00`;
}

function periodLabel(periodIndex) {
    return `${String(9 + periodIndex).padStart(2, '0')}:00`;
}

function subjectColor(subjectName = '') {
    const palette = ['#b7e7a8', '#f97316', '#ef4444', '#4f46e5', '#dbeafe', '#f8c59a', '#a3e635', '#94a3b8', '#22c55e', '#06b6d4'];
    const hash = [...String(subjectName)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return palette[hash % palette.length];
}

function renderMiniMonth(monthOffset = 0) {
    const base = new Date();
    const first = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
    const monthName = first.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first.getDay(); i += 1) cells.push('<td></td>');
    for (let day = 1; day <= daysInMonth; day += 1) {
        const active = day === base.getDate() && first.getMonth() === base.getMonth() && first.getFullYear() === base.getFullYear();
        cells.push(`<td class="${active ? 'active' : ''}">${day}</td>`);
    }
    while (cells.length % 7 !== 0) cells.push('<td></td>');
    const rows = [];
    for (let index = 0; index < cells.length; index += 7) rows.push(`<tr>${cells.slice(index, index + 7).join('')}</tr>`);
    return `
        <div class="scheduler-month">
            <h5>${monthName}</h5>
            <table class="mini-calendar">
                <thead><tr><th>S</th><th>M</th><th>T</th><th>W</th><th>T</th><th>F</th><th>S</th></tr></thead>
                <tbody>${rows.join('')}</tbody>
            </table>
        </div>
    `;
}

function renderGrid() {
    const classId = el('class-select').value;
    const wrap = el('grid');
    wrap.innerHTML = '';
    if (!classId) {
        wrap.innerHTML = '<div style="padding:18px;color:#9db0ce">Choose a class to preview the generated timetable.</div>';
        return;
    }

    const cls = state.classes.find((item) => item.id === classId);
    if (!cls) return;
    ensureTimetableForClass(cls);
    const activeDays = getActiveDays();
    const { week, savedAt, isSaved } = getSavedOrCurrentWeek(cls);
    const gridColumns = `76px repeat(${Math.max(activeDays.length, 1)}, minmax(130px, 1fr))`;
    const headerCells = activeDays.map((day, index) => `<div class="scheduler-day-head ${index === 3 ? 'today' : ''}">${day}</div>`).join('');
    const schedulerRows = Array.from({ length: cls.periods }, (_, periodIndex) => {
        const cells = activeDays.map((day) => {
            const slot = week?.[day]?.[periodIndex];
            if (getBreakPeriods().includes(periodIndex + 1)) {
                return '<div class="scheduler-cell"><div class="scheduler-event break"><strong>Break</strong></div></div>';
            }
            if (!slot) {
                return '<div class="scheduler-cell"><div class="scheduler-event free">Free</div></div>';
            }
            return `
                <div class="scheduler-cell">
                    <div class="scheduler-event" style="background:${subjectColor(slot.subjectName)}">
                        <strong>${slot.subjectName}</strong>
                        <span>${slot.teacherName || 'Faculty not assigned'}</span>
                        <span>${slot.roomName || 'Room not assigned'}</span>
                        <span>P${periodIndex + 1} | ${periodLabel(periodIndex)}</span>
                    </div>
                </div>
            `;
        }).join('');
        return `
            <div class="scheduler-row" style="grid-template-columns:${gridColumns}">
                <div class="scheduler-time">${periodStartTime(periodIndex)}</div>
                ${cells}
            </div>
        `;
    }).join('');

    wrap.innerHTML = `
        <div class="scheduler-shell">
            <div class="scheduler-top">
                <div class="scheduler-title"><i class="ph ph-caret-left"></i> Scheduler <small>| First Look</small></div>
                <div class="scheduler-nav"><button type="button">&lsaquo;</button><button type="button">&rsaquo;</button></div>
            </div>
            <div class="scheduler-tools">
                <button class="scheduler-tab">Day View</button>
                <button class="scheduler-tab active">Week View</button>
                <button class="scheduler-tab">Month View</button>
                <button class="scheduler-tab">Agenda View</button>
                <label><input type="checkbox" checked> Show Weekend</label>
                <input class="scheduler-search" type="search" placeholder="Search in timetable..." aria-label="Search timetable">
            </div>
            <div class="scheduler-body">
                <aside class="scheduler-sidebar">
                    <h4>Calendar</h4>
                    ${renderMiniMonth(0)}
                    ${renderMiniMonth(1)}
                    ${renderMiniMonth(2)}
                    <div class="scheduler-status">
                        <strong>${getClassLabel(cls)}</strong><br>
                        ${cls.periods} periods/day | ${activeDays.length} active days | ${cls.size} students<br>
                        ${isSaved ? `Saved: ${new Date(savedAt).toLocaleString()}` : 'Not saved yet. Click Save Generated Timetable.'}
                    </div>
                </aside>
                <section class="scheduler-grid">
                    <div class="scheduler-days" style="grid-template-columns:${gridColumns}">
                        <div class="scheduler-day-head">Local</div>
                        ${headerCells}
                    </div>
                    ${schedulerRows || '<div class="scheduler-empty">No active days configured.</div>'}
                </section>
            </div>
        </div>
    `;
    el('constraint-chip').textContent = `${getClassLabel(cls)} | ${isSaved ? 'saved timetable loaded' : 'generated preview not saved'} | ${cls.periods} periods/day | ${activeDays.length} active days | ${cls.size} students`;
    return;

    const table = document.createElement('table');
    table.innerHTML = `
        <thead>
            <tr>
                <th>Day / Period</th>
                ${Array.from({ length: cls.periods }, (_, index) => `<th>P${index + 1}</th>`).join('')}
            </tr>
        </thead>
    `;

    const tbody = document.createElement('tbody');
    activeDays.forEach((day) => {
        const row = document.createElement('tr');
        row.innerHTML = `<th>${day}</th>`;
        state.timetable[cls.id][day].forEach((slot, index) => {
            const cell = document.createElement('td');
            if (getBreakPeriods().includes(index + 1)) {
                cell.innerHTML = '<span style="color:#fde68a">Break</span>';
            } else {
                cell.innerHTML = slot
                ? `<div class="slot"><strong>${slot.subjectName}</strong><span class="meta">${slot.teacherName}</span><span class="meta">${slot.roomName}</span></div>`
                : '<span style="color:#6f86a8">Free / not assigned</span>';
            }
            row.appendChild(cell);
        });
        tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    el('constraint-chip').textContent = `${getClassLabel(cls)} • ${cls.periods} periods/day • ${activeDays.length} active days • ${cls.size} students`;
}

function renderIssues(classId) {
    const wrap = el('issues');
    wrap.innerHTML = '';
    if (!classId) {
        wrap.innerHTML = '<div class="issue">Pick a class to inspect schedule issues.</div>';
        return;
    }
    if (!getActiveDays().length) {
        wrap.innerHTML = '<div class="issue bad">No active working days configured.<span class="fix">Suggested fix: Go to Step 3 and enable at least one day in the cycle.</span></div>';
        return;
    }

    const cls = state.classes.find((item) => item.id === classId);
    const mappings = getMappingRowsForClass(classId);
    const issues = [];

    if (!mappings.length) {
        issues.push({
            type: 'bad',
            text: 'No faculty mappings exist for this class, so the generator has nothing clear to schedule.',
            fix: 'Add at least one class-subject-faculty mapping in this step before generating again.',
        });
    }

    mappings.forEach((mapping) => {
        const alternateFaculty = getAlternateFacultyNames(mapping.subject.name, mapping.teacher.id);
        const placed = getClassSubjectCount(classId, mapping.subject.id);
        if (placed < mapping.subject.min) {
            issues.push({
                type: 'bad',
                text: `${mapping.subject.name} is below minimum hours for ${getClassLabel(cls)} (${placed}/${mapping.subject.min}).`,
                fix: alternateFaculty.length
                    ? `Primary faculty is ${mapping.teacher.name}. If needed, alternate faculty available for ${mapping.subject.name}: ${alternateFaculty.join(', ')}.`
                    : `Increase available room/teacher slots or reduce constraints so ${mapping.subject.name} can be placed more often.`,
            });
        }
        if (mapping.room && mapping.room.capacity < cls.size) {
            issues.push({
                type: 'warn',
                text: `${mapping.room.name} is smaller than the class strength (${mapping.room.capacity}/${cls.size}).`,
                fix: alternateFaculty.length
                    ? `Choose a larger room, or keep ${mapping.teacher.name} as primary and use alternate faculty like ${alternateFaculty.join(', ')} if rescheduling is needed.`
                    : 'Choose a larger preferred room, or leave room blank so the engine can auto-pick another classroom.',
            });
        }
        if (mapping.subject.type === 'lab' && mapping.room && !['lab', 'shared'].includes(mapping.room.type)) {
            issues.push({
                type: 'warn',
                text: `${mapping.subject.name} is a lab subject, but ${mapping.room.name} is not marked as a lab-capable room.`,
                fix: alternateFaculty.length
                    ? `Move the lab to a lab-capable room. Primary faculty is ${mapping.teacher.name}; other faculty who can also handle ${mapping.subject.name}: ${alternateFaculty.join(', ')}.`
                    : 'Change the room type to Lab/Shared in Step 2 or remap this subject to a lab room.',
            });
        }
        if (!mapping.teacher.expertise.includes(mapping.subject.name)) {
            issues.push({
                type: 'warn',
                text: `${mapping.teacher.name} is mapped to ${mapping.subject.name}, but that subject is not in their selected expertise.`,
                fix: alternateFaculty.length
                    ? `Keep ${mapping.teacher.name} as primary only if needed. Alternate faculty available for ${mapping.subject.name}: ${alternateFaculty.join(', ')}.`
                    : 'Update faculty subject selection in Step 6 or map this class-subject to another teacher.',
            });
        }
        if (mapping.subject.priority === 'core') {
            issues.push({
                type: 'good',
                text: `${mapping.subject.name} is marked as a core subject and will be prioritized into morning slots where possible.`,
                fix: 'If you want this subject to be schedulable any time, change its timing preference in Step 4 to Flexible.',
            });
        }
        if (mapping.subject.priority === 'soft') {
            issues.push({
                type: 'good',
                text: `${mapping.subject.name} is marked as a soft subject and will be pushed toward afternoon slots where possible.`,
                fix: 'If afternoon slots become too crowded, change this subject timing preference to Flexible in Step 4.',
            });
        }
        if (mapping.subject.type === 'lab' && (mapping.subject.blockSize || state.constraints.defaultLabBlock || 3) < 2) {
            issues.push({
                type: 'warn',
                text: `${mapping.subject.name} is marked as a lab but its continuous block size is too small.`,
                fix: alternateFaculty.length
                    ? `Open Step 4 and increase the lab block size. If ${mapping.teacher.name} is unavailable, ${alternateFaculty.join(', ')} can still handle the subject once the lab block is valid.`
                    : 'Open Step 4 and set the lab continuous periods to 3 or another valid block length.',
            });
        }
    });

    if (getBreakPeriods().length) {
        issues.push({
            type: 'good',
            text: `Breaks are configured after ${getBreakPeriods().map((period) => `${period}th Period`).join(', after ')}.`,
            fix: 'If the break timing is wrong, adjust it in Step 5 before regenerating.',
        });
    }

    issues.push({
        type: 'good',
        text: state.constraints.optimizerMode === 'optimized'
            ? `AI-based timetable optimization is enabled with ${state.constraints.optimizerPasses} search passes.`
            : 'Greedy mode is enabled for faster timetable generation.',
        fix: state.constraints.optimizerMode === 'optimized'
            ? 'If generation is taking longer than you want, reduce optimization passes or switch back to Greedy in Step 5.'
            : 'If you want a better overall fit across classes, rooms, and faculty, switch to Constraint Optimization in Step 5.',
    });

    daysLoop:
    for (const day of getActiveDays()) {
        const row = state.timetable[classId]?.[day];
        if (row && classHasGap(row)) {
            issues.push({
                type: 'warn',
                text: `${getClassLabel(cls)} has an internal free gap on ${day}.`,
                fix: 'Relax the class-gap rule in Step 5, or adjust mappings and faculty availability to compact the day.',
            });
            break daysLoop;
        }
    }

    if (!issues.length) {
        issues.push({
            type: 'good',
            text: 'No major schedule problems detected for this class.',
            fix: 'You can still fine-tune subject limits or faculty availability if you want a different pattern.',
        });
    }

    issues.forEach((issue) => {
        const node = document.createElement('div');
        node.className = `issue ${issue.type}`;
        node.innerHTML = `${issue.text}<span class="fix">Suggested fix: ${issue.fix}</span>`;
        wrap.appendChild(node);
    });
}

function buildTimetableExportTable(classId) {
    const cls = state.classes.find((item) => item.id === classId);
    if (!cls) return '';
    const activeDays = getActiveDays();
    const { week } = getSavedOrCurrentWeek(cls);
    const header = Array.from({ length: cls.periods }, (_, index) => `<th>Period ${index + 1}</th>`).join('');
    const body = activeDays.map((day) => {
        const cells = (week?.[day] || Array(cls.periods).fill(null)).map((slot, index) => {
            if (getBreakPeriods().includes(index + 1)) {
                return '<td>Break</td>';
            }
            if (!slot) {
                return '<td>Free / not assigned</td>';
            }
            return `<td><strong>${slot.subjectName}</strong><br>${slot.teacherName}<br>${slot.roomName}</td>`;
        }).join('');
        return `<tr><th>${day}</th>${cells}</tr>`;
    }).join('');
    return `
        <h2>${getClassLabel(cls)} Timetable</h2>
        <p>${cls.periods} periods/day | ${activeDays.length} active days | ${cls.size} students</p>
        <table border="1">
            <thead><tr><th>Day / Period</th>${header}</tr></thead>
            <tbody>${body}</tbody>
        </table>
    `;
}

function exportCurrentTimetableToExcel() {
    const classId = el('class-select').value;
    if (!classId) {
        showToast('Select a preview class before exporting.', 'error');
        return;
    }
    const tableHtml = buildTimetableExportTable(classId);
    if (!tableHtml) {
        showToast('No timetable available for export.', 'error');
        return;
    }
    const html = `
        <html>
        <head><meta charset="utf-8"></head>
        <body>${tableHtml}</body>
        </html>
    `;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const cls = state.classes.find((item) => item.id === classId);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(getClassLabel(cls) || 'timetable').replace(/[^\w-]+/g, '_')}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Timetable exported to Excel.');
}

function printCurrentTimetable() {
    const classId = el('class-select').value;
    if (!classId) {
        showToast('Select a preview class before printing.', 'error');
        return;
    }
    const tableHtml = buildTimetableExportTable(classId);
    if (!tableHtml) {
        showToast('No timetable available to print.', 'error');
        return;
    }
    const printWindow = window.open('', '_blank', 'width=1200,height=900');
    if (!printWindow) {
        showToast('Unable to open print window. Please allow pop-ups for this page.', 'error');
        return;
    }
    printWindow.document.write(`
        <html>
        <head>
            <title>Timetable Print</title>
            <style>
                body{font-family:Arial,sans-serif;padding:24px;color:#111}
                h2{margin-bottom:8px}
                p{margin-top:0;margin-bottom:18px;color:#444}
                table{width:100%;border-collapse:collapse}
                th,td{border:1px solid #888;padding:10px;vertical-align:top;text-align:left}
                th{background:#f1f5f9}
            </style>
        </head>
        <body>${tableHtml}</body>
        </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
}

async function persistWorkspace() {
    if (!stateHydrated) throw new Error('Workspace has not loaded');
    window.clearTimeout(pendingSyncTimer);
    const payload = JSON.parse(JSON.stringify(getExportPayload().state));
    syncRequest = syncRequest.catch(() => {}).then(() => apiClient.put('/timetable-builder-v2/state', { state: payload }));
    await syncRequest;
}

// Replay every occupied slot through the same placement rules, then check totals.
function validateTimetable(candidate, requiredIds) {
    const original = state.timetable;
    const avoidGaps = state.constraints.avoidClassGaps;
    const issues = [];
    // Keep other classes as occupied resources, but validate only the requested batch.
    state.timetable = candidate;
    state.timetable = createEmptyTimetableSnapshot(requiredIds, getActiveDays());
    state.constraints.avoidClassGaps = false;
    try {
        for (const cls of state.classes.filter(cls => requiredIds.includes(cls.id))) {
            for (const day of getActiveDays()) {
                const row = candidate[cls.id]?.[day] || [];
                if (avoidGaps && classHasGap(row)) issues.push(`${getClassLabel(cls)}: class gaps on ${day}`);
                for (let period = 0; period < cls.periods; period++) {
                    const slot = row[period];
                    if (!slot) continue;
                    const mapping = getMappingRowsForClass(cls.id).find(m => m.subjectId === slot.subjectId && m.teacherId === slot.teacherId && (!m.roomId || m.roomId === slot.roomId));
                    if (!mapping) { issues.push('A scheduled assignment no longer has a mapping'); continue; }
                    const result = canPlaceMapping(cls, { ...mapping, roomId: slot.roomId }, day, period);
                    const block = result.blockSize || 1;
                    if (!result.ok) { issues.push(`${getClassLabel(cls)} ${day} P${period + 1}: ${result.reason}`); continue; }
                    if (!Array.from({length: block}, (_, i) => row[period + i]).every(s => s?.subjectId === slot.subjectId && s?.teacherId === slot.teacherId && s?.roomId === slot.roomId)) {
                        issues.push('Incomplete lab block'); continue;
                    }
                    for (let i = 0; i < block; i++) state.timetable[cls.id][day][period + i] = row[period + i];
                    period += block - 1;
                }
            }
        }
        for (const id of requiredIds) {
            const mappings = getMappingRowsForClass(id);
            if (!mappings.length) issues.push('Selected class has no subject mappings');
            for (const m of mappings) {
                if (getClassSubjectCount(id, m.subjectId) < m.subject.min) issues.push(`${m.subject.name}: weekly minimum ${m.subject.min} was not met`);
            }
        }
    } finally { state.timetable = original; state.constraints.avoidClassGaps = avoidGaps; }
    return [...new Set(issues)];
}

function renderVariants() {
    const picker = el('variant-select');
    const selected = picker.value;
    picker.replaceChildren(new Option('Choose a saved variant', ''));
    state.variants.forEach(v => picker.add(new Option(`${v.name} • ${new Date(v.createdAt).toLocaleString()}`, v.id)));
    if (state.variants.some(v => v.id === selected)) picker.value = selected;
}

function variantSignature(timetable) {
    return JSON.stringify(Object.keys(timetable).sort().map(id => [id,
        Object.keys(timetable[id]).sort().map(day => [day, timetable[id][day].map(slot => slot ? [slot.subjectId, slot.teacherId, slot.roomId] : null)])]));
}

let generating = false;
let cancelGeneration = false;
async function generateTimetable() {
    if (generating || !stateHydrated) return;
    const count = Number(el('variant-count').value);
    const ids = state.generationClassIds.length ? [...state.generationClassIds] : [el('class-select').value].filter(Boolean);
    if (!Number.isSafeInteger(count) || count < 1) { showToast('Enter a positive whole number of variants.', 'error'); return; }
    if (!getActiveDays().length || !ids.length || ids.some(id => !getMappingRowsForClass(id).length)) {
        showToast('Choose working days and classes with subject/faculty mappings.', 'error'); return;
    }
    generating = true;
    cancelGeneration = false;
    const original = structuredClone(state.timetable);
    const signatures = new Set(state.variants.map(v => variantSignature(v.timetable)));
    let created = 0;
    let lastIssues = [];
    el('auto-btn').disabled = true;
    const controls = [...document.querySelectorAll('button:not(#cancel-generation-btn), input, select')].filter(node => !node.disabled);
    controls.forEach(node => { node.disabled = true; });
    el('cancel-generation-btn').hidden = false;
    try {
        for (let attempt = 0; attempt < Math.max(100, count * 100) && created < count && !cancelGeneration; attempt++) {
            state.timetable = original;
            state.timetable = createEmptyTimetableSnapshot(ids, getActiveDays());
            shuffleArray(ids).forEach(id => fillScheduleForClass(id, getActiveDays(), true));
            lastIssues = validateTimetable(state.timetable, ids);
            const signature = variantSignature(state.timetable);
            if (!lastIssues.length && !signatures.has(signature)) {
                signatures.add(signature);
                state.variants.push({ id: uuid(), name: `Variant ${state.variants.length + 1}`, createdAt: new Date().toISOString(), classIds: ids, timetable: structuredClone(state.timetable) });
                created++;
            }
            if (attempt % 10 === 0) {
                el('variant-status').textContent = `Found ${created} of ${count} distinct valid variants; attempt ${attempt + 1}.`;
                await new Promise(resolve => window.setTimeout(resolve, 0));
            }
        }
        state.timetable = created ? structuredClone(state.variants.at(-1).timetable) : original;
        renderGrid(); renderVariants(); renderIssues(el('class-select').value);
        await persistWorkspace();
        el('variant-status').textContent = `Saved ${created} new distinct valid variant(s). ${created < count ? 'Search limit reached; more variants may not exist. ' + (lastIssues[0] || '') : 'Choose a variant to preview, then save it as the timetable.'}`;
        showToast(created ? `${created} valid variant(s) saved to database.` : 'No new valid variants found. Review constraints or try again.', created ? 'success' : 'error');
    } catch (error) { showToast('Unable to save variants. Retry saving before leaving the page.', 'error'); }
    finally { generating = false; controls.forEach(node => { node.disabled = false; }); el('auto-btn').disabled = false; el('cancel-generation-btn').hidden = true; }
}

function clearCurrentTimetable() {
    const classId = el('class-select').value;
    const cls = state.classes.find((item) => item.id === classId);
    if (!cls) return;
    ensureTimetableForClass(cls);
    getActiveDays().forEach((day) => {
        state.timetable[cls.id][day] = Array(cls.periods).fill(null);
    });
    delete state.savedTimetables[classId];
    saveState();
    renderGrid();
    renderIssues(classId);
}

function removeEntity(kind, id) {
    if (kind === 'class') {
        state.classes = state.classes.filter((item) => item.id !== id);
        state.mappings = state.mappings.filter((item) => item.classId !== id);
        state.generationClassIds = state.generationClassIds.filter((classId) => classId !== id);
        delete state.timetable[id];
        delete state.savedTimetables[id];
    }
    if (kind === 'room') {
        state.rooms = state.rooms.filter((item) => item.id !== id);
        state.mappings = state.mappings.filter((item) => item.roomId !== id);
    }
    if (kind === 'subject') {
        const removedSubjectName = state.subjects.find((item) => item.id === id)?.name;
        state.subjects = state.subjects.filter((item) => item.id !== id);
        state.mappings = state.mappings.filter((item) => item.subjectId !== id);
        if (removedSubjectName) {
            state.teachers = state.teachers.map((teacher) => ({
                ...teacher,
                expertise: teacher.expertise.filter((name) => name !== removedSubjectName),
            }));
        }
        state.teacherDraftSubjects = state.teacherDraftSubjects.filter((subjectId) => subjectId !== id);
    }
    if (kind === 'teacher') {
        state.teachers = state.teachers.filter((item) => item.id !== id);
        state.mappings = state.mappings.filter((item) => item.teacherId !== id);
        if (state.editingTeacherId === id) {
            resetTeacherDraft(true);
            el('teacher-name').value = '';
            el('teacher-maxday').value = 6;
        }
    }
    if (kind === 'mapping') {
        state.mappings = state.mappings.filter((item) => item.id !== id);
    }

    saveState();
    renderAll();
}

function renderAll() {
    renderClasses();
    renderRooms();
    renderDayConfig();
    renderSubjects();
    renderConstraints();
    renderTeachers();
    renderTeacherUnavailableBoard();
    renderMappings();
    renderGenerationAdvice();
    renderTeacherOptions();
    renderGrid();
    renderIssues(el('class-select').value);
    setStep(state.currentStep || 1);
}

function beginTeacherEdit(teacherId) {
    const teacher = state.teachers.find((item) => item.id === teacherId);
    if (!teacher) return;
    state.editingTeacherId = teacher.id;
    el('teacher-name').value = teacher.name;
    el('teacher-maxday').value = teacher.maxDay;
    state.teacherDraftSubjects = teacher.expertise
        .map((expertiseName) => state.subjects.find((subject) => subject.name === expertiseName)?.id)
        .filter(Boolean);
    state.teacherDraftUnavailable = [...(teacher.unavailable || [])];
    renderTeacherSubjectPicker();
    renderTeacherSubjectPreview();
    renderTeacherUnavailableBoard();
    renderTeachers();
    setStep(6);
}

el('add-class-btn').addEventListener('click', () => {
    const name = el('class-name').value.trim();
    const section = el('class-section').value.trim();
    const periodsStr = el('class-periods').value.trim();
    const sizeStr = el('class-size').value.trim();
    const periods = Number(periodsStr);
    const size = Number(sizeStr);
    if (!name || isNaN(periods) || periods < 1 || isNaN(size) || size < 1) {
        showToast('Please enter a valid class name, periods (1+), and student strength (1+).', 'error');
        return;
    }
    state.classes.push({ id: uuid(), name, section, periods, size });
    saveState();
    renderClasses();
    el('class-name').value = '';
    el('class-section').value = '';
    showToast('Class added.');
});

el('add-room-btn').addEventListener('click', () => {
    const name = el('room-name').value.trim();
    const type = el('room-type').value;
    const capacityStr = el('room-capacity').value.trim();
    const capacity = Number(capacityStr);
    if (!name || isNaN(capacity) || capacity < 1) {
        showToast('Please enter a valid classroom name and capacity (1+).', 'error');
        return;
    }
    state.rooms.push({ id: uuid(), name, type, capacity });
    saveState();
    renderRooms();
    el('room-name').value = '';
    showToast('Classroom added.');
});

el('add-sub-btn').addEventListener('click', () => {
    const name = el('sub-name').value.trim();
    const type = el('sub-type').value;
    const priority = el('sub-priority').value;
    const minStr = el('sub-min').value.trim();
    const maxStr = el('sub-max').value.trim();
    const perDayStr = el('sub-perday').value.trim();
    const blockSizeStr = el('sub-block').value.trim();
    const min = Number(minStr);
    const max = Number(maxStr);
    const perDay = Number(perDayStr);
    const blockSize = Number(blockSizeStr) || state.constraints.defaultLabBlock || 3;
    if (!name || isNaN(min) || min < 1 || isNaN(max) || max < 1 || min > max || isNaN(perDay) || perDay < 1 || isNaN(blockSize) || blockSize < 1) {
        showToast('Please enter valid subject details with min >=1, max >= min, per day >=1, block size >=1.', 'error');
        return;
    }
    state.subjects.push({ id: uuid(), name, type, priority, min, max, perDay, blockSize: type === 'lab' ? blockSize : 1 });
    saveState();
    renderSubjects();
    el('sub-name').value = '';
    el('sub-type').value = 'theory';
    el('sub-priority').value = 'flexible';
    showToast('Subject added.');
});

el('add-teacher-btn').addEventListener('click', () => {
    const name = el('teacher-name').value.trim();
    const unavailable = [...state.teacherDraftUnavailable];
    const maxDayStr = el('teacher-maxday').value.trim();
    const maxDay = Number(maxDayStr);
    const expertise = state.teacherDraftSubjects
        .map((subjectId) => state.subjects.find((subject) => subject.id === subjectId)?.name)
        .filter(Boolean);

    if (!name || isNaN(maxDay) || maxDay < 1 || !expertise.length) {
        showToast('Please enter a valid faculty name, daily load (1+), and select one or more subjects.', 'error');
        return;
    }

    const editingTeacher = state.teachers.find((teacher) => teacher.id === state.editingTeacherId);
    if (editingTeacher) {
        editingTeacher.name = name;
        editingTeacher.unavailable = unavailable;
        editingTeacher.maxDay = maxDay;
        editingTeacher.expertise = expertise;
    } else {
        state.teachers.push({ id: uuid(), name, unavailable, maxDay, expertise });
    }
    resetTeacherDraft(true);
    saveState();
    renderTeachers();
    renderTeacherSubjectPicker();
    renderTeacherSubjectPreview();
    renderTeacherUnavailableBoard();
    el('teacher-name').value = '';
    el('teacher-maxday').value = 6;
    showToast(editingTeacher ? 'Faculty updated.' : 'Faculty added.');
});

el('add-mapping-btn').addEventListener('click', () => {
    const classId = el('map-class').value;
    const subjectId = el('map-subject').value;
    const teacherId = el('map-teacher').value;
    const roomId = el('map-room').value;

    if (!classId || !subjectId || !teacherId) {
        showToast('Select class, subject, and faculty.', 'error');
        return;
    }

    const subject = state.subjects.find((item) => item.id === subjectId);
    const teacher = state.teachers.find((item) => item.id === teacherId);
    if (!subject || !teacher || !teacher.expertise.includes(subject.name)) {
        showToast('Selected faculty is not configured for this subject.', 'error');
        return;
    }

    const exists = state.mappings.some((mapping) => mapping.classId === classId && mapping.subjectId === subjectId);
    if (exists) {
        showToast('This class already has a mapping for the selected subject.', 'error');
        return;
    }

    const alternateFaculty = getAlternateFacultyNames(subject.name, teacher.id);
    state.mappings.push({ id: uuid(), classId, subjectId, teacherId, roomId, primary: true });
    saveState();
    renderMappings();
    showToast(alternateFaculty.length ? `Primary faculty set. Alternate faculty available: ${alternateFaculty.join(', ')}.` : 'Primary faculty mapping added.');
});

el('preset-weekdays-btn').addEventListener('click', () => {
    state.scheduleDays = defaultScheduleDays.map((label, index) => ({ id: `day-${index + 1}`, label, active: true }));
    saveState();
    renderDayConfig();
    renderGrid();
    renderIssues(el('class-select').value);
    showToast('Day cycle reset to Monday-Sunday.');
});

el('preset-cycle-btn').addEventListener('click', () => {
    state.scheduleDays = defaultScheduleDays.map((_, index) => ({ id: `day-${index + 1}`, label: `Day ${index + 1}`, active: true }));
    saveState();
    renderDayConfig();
    renderGrid();
    renderIssues(el('class-select').value);
    showToast('Day cycle switched to Day 1-Day 7.');
});

el('map-subject').addEventListener('change', renderTeacherOptions);
el('class-select').addEventListener('change', () => {
    renderGrid();
    renderIssues(el('class-select').value);
});
el('auto-btn').addEventListener('click', generateTimetable);
el('save-generated-btn').addEventListener('click', async () => {
    if (await saveGeneratedTimetable(state.generationClassIds.length ? state.generationClassIds : [])) showToast('Generated timetable saved for the selected class-section.');
});
el('clear-btn').addEventListener('click', clearCurrentTimetable);
el('export-excel-btn').addEventListener('click', exportCurrentTimetableToExcel);
el('print-timetable-btn').addEventListener('click', printCurrentTimetable);
el('seed-demo-btn').addEventListener('click', async () => {
    if (!window.confirm('Load multi-class demo timetable data into Timetable Builder 2.0? This will replace the current Timetable 2.0 working set.')) return;
    const result = await apiClient.post('/timetable-builder-v2/seed-demo', {});
    await refreshStateFromServer(result.message || 'Demo timetable data seeded.');
});
el('cleanup-demo-btn').addEventListener('click', async () => {
    if (!window.confirm('Remove the Timetable Builder 2.0 demo dataset and its demo lesson plans?')) return;
    const result = await apiClient.delete('/timetable-builder-v2/cleanup-demo');
    await refreshStateFromServer(result.message || 'Demo timetable data cleaned.');
});
el('reset-all-btn').addEventListener('click', async () => {
    if (!window.confirm('Clear the full Timetable Builder 2.0 database state for this institute?')) return;
    await apiClient.delete('/timetable-builder-v2/state');
    syncImportedState(buildDefaultState());
    renderAll();
    showToast('Timetable Builder 2.0 reset from database.');
});
el('cancel-teacher-edit-btn').addEventListener('click', () => {
    resetTeacherDraft(true);
    el('teacher-name').value = '';
    el('teacher-maxday').value = 6;
    renderTeacherSubjectPicker();
    renderTeacherSubjectPreview();
    renderTeacherUnavailableBoard();
    renderTeachers();
});
el('export-json-btn').addEventListener('click', exportStateToJson);
el('import-json-btn').addEventListener('click', () => el('import-json-input').click());
el('import-json-input').addEventListener('change', (event) => {
    importStateFromJson(event.target.files?.[0]);
});

document.querySelectorAll('[data-next-step]').forEach((node) => {
    node.addEventListener('click', () => setStep(Number(node.dataset.nextStep)));
});
document.querySelectorAll('[data-prev-step]').forEach((node) => {
    node.addEventListener('click', () => setStep(Number(node.dataset.prevStep)));
});
document.querySelectorAll('.step').forEach((node) => {
    node.addEventListener('click', () => setStep(Number(node.dataset.step)));
});

document.addEventListener('click', (event) => {
    const removeButton = event.target.closest('.remove');
    if (removeButton) {
        removeEntity(removeButton.dataset.kind, removeButton.dataset.id);
        return;
    }

    const editTeacherButton = event.target.closest('[data-edit-teacher]');
    if (editTeacherButton) {
        beginTeacherEdit(editTeacherButton.dataset.editTeacher);
        return;
    }

    const chip = event.target.closest('.pick-chip');
    if (chip) {
        const subjectId = chip.dataset.subjectId;
        if (state.teacherDraftSubjects.includes(subjectId)) {
            state.teacherDraftSubjects = state.teacherDraftSubjects.filter((id) => id !== subjectId);
        } else {
            state.teacherDraftSubjects.push(subjectId);
        }
        renderTeacherSubjectPicker();
        renderTeacherSubjectPreview();
        return;
    }

    const breakChip = event.target.closest('.period-chip');
    if (breakChip) {
        const period = Number(breakChip.dataset.breakPeriod);
        if (state.constraints.breakPeriods.includes(period)) {
            state.constraints.breakPeriods = state.constraints.breakPeriods.filter((value) => value !== period);
        } else {
            state.constraints.breakPeriods.push(period);
        }
        saveState();
        renderBreakPicker();
        renderGrid();
        renderIssues(el('class-select').value);
        return;
    }

    const generateChip = event.target.closest('.generate-chip');
    if (generateChip) {
        const classId = generateChip.dataset.classGenId;
        if (state.generationClassIds.includes(classId)) {
            state.generationClassIds = state.generationClassIds.filter((id) => id !== classId);
        } else {
            state.generationClassIds.push(classId);
        }
        saveState();
        renderGenerateClassPicker();
        renderGenerationAdvice();
    }
});

document.addEventListener('change', (event) => {
    const toggle = event.target.closest('[data-day-toggle]');
    if (toggle) {
        const day = state.scheduleDays.find((item) => item.id === toggle.dataset.dayToggle);
        if (day) {
            day.active = toggle.checked;
            saveState();
            renderGrid();
            renderIssues(el('class-select').value);
        }
        return;
    }

    const avoidLabFirst = event.target.closest('#avoid-lab-first');
    if (avoidLabFirst) {
        state.constraints.avoidLabFirstPeriod = avoidLabFirst.checked;
        saveState();
        renderIssues(el('class-select').value);
        return;
    }

    const avoidLabLast = event.target.closest('#avoid-lab-last');
    if (avoidLabLast) {
        state.constraints.avoidLabLastPeriod = avoidLabLast.checked;
        saveState();
        renderIssues(el('class-select').value);
        return;
    }

    const avoidClassGaps = event.target.closest('#avoid-class-gaps');
    if (avoidClassGaps) {
        state.constraints.avoidClassGaps = avoidClassGaps.checked;
        saveState();
        renderIssues(el('class-select').value);
        return;
    }

    const optimizerMode = event.target.closest('#optimizer-mode');
    if (optimizerMode) {
        state.constraints.optimizerMode = optimizerMode.value;
        saveState();
        renderGenerationAdvice();
        renderIssues(el('class-select').value);
    }
});

document.addEventListener('input', (event) => {
    const input = event.target.closest('[data-day-input]');
    if (input) {
        const day = state.scheduleDays.find((item) => item.id === input.dataset.dayInput);
        if (day) {
            day.label = input.value;
            saveState();
            renderGrid();
            renderIssues(el('class-select').value);
        }
    }

    const labBlockInput = event.target.closest('#global-lab-block');
    if (labBlockInput) {
        state.constraints.defaultLabBlock = Math.max(2, Number(labBlockInput.value) || 3);
        saveState();
        renderIssues(el('class-select').value);
    }

    const maxConsecutiveInput = event.target.closest('#max-faculty-consecutive');
    if (maxConsecutiveInput) {
        state.constraints.maxFacultyConsecutive = Math.max(1, Number(maxConsecutiveInput.value) || 3);
        saveState();
        renderIssues(el('class-select').value);
    }

    const optimizerPassesInput = event.target.closest('#optimizer-passes');
    if (optimizerPassesInput) {
        state.constraints.optimizerPasses = Math.max(5, Math.min(200, Number(optimizerPassesInput.value) || 30));
        saveState();
        renderGenerationAdvice();
        renderIssues(el('class-select').value);
    }
});

let draggingDayId = null;
let unavailableDragMode = null;
document.addEventListener('dragstart', (event) => {
    const item = event.target.closest('.day-item');
    if (!item) return;
    draggingDayId = item.dataset.dayId;
    item.classList.add('dragging');
});

document.addEventListener('dragend', (event) => {
    const item = event.target.closest('.day-item');
    if (!item) return;
    item.classList.remove('dragging');
    draggingDayId = null;
});

document.addEventListener('dragover', (event) => {
    const item = event.target.closest('.day-item');
    if (!item || !draggingDayId || item.dataset.dayId === draggingDayId) return;
    event.preventDefault();
});

document.addEventListener('drop', (event) => {
    const item = event.target.closest('.day-item');
    if (!item || !draggingDayId || item.dataset.dayId === draggingDayId) return;
    event.preventDefault();
    const fromIndex = state.scheduleDays.findIndex((day) => day.id === draggingDayId);
    const toIndex = state.scheduleDays.findIndex((day) => day.id === item.dataset.dayId);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = state.scheduleDays.splice(fromIndex, 1);
    state.scheduleDays.splice(toIndex, 0, moved);
    saveState();
    renderDayConfig();
    renderGrid();
    renderIssues(el('class-select').value);
});

function toggleDraftUnavailable(day, period, forceMode = null) {
    const exists = hasDraftUnavailable(day, period);
    const mode = forceMode || (exists ? 'remove' : 'add');
    if (mode === 'add' && !exists) {
        state.teacherDraftUnavailable.push({ day, period });
    }
    if (mode === 'remove' && exists) {
        state.teacherDraftUnavailable = state.teacherDraftUnavailable.filter((slot) => !(slot.day === day && slot.period === period));
    }
}

document.addEventListener('mousedown', (event) => {
    const slot = event.target.closest('.slot-box');
    if (!slot) return;
    const day = slot.dataset.unavailableDay;
    const period = Number(slot.dataset.unavailablePeriod);
    unavailableDragMode = hasDraftUnavailable(day, period) ? 'remove' : 'add';
    toggleDraftUnavailable(day, period, unavailableDragMode);
    renderTeacherUnavailableBoard();
    event.preventDefault();
});

document.addEventListener('mouseover', (event) => {
    if (!unavailableDragMode) return;
    const slot = event.target.closest('.slot-box');
    if (!slot) return;
    const day = slot.dataset.unavailableDay;
    const period = Number(slot.dataset.unavailablePeriod);
    toggleDraftUnavailable(day, period, unavailableDragMode);
    renderTeacherUnavailableBoard();
});

document.addEventListener('mouseup', () => {
    unavailableDragMode = null;
});

async function bootstrapTimetableBuilder2() {
    await refreshStateFromServer();
    renderVariants();
}

bootstrapTimetableBuilder2();

el('cancel-generation-btn').addEventListener('click', () => { cancelGeneration = true; });

el('variant-select').addEventListener('change', () => {
    const variant = state.variants.find(v => v.id === el('variant-select').value);
    if (!variant) return;
    const issues = validateTimetable(variant.timetable, variant.classIds);
    if (issues.length) { showToast(`Variant no longer satisfies current constraints: ${issues[0]}`, 'error'); return; }
    state.timetable = structuredClone(variant.timetable);
    state.generationClassIds = [...variant.classIds];
    saveState(); renderGrid(); renderGenerateClassPicker(); renderIssues(el('class-select').value);
});
el('load-live-btn').addEventListener('click', async () => {
    try {
        const live = await apiClient.get('/timetable-builder-v2/live-data');
        for (const key of ['classes', 'subjects', 'teachers', 'mappings']) {
            for (const item of live[key] || []) {
                const existing = state[key].find(existing => existing.id === item.id);
                if (!existing) state[key].push(item);
                else if (key === 'teachers') {
                    existing.name = item.name;
                    existing.expertise = [...new Set([...existing.expertise, ...item.expertise])];
                }
                else if (key === 'classes') existing.size = item.size;
            }
        }
        renderAll(); await persistWorkspace();
        showToast('Current school classes, faculty, subjects and recorded assignments imported. Set rooms and weekly requirements before generating.');
    } catch (error) { showToast('Unable to import current school data.', 'error'); }
});
