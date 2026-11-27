import { apiClient, apiFetch, initThemeSwitcher } from './common/common.js';

function showLoader() { document.getElementById('loader').classList.remove('hidden'); }
function hideLoader() { document.getElementById('loader').classList.add('hidden'); }

function showToast(message, isError = false) {
    const t = document.getElementById('toast');
    t.textContent = message;
    t.style.backgroundColor = isError ? '#ef4444' : '#10b981';
    t.classList.remove('hidden');
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 3000);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

let globalCourses = [];
let currentAcademicYear = '';
const examDraftKey = 'mastering-exams-draft';
function readDraft() {
    try { return JSON.parse(sessionStorage.getItem(examDraftKey) || '{}'); } catch { return {}; }
}
function saveDraft() {
    try {
        const draft = readDraft();
        const course = document.getElementById('me-course').value;
        const names = draft.year === currentAcademicYear ? (draft.names || {}) : {};
        if (course) names[course] = document.getElementById('me-new-exam-name').value;
        sessionStorage.setItem(examDraftKey, JSON.stringify({ year: currentAcademicYear, course, names }));
    } catch { /* Storage can be disabled; editing still works. */ }
}

document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('me-add-exam-form').addEventListener('submit', (event) => {
        event.preventDefault();
        examsEngine.addExam();
    });
    document.getElementById('me-new-exam-name').addEventListener('input', saveDraft);
    document.getElementById('me-default-panel').addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = document.getElementById('me-default-save');
        button.disabled = true;
        try { await examsEngine.setTotalPapers(document.getElementById('me-default-papers').value); }
        finally { button.disabled = false; }
    });
    examsEngine.updateCourseGuidance();
    await loadInitialData();
    const draft = readDraft();
    if (draft.year === currentAcademicYear && globalCourses.includes(draft.course)) {
        document.getElementById('me-course').value = draft.course;
        await examsEngine.loadExams(draft.course);
    }
    document.getElementById('me-course')?.addEventListener('change', (e) => examsEngine.changeCourse ? examsEngine.changeCourse(e.target.value) : examsEngine.loadExams(e.target.value));
    document.getElementById('me-exam-search')?.addEventListener('input', () => examsEngine.renderExamList());

    initThemeSwitcher();
    const themeFabToggle = document.getElementById('themeFabToggle');
    const themeFabPanel = document.getElementById('themeFabPanel');
    if (themeFabToggle && themeFabPanel) {
        themeFabToggle.addEventListener('click', () => themeFabPanel.classList.toggle('hidden'));
        document.addEventListener('click', (event) => {
            if (!themeFabPanel.contains(event.target) && !themeFabToggle.contains(event.target)) {
                themeFabPanel.classList.add('hidden');
            }
        });
    }
});

