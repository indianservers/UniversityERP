import { apiClient, getSchoolProfileCached, showToast } from './common/common.js';
import { getRoleMenu } from './common/menu.js';

document.addEventListener('DOMContentLoaded', () => {
    userManager.init();
});

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizePage(value = '') {
    const clean = String(value || '')
        .replace(/\\/g, '/')
        .split('#')[0]
        .split('?')[0]
        .trim()
        .toLowerCase();
    return clean.split('/').filter(Boolean).pop() || clean;
}

function buildPageCatalog() {
    const menu = getRoleMenu('admin');
    const excludedPages = new Set([
        'login.html',
        'install.html',
        'reinstall.html',
        'parentlogin.html',
        'parentdashboard.html',
        'companyadmin.html',
        'adminresetcenter.html',
        'usermanagement.html',
    ]);
    return (menu.sections || []).map((section) => ({
        id: section.id,
        label: section.label,
        description: section.description || '',
        pages: (section.items || [])
            .filter((item) => {
                const page = normalizePage(item.href);
                return !item.disabled && !item.adminOnly && page.endsWith('.html') && !excludedPages.has(page);
            })
            .map((item) => ({
                label: item.label,
                href: item.href,
                page: normalizePage(item.href),
                icon: item.icon || 'ph-file',
            })),
    })).filter((section) => section.pages.length);
}

function formatDateTime(seconds) {
    const value = Number(seconds || 0);
    if (!value) return '---';
    return new Date(value * 1000).toLocaleString();
}

function formatDuration(seconds) {
    const value = Math.max(0, Number(seconds || 0));
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    if (hours) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
}

function getModulePageInputs(moduleId) {
    return [...document.querySelectorAll('[data-module-page]')]
        .filter((input) => input.dataset.modulePage === moduleId);
}

function confirmUserAction(title, message, actionLabel) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-label', title);
        const heading = document.createElement('h2'); heading.textContent = title;
        const description = document.createElement('p'); description.textContent = message;
        const form = document.createElement('form'); form.method = 'dialog';
        const cancel = document.createElement('button'); cancel.value = 'cancel'; cancel.textContent = 'Cancel'; cancel.className = 'btn-outline-kendo';
        const confirm = document.createElement('button'); confirm.value = 'confirm'; confirm.textContent = actionLabel; confirm.className = 'btn-kendo';
        form.style.cssText = 'display:flex;justify-content:flex-end;gap:12px;margin-top:24px';
        dialog.style.cssText = 'border:1px solid #dbe3ef;border-radius:14px;padding:24px;max-width:480px;color:#172033';
        form.append(cancel, confirm); dialog.append(heading, description, form); document.body.append(dialog);
        dialog.addEventListener('close', () => { const confirmed = dialog.returnValue === 'confirm'; dialog.remove(); resolve(confirmed); }, {once:true});
        dialog.showModal(); cancel.focus();
    });
}

