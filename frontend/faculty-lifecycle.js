import { apiClient, showToast } from './common/common.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function installFacultyLifecycle({ state, refresh }) {
    const root = document.getElementById('academic-workspace');
    const dialog = document.createElement('dialog');
    dialog.className = 'ac-lifecycle';
    dialog.setAttribute('aria-labelledby', 'ac-lifecycle-title');
    root.append(dialog);
    let busy = false, request = 0, offset = 0;
    const field = selector => dialog.querySelector(selector);
    const error = message => { field('[role="alert"]').textContent = message; };
    function open(title, body) {
        ++request;
        dialog.innerHTML = `<header><h2 id="ac-lifecycle-title">${escapeHtml(title)}</h2><button type="button" data-close aria-label="Close dialog">Close</button></header><p role="alert"></p>${body}`;
        field('[data-close]').onclick = () => dialog.close();
        if (!dialog.open) dialog.showModal();
    }
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    async function save(operation, selectedId) {
        if (busy) return;
        busy = true;
        dialog.querySelectorAll('button,input,textarea').forEach(node => { node.disabled = true; });
        error('');
        try {
            const result = await operation();
            if (result?.queued) throw new Error('Change queued offline. It will appear after synchronization.');
            dialog.close();
            showToast(result?.message || 'Faculty record updated.', 'success');
            try { await refresh(selectedId); }
            catch { showToast('Change saved. Reload the page to refresh the directory.', 'error'); }
        } catch (cause) { error(cause.message || 'Could not save. Please retry.'); }
        finally {
            busy = false;
            dialog.querySelectorAll('button,input,textarea').forEach(node => { node.disabled = false; });
        }
    }
    function status() {
        if (!state.selectedId) return;
        const profile = structuredClone(state.currentProfile);
        const nextActive = !profile.active;
        open(nextActive ? 'Reactivate faculty' : 'Mark faculty inactive', `<p><strong>${escapeHtml([profile.first_name, profile.last_name].filter(Boolean).join(' '))}</strong> · ${escapeHtml(profile.faculty_id)}</p><p>${nextActive ? 'Return this faculty member to active staff.' : 'Remove this faculty member from active staff while retaining their profile and records.'}</p><form id="ac-status-form"><label for="ac-status-reason">Reason for change</label><textarea id="ac-status-reason" required maxlength="300" rows="3"></textarea><button class="ac-primary" type="submit">${nextActive ? 'Confirm reactivation' : 'Confirm inactive status'}</button></form><h3>Recent status history</h3><div id="ac-status-history" aria-live="polite">Loading history…</div>`);
        const token = request;
        apiClient.get(`/faculty-hrm/manage/${encodeURIComponent(profile.faculty_id)}/status-history`).then(result => {
            if (token !== request || !dialog.open) return;
            field('#ac-status-history').innerHTML = result.history?.length ? `<ul>${result.history.map(row => `<li><strong>${row.NextActive ? 'Active' : 'Inactive'}</strong> · ${escapeHtml(row.ChangedBy)} · ${escapeHtml(row.ChangedOn)}<p>${escapeHtml(row.Reason)}</p></li>`).join('')}</ul><small>Latest 100 recorded changes.</small>` : '<p>No status changes recorded yet.</p>';
        }).catch(() => { if (token === request && dialog.open) field('#ac-status-history').textContent = 'History could not load. Close and reopen to retry.'; });
        field('#ac-status-form').onsubmit = event => {
            event.preventDefault();
            const reason = field('#ac-status-reason').value.trim();
            if (!reason) return error('Enter a reason for the status change.');
            save(() => apiClient.put(`/faculty-hrm/manage/${encodeURIComponent(profile.faculty_id)}/status`, { active: nextActive, reason, expected_revision: profile._revision }), profile.faculty_id);
        };
    }
    function archive() {
        if (!state.selectedId) return;
        const id = state.selectedId;
        open('Archive faculty', `<p>Archive <strong>${escapeHtml(id)}</strong> and all linked live records? A recovery snapshot will be kept in Archived faculty.</p><p>Use inactive status when you only need to remove someone from active staff.</p><form id="ac-archive-form"><label for="ac-archive-id">Type the faculty ID to confirm</label><input id="ac-archive-id" autocomplete="off" required><button type="submit">Confirm archive</button></form>`);
        field('#ac-archive-form').onsubmit = event => {
            event.preventDefault();
            if (field('#ac-archive-id').value.trim() !== id) return error('The faculty ID does not match.');
            save(() => apiClient.delete(`/faculty-hrm/manage/${encodeURIComponent(id)}`), null);
        };
    }
    function archives() {
        offset = 0;
        open('Archived faculty', '<label for="ac-archive-search">Find by name or faculty ID</label><form id="ac-archive-search-form"><input id="ac-archive-search" maxlength="100" type="search"><button type="submit">Search archives</button></form><p id="ac-archive-count" role="status"></p><div id="ac-archive-list"></div><nav aria-label="Archive pages"><button data-page="previous" type="button">Previous</button><button data-page="next" type="button">Next</button></nav>');
        field('#ac-archive-search-form').onsubmit = event => { event.preventDefault(); offset = 0; loadArchives(); };
        field('[data-page="previous"]').onclick = () => { offset = Math.max(0, offset - 20); loadArchives(); };
        field('[data-page="next"]').onclick = () => { offset += 20; loadArchives(); };
        loadArchives();
    }
    async function loadArchives() {
        const token = ++request;
        const search = field('#ac-archive-search').value.trim();
        dialog.querySelectorAll('[data-page], [data-restore]').forEach(node => { node.disabled = true; });
        error(''); field('#ac-archive-count').textContent = 'Loading archives…';
        try {
            const result = await apiClient.get(`/faculty-hrm/manage/archives?${new URLSearchParams({search, offset, limit:20})}`);
            if (token !== request || !dialog.open) return;
            field('#ac-archive-count').textContent = `${result.total} archived record(s) · Showing ${result.total ? offset + 1 : 0}–${Math.min(offset + 20, result.total)}`;
            field('#ac-archive-list').innerHTML = result.archives.length ? result.archives.map(row => `<article><strong>${escapeHtml(row.FacultyName || row.FacultyID)}</strong><p>${escapeHtml(row.FacultyID)} · Archived ${escapeHtml(row.Deleted_At)}</p><button data-restore="${escapeHtml(row.Archive_ID)}" type="button">Restore ${escapeHtml(row.FacultyID)}</button></article>`).join('') : '<p>No archived faculty match your search.</p>';
            field('[data-page="previous"]').disabled = offset === 0;
            field('[data-page="next"]').disabled = offset + 20 >= result.total;
            field('#ac-archive-list').querySelectorAll('[data-restore]').forEach(button => { button.onclick = () => {
                const row = result.archives.find(item => String(item.Archive_ID) === button.dataset.restore);
                if (busy || !window.confirm(`Restore ${row.FacultyID} and its linked records from this archive?`)) return;
                save(() => apiClient.post(`/faculty-hrm/manage/restore/${encodeURIComponent(row.Archive_ID)}`, {}), row.FacultyID);
            }; });
        } catch (cause) {
            if (token !== request || !dialog.open) return;
            field('#ac-archive-list').textContent = '';
            field('#ac-archive-count').textContent = 'Archives unavailable. Search again to retry.';
            error(cause.message || 'Unable to load archives.');
        }
    }
    root.addEventListener('click', event => {
        if (busy) return;
        const action = event.target.closest('[data-lifecycle]')?.dataset.lifecycle;
        if (action === 'status') status();
        if (action === 'archive') archive();
        if (action === 'archives') archives();
    });
}
