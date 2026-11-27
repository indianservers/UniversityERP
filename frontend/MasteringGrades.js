import { setCurrentAcademicYearField, apiClient, showToast, verifySessionAsync, getCurrentAcademicYearCached, initThemeSwitcher } from './common/common.js';

const els = {
    academicYear: document.getElementById('mg-academic-year'),
    grade: document.getElementById('mg-grade'),
    min: document.getElementById('mg-min'),
    max: document.getElementById('mg-max'),
    remark: document.getElementById('mg-remark'),
    save: document.getElementById('mg-save'),
    saveAll: document.getElementById('mg-save-all'),
    reset: document.getElementById('mg-reset'),
    rulesBody: document.getElementById('mg-rules-body'),
    currentYear: document.getElementById('mg-current-year'),
    summaryCourse: document.getElementById('mg-summary-course'),
    summaryExam: document.getElementById('mg-summary-exam'),
    summaryCount: document.getElementById('mg-summary-count'),
    courseList: document.getElementById('mg-course-list'),
    selectAllCourses: document.getElementById('mg-select-all-courses'),
    clearCourses: document.getElementById('mg-clear-courses'),
    examList: document.getElementById('mg-exam-list'),
    selectAllExams: document.getElementById('mg-select-all-exams'),
    clearExams: document.getElementById('mg-clear-exams'),
};

let currentRules = [];
let availableCourses = [];
let availableExams = [];
let examLoadVersion = 0;
let rulesLoadVersion = 0;
let savingRule = false;

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getSelectedCourses() {
    return Array.from(document.querySelectorAll('#mg-course-list input[type="checkbox"]:checked'))
        .map((input) => input.value)
        .filter(Boolean);
}

function summarizeCourses(courses) {
    if (!courses.length) return 'Not selected';
    if (courses.length === availableCourses.length) return `${courses.length} Classes`;
    if (courses.length <= 2) return `${courses.length} ${courses.length === 1 ? 'Class' : 'Classes'}`;
    return `${courses.length} classes selected`;
}

function getSelectedExams() {
    return Array.from(document.querySelectorAll('#mg-exam-list input[type="checkbox"]:checked'))
        .map((input) => input.value)
        .filter(Boolean);
}

function summarizeExams(exams) {
    if (!exams.length) return 'Not selected';
    if (exams.length === availableExams.length) return `${exams.length} Exams`;
    if (exams.length <= 2) return `${exams.length} ${exams.length === 1 ? 'Exam' : 'Exams'}`;
    return `${exams.length} exams selected`;
}

function updateSummary() {
    const selectedCourses = getSelectedCourses();
    const selectedExams = getSelectedExams();
    els.summaryCourse.textContent = summarizeCourses(selectedCourses);
    els.summaryExam.textContent = summarizeExams(selectedExams);
    els.summaryCount.textContent = `${currentRules.length} Grade Bands`;
}

function resetForm() {
    els.grade.value = '';
    els.min.value = '';
    els.max.value = '';
    els.remark.value = '';
}

function renderCourseChecklist() {
    if (!availableCourses.length) {
        els.courseList.innerHTML = '<p class="empty-cell">No classes available.</p>';
        return;
    }
    els.courseList.innerHTML = availableCourses.map((course) => `
        <label class="course-option">
            <input type="checkbox" value="${escapeHtml(course)}">
            <span>${escapeHtml(course)}</span>
        </label>
    `).join('');
}