const userManager = {
    users: [],
    sessions: [],
    selectedUsername: '',
    selectedUser: null,
    selectedPages: new Set(),
    pageCatalog: buildPageCatalog(),

    init: async function() {
        this.renderPageCatalog();
        getSchoolProfileCached().then(profile => {
            if (profile?.institution_profile && profile.institution_profile !== 'school') {
                const roles = document.getElementById('coe-roles');
                roles.hidden = roles.disabled = false;
            }
        }).catch(() => {});
        await this.fetchUsers();
        await this.fetchSessions();
    },

    fetchUsers: async function() {
        try {
            const res = await apiClient.get('/users/admin/list');
            if (res.status === 'success') {
                this.users = res.users || [];
                this.renderUsers();
                if (this.selectedUsername && this.users.some((user) => user.username === this.selectedUsername)) {
                    await this.selectUser(this.selectedUsername);
                }
            }
        } catch (e) {
            console.error('fetchUsers failed', e);
            const tbody = document.querySelector('#users-table tbody');
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="5" style="color:#b91c1c;font-weight:600;">${escapeHtml(e.message || 'Unable to Fetch')}</td></tr>`;
            }
        }
    },

    fetchSessions: async function() {
        try {
            const res = await apiClient.get('/users/admin/sessions/list');
            if (res.status === 'success') {
                this.sessions = res.sessions || [];
                this.renderSessions();
            }
        } catch (e) {
            console.error('fetchSessions failed', e);
            const tbody = document.querySelector('#sessions-table tbody');
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="6" style="color:#b91c1c;font-weight:600;">${escapeHtml(e.message || 'Unable to load sessions')}</td></tr>`;
            }
        }
    },

    renderUsers: function() {
        const tbody = document.querySelector('#users-table tbody');
        if (!tbody) return;
        tbody.innerHTML = this.users.map((u) => {
            const selected = u.username === this.selectedUsername ? ' class="is-selected"' : '';
            const pageCount = u.role === 'admin' ? 'All pages' : `${Number(u.page_count || 0)} pages`;
            const sessionCount = Number(u.active_session_count || 0);
            return `
                <tr${selected}>
                    <td>${escapeHtml(u.username)}</td>
                    <td>${escapeHtml(u.role)}</td>
                    <td>${Number(u.is_active ?? 1) ? 'Active' : 'Disabled'}</td>
                    <td>${escapeHtml(pageCount)}</td>
                    <td><span class="session-pill"><i class="ph ph-broadcast"></i> ${sessionCount}</span></td>
                    <td>${escapeHtml(u.created_at || '')}</td>
                    <td style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button class="btn-outline-kendo" data-user-action="access" data-username="${escapeHtml(u.username)}"><i class="ph ph-shield-check"></i> Access</button>
                        <button class="btn-outline-kendo" data-user-action="password" data-username="${escapeHtml(u.username)}"><i class="ph ph-key"></i> Password</button>
                        <button class="btn-outline-kendo" data-user-action="role" data-role="${escapeHtml(u.role)}" data-username="${escapeHtml(u.username)}"><i class="ph ph-user-switch"></i> Type</button>
                        ${u.username !== 'admin' ? `<button class="btn-outline-kendo" data-user-action="active" data-active="${Number(u.is_active ?? 1) ? '1' : '0'}" data-username="${escapeHtml(u.username)}">${Number(u.is_active ?? 1) ? 'Disable' : 'Enable'}</button><button class="btn-outline-kendo danger" data-user-action="delete" data-username="${escapeHtml(u.username)}"><i class="ph ph-trash"></i> Delete</button>` : ''}
                    </td>
                </tr>
            `;
        }).join('');
        tbody.querySelectorAll('[data-user-action]').forEach(button => {
            button.addEventListener('click', () => {
                const { username, userAction, role, active } = button.dataset;
                if (userAction === 'access') this.selectUser(username);
                if (userAction === 'password') this.promptPassword(username);
                if (userAction === 'role') this.promptRole(username, role);
                if (userAction === 'active') this.toggleActive(username, active === '1');
                if (userAction === 'delete') this.deleteUser(username);
            });
        });
    },

    renderSessions: function() {
        const tbody = document.querySelector('#sessions-table tbody');
        if (!tbody) return;
        if (!this.sessions.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="color:#64748b;font-weight:700;">No active sessions.</td></tr>';
            return;
        }
        tbody.innerHTML = this.sessions.map((session) => `
            <tr>
                <td><strong>${escapeHtml(session.username)}</strong><br><small>${escapeHtml(session.role)}</small></td>
                <td>${escapeHtml(session.session_short)}</td>
                <td>${escapeHtml(session.ip_address || '---')}</td>
                <td><div class="session-device" title="${escapeHtml(session.user_agent || '')}">${escapeHtml(session.user_agent || 'Unknown device')}</div></td>
                <td>${escapeHtml(formatDateTime(session.last_seen))}</td>
                <td>${escapeHtml(formatDuration(session.seconds_remaining))}</td>
            </tr>
        `).join('');
    },

    renderPageCatalog: function() {
        const accessGrid = document.getElementById('page-access-grid');
        if (!accessGrid) return;

        accessGrid.innerHTML = this.pageCatalog.map((section) => `
            <section class="access-module" data-module="${escapeHtml(section.id)}">
                <div class="access-module-head">
                    <div>
                        <h3>${escapeHtml(section.label)}</h3>
                        <p>${escapeHtml(section.description)}</p>
                    </div>
                    <label class="access-module-toggle">
                        <input type="checkbox" data-module-toggle="${escapeHtml(section.id)}" onchange="userManager.toggleModule('${escapeHtml(section.id)}', this.checked)">
                        <span>Module</span>
                    </label>
                </div>
                <div class="access-page-list">
                    ${section.pages.map((page) => `
                        <label class="access-page">
                            <input type="checkbox" value="${escapeHtml(page.page)}" data-access-page data-module-page="${escapeHtml(section.id)}" onchange="userManager.syncAccessState()">
                            <span class="access-page-icon"><i class="ph ${escapeHtml(page.icon)}"></i></span>
                            <span>
                                <strong>${escapeHtml(page.label)}</strong>
                                <small>${escapeHtml(page.href)}</small>
                            </span>
                        </label>
                    `).join('')}
                </div>
            </section>
        `).join('');

        this.syncAccessControls();
    },

    createUser: async function() {
        const username = document.getElementById('user-username').value.trim();
        const password = document.getElementById('user-password').value.trim();
        const role = document.getElementById('user-role').value;
        const feedback = document.getElementById('user-create-feedback');

        if (!username || !password) {
            feedback.innerText = 'Username & password required';
            return;
        }

        try {
            const res = await apiClient.post('/users/admin/create', { username, password, role });
            feedback.innerText = res.message || 'Created';
            document.getElementById('user-username').value = '';
            document.getElementById('user-password').value = '';
            await this.fetchUsers();
            await this.selectUser(username);
        } catch (e) {
            feedback.innerText = e.message || 'Create failed';
        }
    },

    selectUser: async function(username) {
        this.selectedUsername = username;
        this.selectedUser = this.users.find((user) => user.username === username) || { username };
        this.renderUsers();
        document.getElementById('selected-user-name').textContent = username;
        document.getElementById('selected-user-note').textContent = 'Loading saved page access...';

        try {
            const res = await apiClient.get(`/users/admin/${encodeURIComponent(username)}/access`);
            this.selectedUser = { ...this.selectedUser, role: res.role };
            this.selectedPages = new Set((res.pages || []).map(normalizePage));
            document.getElementById('selected-user-note').textContent = res.role === 'admin'
                ? 'Admin users automatically have access to every page.'
                : 'Select pages below and save access.';
            this.syncAccessControls();
        } catch (e) {
            document.getElementById('selected-user-note').textContent = e.message || 'Unable to load access';
        }
    },

    syncAccessControls: function() {
        const isAdmin = this.selectedUser?.role === 'admin';
        document.querySelectorAll('[data-access-page]').forEach((input) => {
            input.checked = isAdmin || this.selectedPages.has(normalizePage(input.value));
            input.disabled = !this.selectedUsername || isAdmin;
        });
        document.querySelectorAll('[data-module-toggle]').forEach((input) => {
            const moduleId = input.dataset.moduleToggle;
            const pages = getModulePageInputs(moduleId);
            input.checked = pages.length > 0 && pages.every((pageInput) => pageInput.checked);
            input.disabled = !this.selectedUsername || isAdmin;
        });
        const saveButton = document.getElementById('save-access-btn');
        if (saveButton) saveButton.disabled = !this.selectedUsername || isAdmin;
    },

    syncAccessState: function() {
        this.selectedPages = new Set(
            [...document.querySelectorAll('[data-access-page]:checked')]
                .map((input) => normalizePage(input.value))
                .filter(Boolean)
        );
        this.syncAccessControls();
    },

    toggleModule: function(moduleId, checked) {
        getModulePageInputs(moduleId).forEach((input) => {
            if (!input.disabled) input.checked = checked;
        });
        this.syncAccessState();
    },

    selectAllPages: function() {
        document.querySelectorAll('[data-access-page]').forEach((input) => {
            if (!input.disabled) input.checked = true;
        });
        this.syncAccessState();
    },

    clearPages: function() {
        document.querySelectorAll('[data-access-page]').forEach((input) => {
            if (!input.disabled) input.checked = false;
        });
        this.syncAccessState();
    },

    saveAccess: async function() {
        if (!this.selectedUsername) {
            showToast('Select a user first', 'error');
            return;
        }
        try {
            const pages = [...this.selectedPages].sort();
            const res = await apiClient.put(`/users/admin/${encodeURIComponent(this.selectedUsername)}/access`, { pages });
            showToast(res.message || 'Access saved', 'success');
            await this.fetchUsers();
        } catch (e) {
            showToast(e.message || 'Failed to save access', 'error');
        }
    },

    promptPassword: async function(username) {
        const pwd = prompt(`New password for ${username}`);
        if (!pwd) return;
        try {
            await apiClient.put(`/users/admin/${encodeURIComponent(username)}`, { password: pwd });
            showToast('Password updated', 'success');
        } catch (e) {
            showToast(e.message || 'Failed to update password', 'error');
        }
    },

    promptRole: async function(username, currentRole) {
        const roles = Array.from(document.querySelectorAll('#user-role option:not(:disabled)'), option => option.value).filter(Boolean);
        const role = prompt(`User type for ${username} (\n${roles.join(', ')}\n)`, currentRole);
        if (!role) return;
        try {
            await apiClient.put(`/users/admin/${encodeURIComponent(username)}`, { role });
            await this.fetchUsers();
            if (this.selectedUsername === username) await this.selectUser(username);
        } catch (e) {
            showToast(e.message || 'Failed to update user type', 'error');
        }
    },

    deleteUser: async function(username) {
        if (!await confirmUserAction('Delete user', `Delete ${username}? This removes the login and page access.`, 'Delete user')) return;
        try {
            await apiClient.delete(`/users/admin/${encodeURIComponent(username)}`);
            if (this.selectedUsername === username) {
                this.selectedUsername = '';
                this.selectedUser = null;
                this.selectedPages = new Set();
                document.getElementById('selected-user-name').textContent = 'No user selected';
                document.getElementById('selected-user-note').textContent = 'Select a user from the table to assign page access.';
                this.syncAccessControls();
            }
            await this.fetchUsers();
            await this.fetchSessions();
        } catch (e) {
            showToast(e.message || 'Delete failed', 'error');
        }
    },

    toggleActive: async function(username, active) {
        if (!await confirmUserAction(`${active ? 'Disable' : 'Enable'} user`, `${username}: ${active ? 'Their active sessions will be signed out.' : 'This account will be allowed to sign in again.'}`, active ? 'Disable user' : 'Enable user')) return;
        try {
            await apiClient.put(`/users/admin/${encodeURIComponent(username)}`, { is_active: !active });
            showToast(active ? 'User disabled' : 'User enabled', 'success');
            await this.fetchUsers();
            await this.fetchSessions();
        } catch (error) {
            showToast(error.message || 'Unable to change account status', 'error');
        }
    }
};

window.userManager = userManager;