async function fetchAPI(url, options = {}) {
    const method = options.method || 'GET';
    if (method === 'GET') {
        // An editor must use the persisted configuration, not a stale offline snapshot.
        const response = await apiFetch(url, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Unable to load exam configuration');
        return data;
    }
    if (method === 'POST') return await apiClient.post(url, options.body ? JSON.parse(options.body) : {});
    if (method === 'PUT') return await apiClient.put(url, options.body ? JSON.parse(options.body) : {});
    if (method === 'DELETE') return await apiClient.delete(url);
    return await apiClient.get(url);
}

function openModal({ title, message, confirmText = 'Confirm', danger = false, input = false, inputValue = '', inputPlaceholder = '', validateInput = null }) {
    const backdrop = document.getElementById('me-modal-backdrop');
    const titleEl = document.getElementById('me-modal-title');
    const messageEl = document.getElementById('me-modal-message');
    const inputEl = document.getElementById('me-modal-input');
    const confirmBtn = document.getElementById('me-modal-confirm');
    const cancelBtn = document.getElementById('me-modal-cancel');

    titleEl.textContent = title;
    messageEl.textContent = message;
    confirmBtn.textContent = confirmText;
    confirmBtn.classList.toggle('btn-danger', danger);
    confirmBtn.classList.toggle('btn-primary', !danger);
    inputEl.classList.toggle('hidden', !input);
    inputEl.value = inputValue;
    inputEl.placeholder = inputPlaceholder;
    const feedback = document.createElement('p');
    feedback.className = 'me-field-feedback';
    feedback.setAttribute('role', 'status');
    inputEl.after(feedback);
    const validate = () => {
        const error = input && validateInput ? validateInput(inputEl.value.trim()) : '';
        feedback.textContent = error || '';
        confirmBtn.disabled = Boolean(error);
        inputEl.setAttribute('aria-invalid', String(Boolean(error)));
        return !error;
    };
    inputEl.oninput = validate;
    validate();
    backdrop.classList.remove('hidden');

    return new Promise((resolve) => {
        const cleanup = (result) => {
            backdrop.classList.add('hidden');
            confirmBtn.onclick = null;
            cancelBtn.onclick = null;
            backdrop.onclick = null;
            inputEl.onkeydown = null;
            inputEl.oninput = null;
            confirmBtn.disabled = false;
            feedback.remove();
            resolve(result);
        };

        confirmBtn.onclick = () => { if (validate()) cleanup(input ? inputEl.value.trim() : true); };
        cancelBtn.onclick = () => cleanup(false);
        backdrop.onclick = (event) => {
            if (event.target === backdrop) cleanup(false);
        };
        inputEl.onkeydown = (event) => {
            if (event.key === 'Enter' && validate()) { event.preventDefault(); cleanup(inputEl.value.trim()); }
        };
        if (input) inputEl.focus();
    });
}

async function loadInitialData() {
    showLoader();
    try {
        const data = await fetchAPI('/exams/courses');
        globalCourses = data.courses || [];
        currentAcademicYear = data.current_academic_year || '';

        const courseSelect = document.getElementById('me-course');
        if (courseSelect) {
            courseSelect.innerHTML = '<option value="">Select Course</option>' + globalCourses
                .map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
                .join('');
        }
        document.getElementById('me-current-year-label').innerHTML = `<i class="ph ph-calendar"></i> ${escapeHtml(currentAcademicYear || '---')}`;
        examsEngine.updateSummary();
    } catch (e) {
        showToast(e.message, true);
    } finally {
        hideLoader();
    }
}

const examsEngine = {
    selectedExam: null,
    exams: [],
    papersByExam: new Map(),
    subjectOptions: new Set(),
    dirty: false,
    draggedExamIndex: null,
    totalPapers: 0,
    addingExam: false,
    loadVersion: 0,

    updateCourseGuidance: function(loading = false) {
        const course = document.getElementById('me-course').value;
        document.getElementById('me-course-guidance').classList.toggle('hidden', Boolean(course));
        ['me-new-exam-name', 'me-add-exam-btn', 'me-exam-search', 'me-default-papers', 'me-default-save'].forEach(id => {
            document.getElementById(id).disabled = !course || loading;
        });
        document.getElementById('me-new-exam-name').placeholder = course ? 'Name (e.g. Mid-Term 1)' : 'Select a course above to add an exam';
        document.getElementById('me-default-description').textContent = !course
            ? 'Select a course to set its default number of papers.'
            : this.totalPapers ? `Default for ${course}: ${this.totalPapers} papers per exam`
            : `Set the default number of papers for ${course} before configuring subjects.`;
    },

    updateSummary: function() {
        const course = document.getElementById('me-course')?.value || '---';
        const configuredCount = Array.from(this.papersByExam.values()).filter(papers => this.isConfiguredPaperSet(papers)).length;

        document.getElementById('me-summary-course').textContent = course || '---';
        document.getElementById('me-summary-exams').textContent = String(this.exams.length || 0);
        document.getElementById('me-summary-papers').textContent = this.totalPapers ? String(this.totalPapers) : '---';
        document.getElementById('me-summary-configured').textContent = String(configuredCount || 0);
        document.getElementById('me-exam-count').textContent = String(this.exams.length || 0);
        const totalLabel = document.getElementById('me-total-papers-label');
        if (totalLabel) totalLabel.textContent = this.totalPapers ? String(this.totalPapers) : '---';
        const totalSelect = document.getElementById('me-default-papers');
        if (totalSelect) totalSelect.value = this.totalPapers ? String(this.totalPapers) : '';
    },

    isConfiguredPaperSet: function(papers = []) {
        return papers.some(p => String(p.name || '').trim() && Number(p.max || 0) > 0 && Number(p.pass || 0) >= 0);
    },

    focusNewExam: function() {
        const input = document.getElementById('me-new-exam-name');
        input?.focus();
    },

    clearSearch: function() {
        const search = document.getElementById('me-exam-search');
        if (search) search.value = '';
        this.renderExamList();
    },

    renderExamList: function() {
        const list = document.getElementById('me-exam-list');
        const course = document.getElementById('me-course')?.value || '';
        const query = (document.getElementById('me-exam-search')?.value || '').trim().toLowerCase();
        list.innerHTML = '';

        if (!course) {
            list.innerHTML = `
                <li class="empty-state">
                    <span><i class="ph ph-books"></i> Select a course to view exams</span>
                </li>`;
            return;
        }

        const filtered = this.exams.filter(ex => String(ex.Exam || '').toLowerCase().includes(query));
        if (!filtered.length) {
            list.innerHTML = `
                <li class="empty-state">
                    <span><i class="ph ph-magnifying-glass"></i> No exams found</span>
                    <button class="btn btn-primary btn-sm" type="button" onclick="examsEngine.focusNewExam()"><i class="ph ph-plus"></i> Create First Exam</button>
                </li>`;
            return;
        }

        filtered.forEach((ex) => {
            const originalIndex = this.exams.findIndex(item => item.Exam === ex.Exam);
            const li = document.createElement('li');
            li.draggable = true;
            li.dataset.exam = ex.Exam;
            li.dataset.index = String(originalIndex);
            if (this.selectedExam === ex.Exam) li.classList.add('selected');
            li.innerHTML = `
                <span><i class="ph ph-dots-six-vertical" title="Drag to reorder"></i><i class="ph ph-calendar-check"></i> ${escapeHtml(ex.Exam)}</span>
                <div class="me-exam-row-actions">
                <button class="btn btn-sm me-rename-exam" type="button" title="Rename exam" aria-label="Rename ${escapeHtml(ex.Exam)}"><i class="ph ph-pencil-simple"></i><span>Rename</span></button>
                <button class="btn btn-sm me-delete-exam" type="button" title="Delete exam" aria-label="Delete ${escapeHtml(ex.Exam)}">
                    <i class="ph ph-trash"></i>
                </button></div>`;

            li.addEventListener('click', (event) => {
                if (event.target.closest('button')) return;
                this.selectExam(ex.Exam);
            });
            li.querySelector('.me-delete-exam').addEventListener('click', () => this.deleteExam(ex.Exam));
            li.querySelector('.me-rename-exam').addEventListener('click', () => this.renameSelectedExam(ex.Exam));
            li.addEventListener('dragstart', () => { this.draggedExamIndex = originalIndex; });
            li.addEventListener('dragover', (event) => event.preventDefault());
            li.addEventListener('drop', (event) => {
                event.preventDefault();
                this.reorderExam(this.draggedExamIndex, originalIndex);
            });
            list.appendChild(li);
        });
    },

    reorderExam: function(fromIndex, toIndex) {
        if (fromIndex === null || fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
        const [moved] = this.exams.splice(fromIndex, 1);
        this.exams.splice(toIndex, 0, moved);
        this.draggedExamIndex = null;
        this.renderExamList();
        showToast('Exam order updated for this view');
    },

    loadExams: async function(course) {
        const version = ++this.loadVersion;
        const draft = readDraft();
        document.getElementById('me-new-exam-name').value = draft.year === currentAcademicYear ? (draft.names?.[course] || '') : '';
        saveDraft();
        const papersCard = document.getElementById('me-papers-card');
        papersCard.style.display = 'none';
        this.selectedExam = null;
        this.exams = [];
        this.papersByExam.clear();
        this.subjectOptions.clear();
        this.totalPapers = 0;
        this.setDirty(false);
        this.renderExamList();
        this.updateSummary();

        this.updateCourseGuidance(Boolean(course));
        if (!course) { hideLoader(); return; }

        showLoader();
        try {
            const data = await fetchAPI(`/exams/list?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(currentAcademicYear)}`);
            if (version !== this.loadVersion) return;
            this.exams = data.exams || [];

            const tpData = await fetchAPI(`/exams/total-papers?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(currentAcademicYear)}`);
            if (version !== this.loadVersion) return;
            this.totalPapers = this.normalizeTotalPapers(tpData.total_papers);
            this.syncTotalPapersControl();

            await Promise.all(this.exams.map(async (ex) => {
                const paperData = await fetchAPI(`/exams/papers?course=${encodeURIComponent(course)}&exam=${encodeURIComponent(ex.Exam)}&academic_year=${encodeURIComponent(currentAcademicYear)}`);
                const papers = paperData.papers || [];
                if (version !== this.loadVersion) return;
                this.papersByExam.set(ex.Exam, papers);
                papers.forEach(p => {
                    const name = String(p.name || '').trim();
                    if (name) this.subjectOptions.add(name);
                });
            }));

            if (version !== this.loadVersion) return;
            this.renderSubjectOptions();
            this.renderExamList();
            this.updateSummary();
        } catch (e) {
            showToast(e.message, true);
        } finally {
            if (version === this.loadVersion) {
                this.updateCourseGuidance();
                hideLoader();
            }
        }
    },

    normalizeTotalPapers: function(value) {
        const parsed = Number.parseInt(value, 10);
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 12) return parsed;
        return 0;
    },

    syncTotalPapersControl: function() {
        const totalSelect = document.getElementById('me-default-papers');
        if (totalSelect) totalSelect.value = this.totalPapers ? String(this.totalPapers) : '';
        document.getElementById('me-default-papers').value = this.totalPapers || '';
        this.updateCourseGuidance();
    },

    inferTotalPapersFromExam: function(papers = []) {
        const indexes = papers
            .filter(p => String(p.name || '').trim() || Number(p.max || 0) > 0 || Number(p.pass || 0) > 0)
            .map(p => Number(p.index) || 0);
        const inferred = indexes.length ? Math.max(...indexes) : 0;
        return this.normalizeTotalPapers(inferred);
    },

    addExam: async function() {
        if (this.addingExam) return;
        const course = document.getElementById('me-course').value;
        const examName = document.getElementById('me-new-exam-name').value.trim();
        if (!course || !examName) {
            showToast('Course and Exam name required', true);
            return;
        }

        this.addingExam = true;
        document.getElementById('me-add-exam-btn').disabled = true;
        showLoader();
        try {
            await fetchAPI('/exams/add', {
                method: 'POST',
                body: JSON.stringify({ course, academic_year: currentAcademicYear, exam: examName })
            });
            document.getElementById('me-new-exam-name').value = '';
            saveDraft();
            showToast('Exam added');
            await this.loadExams(course);
            await this.selectExam(examName);
        } catch (e) {
            showToast(e.message, true);
        } finally {
            this.addingExam = false;
            this.updateCourseGuidance();
            hideLoader();
        }
    },

    deleteExam: async function(examName) {
        const confirmed = await openModal({
            title: 'Delete Exam',
            message: `Delete '${examName}'? All associated marks will be lost.`,
            confirmText: 'Delete',
            danger: true,
        });
        if (!confirmed) return;

        const course = document.getElementById('me-course').value;
        showLoader();
        try {
            await fetchAPI(`/exams/delete?course=${encodeURIComponent(course)}&exam=${encodeURIComponent(examName)}&academic_year=${encodeURIComponent(currentAcademicYear)}`, { method: 'DELETE' });
            showToast('Exam deleted');
            await this.loadExams(course);
        } catch (e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    },

    selectExam: async function(examName) {
        this.selectedExam = examName;
        const course = document.getElementById('me-course').value;
        document.getElementById('me-papers-card').style.display = 'block';
        document.getElementById('me-papers-title').innerHTML = `<i class="ph ph-table"></i> Papers Configuration`;
        document.getElementById('me-selected-exam-pill').innerHTML = `<i class="ph ph-exam"></i> ${escapeHtml(examName)}`;

        showLoader();
        try {
            let papers = this.papersByExam.get(examName);
            if (!papers) {
                const data = await fetchAPI(`/exams/papers?course=${encodeURIComponent(course)}&exam=${encodeURIComponent(examName)}&academic_year=${encodeURIComponent(currentAcademicYear)}`);
                papers = data.papers || [];
                this.papersByExam.set(examName, papers);
            }
            this.renderPaperRows(papers);
            this.updateSummary();
            this.renderExamList();
            this.setDirty(false);
            this.validatePapers();
        } catch (e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    },

    renderSubjectOptions: function() {
        const list = document.getElementById('me-subject-options');
        list.innerHTML = Array.from(this.subjectOptions)
            .sort((a, b) => a.localeCompare(b))
            .map(name => `<option value="${escapeHtml(name)}"></option>`)
            .join('');
    },

    renderPaperRows: function(papers = []) {
        const tbody = document.getElementById('me-papers-tbody');
        tbody.innerHTML = '';

        for (let i = 1; i <= 12; i++) {
            const p = papers.find(x => x.index === i) || { name: '', max: 0, pass: 0 };
            tbody.innerHTML += `
                <tr data-paper-index="${i}">
                    <td><span class="me-row-status missing" id="me-row-status-${i}" title="Needs subject">!</span> ${i}</td>
                    <td><input type="text" id="me-pname-${i}" value="${escapeHtml(p.name)}" list="me-subject-options" class="form-control" placeholder="Subject / Paper name" /></td>
                    <td><input type="number" min="0" id="me-pmax-${i}" value="${escapeHtml(p.max)}" class="form-control" style="width:80px"/></td>
                    <td><input type="number" min="0" id="me-ppass-${i}" value="${escapeHtml(p.pass)}" class="form-control" style="width:80px"/></td>
                </tr>
            `;
        }

        tbody.querySelectorAll('input').forEach((input) => {
            input.addEventListener('input', () => {
                this.setDirty(true);
                this.validatePapers();
            });
            input.addEventListener('keydown', (event) => this.handlePaperKeydown(event));
        });
        this.updatePaperVisibilty();
    },

    handlePaperKeydown: function(event) {
        const keys = ['Enter', 'ArrowDown', 'ArrowUp'];
        if (!keys.includes(event.key)) return;
        const match = event.target.id.match(/^me-p(name|max|pass)-(\d+)$/);
        if (!match) return;
        event.preventDefault();
        const fieldMap = { name: 'pname', max: 'pmax', pass: 'ppass' };
        const currentField = fieldMap[match[1]];
        const currentIndex = Number(match[2]);
        const nextIndex = event.key === 'ArrowUp' ? currentIndex - 1 : currentIndex + 1;
        document.getElementById(`me-${currentField}-${nextIndex}`)?.focus();
    },

    updatePaperVisibilty: function() {
        const tp = this.totalPapers;
        const tbody = document.getElementById('me-papers-tbody');
        if (!tbody) return;
        Array.from(tbody.children).forEach((tr, index) => {
            const visible = index < tp;
            tr.style.display = visible ? 'table-row' : 'none';
            tr.classList.toggle('me-row-hidden', !visible);
        });
    },

    setTotalPapers: async function(value) {
        const course = document.getElementById('me-course')?.value || '';
        const totalSelect = document.getElementById('me-default-papers');
        const nextTotal = this.normalizeTotalPapers(value ?? totalSelect?.value);

        if (!course) {
            showToast('Select a course before setting total papers', true);
            this.syncTotalPapersControl();
            return;
        }
        if (!nextTotal) {
            showToast('Total papers must be between 1 and 12', true);
            this.syncTotalPapersControl();
            return;
        }

        const previousTotal = this.totalPapers;
        this.totalPapers = nextTotal;
        this.updatePaperVisibilty();
        this.updateSummary();
        this.validatePapers();

        try {
            await fetchAPI('/exams/set-total-papers', {
                method: 'PUT',
                body: JSON.stringify({
                    course,
                    academic_year: currentAcademicYear,
                    total_papers: nextTotal
                })
            });
            this.syncTotalPapersControl();
            showToast(`Default paper count saved: ${nextTotal} papers for ${course}`);
        } catch (e) {
            this.totalPapers = previousTotal;
            this.syncTotalPapersControl();
            this.updatePaperVisibilty();
            this.updateSummary();
            this.validatePapers();
            showToast(e.message, true);
        }
    },

    collectPapers: function() {
        const papers = [];
        for (let i = 1; i <= 12; i++) {
            papers.push({
                index: i,
                name: document.getElementById(`me-pname-${i}`)?.value || ' ',
                max: parseInt(document.getElementById(`me-pmax-${i}`)?.value, 10) || 0,
                pass_mark: parseInt(document.getElementById(`me-ppass-${i}`)?.value, 10) || 0
            });
        }
        return papers;
    },

    validatePapers: function() {
        const tp = this.totalPapers || 12;
        let valid = true;
        let configured = 0;

        for (let i = 1; i <= 12; i++) {
            const row = document.querySelector(`tr[data-paper-index="${i}"]`);
            const status = document.getElementById(`me-row-status-${i}`);
            if (!row || !status) continue;

            const visible = i <= tp;
            const name = document.getElementById(`me-pname-${i}`)?.value.trim() || '';
            const max = Number(document.getElementById(`me-pmax-${i}`)?.value || 0);
            const pass = Number(document.getElementById(`me-ppass-${i}`)?.value || 0);
            const missing = visible && !name;
            const invalid = visible && (!Number.isInteger(max) || !Number.isInteger(pass) || max <= 0 || pass < 0 || pass > max);
            configured += visible && name && max > 0 ? 1 : 0;

            row.classList.toggle('me-row-missing', missing);
            row.classList.toggle('me-row-invalid', invalid);
            status.className = `me-row-status ${invalid ? 'invalid' : missing ? 'missing' : 'valid'}`;
            status.textContent = invalid ? '!' : missing ? '!' : '✓';
            status.title = invalid ? 'Pass marks must be 0 to max marks' : missing ? 'Subject name required' : 'Valid';
            if (invalid || missing) valid = false;
        }

        const saveBtn = document.getElementById('me-save-btn');
        if (saveBtn) saveBtn.disabled = !this.dirty || !this.selectedExam;
        return valid;
    },

    setDirty: function(value) {
        this.dirty = Boolean(value);
        document.getElementById('me-dirty-pill')?.classList.toggle('hidden', !this.dirty);
        this.validatePapers();
    },

    savePapers: async function() {
        await this._doSave(false, this.selectedExam);
    },

    savePapersToAll: async function() {
        if (!this.checkSaveReady()) return;
        const confirmed = await openModal({
            title: 'Apply to All Exams',
            message: `This will replace paper names, max marks, and pass marks for every exam in ${document.getElementById('me-course').value}.`,
            confirmText: 'Apply to All',
            danger: true,
        });
        if (confirmed) await this._doSave(true, this.selectedExam);
    },

    checkSaveReady: function() {
        if (!this.selectedExam) {
            showToast('Select an exam first', true);
            return false;
        }
        if (!this.totalPapers) {
            showToast('Save the default paper count, then complete the subject names and marks', true);
            document.getElementById('me-default-papers')?.focus();
            return false;
        }
        if (!this.validatePapers()) {
            showToast('Complete every visible subject: enter a name, positive whole-number max marks, and pass marks between 0 and max', true);
            document.querySelector('.me-row-missing input, .me-row-invalid input')?.focus();
            return false;
        }
        return true;
    },

    _doSave: async function(applyAll, examName) {
        if (!examName || !this.checkSaveReady()) return false;
        const course = document.getElementById('me-course').value;
        const papers = this.collectPapers();

        showLoader();
        try {
            await fetchAPI('/exams/save-papers', {
                method: 'PUT',
                body: JSON.stringify({
                    course,
                    academic_year: currentAcademicYear,
                    exam: examName,
                    papers,
                    apply_to_all: applyAll
                })
            });
            const savedPapers = papers.map(p => ({ index: p.index, name: p.name, max: p.max, pass: p.pass_mark }));
            if (applyAll) {
                this.exams.forEach(ex => this.papersByExam.set(ex.Exam, savedPapers));
            } else {
                this.papersByExam.set(examName, savedPapers);
            }
            papers.forEach(p => {
                const name = String(p.name || '').trim();
                if (name) this.subjectOptions.add(name);
            });
            this.renderSubjectOptions();
            this.setDirty(false);
            this.updateSummary();
            showToast(applyAll
                ? `${this.totalPapers} subjects applied to all ${this.exams.length} exams`
                : `${this.totalPapers} subjects configured for ${examName}`);
            return true;
        } catch (e) {
            showToast(e.message, true);
            return false;
        } finally {
            hideLoader();
        }
    },

    renameSelectedExam: async function(examName = this.selectedExam) {
        if (!examName) return;
        const course = document.getElementById('me-course').value;
        const academicYear = currentAcademicYear;
        const newName = await openModal({
            title: 'Rename Exam',
            message: `Rename ${examName} for ${course} (${academicYear}). Existing marks and paper configurations will use the new name; scores will stay unchanged.`,
            confirmText: 'Rename',
            input: true,
            inputValue: examName,
            inputPlaceholder: 'Exam name',
            validateInput: value => this.examNameError?.(value, examName) || '',
        });
        if (newName === false || newName === examName) return;
        if (!newName || newName.length > 45) {
            showToast('Enter an exam name between 1 and 45 characters', true);
            return;
        }
        showLoader();
        try {
            await fetchAPI('/exams/rename', {
                method: 'PUT',
                body: JSON.stringify({
                    course,
                    academic_year: academicYear,
                    old_exam: examName,
                    new_exam: newName,
                })
            });
            showToast('Exam renamed, including existing marks for this class');
            await this.loadExams(course);
            await this.selectExam(newName);
        } catch (e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    },

    duplicateSelectedExam: async function() {
        if (!this.selectedExam || !this.validatePapers()) return;
        const newName = await openModal({
            title: 'Duplicate Exam',
            message: `Create a new exam using ${this.selectedExam}'s paper configuration.`,
            confirmText: 'Duplicate',
            input: true,
            inputValue: `${this.selectedExam} Copy`,
            inputPlaceholder: 'New exam name',
        });
        if (!newName) return;

        const course = document.getElementById('me-course').value;
        showLoader();
        try {
            await fetchAPI('/exams/add', {
                method: 'POST',
                body: JSON.stringify({ course, academic_year: currentAcademicYear, exam: newName })
            });
            const saved = await this._doSave(false, newName);
            if (!saved) return;
            showToast('Exam duplicated');
            await this.loadExams(course);
            await this.selectExam(newName);
        } catch (e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    }
};

window.examsEngine = examsEngine;

export { openModal, showToast };
export function getAcademicYear() { return currentAcademicYear; }