function renderRules() {
    updateSummary();
    renderDistribution();
    if (!currentRules.length) {
        els.rulesBody.innerHTML = '<tr><td colspan="8" class="empty-cell">No grade rules found for this selection.</td></tr>';
        return;
    }
    els.rulesBody.innerHTML = currentRules.map((rule, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(rule.course)}</td>
            <td>${escapeHtml(rule.exam)}</td>
            <td><strong class="grade-badge">${escapeHtml(rule.grade)}</strong></td>
            <td>${rule.min}</td>
            <td>${rule.max}</td>
            <td>${escapeHtml(rule.remark || '-')}</td>
            <td>
                <div class="rule-actions">
                    <button type="button" class="btn btn-chip" data-edit-grade="${escapeHtml(rule.grade)}" data-edit-course="${escapeHtml(rule.course)}" data-edit-exam="${escapeHtml(rule.exam)}" aria-label="Edit ${escapeHtml(rule.grade)} for ${escapeHtml(rule.course)}, ${escapeHtml(rule.exam)}"><i class="ph ph-pencil-simple"></i></button>
                    <button type="button" class="btn btn-chip" data-delete-grade="${escapeHtml(rule.grade)}" data-delete-course="${escapeHtml(rule.course)}" data-delete-exam="${escapeHtml(rule.exam)}" aria-label="Delete ${escapeHtml(rule.grade)} for ${escapeHtml(rule.course)}, ${escapeHtml(rule.exam)}"><i class="ph ph-trash"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadCourses() {
    const data = await apiClient.get('/exams/courses');
    const currentYear = await getCurrentAcademicYearCached();
    availableCourses = data.courses || [];
    setCurrentAcademicYearField(els.academicYear, currentYear);
    els.currentYear.textContent = `AY ${els.academicYear.value || '---'}`;
    renderCourseChecklist();
}

async function loadExams() {
    const version = ++examLoadVersion;
    ++rulesLoadVersion;
    els.examList.innerHTML = '<p class="empty-cell">Select classes to load exams.</p>';
    currentRules = [];
    availableExams = [];
    renderRules();
    const selectedCourses = getSelectedCourses();
    if (!selectedCourses.length) { rememberSelection(); return; }

    const examSet = new Set();
    for (const course of selectedCourses) {
        const data = await apiClient.get(`/marks/exams-for-course?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(els.academicYear.value || '')}`);
        if (version !== examLoadVersion) return;
        (data.exams || []).forEach((exam) => examSet.add(exam));
    }
    availableExams = Array.from(examSet).sort();
    if (!availableExams.length) {
        els.examList.innerHTML = '<p class="empty-cell">No exams found for the selected classes.</p>';
    } else {
        els.examList.innerHTML = availableExams.map((exam) => `
            <label class="course-option">
                <input type="checkbox" value="${escapeHtml(exam)}">
                <span>${escapeHtml(exam)}</span>
            </label>
        `).join('');
    }
    updateSummary();
    rememberSelection();
}

async function loadRules() {
    const version = ++rulesLoadVersion;
    rememberSelection();
    currentRules = [];
    renderRules();
    const selectedCourses = getSelectedCourses();
    const selectedExams = getSelectedExams();
    if (!selectedCourses.length || !selectedExams.length) return;
    const params = new URLSearchParams({
        course: selectedCourses[0] || '',
        exam: selectedExams[0] || '',
        academic_year: els.academicYear.value || '',
        courses: selectedCourses.join(','),
        exams: selectedExams.join(','),
    });
    const data = await apiClient.get(`/grades/rules?${params.toString()}`);
    if (version !== rulesLoadVersion) return;
    currentRules = data.rules || [];
    renderRules();
}

async function fillFormFromRule(gradeLabel, courseName, examName) {
    const rule = currentRules.find((item) => item.grade === gradeLabel && item.course === courseName && item.exam === examName);
    if (!rule) return;
    els.grade.value = rule.grade || '';
    els.min.value = rule.min ?? '';
    els.max.value = rule.max ?? '';
    els.remark.value = rule.remark || '';
    document.querySelectorAll('#mg-course-list input').forEach(input => { input.checked = input.value === courseName; });
    await loadExams();
    document.querySelectorAll('#mg-exam-list input').forEach(input => { input.checked = input.value === examName; });
    await loadRules();
}

async function saveRule(applyAll = false) {
    if (savingRule) return;
    const selectedCourses = getSelectedCourses();
    const selectedExams = getSelectedExams();
    if (!els.academicYear.value) {
        showToast('Select an academic year.', 'error');
        els.academicYear.focus();
        return;
    }
    if (!els.grade.value.trim()) {
        showToast('Enter a grade label.', 'error');
        els.grade.focus();
        return;
    }
    if (!applyAll && !selectedCourses.length) {
        showToast('Select one or more classes.', 'error');
        return;
    }
    if (!selectedExams.length) {
        showToast('Select one or more exams.', 'error');
        return;
    }
    if (!els.min.value.trim() || !els.max.value.trim() || !Number.isFinite(Number(els.min.value)) || !Number.isFinite(Number(els.max.value)) || Number(els.min.value) < 0 || Number(els.max.value) > 100 || Number(els.min.value) > Number(els.max.value)) {
        showToast('Enter a valid percentage range between 0 and 100 (minimum ≤ maximum).', 'error');
        return;
    }
    const payload = {
        course: selectedCourses[0] || '',
        courses: selectedCourses,
        all_courses: applyAll,
        exam: selectedExams[0] || '',
        exams: selectedExams,
        all_exams: false,
        academic_year: els.academicYear.value,
        grade: els.grade.value.trim(),
        min_value: Number(els.min.value || 0),
        max_value: Number(els.max.value || 0),
        remark: els.remark.value.trim(),
    };
    const url = applyAll ? '/grades/upsert-all-courses' : '/grades/upsert';
    savingRule = true;
    const buttons = [els.save, els.saveAll, document.getElementById('mg-quick-all')];
    buttons.forEach(button => { button.disabled = true; });
    try {
        await apiClient.post(url, payload);
        showToast(applyAll ? `Grade rule applied to all classes across ${selectedExams.length} exam(s).` : `Grade rule saved for ${selectedCourses.length} class(es) across ${selectedExams.length} exam(s).`, 'success');
        resetForm();
        await loadRules();
    } finally {
        savingRule = false;
        buttons.forEach(button => { button.disabled = false; });
    }
}

async function deleteRule(gradeLabel, courseName, examName) {
    if (!gradeLabel || !courseName || !examName) return;
    const params = new URLSearchParams({
        course: courseName,
        exam: examName,
        academic_year: els.academicYear.value || '',
        grade: gradeLabel,
    });
    await apiClient.delete(`/grades/rules?${params.toString()}`);
    showToast('Grade rule deleted.', 'success');
    await loadRules();
}

function toggleAllCourses(checked) {
    document.querySelectorAll('#mg-course-list input[type="checkbox"]').forEach((input) => {
        input.checked = checked;
    });
    updateSummary();
}

function toggleAllExams(checked) {
    document.querySelectorAll('#mg-exam-list input[type="checkbox"]').forEach((input) => {
        input.checked = checked;
    });
    updateSummary();
}

document.addEventListener('DOMContentLoaded', async () => {
    await verifySessionAsync();
    await loadCourses();
    await restoreSelection();
    updateSummary();

    els.academicYear.addEventListener('change', async () => {
        els.currentYear.textContent = `AY ${els.academicYear.value || '---'}`;
        await runAction(loadExams);
        rememberSelection();
    });

    els.courseList.addEventListener('change', async () => {
        await runAction(loadExams);
    });
    els.examList.addEventListener('change', () => { rememberSelection(); runAction(loadRules); });
    els.save.addEventListener('click', () => runAction(() => saveRule(false)));
    els.saveAll.addEventListener('click', () => runAction(() => saveRule(true)));
    bindQuickActions();
    els.reset.addEventListener('click', resetForm);
    els.selectAllCourses.addEventListener('click', async () => {
        toggleAllCourses(true);
        await runAction(loadExams);
    });
    els.clearCourses.addEventListener('click', async () => {
        toggleAllCourses(false);
        await runAction(loadExams);
    });
    els.selectAllExams.addEventListener('click', async () => {
        toggleAllExams(true);
        await runAction(loadRules);
    });
    els.clearExams.addEventListener('click', async () => {
        toggleAllExams(false);
        await runAction(loadRules);
    });

    els.rulesBody.addEventListener('click', async (event) => {
        const editButton = event.target.closest('[data-edit-grade]');
        if (editButton) {
            await runAction(() => fillFormFromRule(editButton.dataset.editGrade, editButton.dataset.editCourse, editButton.dataset.editExam));
            return;
        }
        const deleteButton = event.target.closest('[data-delete-grade]');
        if (deleteButton) {
            await runAction(() => deleteRule(deleteButton.dataset.deleteGrade, deleteButton.dataset.deleteCourse, deleteButton.dataset.deleteExam));
        }
    });
});

const selectionKey = 'mastering-grades-selection';
function rememberSelection() {
    sessionStorage.setItem(selectionKey, JSON.stringify({year: els.academicYear.value, courses: getSelectedCourses(), exams: getSelectedExams()}));
}
async function restoreSelection() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(selectionKey) || 'null'); } catch { return; }
    if (!saved) return;
    if (Array.from(els.academicYear.options).some(option => option.value === saved.year)) els.academicYear.value = saved.year;
    els.currentYear.textContent = `AY ${els.academicYear.value || '---'}`;
    document.querySelectorAll('#mg-course-list input').forEach(input => { input.checked = (saved.courses || []).includes(input.value); });
    await loadExams();
    document.querySelectorAll('#mg-exam-list input').forEach(input => { input.checked = (saved.exams || []).includes(input.value); });
    await loadRules();
}
async function runAction(action) {
    try { await action(); } catch (error) { showToast(error.message || 'Unable to complete the action. Try again.', 'error'); }
}
function renderDistribution() {
    const bands = Array.from(new Map(currentRules.map(rule => [JSON.stringify([rule.grade,rule.min,rule.max]), rule])).values());
    const colors = ['#42d46a','#25aff5','#ffcf43','#ff668d','#9562ef','#ff9a46'];
    document.getElementById('mg-band-count').textContent = bands.length;
    document.getElementById('mg-donut').style.background = bands.length ? `conic-gradient(${bands.map((band,i) => `${colors[i % colors.length]} ${i / bands.length * 100}% ${(i+1)/bands.length*100}%`).join(',')})` : '#e9eefb';
    document.getElementById('mg-legend').innerHTML = bands.length ? bands.map((band,i) => `<div><i style="background:${colors[i % colors.length]}"></i><b>${escapeHtml(band.grade)}</b> (${band.min}–${band.max}%)</div>`).join('') : 'No grade bands to preview.';
}
function rulePayload(rule, exam = rule.exam) {
    return {course:rule.course, courses:[rule.course], exam, exams:[exam], academic_year:els.academicYear.value, grade:rule.grade, min_value:Number(rule.min), max_value:Number(rule.max), remark:rule.remark || ''};
}
function bindQuickActions() {
    document.getElementById('mg-quick-all').addEventListener('click', () => runAction(() => saveRule(true)));
    const copy = document.getElementById('mg-duplicate-dialog');
    document.getElementById('mg-duplicate').addEventListener('click', () => {
        if (!currentRules.length) return showToast('Select exams with grade rules to duplicate.', 'error');
        document.getElementById('mg-copy-exam').innerHTML = availableExams.map(exam => `<option value="${escapeHtml(exam)}">${escapeHtml(exam)}</option>`).join(''); copy.showModal();
    });
    document.getElementById('mg-copy-close').addEventListener('click', () => copy.close());
    document.getElementById('mg-copy-confirm').addEventListener('click', () => runAction(async () => {
        const exam = document.getElementById('mg-copy-exam').value;
        const unique = new Map();
        for (const rule of currentRules) {
            const key = JSON.stringify([rule.course,rule.grade]);
            const existing = unique.get(key);
            if (existing && (existing.min !== rule.min || existing.max !== rule.max || existing.remark !== rule.remark)) throw new Error('Select one source exam when its grade ranges differ from another selected exam.');
            unique.set(key,rule);
        }
        for (const rule of unique.values()) await apiClient.post('/grades/upsert',rulePayload(rule,exam));
        copy.close(); await loadRules(); showToast(`Rules copied to ${exam}.`, 'success');
    }));
}
