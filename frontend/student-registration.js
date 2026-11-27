import { apiClient } from './common/common.js';

// This module owns presentation state only. Persistence stays in addStudent.js.
export function initRegistrationExperience(form, activateTab, { mode = 'create' } = {}) {
    const value = id => document.getElementById(id)?.value?.trim() || '';
    let dirty = false;
    let queued = false;
    let photoUrl = '';
    let storedPhotoUrl = '';
    const status = document.getElementById('statusMsg');
    // Reuse the global theme selector without floating over form fields.
    const themeControl = document.querySelector('.theme-fab-wrap');
    if (themeControl) document.querySelector('.cw-school-actions').append(themeControl);
    const snapshot = () => JSON.stringify([...form.querySelectorAll('input, select, textarea')].map(field => [
        field.id || field.className,
        field.type === 'checkbox' ? field.checked : field.type === 'file'
            ? [...field.files].map(file => [file.name, file.size, file.lastModified]) : field.value,
    ]));
    let baseline = snapshot();
    // Shared dropdown helpers emit change events while hydrating records. Only actual changes are unsaved.
    const setDirty = () => { dirty = snapshot() !== baseline; };
    form.addEventListener('input', setDirty);
    form.addEventListener('change', setDirty);
    window.addEventListener('beforeunload', event => {
        if (!dirty) return;
        event.preventDefault();
        event.returnValue = '';
    });
    document.getElementById('btnResetStudent')?.addEventListener('click', () => {
        if ((dirty || queued) && !window.confirm(queued ? 'Reset this view? Your locally queued student save will still sync when the server is reachable.' : 'Discard your unsaved student details and reset this form?')) return;
        dirty = false;
        window.location.reload();
    });

    const tabs = [...document.querySelectorAll('.tab-link')];
    document.querySelector('.tabs-header').addEventListener('keydown', event => {
        const index = tabs.indexOf(event.target.closest('.tab-link'));
        if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        activateTab(tabs[next].dataset.target);
        tabs[next].focus();
        tabs[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });

    // Reveal an invalid field's panel before native validation tries to focus it.
    const showFieldError = field => {
        if (!field.id || !field.willValidate) return;
        const id = `${field.id}-validation`;
        let error = document.getElementById(id);
        if (!error) {
            error = document.createElement('span');
            error.id = id;
            error.className = 'registration-field-error';
            field.after(error);
            field.setAttribute('aria-describedby', `${field.getAttribute('aria-describedby') || ''} ${id}`.trim());
        }
        error.textContent = field.validity.valid ? '' : field.validationMessage;
        field.setAttribute('aria-invalid', String(!field.validity.valid));
    };
    let invalidFrame;
    form.addEventListener('invalid', event => {
        event.preventDefault();
        cancelAnimationFrame(invalidFrame);
        invalidFrame = requestAnimationFrame(() => {
            const field = [...form.elements].find(item => item.willValidate && !item.validity.valid);
            if (!field) return;
            activateTab(field.closest('.tab-content')?.id);
            field.focus();
            field.scrollIntoView({ block: 'center', behavior: 'smooth' });
            status.textContent = field.validationMessage;
        });
        showFieldError(event.target);
    }, true);
    form.addEventListener('input', event => {
        if (event.target.hasAttribute('aria-invalid')) showFieldError(event.target);
        status.textContent = '';
    });
    form.addEventListener('focusout', event => {
        if (event.target.value && event.target.willValidate) showFieldError(event.target);
    });
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    document.getElementById('Studdobst').max = localDate;
    // Birth date is optional; a new registration must not default it to today.
    if (mode === 'create') document.getElementById('Studdobst').value = '';

    const syncInsights = () => {
        document.getElementById('insightParents').textContent = value('StudFatherName') && value('StudMotherName') ? 'Complete' : 'Pending';
        document.getElementById('insightCategory').textContent = value('Studcategory') || '—';
        document.getElementById('insightTongue').textContent = value('Studmothertongue') || '—';
        document.getElementById('insightIncome').textContent = value('StudAnnIncome') || '—';
    };
    form.addEventListener('input', syncInsights);
    form.addEventListener('change', syncInsights);

    const photo = document.getElementById('StudentPhoto');
    const preview = document.getElementById('studentPhotoPreview');
    const showPhoto = source => {
        preview.hidden = !source;
        if (source) preview.src = source;
        else preview.removeAttribute('src');
    };
    preview.addEventListener('error', () => { preview.hidden = true; });
    photo.addEventListener('change', () => {
        if (photoUrl) URL.revokeObjectURL(photoUrl);
        photoUrl = '';
        showPhoto(storedPhotoUrl);
        const file = photo.files[0];
        const error = file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
            ? 'Choose a JPG, PNG or WEBP image.' : file.size > 2 * 1024 * 1024 ? 'Choose an image smaller than 2 MB.' : '');
        document.getElementById('photoError').textContent = error || '';
        photo.setCustomValidity(error || '');
        if (error) {
            photo.value = '';
            photo.setCustomValidity('');
            return;
        }
        if (file) {
            photoUrl = URL.createObjectURL(file);
            preview.src = photoUrl;
            preview.hidden = false;
        }
    });
    window.addEventListener('pagehide', () => { if (photoUrl) URL.revokeObjectURL(photoUrl); });

    const tbody = document.getElementById('academicTbody');
    const empty = document.createElement('div');
    empty.className = 'qualification-empty';
    empty.innerHTML = '<i class="ph ph-tray" aria-hidden="true"></i><strong>No qualifications added</strong>Add a row to include previous academic records.';
    document.getElementById('academicTable').after(empty);
    const syncRows = () => {
        empty.hidden = Boolean(tbody.children.length);
        tbody.querySelectorAll('tr').forEach((row, index) => {
            row.querySelectorAll('input').forEach((input, column) => {
                input.setAttribute('aria-label', `${['Qualification', 'Board or university', 'Year of passing', 'Total marks', 'Class or percentage'][column]}, row ${index + 1}`);
            });
        });
    };
    new MutationObserver(syncRows).observe(tbody, { childList: true });
    // Intercept the legacy inline remove action so populated rows are not lost accidentally.
    tbody.addEventListener('click', event => {
        const button = event.target.closest('.btn-row-remove');
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        const row = button.closest('tr');
        if ([...row.querySelectorAll('input')].some(input => input.value.trim()) && !window.confirm('Remove this qualification?')) return;
        row.remove();
        setDirty();
    }, true);
    document.getElementById('btnAddAcademic').addEventListener('click', () => {
        queueMicrotask(() => { setDirty(); tbody.lastElementChild?.querySelector('input')?.focus(); });
    });
    syncRows();

    let activitySequence = 0;
    let activityStudent = '';
    const resetActivity = () => {
        activitySequence++;
        activityStudent = '';
        document.getElementById('certificateCount').textContent = '—';
        document.getElementById('certificateLast').textContent = '—';
        document.getElementById('certificateStatus').textContent = value('StudId') ? 'Refresh to load' : 'No student selected';
    };
    const refreshActivity = async (force = false) => {
        const student = value('StudId');
        if (!student || (!force && activityStudent === student)) return;
        const sequence = ++activitySequence;
        const button = document.getElementById('refreshCertificateActivity');
        button.disabled = true;
        document.getElementById('certificateStatus').textContent = 'Loading…';
        try {
            const result = await apiClient.get(`/student-certificates?stud_id=${encodeURIComponent(student)}&limit=50`);
            if (sequence !== activitySequence || student !== value('StudId')) return;
            const records = result.certificates || [];
            document.getElementById('certificateCount').textContent = records.length === 50 ? '50+' : String(records.length);
            document.getElementById('certificateLast').textContent = records[0]?.issued_at ? new Date(records[0].issued_at).toLocaleDateString() : '—';
            document.getElementById('certificateStatus').textContent = records[0]?.status || 'No certificates issued';
            activityStudent = student;
        } catch {
            if (sequence === activitySequence) document.getElementById('certificateStatus').textContent = 'Activity unavailable';
        } finally {
            button.disabled = false;
        }
    };
    if (document.getElementById('tab-certificates')) {
    document.getElementById('StudId').addEventListener('input', resetActivity);
    document.getElementById('refreshCertificateActivity').addEventListener('click', () => refreshActivity(true));
    document.querySelector('[data-target="tab-certificates"]').addEventListener('click', () => refreshActivity());
    document.getElementById('btnNextTab').addEventListener('click', () => {
        if (document.getElementById('tab-certificates').classList.contains('active')) refreshActivity();
    });
    form.addEventListener('certificate-issued', () => refreshActivity(true));
    }
    return {
        ready(academicYear) {
            syncInsights();
            const yearField = document.getElementById('certAcademicYear');
            if (yearField && !yearField.value) yearField.value = academicYear || '';
            baseline = snapshot();
            if (mode === 'create' && !new URLSearchParams(location.search).has('lead_id')) document.getElementById('StudName').focus({ preventScroll: true });
        },
        confirmReplace() {
            if (queued) return false;
            return !dirty || window.confirm('Discard unsaved changes before loading another student?');
        },
        loaded(source = '') {
            dirty = false;
            queued = false;
            if (photoUrl) URL.revokeObjectURL(photoUrl);
            photoUrl = '';
            storedPhotoUrl = source;
            photo.value = '';
            showPhoto(source);
            document.getElementById('photoError').textContent = '';
            form.querySelectorAll('.registration-field-error').forEach(error => { error.textContent = ''; });
            form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
            syncInsights();
            baseline = snapshot();
            status.textContent = '';
        },
        pending() { queued = true; status.textContent = 'Saved locally; awaiting database sync. Your details are retained. Use the existing Sync control to retry.'; },
        saved() { queued = false; dirty = false; baseline = snapshot(); status.textContent = mode === 'edit' ? 'Student updated successfully.' : 'Student saved successfully.'; },
        failed(message) { status.textContent = message; },
    };
}
