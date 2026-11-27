import { createMeetingPortal } from '../common/meeting-portal.js';
import { attachDocuments } from '../common/drive-documents.js';
import { setCurrentAcademicYearField, API_BASE, apiClient, getTodayIsoDate, showToast } from '../common/common.js';
import { hallTicketPage, readHallTicketLink } from './hall-ticket-link.mjs';
import { openParentHallTicket } from './ParentHallTicket.js';

const tabs = [
    { id: 'panelProfile', label: 'Profile', icon: 'ph-user-circle' },
    { id: 'panelAttendance', label: 'Attendance', icon: 'ph-calendar-check' },
    { id: 'panelMarks', label: 'Marks', icon: 'ph-chart-line-up' },
    { id: 'panelExams', label: 'Exams', icon: 'ph-exam' },
    { id: 'panelFee', label: 'Fee', icon: 'ph-wallet' },
    { id: 'panelMeetings', label: 'Meetings & Follow-ups', icon: 'ph-users-three' },
    { id: 'panelAssignments', label: 'Homework & Goals', icon: 'ph-notebook' },
    { id: 'panelTransport', label: 'Transport', icon: 'ph-bus' },
    { id: 'panelNotifications', label: 'Notifications', icon: 'ph-bell-ringing' },
    { id: 'panelRequests', label: 'Requests', icon: 'ph-handshake' },
    { id: 'panelDocuments', label: 'Documents', icon: 'ph-files' },
    { id: 'panelConsents', label: 'Consents', icon: 'ph-signature' },
    { id: 'panelPreferences', label: 'Preferences', icon: 'ph-sliders-horizontal' },
    { id: 'panelProfileRequests', label: 'Profile Requests', icon: 'ph-identification-card' },
    { id: 'panelSessions', label: 'Sessions', icon: 'ph-monitor' },
    { id: 'panelAudit', label: 'Access Log', icon: 'ph-shield-check' }
];
const mobilePrimaryTabs = new Set(['panelProfile', 'panelAttendance', 'panelMarks', 'panelFee', 'panelNotifications']);

const meetingPortal = createMeetingPortal(document.getElementById('parent-meetings'), 'parent');
let currentStudent = null;
let switchingStudent = false;
let currentAcademicYear = '';
let currentProfileData = null;
let currentAttendanceData = null;
let currentExams = [];
let currentMarksAnalysis = null;
let currentParentAccount = null;
let allStudents = [];
let currentFeeData = null;
let currentNotifications = [];
let currentAssignments = [];
let currentNotificationFilter = 'all';
const sharedHallTicket = readHallTicketLink(window.location.search);
const parentLoginPage = hallTicketPage('./ParentLogin.html', window.location.search);
let activeTabId = sharedHallTicket ? 'panelExams' : sessionStorage.getItem('erp_parent_active_tab') || 'panelProfile';
let lastDueFee = { feeType: '', balance: 0 };
let activeAbsenceDate = null;
let transportRefreshTimer = null;
let parentSnapshot = {
    attendanceToday: '--',
    attendancePercent: null,
    feeBalance: null,
    latestMarks: '--',
    latestExam: '',
    homeworkCount: 0,
    unreadCount: 0,
};
const _charts = {};
const PARENT_DEVICE_STORAGE_KEY = 'erp_parent_device_token';
if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('../parent-sw.js').catch(() => {});
}

window.parentManager = {
    init: async function() {
        try {
            const verify = await apiClient.get('/auth/parent/verify');
            if (!verify || verify.role !== 'parent') {
                window.location.href = parentLoginPage;
                return;
            }
            this.setupTabs();
            this.setupAccountControls();
            this.setupDashboardControls();
            if (sharedHallTicket) {
                document.getElementById('sharedHallTicket').hidden = false;
                document.getElementById('sharedHallTicketExam').textContent = `${sharedHallTicket.exam} · ${sharedHallTicket.year}`;
                const button = document.getElementById('openSharedHallTicket');
                button.addEventListener('click', () => this.openHallTicket(sharedHallTicket.exam, sharedHallTicket.year, button));
            }
            this.applySidebarPreference();
            await this.loadParentAccount();
            await this.loadStudentList();
        } catch (e) {
            if (await this.tryRestoreRememberedSession()) return;
            window.location.href = parentLoginPage;
        }
    },

    tryRestoreRememberedSession: async function() {
        let remembered = null;
        try {
            remembered = JSON.parse(localStorage.getItem(PARENT_DEVICE_STORAGE_KEY) || 'null');
        } catch {
            remembered = null;
        }
        if (!remembered?.token || !remembered?.school_code) return false;
        if (remembered.expires_at && Number(remembered.expires_at) * 1000 < Date.now()) {
            localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
            return false;
        }
        try {
            const res = await fetch(`${API_BASE}/auth/parent/device-login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ school_code: remembered.school_code, device_token: remembered.token }),
            });
            if (!res.ok) {
                if (res.status === 401) localStorage.removeItem(PARENT_DEVICE_STORAGE_KEY);
                return false;
            }
            window.location.reload();
            return true;
        } catch {
            return false;
        }
    },

    setupTabs: function() {
        const tabNav = document.getElementById('tabNav');
        tabNav.innerHTML = '';
        if (!tabs.some((tab) => tab.id === activeTabId)) activeTabId = 'panelProfile';
        tabs.forEach((tab) => {
            const btn = document.createElement('button');
            btn.className = 'tab-btn' + (tab.id === activeTabId ? ' active' : '') + (mobilePrimaryTabs.has(tab.id) ? '' : ' mobile-secondary');
            btn.type = 'button';
            btn.dataset.tabId = tab.id;
            btn.setAttribute('aria-controls', tab.id);
            btn.setAttribute('aria-current', String(tab.id === activeTabId));
            const icon = document.createElement('i');
            icon.className = `ph ${tab.icon}`;
            btn.appendChild(icon);
            const labelSpan = document.createElement('span');
            labelSpan.textContent = tab.label;
            btn.appendChild(labelSpan);
            if (tab.id === 'panelNotifications') {
                const badge = document.createElement('span');
                badge.id = 'notifBadge';
                badge.className = 'notif-badge';
                btn.appendChild(badge);
            }
            btn.onclick = () => this.activateTab(tab.id);
            tabNav.appendChild(btn);
            if (tab.id === activeTabId) {
                document.getElementById(tab.id).classList.add('active');
            }
        });
        const moreBtn = document.createElement('button');
        moreBtn.className = 'tab-btn mobile-more-tab';
        moreBtn.type = 'button';
        moreBtn.id = 'mobileMoreNavBtn';
        moreBtn.setAttribute('aria-controls', 'mobileNavSheet');
        moreBtn.setAttribute('aria-expanded', 'false');
        moreBtn.innerHTML = '<i class="ph ph-dots-three-circle"></i><span>More</span><span id="mobileMoreBadge" class="notif-badge"></span>';
        moreBtn.addEventListener('click', () => this.openMobileNavSheet());
        tabNav.appendChild(moreBtn);
        this.renderMobileNavSheet();
        this.updateMobileFocusMode();
        document.getElementById('payFeeCancel').addEventListener('click', () => {
            document.getElementById('payFeeModal').classList.remove('open');
        });
        tabNav.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            const visibleButtons = [...tabNav.querySelectorAll('button')].filter(button => button.getClientRects().length);
            const currentIndex = visibleButtons.indexOf(event.target);
            if (currentIndex < 0) return;
            event.preventDefault();
            const direction = event.key === 'ArrowRight' ? 1 : -1;
            visibleButtons[(currentIndex + direction + visibleButtons.length) % visibleButtons.length].focus();
        });
    },

    renderMobileNavSheet: function() {
        const list = document.getElementById('mobileNavList');
        if (!list) return;
        list.innerHTML = '';
        tabs.forEach((tab) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.mobileTabId = tab.id;
            button.innerHTML = `<span><i class="ph ${tab.icon}"></i>${this.escapeHtml(tab.label)}</span><i class="ph ph-caret-right"></i>`;
            button.addEventListener('click', () => {
                this.activateTab(tab.id);
                this.closeMobileNavSheet();
            });
            list.appendChild(button);
        });
    },

    openMobileNavSheet: function() {
        document.getElementById('mobileNavSheet')?.classList.add('open');
        document.getElementById('mobileNavSheet')?.setAttribute('aria-hidden', 'false');
        document.getElementById('mobileNavBackdrop')?.classList.add('open');
        document.getElementById('mobileNavSheet').inert = false;
        document.getElementById('mobileMoreNavBtn').setAttribute('aria-expanded', 'true');
        this.syncMobileMoreState();
        document.querySelector(`[data-mobile-tab-id="${activeTabId}"]`)?.focus();
    },

    closeMobileNavSheet: function() {
        const sheet = document.getElementById('mobileNavSheet');
        if (sheet.contains(document.activeElement)) document.getElementById('mobileMoreNavBtn')?.focus();
        sheet.inert = true;
        sheet.classList.remove('open');
        document.getElementById('mobileMoreNavBtn')?.setAttribute('aria-expanded', 'false');
        document.getElementById('mobileNavSheet')?.setAttribute('aria-hidden', 'true');
        document.getElementById('mobileNavBackdrop')?.classList.remove('open');
    },

    setupAccountControls: function() {
        const accountButton = document.getElementById('parentAccountBtn');
        if (accountButton) {
            accountButton.addEventListener('click', () => this.openAccountModal());
        }
    },

    setupDashboardControls: function() {
        document.getElementById('mobileToolsToggle')?.addEventListener('click', () => {
            document.querySelector('.topbar-tools')?.classList.toggle('is-open');
        });
        document.getElementById('mobileNavClose')?.addEventListener('click', () => this.closeMobileNavSheet());
        document.getElementById('mobileNavSheet')?.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') this.closeMobileNavSheet();
        });
        document.getElementById('mobileNavBackdrop')?.addEventListener('click', () => this.closeMobileNavSheet());
        document.getElementById('refreshCurrentPanel')?.addEventListener('click', () => this.refreshPanel(activeTabId));
        document.querySelectorAll('[data-refresh-panel]').forEach((button) => {
            button.addEventListener('click', () => this.refreshPanel(button.dataset.refreshPanel));
        });
        document.getElementById('latestReportBtn')?.addEventListener('click', () => this.downloadLatestReportCard());
        document.getElementById('marksLatestReportBtn')?.addEventListener('click', () => this.downloadLatestReportCard());
        document.getElementById('marksAnalysisPdfBtn')?.addEventListener('click', () => this.downloadMarksAnalysisPdf());
        document.getElementById('printDashboardBtn')?.addEventListener('click', () => window.print());
        document.getElementById('mobilePrintBtn')?.addEventListener('click', () => window.print());
        document.getElementById('quickWhatsAppBtn')?.addEventListener('click', () => this.openSchoolWhatsApp());
        document.getElementById('mobilePayShortcut')?.addEventListener('click', () => this.requestLastDueFee());
        document.getElementById('panelPayFeeBtn')?.addEventListener('click', () => this.requestLastDueFee());
        document.getElementById('floatingFeeBtn')?.addEventListener('click', () => this.requestLastDueFee());
        document.querySelectorAll('[data-mobile-jump]').forEach((button) => {
            button.addEventListener('click', () => this.activateTab(button.dataset.mobileJump));
        });
        document.getElementById('bulkPayFeeBtn')?.addEventListener('click', () => this.requestSelectedFeesPayment());
        document.getElementById('selectAllPendingFees')?.addEventListener('change', (event) => this.toggleAllPendingFees(event.target.checked));
        document.getElementById('sidebarToggle')?.addEventListener('click', () => this.toggleSidebar());
        document.getElementById('darkModeToggle')?.addEventListener('click', () => this.toggleDarkMode());
        document.getElementById('parentGlobalSearch')?.addEventListener('input', (event) => this.runGlobalSearch(event.target.value));
        document.getElementById('attendanceMonthSelect')?.addEventListener('change', (event) => {
            this.renderAttendanceCalendar(currentAttendanceData || {}, event.target.value);
        });
        document.getElementById('absenceNoteCancel')?.addEventListener('click', () => this.closeAbsenceNoteModal());
        document.getElementById('absenceNoteSubmit')?.addEventListener('click', () => this.submitAbsenceReason());
        document.getElementById('markAllNotificationsRead')?.addEventListener('click', () => this.markAllNotificationsRead());
        document.getElementById('submitParentRequestBtn')?.addEventListener('click', () => this.submitParentRequest());
        document.getElementById('submitParentDocumentBtn')?.addEventListener('click', () => this.submitParentDocument());
        document.getElementById('submitParentConsentBtn')?.addEventListener('click', () => this.submitParentConsent());
        document.getElementById('saveParentPreferencesBtn')?.addEventListener('click', () => this.saveParentPreferences());
        document.getElementById('submitProfileChangeRequestBtn')?.addEventListener('click', () => this.submitProfileChangeRequest());
        document.getElementById('revokeOtherSessionsBtn')?.addEventListener('click', () => this.revokeOtherSessions());
        document.getElementById('clearRememberedDevicesBtn')?.addEventListener('click', () => this.clearRememberedDevices());
        window.addEventListener('resize', () => this.updateMobileFocusMode());
        document.querySelectorAll('[data-notification-filter]').forEach((button) => {
            button.addEventListener('click', () => {
                currentNotificationFilter = button.dataset.notificationFilter || 'all';
                this.renderNotifications(currentStudent?.Stud_ID || '');
            });
        });
        this.applySavedDarkMode();
        this.setupStudentShortcuts();
        this.setupSwipeNavigation();
    },

    setupStudentShortcuts: function() {
        document.addEventListener('keydown', (event) => {
            if (!['[', ']'].includes(event.key)) return;
            const tag = (event.target?.tagName || '').toLowerCase();
            if (['input', 'textarea', 'select'].includes(tag) || event.target?.isContentEditable) return;
            if (allStudents.length < 2) return;
            event.preventDefault();
            this.cycleStudent(event.key === ']' ? 1 : -1);
        });
    },

    cycleStudent: async function(direction) {
        const index = allStudents.findIndex((student) => String(student.Stud_ID) === String(currentStudent?.Stud_ID));
        const nextIndex = index < 0 ? 0 : (index + direction + allStudents.length) % allStudents.length;
        await this.handleStudentSelect(allStudents[nextIndex]);
    },

    toggleSidebar: function() {
        const layout = document.querySelector('.layout');
        layout?.classList.toggle('sidebar-collapsed');
        const collapsed = layout?.classList.contains('sidebar-collapsed');
        sessionStorage.setItem('erp_parent_sidebar_collapsed', collapsed ? '1' : '0');
        document.getElementById('sidebarToggle')?.setAttribute('aria-label', collapsed ? 'Expand student sidebar' : 'Collapse student sidebar');
    },

    applySidebarPreference: function() {
        document.querySelector('.layout')?.classList.toggle('sidebar-collapsed', sessionStorage.getItem('erp_parent_sidebar_collapsed') === '1');
    },

    applySavedDarkMode: function() {
        const enabled = localStorage.getItem('erp_parent_dark_mode') === '1';
        document.documentElement.dataset.theme = enabled ? 'dark' : '';
        const icon = document.querySelector('#darkModeToggle i');
        if (icon) icon.className = enabled ? 'ph ph-sun' : 'ph ph-moon';
    },

    toggleDarkMode: function() {
        const enabled = document.documentElement.dataset.theme !== 'dark';
        localStorage.setItem('erp_parent_dark_mode', enabled ? '1' : '0');
        this.applySavedDarkMode();
    },

    setupSwipeNavigation: function() {
        const dashboard = document.querySelector('.dashboard-card');
        if (!dashboard) return;
        let startX = 0;
        let startY = 0;
        dashboard.addEventListener('touchstart', (event) => {
            const touch = event.touches[0];
            startX = touch.clientX;
            startY = touch.clientY;
        }, { passive: true });
        dashboard.addEventListener('touchend', (event) => {
            const touch = event.changedTouches[0];
            const dx = touch.clientX - startX;
            const dy = touch.clientY - startY;
            if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
            const index = tabs.findIndex((tab) => tab.id === activeTabId);
            const nextIndex = dx < 0 ? Math.min(tabs.length - 1, index + 1) : Math.max(0, index - 1);
            if (nextIndex !== index) this.activateTab(tabs[nextIndex].id);
        }, { passive: true });
    },

    loadParentAccount: async function() {
        try {
            const response = await apiClient.get('/parent/me');
            currentParentAccount = response.parent || null;
        } catch (error) {
            console.error('Failed to load parent account', error);
        }
    },

    openAccountModal: async function() {
        if (!currentParentAccount) {
            await this.loadParentAccount();
        }
        const parent = currentParentAccount || {};
        const loginActivity = this.renderLoginActivity(parent.login_activity || []);
        const modal = document.createElement('div');
        modal.className = 'pay-fee-modal open';
        modal.innerHTML = `
            <div style="background:#fff;border-radius:16px;padding:22px;max-width:680px;width:92%;max-height:88vh;overflow:auto;box-shadow:0 24px 64px rgba(0,0,0,.3);">
                <h3 style="margin:0 0 14px;color:#0f172a;font-size:1.05rem;display:flex;align-items:center;gap:8px;">
                    <i class="ph ph-user-gear"></i> My Account
                </h3>
                <div class="info-grid" style="margin-bottom:14px;">
                    <div class="info-card"><b>Username</b><br>${this.escapeHtml(parent.username || '')}</div>
                    <label class="info-card"><b>First Name</b><br><input id="acct-first-name" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.first_name || '')}"></label>
                    <label class="info-card"><b>Middle Name</b><br><input id="acct-middle-name" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.middle_name || '')}"></label>
                    <label class="info-card"><b>Last Name</b><br><input id="acct-last-name" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.last_name || '')}"></label>
                    <label class="info-card"><b>Email</b><br><input id="acct-email" type="email" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.email || '')}"></label>
                    <label class="info-card"><b>Mobile #1</b><br><input id="acct-mobile1" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.mobile1 || '')}"></label>
                    <label class="info-card"><b>Mobile #2</b><br><input id="acct-mobile2" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.mobile2 || '')}"></label>
                    <label class="info-card" style="grid-column:1/-1;"><b>Address</b><br><input id="acct-address" style="width:100%;box-sizing:border-box;margin-top:6px;" value="${this.escapeAttribute(parent.address || '')}"></label>
                </div>
                <h4 class="section-title">Recent Login Activity</h4>
                ${loginActivity}
                <h4 class="section-title">Change Password</h4>
                <div class="info-grid" style="margin-bottom:14px;">
                    <label class="info-card"><b>Current Password</b><br><input id="acct-current-password" type="password" style="width:100%;box-sizing:border-box;margin-top:6px;"></label>
                    <label class="info-card"><b>New Password</b><br><input id="acct-new-password" type="password" style="width:100%;box-sizing:border-box;margin-top:6px;"></label>
                </div>
                <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
                    <button type="button" class="action-btn secondary" id="acct-cancel">Cancel</button>
                    <button type="button" class="action-btn secondary" id="acct-password-save">Change Password</button>
                    <button type="button" class="action-btn" id="acct-profile-save">Submit For Approval</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.querySelector('#acct-cancel').onclick = () => modal.remove();
        modal.querySelector('#acct-profile-save').onclick = async () => {
            await this.saveParentAccount(modal);
        };
        modal.querySelector('#acct-password-save').onclick = async () => {
            await this.changeParentPassword(modal);
        };
    },

    renderLoginActivity: function(rows) {
        if (!rows.length) {
            return '<div class="login-activity-list"><div class="login-activity-item"><span>No recent login activity recorded yet.</span></div></div>';
        }
        return `
            <div class="login-activity-list">
                ${rows.slice(0, 3).map((row) => {
                    const ts = Number(row.login_at || 0);
                    const dateText = ts ? new Date(ts * 1000).toLocaleString() : 'Unknown time';
                    const method = row.method === 'remember_device' ? 'Remembered device' : 'Password';
                    return `
                        <div class="login-activity-item">
                            <span><b>${this.escapeHtml(dateText)}</b><br><small>${this.escapeHtml(method)}</small></span>
                            <span>${this.escapeHtml(row.ip_address || 'Unknown IP')}</span>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    },

    collectAccountPayload: function(modal) {
        return {
            first_name: modal.querySelector('#acct-first-name').value.trim(),
            middle_name: modal.querySelector('#acct-middle-name').value.trim(),
            last_name: modal.querySelector('#acct-last-name').value.trim(),
            email: modal.querySelector('#acct-email').value.trim(),
            mobile1: modal.querySelector('#acct-mobile1').value.trim(),
            mobile2: modal.querySelector('#acct-mobile2').value.trim(),
            address: modal.querySelector('#acct-address').value.trim(),
        };
    },

    saveParentAccount: async function(modal) {
        const payload = this.collectAccountPayload(modal);
        if (!payload.first_name || !payload.last_name || !payload.mobile1) {
            showToast('First name, last name, and mobile #1 are required.', 'error');
            return;
        }
        try {
            const response = await apiClient.put('/parent/me', payload);
            showToast(response.message || 'Profile change request submitted for approval.', 'success');
            modal.remove();
        } catch (error) {
            showToast(error.message || 'Unable to update account details.', 'error');
        }
    },

    changeParentPassword: async function(modal) {
        const currentPassword = modal.querySelector('#acct-current-password').value;
        const newPassword = modal.querySelector('#acct-new-password').value;
        if (!currentPassword || !newPassword) {
            showToast('Enter current and new password.', 'error');
            return;
        }
        if (newPassword.length < 6) {
            showToast('New password must be at least 6 characters.', 'error');
            return;
        }
        try {
            const response = await apiClient.post('/parent/me/password', {
                current_password: currentPassword,
                new_password: newPassword,
            });
            modal.querySelector('#acct-current-password').value = '';
            modal.querySelector('#acct-new-password').value = '';
            showToast(response.message || 'Password changed.', 'success');
        } catch (error) {
            showToast(error.message || 'Unable to change password.', 'error');
        }
    },

    activateTab: function(tabId) {
        activeTabId = tabId;
        sessionStorage.setItem('erp_parent_active_tab', tabId);
        document.querySelector('.topbar-tools')?.classList.remove('is-open');
        document.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.classList.remove('active');
            if (btn.dataset.tabId) btn.setAttribute('aria-current', String(btn.dataset.tabId === tabId));
        });
        document.querySelectorAll('.panel').forEach((panel) => panel.classList.remove('active'));
        const activeButton = Array.from(document.querySelectorAll('.tab-btn')).find(
            (el) => el.dataset.tabId === tabId
        );
        if (activeButton) activeButton.classList.add('active');
        document.getElementById(tabId).classList.add('active');
        this.syncMobileMoreState();
        this.updateMobileFocusMode();
        this.updateTransportAutoRefresh();
        if (tabId === 'panelRequests') this.loadParentRequests();
        if (tabId === 'panelDocuments') this.loadParentDocuments();
        if (tabId === 'panelConsents') this.loadParentConsents();
        if (tabId === 'panelPreferences') this.loadParentPreferences();
        if (tabId === 'panelProfileRequests') this.loadProfileChangeRequests();
        if (tabId === 'panelSessions') this.loadParentSessions();
        if (tabId === 'panelAudit') this.loadParentAccessAudit();
        this.labelizeTables();
    },

    updateMobileFocusMode: function() {
        const isFocusedSection = activeTabId !== 'panelProfile' && this.isMobileViewport();
        document.body.classList.toggle('parent-section-focused', isFocusedSection);
        document.body.dataset.parentActivePanel = activeTabId;
        this.syncMobilePanelHomeButton(isFocusedSection);
        if (isFocusedSection) {
            requestAnimationFrame(() => {
                document.getElementById(activeTabId)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
            });
        }
    },

    syncMobilePanelHomeButton: function(isFocusedSection) {
        document.querySelectorAll('.mobile-panel-home-btn').forEach((button) => button.remove());
        if (!isFocusedSection) return;
        const panelHead = document.querySelector(`#${activeTabId} > .panel-head`);
        if (!panelHead) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mobile-panel-home-btn';
        button.innerHTML = '<i class="ph ph-house"></i><span>Home</span>';
        button.addEventListener('click', () => this.activateTab('panelProfile'));
        panelHead.prepend(button);
    },

    syncMobileMoreState: function() {
        const isSecondary = !mobilePrimaryTabs.has(activeTabId);
        document.getElementById('mobileMoreNavBtn')?.classList.toggle('active', isSecondary);
        document.querySelectorAll('[data-mobile-tab-id]').forEach((button) => {
            button.classList.toggle('active', button.dataset.mobileTabId === activeTabId);
        });
    },

    showDashboardStatus: function(message, retryPanel = activeTabId) {
        const status = document.getElementById('dashboardStatus');
        if (!status) return;
        status.classList.add('show');
        status.innerHTML = `<span><i class="ph ph-warning-circle"></i> ${this.escapeHtml(message)}</span><button type="button">Retry</button>`;
        status.querySelector('button')?.addEventListener('click', () => this.refreshPanel(retryPanel));
    },

    clearDashboardStatus: function() {
        const status = document.getElementById('dashboardStatus');
        if (!status) return;
        status.classList.remove('show');
        status.innerHTML = '';
    },

    setPanelLoading: function(panelId) {
        const panel = document.getElementById(panelId);
        if (!panel) return;
        panel.classList.add('is-loading');
    },

    clearPanelLoading: function(panelId) {
        document.getElementById(panelId)?.classList.remove('is-loading');
    },

    resetParentSnapshot: function() {
        parentSnapshot = {
            attendanceToday: '--',
            attendancePercent: null,
            feeBalance: null,
            latestMarks: '--',
            latestExam: '',
            homeworkCount: 0,
            unreadCount: 0,
        };
        this.renderParentSnapshot();
        this.renderSmartAlerts();
    },

    renderChildSwitcher: function() {
        const row = document.getElementById('childSwitcher');
        const count = document.getElementById('childSwitcherCount');
        if (!row) return;
        const students = allStudents || [];
        if (count) count.textContent = `${students.length} linked`;
        if (!students.length) {
            row.innerHTML = '<div class="empty-state" style="padding:8px;">No linked children found.</div>';
            return;
        }
        row.innerHTML = students.map((student) => {
            const photo = this.studentPhotoUrl(student);
            const initials = this.getInitials(student.Stud_Name || student.Stud_ID || 'ST');
            const active = String(student.Stud_ID || '') === String(currentStudent?.Stud_ID || '');
            return `
                <button class="child-chip ${active ? 'active' : ''}" type="button" data-child-id="${this.escapeAttribute(student.Stud_ID || '')}">
                    <span class="child-chip-photo">${photo ? `<img src="${this.escapeAttribute(photo)}" alt="">` : this.escapeHtml(initials)}</span>
                    <span class="child-chip-text">
                        <b>${this.escapeHtml(student.Stud_Name || 'Student')}</b>
                        <small>${this.escapeHtml(student.Course || 'Class')} ${this.escapeHtml(student.Section || '')} &middot; ID ${this.escapeHtml(student.Stud_ID || '-')}</small>
                    </span>
                </button>
            `;
        }).join('');
        row.querySelectorAll('[data-child-id]').forEach((button) => {
            button.addEventListener('click', async () => {
                const student = students.find((item) => String(item.Stud_ID || '') === String(button.dataset.childId || ''));
                if (student) await this.handleStudentSelect(student);
            });
        });
    },

    studentPhotoUrl: function(student = {}) {
        const raw = student.Photo || student.ProfilePhoto || student.PhotoPath || student.photo_url || student.photo || student.profile_photo || '';
        if (!raw) return '';
        if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
        if (String(raw).startsWith('/')) return raw;
        return `${API_BASE}/${String(raw).replace(/^\/+/, '')}`;
    },

    renderParentSnapshot: function() {
        const today = new Date();
        const dateEl = document.getElementById('snapshotDate');
        if (dateEl) dateEl.textContent = today.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        const attendanceMeta = parentSnapshot.attendancePercent === null
            ? 'Waiting for attendance'
            : `${Number(parentSnapshot.attendancePercent || 0).toFixed(1)}% this year`;
        setText('snapshotAttendance', parentSnapshot.attendanceToday || '--');
        setText('snapshotAttendanceMeta', attendanceMeta);
        setText('snapshotFee', parentSnapshot.feeBalance === null ? '--' : `Rs ${feeFormat(parentSnapshot.feeBalance)}`);
        setText('snapshotFeeMeta', currentAcademicYear ? `AY ${currentAcademicYear}` : 'Current academic year');
        setText('snapshotMarks', parentSnapshot.latestMarks || '--');
        setText('snapshotMarksMeta', parentSnapshot.latestExam || 'Published exams');
        setText('snapshotHomework', `${parentSnapshot.homeworkCount || 0} / ${parentSnapshot.unreadCount || 0}`);
        setText('snapshotHomeworkMeta', 'homework pending / unread notices');
    },

    renderSmartAlerts: function() {
        const container = document.getElementById('smartAlerts');
        if (!container) return;
        const alerts = [];
        const balance = Number(parentSnapshot.feeBalance || 0);
        if (balance > 0) {
            const due = this.getNearestFeeDue();
            alerts.push({
                tone: due?.urgent ? 'bad' : 'warn',
                icon: 'ph-wallet',
                title: due?.label || 'Fee due soon',
                body: `${lastDueFee.feeType || 'Pending fee'} balance Rs ${feeFormat(balance)}`,
            });
        }
        if (parentSnapshot.attendancePercent !== null && Number(parentSnapshot.attendancePercent) < 75) {
            alerts.push({
                tone: 'bad',
                icon: 'ph-warning-circle',
                title: 'Attendance below 75%',
                body: `Current attendance is ${Number(parentSnapshot.attendancePercent || 0).toFixed(1)}%. Please follow up.`,
            });
        }
        const marksSummary = currentMarksAnalysis?.analysis?.summary || {};
        const improved = Number(marksSummary.latest_vs_previous || 0);
        if (improved > 0) {
            alerts.push({
                tone: 'good',
                icon: 'ph-trend-up',
                title: 'Marks improved',
                body: `Latest exam improved by ${improved}% compared with previous exam.`,
            });
        }
        const student = currentProfileData?.student || currentStudent || {};
        if (!(student.MobileNumber || student.mobile || student.Mobile || '').trim?.()) {
            alerts.push({
                tone: 'warn',
                icon: 'ph-device-mobile-slash',
                title: 'Mobile number missing',
                body: 'Update the student contact number from profile requests.',
            });
        }
        if (Number(parentSnapshot.homeworkCount || 0) > 0) {
            alerts.push({
                tone: 'warn',
                icon: 'ph-notebook',
                title: 'Homework pending',
                body: `${parentSnapshot.homeworkCount} homework item${parentSnapshot.homeworkCount === 1 ? '' : 's'} need attention.`,
            });
        }
        if (!alerts.length) {
            alerts.push({
                tone: 'good',
                icon: 'ph-check-circle',
                title: 'All clear',
                body: 'No urgent fee, attendance, marks, or homework alerts for this child.',
            });
        }
        container.innerHTML = alerts.slice(0, 5).map((alert) => `
            <article class="smart-alert-card ${this.escapeAttribute(alert.tone || '')}">
                <i class="ph ${this.escapeAttribute(alert.icon || 'ph-info')}"></i>
                <span><b>${this.escapeHtml(alert.title)}</b>${this.escapeHtml(alert.body)}</span>
            </article>
        `).join('');
    },

    getNearestFeeDue: function() {
        const dues = (currentFeeData?.unpaid_fee_data || []).filter((item) => Number(item.Balance || 0) > 0 && item.DueDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        let nearest = null;
        dues.forEach((item) => {
            const due = new Date(`${String(item.DueDate).slice(0, 10)}T00:00:00`);
            if (Number.isNaN(due.getTime())) return;
            const days = Math.ceil((due.getTime() - today.getTime()) / 86400000);
            if (!nearest || days < nearest.days) nearest = { days, item };
        });
        if (!nearest) return null;
        if (nearest.days < 0) return { urgent: true, label: `Fee overdue by ${Math.abs(nearest.days)} day${Math.abs(nearest.days) === 1 ? '' : 's'}` };
        if (nearest.days === 0) return { urgent: true, label: 'Fee due today' };
        return { urgent: nearest.days <= 3, label: `Fee due in ${nearest.days} day${nearest.days === 1 ? '' : 's'}` };
    },

    updateTransportAutoRefresh: function() {
        if (transportRefreshTimer) {
            clearInterval(transportRefreshTimer);
            transportRefreshTimer = null;
        }
        if (activeTabId !== 'panelTransport' || !currentStudent?.Stud_ID) return;
        transportRefreshTimer = setInterval(() => {
            if (activeTabId === 'panelTransport' && currentStudent?.Stud_ID) {
                this.loadTransport(currentStudent.Stud_ID, { silent: true });
            }
        }, 60000);
    },

    refreshPanel: async function(panelId = activeTabId) {
        if (!currentStudent?.Stud_ID) {
            showToast('Select a student first', 'error');
            return;
        }
        this.setPanelLoading(panelId);
        try {
            if (['panelProfile', 'panelAttendance', 'panelExams', 'panelFee'].includes(panelId)) {
                await this.loadStudentDashboard(currentStudent.Stud_ID, currentAcademicYear || null);
            } else if (panelId === 'panelMarks') {
                await this.loadMarksAnalysis(currentStudent.Stud_ID, currentAcademicYear || null);
            } else if (panelId === 'panelMeetings') {
                await meetingPortal.load(currentStudent.Stud_ID);
            } else if (panelId === 'panelAssignments') {
                await this.loadAssignments(currentStudent.Stud_ID);
            } else if (panelId === 'panelTransport') {
                await this.loadTransport(currentStudent.Stud_ID);
            } else if (panelId === 'panelNotifications') {
                await this.loadNotifications(currentStudent.Stud_ID);
            } else if (panelId === 'panelRequests') {
                await this.loadParentRequests();
            } else if (panelId === 'panelDocuments') {
                await this.loadParentDocuments();
            } else if (panelId === 'panelConsents') {
                await this.loadParentConsents();
            } else if (panelId === 'panelPreferences') {
                await this.loadParentPreferences();
            } else if (panelId === 'panelProfileRequests') {
                await this.loadProfileChangeRequests();
            } else if (panelId === 'panelSessions') {
                await this.loadParentSessions();
            } else if (panelId === 'panelAudit') {
                await this.loadParentAccessAudit();
            }
            this.clearDashboardStatus();
        } catch (error) {
            this.showDashboardStatus(error.message || 'Unable to refresh this panel.', panelId);
        } finally {
            this.clearPanelLoading(panelId);
            this.labelizeTables();
        }
    },

    loadStudentList: async function() {
        const list = document.getElementById('studentList');
        list.innerHTML = '<li><span class="skeleton-card" style="width:100%;"></span></li>';
        try {
            const data = await apiClient.get('/parent/students');
            if (data.status !== 'success') {
                list.innerHTML = '<li>Failed to load students.</li>';
                return;
            }
            if (!data.students || data.students.length === 0) {
                allStudents = [];
                this.renderChildSwitcher();
                list.innerHTML = '<li>No students are linked to your account. Contact your school office for help.</li>';
                return;
            }

            list.innerHTML = '';
            allStudents = data.students || [];
            this.renderChildSwitcher();
            data.students.forEach((student) => {
                const li = document.createElement('li');
                li.dataset.studentId = student.Stud_ID;
                li.dataset.initials = this.getInitials(student.Stud_Name || student.Stud_ID || 'ST');
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'student-choice';
                button.setAttribute('aria-label', `View ${student.Stud_Name || student.Stud_ID}`);
                button.innerHTML = `<span class="student-mini"><b>${this.escapeHtml(student.Stud_Name)}</b><small>${this.escapeHtml(student.Stud_ID)}</small></span><span class="badge">${this.escapeHtml(student.Course || '')} ${this.escapeHtml(student.Section || '')}</span>`;
                button.addEventListener('click', () => this.handleStudentSelect(student));
                li.appendChild(button);
                list.appendChild(li);
            });

            await this.handleStudentSelect(data.students[0]);
        } catch (e) {
            console.error('Failed to load parent students', e);
            list.innerHTML = '<li>Failed to load students.</li>';
        }
    },

    handleStudentSelect: async function(student) {
        if (switchingStudent) return;
        switchingStudent = true;
        const card = document.querySelector('.dashboard-card');
        card?.setAttribute('aria-busy', 'true');
        document.getElementById('studentList').inert = true;
        document.querySelectorAll('.dashboard-card .utility-btn').forEach(button => { button.disabled = true; });
        document.querySelectorAll('.dashboard-card .panel').forEach(panel => { panel.inert = true; });
        currentStudent = student;
        if (sharedHallTicket) document.getElementById('openSharedHallTicket').disabled = false;
        currentFeeData = null;
        lastDueFee = { feeType: '', balance: 0 };
        this.updateFeeActions();
        this.resetParentSnapshot();
        this.clearDashboardStatus();
        document.getElementById('selectedStudentName').textContent = `${student.Stud_Name} (ID: ${student.Stud_ID})`;
        document.getElementById('portalHeroText').textContent = `${student.Course || 'Class'} ${student.Section || ''} | Parent-secured view for this mapped child only.`;
        this.renderChildSwitcher();
        document.querySelectorAll('#childSwitcher button').forEach(button => { button.disabled = true; });
        document.querySelectorAll('.student-list li').forEach((li) => {
            li.classList.remove('active');
            li.querySelector('.student-choice')?.removeAttribute('aria-current');
        });
        const selectedItem = Array.from(document.querySelectorAll('.student-list li')).find((li) => li.dataset.studentId === String(student.Stud_ID));
        if (selectedItem) {
            selectedItem.classList.add('active');
            selectedItem.querySelector('.student-choice')?.setAttribute('aria-current', 'true');
        }

        try {
            await meetingPortal.load(student.Stud_ID);
            await this.loadStudentDashboard(student.Stud_ID, null);
            await this.loadAssignments(student.Stud_ID);
            await this.loadTransport(student.Stud_ID);
            await this.loadNotifications(student.Stud_ID);
            this.activateTab(activeTabId || 'panelProfile');
            this.updateTransportAutoRefresh();
            this.labelizeTables();
        } finally {
            switchingStudent = false;
            card?.removeAttribute('aria-busy');
            document.getElementById('studentList').inert = false;
            document.querySelectorAll('.dashboard-card .utility-btn').forEach(button => { button.disabled = false; });
            document.querySelectorAll('.dashboard-card .panel').forEach(panel => { panel.inert = false; });
            document.querySelectorAll('#childSwitcher button').forEach(button => { button.disabled = false; });
            this.updateFeeActions();
        }
    },

    loadStudentDashboard: async function(studId, academicYear) {
        try {
            const query = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : '';
            const profile = await apiClient.get(`/parent/students/${encodeURIComponent(studId)}/profile${query}`);
            if (currentStudent?.Stud_ID !== studId) return;
            if (profile.status !== 'success') {
                showToast('Failed to load student details', 'error');
                return;
            }
            currentAcademicYear = profile.academic_year || '';
            currentProfileData = profile;
            this.renderParentNews(profile.school_profile || {});
            this.renderProfile(profile);
            this.renderAttendance(profile);
            this.renderExams(profile.exams || []);
            await this.loadMarksAnalysis(studId, currentAcademicYear || null);
            await this.loadFeeSummary(studId, currentAcademicYear);
        } catch (e) {
            console.error('Parent dashboard load error', e);
            this.showDashboardStatus('Error loading student details. Check permissions.', activeTabId);
            showToast('Error loading student details. Check permissions.', 'error');
        } finally {
            this.labelizeTables();
        }
    },

    parseNewsLines: function(value) {
        return String(value || '')
            .split(/\r?\n|\|/)
            .map((line) => line.trim())
            .filter(Boolean);
    },

    renderParentNews: function(schoolProfile = {}) {
        const strip = document.getElementById('parentNewsStrip');
        const track = document.getElementById('parentNewsTrack');
        if (!strip || !track) return;
        const visible = schoolProfile.show_parent_dashboard_news === true;
        const lines = this.parseNewsLines(schoolProfile.login_ticker_text || '');
        if (!visible || !lines.length) {
            strip.classList.remove('show');
            track.innerHTML = '';
            return;
        }
        const items = [...lines, ...lines];
        track.innerHTML = items.map((item, index) => `
            <span>${index === 0 || index === lines.length ? '<i class="ph ph-megaphone"></i>' : ''}${this.escapeHtml(item)}</span>
        `).join('');
        strip.classList.add('show');
    },

    renderProfile: function(data) {
        const student = data.student || {};
        document.getElementById('p_stud_id').textContent = student.Stud_ID || 'N/A';
        document.getElementById('p_pen').textContent = student.PEN || 'N/A';
        document.getElementById('p_apaar').textContent = student.APAAR_Number || 'N/A';
        document.getElementById('p_course').textContent = `${student.Course || 'N/A'} / ${student.Section || 'N/A'}`;
        document.getElementById('p_mobile').textContent = student.MobileNumber || student.mobile || 'N/A';
        document.getElementById('p_email').textContent = student.EmailId || student.Email || 'N/A';
        document.getElementById('p_student_aadhar').textContent = student.Student_Aadhar_Number || 'N/A';
        document.getElementById('p_father_aadhar').textContent = student.Father_Aadhar_Number || 'N/A';
        document.getElementById('p_mother_aadhar').textContent = student.Mother_Aadhar_Number || 'N/A';
        document.getElementById('p_address').textContent =
            [student.Res_Door_no, student.Res_Street, student.Res_City, student.Res_Dist].filter(Boolean).join(', ') || 'N/A';
        this.renderSmartAlerts();
    },

    renderAttendance: function(data) {
        const attendance = data.attendance || {};
        currentAttendanceData = attendance;
        const yearSelect = document.getElementById('attendanceYearSelect');
        setCurrentAcademicYearField(yearSelect, data.academic_year);

        const totalWorking = Number(attendance.total_working_days || 0);
        const totalPresent = Number(attendance.total_present_days || 0);
        const totalAbsent = Number(attendance.total_absent_days ?? Math.max(0, totalWorking - totalPresent));

        document.getElementById('att_total_days').textContent = String(totalWorking);
        document.getElementById('att_present_days').textContent = String(totalPresent);
        document.getElementById('att_absent_days').textContent = String(totalAbsent);
        document.getElementById('att_percentage').textContent = `${attendance.percentage || 0}%`;
        document.getElementById('heroAttendance').textContent = `${attendance.percentage || 0}%`;

        const todayIso = getTodayIsoDate();
        const todayAbsent = (attendance.absent_dates || []).find((entry) => String(entry.iso_date || '').slice(0, 10) === todayIso);
        const todayRecorded = (attendance.working_dates || []).includes(todayIso);
        const todayStatus = document.getElementById('att_today_status');
        if (todayStatus) {
            todayStatus.textContent = todayAbsent ? `Absent (${todayAbsent.status || 'Recorded'})` : (todayRecorded ? 'Present' : 'No attendance marked');
            todayStatus.style.color = todayAbsent ? '#dc2626' : '#15803d';
            todayStatus.style.fontWeight = '800';
        }
        parentSnapshot.attendanceToday = todayAbsent ? 'Absent' : (todayRecorded ? 'Present' : 'Not marked');
        parentSnapshot.attendancePercent = Number(attendance.percentage || 0);
        this.renderParentSnapshot();
        this.renderSmartAlerts();

        const months = attendance.months || [];
        this.setupAttendanceMonthSelect(attendance);

        this.renderAttendanceChart(months);

        const absentDatesTable = document.getElementById('attendanceAbsentDatesTable');
        const absentDates = attendance.absent_dates || [];
        if (!absentDates.length) {
            absentDatesTable.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">No absent dates found for this year.</td></tr>';
        } else {
            absentDatesTable.innerHTML = absentDates.map((entry) => `
                <tr>
                    <td>${this.escapeHtml(entry.date || '')}</td>
                    <td>${this.escapeHtml(entry.month || '')}</td>
                    <td>${this.escapeHtml((entry.periods || []).length ? entry.periods.join(', ') : 'Full day / unspecified periods')}</td>
                    <td>${this.escapeHtml(entry.status || 'Absent')}</td>
                    <td>
                        <button class="action-btn pay-fee-btn" type="button" data-absence-date="${this.escapeAttribute(entry.iso_date || '')}">
                            ${entry.parent_reason ? 'Update Reason' : 'Submit Reason'}
                        </button>
                    </td>
                </tr>
            `).join('');
            absentDatesTable.querySelectorAll('[data-absence-date]').forEach((button) => {
                button.addEventListener('click', () => this.openAbsenceNoteModal(button.dataset.absenceDate || ''));
            });
        }
        this.labelizeTables();
    },

    setupAttendanceMonthSelect: function(attendance) {
        const select = document.getElementById('attendanceMonthSelect');
        if (!select) return;
        const months = attendance.months || [];
        const yearParts = String(attendance.academic_year || currentAcademicYear || '').split('-').map((part) => parseInt(part, 10));
        const today = new Date();
        if (yearParts[1] > 0 && yearParts[1] < 100) yearParts[1] += Math.floor((yearParts[0] || today.getFullYear()) / 100) * 100;
        const options = months.map((month, index) => {
            const parsedMonthIndex = this.monthNameToIndex(month.month || month.label);
            const monthIndex = parsedMonthIndex >= 0 ? parsedMonthIndex : index;
            const year = monthIndex >= 3 ? (yearParts[0] || today.getFullYear()) : (yearParts[1] || today.getFullYear());
            const value = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
            return { value, label: `${month.month || month.label} ${year}`, month };
        });
        select.innerHTML = options.map((option) =>
            `<option value="${this.escapeAttribute(option.value)}">${this.escapeHtml(option.label)}</option>`
        ).join('');
        const absentLatest = (attendance.absent_dates || []).map((entry) => entry.iso_date).filter(Boolean).sort().pop();
        const preferred = absentLatest ? absentLatest.slice(0, 7) : options.find((option) => option.value === today.toISOString().slice(0, 7))?.value;
        select.value = preferred && options.some((option) => option.value === preferred) ? preferred : (options[0]?.value || '');
        this.renderAttendanceCalendar(attendance, select.value);
    },

    renderAttendanceCalendar: function(attendance, selectedMonth) {
        const calendar = document.getElementById('attendanceCalendar');
        if (!calendar) return;
        if (!selectedMonth) {
            calendar.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No attendance calendar is available.</div>';
            return;
        }
        const [year, monthNumber] = selectedMonth.split('-').map((part) => parseInt(part, 10));
        const monthIndex = monthNumber - 1;
        const workingDates = new Set(attendance.working_dates || []);
        const absentByDate = new Map((attendance.absent_dates || [])
            .filter((entry) => String(entry.iso_date || '').startsWith(selectedMonth))
            .map((entry) => [entry.iso_date, entry]));
        const daysInMonth = new Date(year, monthNumber, 0).getDate();
        const firstDay = new Date(year, monthIndex, 1).getDay();
        const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => `<div class="attendance-weekday">${day}</div>`);
        for (let i = 0; i < firstDay; i += 1) cells.push('<div class="attendance-day empty"></div>');

        for (let day = 1; day <= daysInMonth; day += 1) {
            const iso = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const absent = absentByDate.get(iso);
            let state = 'holiday';
            let label = 'Not marked';
            if (absent) {
                state = 'absent';
                label = absent.status || 'Absent';
            } else if (workingDates.has(iso)) {
                state = 'present';
                label = 'Present';
            }
            const noteButton = absent ? `
                <button class="attendance-note-btn ${absent.parent_reason ? 'submitted' : ''}" type="button" data-absence-date="${this.escapeAttribute(iso)}">
                    ${absent.parent_reason ? 'Reason sent' : 'Add reason'}
                </button>
            ` : '';
            cells.push(`
                <div class="attendance-day ${state}">
                    <span class="attendance-day-number">${day}</span>
                    <span class="attendance-day-status">${this.escapeHtml(label)}</span>
                    ${noteButton}
                </div>
            `);
        }
        calendar.innerHTML = cells.join('');
        calendar.querySelectorAll('[data-absence-date]').forEach((button) => {
            button.addEventListener('click', () => this.openAbsenceNoteModal(button.dataset.absenceDate || ''));
        });
    },

    openAbsenceNoteModal: function(isoDate) {
        const entry = (currentAttendanceData?.absent_dates || []).find((item) => item.iso_date === isoDate);
        if (!entry) {
            showToast('Choose a recorded absent date.', 'error');
            return;
        }
        activeAbsenceDate = isoDate;
        document.getElementById('absenceNoteDate').textContent = entry.date || isoDate;
        document.getElementById('absenceNoteType').value = entry.parent_note_type || 'leave_reason';
        document.getElementById('absenceNoteText').value = entry.parent_reason || '';
        document.getElementById('absenceNoteModal')?.classList.add('open');
        document.getElementById('absenceNoteModal')?.setAttribute('aria-hidden', 'false');
        document.getElementById('absenceNoteText')?.focus();
    },

    closeAbsenceNoteModal: function() {
        activeAbsenceDate = null;
        document.getElementById('absenceNoteModal')?.classList.remove('open');
        document.getElementById('absenceNoteModal')?.setAttribute('aria-hidden', 'true');
    },

    submitAbsenceReason: async function() {
        if (!currentStudent?.Stud_ID || !activeAbsenceDate) return;
        const reason = document.getElementById('absenceNoteText')?.value.trim() || '';
        const noteType = document.getElementById('absenceNoteType')?.value || 'leave_reason';
        if (reason.length < 3) {
            showToast('Enter a leave reason or medical note.', 'error');
            return;
        }
        try {
            const response = await apiClient.post(`/parent/students/${encodeURIComponent(currentStudent.Stud_ID)}/attendance/absence-reason`, {
                absence_date: activeAbsenceDate,
                reason,
                note_type: noteType,
            });
            showToast(response.message || 'Absence reason submitted.', 'success');
            this.closeAbsenceNoteModal();
            await this.loadStudentDashboard(currentStudent.Stud_ID, currentAcademicYear || null);
        } catch (error) {
            showToast(error.message || 'Unable to submit absence reason.', 'error');
        }
    },

    monthNameToIndex: function(value) {
        const normalized = String(value || '').slice(0, 3).toLowerCase();
        return ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(normalized);
    },

    loadMarksAnalysis: async function(studId, academicYear) {
        const container = document.getElementById('marksAnalysisContent');
        if (container) container.innerHTML = '<p class="empty-state">Loading marks analysis...</p>';
        try {
            const query = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : '';
            const response = await apiClient.get(`/parent/students/${encodeURIComponent(studId)}/marks-analysis${query}`);
            if (currentStudent?.Stud_ID !== studId) return;
            if (response.status !== 'success') {
                throw new Error(response.detail || 'Unable to load marks analysis');
            }
            currentMarksAnalysis = response;
            this.renderMarksAnalysis(response);
            this.updateMarksSnapshot(response);
        } catch (error) {
            currentMarksAnalysis = null;
            parentSnapshot.latestMarks = '--';
            parentSnapshot.latestExam = '';
            this.renderParentSnapshot();
            this.renderSmartAlerts();
            this.destroyChart('marksTrend');
            this.destroyChart('marksSubjectCompare');
            this.destroyChart('marksMovement');
            if (container) {
                container.innerHTML = `<p class="empty-state">${this.escapeHtml(error.message || 'Marks analysis is not available.')}</p>`;
            }
            if (!String(error.message || '').toLowerCase().includes('no exam')) {
                console.error('Marks analysis load error', error);
            }
        }
    },

    renderMarksAnalysis: function(payload) {
        const container = document.getElementById('marksAnalysisContent');
        if (!container) return;
        const analysis = payload.analysis || {};
        const latest = analysis.latest_exam || {};
        const summary = analysis.summary || {};
        const notes = analysis.parent_notes || [];
        if (!analysis.has_marks) {
            this.destroyChart('marksTrend');
            this.destroyChart('marksSubjectCompare');
            this.destroyChart('marksMovement');
            container.innerHTML = '<p class="empty-state">No marks have been published for this child yet.</p>';
            return;
        }
        const latestVsClass = Number(summary.latest_vs_class_average || 0);
        const latestVsPrev = summary.latest_vs_previous === null || summary.latest_vs_previous === undefined
            ? null
            : Number(summary.latest_vs_previous || 0);
        const latestTone = latestVsClass >= 0 ? 'good' : 'warn';
        const previousTone = latestVsPrev === null ? '' : latestVsPrev >= 0 ? 'good' : 'bad';
        const rankValue = latest.rank ?? latest.student_rank ?? latest.class_rank ?? summary.latest_rank ?? summary.rank;
        const rankTotal = latest.rank_total ?? latest.total_students ?? summary.rank_total ?? summary.student_count;
        const rankText = rankValue ? `Rank #${this.escapeHtml(rankValue)}${rankTotal ? ` / ${this.escapeHtml(rankTotal)}` : ''}` : 'Rank awaiting';
        container.innerHTML = `
            <div class="marks-hero">
                <div class="marks-summary-card">
                    <span>Latest Exam</span>
                    <strong>${this.escapeHtml(latest.student_percentage ?? 0)}%</strong>
                    <small>${this.escapeHtml(latest.exam || 'Latest exam')} &middot; ${this.escapeHtml(latest.student_total ?? 0)}/${this.escapeHtml(latest.total_max ?? 0)} &middot; ${this.escapeHtml(latest.result || '-')}</small>
                    <div class="marks-rank-badge"><i class="ph ph-trophy"></i><span>${rankText}</span></div>
                    <div class="marks-summary-actions">
                        <button class="action-btn secondary" type="button" id="generateMarksInsightBtn"><i class="ph ph-sparkle"></i> Generate Insight</button>
                    </div>
                </div>
                <div class="marks-notes">
                    ${notes.length ? notes.map((note) => `<div class="marks-note"><i class="ph ph-sparkle"></i><span>${this.escapeHtml(note)}</span></div>`).join('') : '<div class="marks-note"><i class="ph ph-info"></i><span>Marks analysis is ready for this child.</span></div>'}
                </div>
            </div>
            <div class="marks-insight-card" id="marksInsightCard" hidden>
                <div class="marks-insight-title"><i class="ph ph-sparkle"></i><span>Parent Insight</span></div>
                <div id="marksInsightBody">Generating a short parent-friendly summary...</div>
            </div>
            <div class="marks-kpi-grid">
                <div class="marks-kpi"><span>Exams Published</span><strong>${this.escapeHtml(summary.exam_count ?? 0)}</strong></div>
                <div class="marks-kpi"><span>Average Score</span><strong>${this.escapeHtml(summary.average_percentage ?? 0)}%</strong></div>
                <div class="marks-kpi ${latestTone}"><span>Vs Class Avg</span><strong>${latestVsClass >= 0 ? '+' : ''}${this.escapeHtml(latestVsClass)}%</strong></div>
                <div class="marks-kpi ${previousTone}"><span>Vs Previous</span><strong>${latestVsPrev === null ? '-' : `${latestVsPrev >= 0 ? '+' : ''}${this.escapeHtml(latestVsPrev)}%`}</strong></div>
                <div class="marks-kpi ${Number(summary.failed_subjects_count || 0) ? 'bad' : 'good'}"><span>Attention Subjects</span><strong>${this.escapeHtml(summary.failed_subjects_count ?? 0)}</strong></div>
            </div>
            <div class="marks-chart-grid">
                <div class="marks-chart-box marks-chart-box--wide">
                    <div class="marks-chart-head">
                        <span><i class="ph ph-chart-line-up"></i> Exam Trend</span>
                        <small>Student score vs class average</small>
                    </div>
                    <canvas id="marksTrendChart" height="180"></canvas>
                </div>
                <div class="marks-chart-box">
                    <div class="marks-chart-head">
                        <span><i class="ph ph-chart-bar"></i> Latest Subjects</span>
                        <small>Marks, class average, pass mark</small>
                    </div>
                    <canvas id="marksSubjectCompareChart" height="190"></canvas>
                </div>
                <div class="marks-chart-box">
                    <div class="marks-chart-head">
                        <span><i class="ph ph-arrows-clockwise"></i> Movement</span>
                        <small>Change from previous exam</small>
                    </div>
                    <canvas id="marksMovementChart" height="190"></canvas>
                </div>
            </div>
            <div class="marks-section-grid">
                ${this.renderMarksListCard('Strengths', 'ph-trend-up', analysis.strengths || [], 'good')}
                ${this.renderMarksListCard('Needs Attention', 'ph-warning-circle', analysis.attention || [], 'bad')}
                ${this.renderMarksListCard('Improved Subjects', 'ph-arrow-circle-up', analysis.improvements || [], 'good')}
                ${this.renderMarksListCard('Declined Subjects', 'ph-arrow-circle-down', analysis.declines || [], 'bad')}
            </div>
            <h4 class="section-title">Latest Subject Records</h4>
            <div class="marks-subject-grid">
                ${(analysis.subject_comparison || []).map((subject) => this.renderMarksSubjectCard(subject)).join('') || '<p class="empty-state">No subject marks available.</p>'}
            </div>
        `;
        this.renderMarksCharts(analysis);
        document.getElementById('generateMarksInsightBtn')?.addEventListener('click', () => this.loadMarksInsight());
    },

    updateMarksSnapshot: function(payload) {
        const analysis = payload?.analysis || {};
        if (!analysis.has_marks) {
            parentSnapshot.latestMarks = '--';
            parentSnapshot.latestExam = 'No marks published';
        } else {
            const latest = analysis.latest_exam || {};
            parentSnapshot.latestMarks = `${latest.student_percentage ?? 0}%`;
            parentSnapshot.latestExam = latest.exam || 'Latest exam';
        }
        this.renderParentSnapshot();
        this.renderSmartAlerts();
    },

    renderMarksListCard: function(title, icon, rows, tone) {
        return `
            <div class="marks-list-card">
                <h4><i class="ph ${this.escapeAttribute(icon)}"></i> ${this.escapeHtml(title)}</h4>
                <div class="marks-chip-list">
                    ${rows.length ? rows.map((row) => {
                        const delta = row.movement_from_previous !== null && row.movement_from_previous !== undefined
                            ? Number(row.movement_from_previous || 0)
                            : Number(row.class_delta || 0);
                        const suffix = row.movement_from_previous !== null && row.movement_from_previous !== undefined ? 'from previous' : 'vs avg';
                        return `
                            <div class="marks-chip ${tone}">
                                <span>${this.escapeHtml(row.name || '-')}<small>${this.escapeHtml(row.student_mark ?? 0)} / ${this.escapeHtml(row.max_mark ?? '-')}</small></span>
                                <b>${delta >= 0 ? '+' : ''}${this.escapeHtml(delta)} ${this.escapeHtml(suffix)}</b>
                            </div>
                        `;
                    }).join('') : '<p class="empty-state" style="padding:8px;">No records in this group.</p>'}
                </div>
            </div>
        `;
    },

    renderMarksSubjectCard: function(subject) {
        const max = Math.max(Number(subject.max_mark || 0), 1);
        const percentage = Math.max(0, Math.min(100, (Number(subject.student_mark || 0) / max) * 100));
        const below = Number(subject.class_delta || 0) < 0 || subject.status === 'Fail';
        const movement = subject.movement_from_previous === null || subject.movement_from_previous === undefined
            ? '-'
            : `${Number(subject.movement_from_previous || 0) >= 0 ? '+' : ''}${this.escapeHtml(subject.movement_from_previous)}`;
        return `
            <details class="marks-subject-card ${below ? 'below' : 'above'}" ${below ? 'open' : ''}>
                <summary>
                    <span>
                        <strong>${this.escapeHtml(subject.name || '-')}</strong>
                        <small>${this.escapeHtml(subject.student_mark ?? 0)} / ${this.escapeHtml(subject.max_mark ?? '-')} marks</small>
                    </span>
                    <i class="ph ph-caret-down"></i>
                </summary>
                <div class="marks-row"><span>Marks</span><b>${this.escapeHtml(subject.student_mark ?? 0)} / ${this.escapeHtml(subject.max_mark ?? '-')}</b></div>
                <div class="marks-row"><span>Class Avg</span><b>${this.escapeHtml(subject.class_avg ?? 0)}</b></div>
                <div class="marks-row"><span>Delta</span><b>${Number(subject.class_delta || 0) >= 0 ? '+' : ''}${this.escapeHtml(subject.class_delta ?? 0)}</b></div>
                <div class="marks-row"><span>Movement</span><b>${movement}</b></div>
                <div class="marks-row"><span>Pass Mark</span><b>${this.escapeHtml(subject.pass_mark ?? '-')}</b></div>
                <div class="marks-meter"><span style="width:${percentage}%;"></span></div>
                <span class="marks-status-pill">${this.escapeHtml(subject.status || (below ? 'Below avg' : 'Above avg'))}</span>
            </details>
        `;
    },

    loadMarksInsight: async function() {
        if (!currentStudent?.Stud_ID || !currentMarksAnalysis?.analysis?.has_marks) {
            showToast('Marks analysis is not available yet.', 'error');
            return;
        }
        const latest = currentMarksAnalysis.analysis.latest_exam || {};
        const card = document.getElementById('marksInsightCard');
        const body = document.getElementById('marksInsightBody');
        const button = document.getElementById('generateMarksInsightBtn');
        if (card) card.hidden = false;
        if (body) body.textContent = 'Generating a short parent-friendly summary...';
        button?.setAttribute('disabled', 'disabled');
        try {
            const query = currentAcademicYear ? `?academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
            const response = await apiClient.post(`/parent/students/${encodeURIComponent(currentStudent.Stud_ID)}/exam-insight${query}`, {
                exam: latest.exam || '',
            });
            if (body) {
                const sourceNote = response.source === 'claude' ? '' : '<small>Local summary shown because Claude API key is not configured.</small>';
                body.innerHTML = `<p>${this.escapeHtml(response.insight || 'No insight available.')}</p>${sourceNote}`;
            }
        } catch (error) {
            if (body) body.textContent = error.message || 'Unable to generate marks insight.';
            showToast(error.message || 'Unable to generate marks insight.', 'error');
        } finally {
            button?.removeAttribute('disabled');
        }
    },

    destroyChart: function(key) {
        if (_charts[key]) {
            _charts[key].destroy();
            delete _charts[key];
        }
    },

    isMobileViewport: function() {
        return window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
    },

    marksChartOptions: function(extra = {}) {
        const mobile = this.isMobileViewport();
        return {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        boxWidth: mobile ? 10 : 12,
                        padding: mobile ? 10 : 14,
                        font: { size: mobile ? 10 : 11, weight: '700' },
                    },
                },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: '#0f172a',
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    padding: 10,
                },
            },
            scales: {
                x: {
                    ticks: { color: '#475569', font: { size: mobile ? 10 : 11, weight: '700' }, maxRotation: mobile ? 45 : 0 },
                    grid: { display: false },
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: '#475569', font: { size: mobile ? 10 : 11, weight: '700' } },
                    grid: { color: 'rgba(148,163,184,0.18)' },
                },
            },
            ...extra,
        };
    },

    renderMarksCharts: function(analysis) {
        this.renderMarksTrendChart(analysis.exam_trend || []);
        this.renderMarksSubjectCompareChart(analysis.subject_comparison || []);
        this.renderMarksMovementChart(analysis.subject_comparison || []);
    },

    renderMarksTrendChart: function(rows) {
        const canvas = document.getElementById('marksTrendChart');
        this.destroyChart('marksTrend');
        if (!canvas || !rows.length) return;

        _charts.marksTrend = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: {
                labels: rows.map((row) => row.exam || '-'),
                datasets: [
                    {
                        label: 'Student %',
                        data: rows.map((row) => Number(row.student_percentage || 0)),
                        borderColor: '#2563eb',
                        backgroundColor: 'rgba(37,99,235,0.14)',
                        fill: true,
                        tension: 0.38,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        pointBackgroundColor: '#2563eb',
                    },
                    {
                        label: 'Class Avg %',
                        data: rows.map((row) => Number(row.class_average_percentage || 0)),
                        borderColor: '#14b8a6',
                        backgroundColor: 'transparent',
                        borderDash: [6, 4],
                        tension: 0.38,
                        pointRadius: 4,
                        pointBackgroundColor: '#14b8a6',
                    },
                ],
            },
            options: this.marksChartOptions({
                scales: {
                    x: { ticks: { color: '#475569', font: { size: this.isMobileViewport() ? 10 : 11, weight: '700' }, maxRotation: this.isMobileViewport() ? 45 : 0 }, grid: { display: false } },
                    y: { min: 0, max: 100, ticks: { callback: (v) => `${v}%`, color: '#475569' }, grid: { color: 'rgba(148,163,184,0.18)' } },
                },
            }),
        });
    },

    renderMarksSubjectCompareChart: function(rows) {
        const canvas = document.getElementById('marksSubjectCompareChart');
        this.destroyChart('marksSubjectCompare');
        if (!canvas || !rows.length) return;

        _charts.marksSubjectCompare = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: rows.map((row) => row.name || '-'),
                datasets: [
                    {
                        label: 'Student',
                        data: rows.map((row) => Number(row.student_mark || 0)),
                        backgroundColor: 'rgba(37,99,235,0.82)',
                        borderRadius: 8,
                    },
                    {
                        label: 'Class Avg',
                        data: rows.map((row) => Number(row.class_avg || 0)),
                        backgroundColor: 'rgba(20,184,166,0.72)',
                        borderRadius: 8,
                    },
                    {
                        label: 'Pass Mark',
                        data: rows.map((row) => Number(row.pass_mark || 0)),
                        type: 'line',
                        borderColor: '#f97316',
                        backgroundColor: 'transparent',
                        borderDash: [4, 3],
                        borderWidth: 2,
                        pointRadius: 0,
                        fill: false,
                    },
                ],
            },
            options: this.marksChartOptions(),
        });
    },

    renderMarksMovementChart: function(rows) {
        const canvas = document.getElementById('marksMovementChart');
        this.destroyChart('marksMovement');
        if (!canvas || !rows.length) return;
        const movementRows = rows
            .filter((row) => row.movement_from_previous !== null && row.movement_from_previous !== undefined)
            .map((row) => ({ label: row.name || '-', value: Number(row.movement_from_previous || 0) }));
        if (!movementRows.length) {
            const parent = canvas.closest('.marks-chart-box');
            if (parent) {
                parent.insertAdjacentHTML('beforeend', '<p class="empty-state marks-chart-empty">Movement appears after at least two exams.</p>');
            }
            return;
        }

        _charts.marksMovement = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: movementRows.map((row) => row.label),
                datasets: [{
                    label: 'Marks movement',
                    data: movementRows.map((row) => row.value),
                    backgroundColor: movementRows.map((row) => row.value >= 0 ? 'rgba(22,163,74,0.78)' : 'rgba(239,68,68,0.78)'),
                    borderColor: movementRows.map((row) => row.value >= 0 ? '#16a34a' : '#ef4444'),
                    borderWidth: 1,
                    borderRadius: 8,
                }],
            },
            options: this.marksChartOptions({
                indexAxis: this.isMobileViewport() ? 'y' : 'x',
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#0f172a',
                        callbacks: { label: (ctx) => `${ctx.raw} marks from previous` },
                    },
                },
                scales: {
                    x: { grid: { color: 'rgba(148,163,184,0.18)' }, ticks: { color: '#475569' } },
                    y: { grid: { color: 'rgba(148,163,184,0.18)' }, ticks: { color: '#475569' } },
                },
            }),
        });
    },

    openHallTicket: function(exam, year, button) {
        const studentId = currentStudent?.Stud_ID;
        return openParentHallTicket(studentId, exam, year, button, () => currentStudent?.Stud_ID === studentId);
    },

    renderExams: function(exams) {
        currentExams = exams || [];
        const container = document.getElementById('examSummaryList');
        const chartsSection = document.getElementById('examChartsSection');
        if (!exams || !exams.length) {
            container.innerHTML = '<p class="empty-state">No exam records available yet.</p>';
            if (chartsSection) chartsSection.style.display = 'none';
            document.getElementById('heroExam').textContent = '--';
            return;
        }
        const latestExam = exams[exams.length - 1] || {};
        document.getElementById('heroExam').textContent = `${latestExam.student_percentage || 0}%`;

        const examSelect = document.getElementById('examSubjectSelect');
        if (examSelect) {
            examSelect.innerHTML = exams.map((e, i) =>
                `<option value="${i}">${this.escapeHtml(e.exam || `Exam ${i + 1}`)}</option>`
            ).join('');
            examSelect.selectedIndex = exams.length - 1;
            examSelect.onchange = () => this.renderExamSubjectChart(exams[Number(examSelect.value)]);
        }
        if (chartsSection) chartsSection.style.display = '';
        this.renderExamTrendChart(exams);
        this.renderExamSubjectChart(exams[exams.length - 1]);

        container.innerHTML = exams.map((exam, examIndex) => {
            const resultColor = exam.result === 'Pass' ? '#16a34a' : '#dc2626';
            const subjectRows = (exam.subjects || []).map((subject) => {
                const statusColor = subject.status === 'Pass' ? '#16a34a' : '#dc2626';
                return `<tr>
                    <td>${this.escapeHtml(subject.name || '')}</td>
                    <td style="text-align:center;">${subject.max_mark}</td>
                    <td style="text-align:center;">${subject.pass_mark || '-'}</td>
                    <td style="text-align:center;font-weight:600;">${subject.student_mark}</td>
                    <td>${this.renderSubjectComparisonBar(subject)}</td>
                    <td style="text-align:center;color:${statusColor};font-weight:700;">${subject.status}</td>
                </tr>`;
            }).join('');

            return `
                <div style="border:1px solid #dbe4ee;border-radius:12px;margin-bottom:16px;overflow:hidden;">
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#f1f5f9;border-bottom:1px solid #dbe4ee;flex-wrap:wrap;gap:8px;">
                        <div style="font-weight:700;font-size:1rem;color:#0f172a;">${this.escapeHtml(exam.exam || '')}</div>
                        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
                            <span style="font-size:.85rem;color:#475569;">Total: <b>${exam.student_total}/${exam.total_max}</b></span>
                            <span style="font-size:.85rem;color:#475569;">Percentage: <b>${exam.student_percentage}%</b></span>
                            ${exam.failed_count > 0 ? `<span style="background:#fef2f2;color:#dc2626;padding:2px 10px;border-radius:999px;font-size:.8rem;font-weight:700;">${exam.failed_count} Failed</span>` : ''}
                            <span style="background:${exam.result === 'Pass' ? '#f0fdf4' : '#fef2f2'};color:${resultColor};padding:3px 12px;border-radius:999px;font-size:.85rem;font-weight:700;">${exam.result}</span>
                            <button type="button" class="action-btn report-card-btn" data-exam="${this.escapeAttribute(exam.exam || '')}" style="padding:8px 12px;font-size:.8rem;">
                                <i class="ph ph-download-simple"></i> Download Report Card
                            </button>
                            <button type="button" class="action-btn secondary parent-hall-ticket-btn" data-exam="${this.escapeAttribute(exam.exam || '')}">Hall Ticket</button>
                        </div>
                    </div>
                    <div class="table-wrap" style="border:none;border-radius:0;">
                        <table>
                            <thead><tr><th>Subject</th><th style="text-align:center;">Max</th><th style="text-align:center;">Pass</th><th style="text-align:center;">Marks</th><th>Class Comparison</th><th style="text-align:center;">Status</th></tr></thead>
                            <tbody>${subjectRows}</tbody>
                        </table>
                    </div>
                    <details class="ai-insight-card">
                        <summary><span><i class="ph ph-sparkle"></i> AI Insight</span><button type="button" class="action-btn secondary ai-insight-btn" data-exam-index="${examIndex}">Generate</button></summary>
                        <div class="ai-insight-body" id="exam-ai-insight-${examIndex}">Generate a short parent-friendly performance summary for this exam.</div>
                    </details>
                </div>
            `;
        }).join('');

        container.querySelectorAll('.report-card-btn').forEach((button) => {
            button.addEventListener('click', () => this.downloadReportCard(button.dataset.exam || ''));
        });
        container.querySelectorAll('.parent-hall-ticket-btn').forEach((button) => {
            button.addEventListener('click', () => this.openHallTicket(button.dataset.exam || '', currentAcademicYear, button));
        });
        container.querySelectorAll('.ai-insight-btn').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.preventDefault();
                button.closest('details')?.setAttribute('open', 'open');
                const index = Number(button.dataset.examIndex || 0);
                this.loadExamInsight(index, button);
            });
        });
        this.labelizeTables();
    },

    renderSubjectComparisonBar: function(subject) {
        const max = Math.max(Number(subject.max_mark || 0), Number(subject.student_mark || 0), Number(subject.class_avg || 0), 1);
        const studentPct = Math.min(100, Math.max(0, (Number(subject.student_mark || 0) / max) * 100));
        const avgPct = Math.min(100, Math.max(0, (Number(subject.class_avg || 0) / max) * 100));
        const delta = Number(subject.class_delta ?? (Number(subject.student_mark || 0) - Number(subject.class_avg || 0)));
        const tone = delta >= 0 ? 'above' : 'below';
        return `
            <div class="subject-compare ${tone}" title="Student ${subject.student_mark || 0}, class average ${subject.class_avg || 0}">
                <div class="subject-compare-track">
                    <span class="subject-compare-fill" style="width:${studentPct}%;"></span>
                    <span class="subject-compare-avg" style="left:${avgPct}%;"></span>
                </div>
                <small>${this.escapeHtml(subject.class_avg || 0)} avg · ${delta >= 0 ? '+' : ''}${this.escapeHtml(delta)} marks</small>
            </div>
        `;
    },

    loadExamInsight: async function(examIndex, button) {
        if (!currentStudent?.Stud_ID) return;
        const exam = currentExams[examIndex] || currentExams[currentExams.length - 1] || {};
        const target = document.getElementById(`exam-ai-insight-${examIndex}`);
        if (target) target.textContent = 'Generating insight...';
        button?.setAttribute('disabled', 'disabled');
        try {
            const query = currentAcademicYear ? `?academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
            const response = await apiClient.post(`/parent/students/${encodeURIComponent(currentStudent.Stud_ID)}/exam-insight${query}`, {
                exam: exam.exam || '',
            });
            if (target) {
                const sourceNote = response.source === 'claude' ? '' : '<small>Claude API key is not configured, so a local summary is shown.</small>';
                target.innerHTML = `<p>${this.escapeHtml(response.insight || 'No insight available.')}</p>${sourceNote}`;
            }
        } catch (error) {
            if (target) target.textContent = error.message || 'Unable to generate AI insight.';
            showToast(error.message || 'Unable to generate AI insight.', 'error');
        } finally {
            button?.removeAttribute('disabled');
        }
    },

    loadFeeSummary: async function(studId, academicYear) {
        try {
            const query = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : '';
            const sum = await apiClient.get(`/parent/students/${encodeURIComponent(studId)}/fee-summary${query}`);
            if (currentStudent?.Stud_ID !== studId) return;
            if (sum.status !== 'success') {
                return;
            }
            currentFeeData = sum;

            const summary = sum.summary || {};
            document.getElementById('fee_academic_year').textContent = sum.academic_year || 'N/A';
            document.getElementById('fee_expected').textContent = `Rs ${feeFormat(summary.total_expected)}`;
            document.getElementById('fee_paid').textContent = `Rs ${feeFormat(summary.total_paid)}`;
            document.getElementById('fee_balance').textContent = `Rs ${feeFormat(summary.balance)}`;
            document.getElementById('fee_concession').textContent = `Rs ${feeFormat(summary.total_concession)}`;
            document.getElementById('heroFee').textContent = `Rs ${feeFormat(summary.balance)}`;
            lastDueFee = { feeType: 'Pending Fee', balance: Number(summary.balance || 0) };
            parentSnapshot.feeBalance = Number(summary.balance || 0);

            const feeBreakdown = document.getElementById('feeBreakdown');
            feeBreakdown.innerHTML = '';
            if (!(sum.fee_data || []).length) {
                feeBreakdown.innerHTML = '<tr><td colspan="5">No fee summary found.</td></tr>';
            }
            (sum.fee_data || []).forEach((item) => {
                feeBreakdown.insertAdjacentHTML('beforeend', `
                    <tr>
                        <td>${this.escapeHtml(item.FeeType || '')}</td>
                        <td>Rs ${feeFormat(item.TotalFee)}</td>
                        <td>Rs ${feeFormat(item.Paid)}</td>
                        <td>Rs ${feeFormat(item.Concession)}</td>
                        <td>Rs ${feeFormat(item.Balance)}</td>
                    </tr>
                `);
            });

            const unpaidFeeTable = document.getElementById('unpaidFeeTable');
            unpaidFeeTable.innerHTML = '';
            if (!(sum.unpaid_fee_data || []).length) {
                unpaidFeeTable.innerHTML = '<tr><td colspan="8">No unpaid fee types.</td></tr>';
            }
            const firstDue = (sum.unpaid_fee_data || []).find((item) => Number(item.Balance || 0) > 0);
            if (firstDue) {
                lastDueFee = { feeType: firstDue.FeeType || 'Pending Fee', balance: Number(firstDue.Balance || 0) };
            }
            (sum.unpaid_fee_data || []).forEach((item, index) => {
                const dueBadge = this.renderFeeDueBadge(item.DueDate || '');
                unpaidFeeTable.insertAdjacentHTML('beforeend', `
                    <tr>
                        <td><input class="fee-select-check pending-fee-checkbox" type="checkbox" data-fee-index="${index}" aria-label="Select ${this.escapeAttribute(item.FeeType || 'fee')}"></td>
                        <td>${this.escapeHtml(item.FeeType || '')}</td>
                        <td>Rs ${feeFormat(item.TotalFee)}</td>
                        <td>Rs ${feeFormat(item.Paid)}</td>
                        <td>Rs ${feeFormat(item.Concession)}</td>
                        <td>Rs ${feeFormat(item.Balance)}</td>
                        <td>${dueBadge}</td>
                        <td><button class="action-btn pay-fee-btn" type="button" data-fee-type="${this.escapeAttribute(item.FeeType || '')}" data-balance="${Number(item.Balance || 0)}">Pay Fee</button></td>
                    </tr>
                `);
            });
            unpaidFeeTable.querySelectorAll('.pay-fee-btn').forEach((button) => {
                button.addEventListener('click', () => {
                    this.requestPayFee(button.dataset.feeType || '', Number(button.dataset.balance || 0));
                });
            });

            const feeTransactions = document.getElementById('feeTransactions');
            feeTransactions.innerHTML = '';
            if (!(sum.transaction_history || []).length) {
                feeTransactions.innerHTML = '<tr><td colspan="6">No fee transactions found.</td></tr>';
            }
            (sum.transaction_history || []).forEach((transaction, index) => {
                feeTransactions.insertAdjacentHTML('beforeend', `
                    <tr>
                        <td>${this.escapeHtml(String(transaction.On_Date || '').slice(0, 10))}</td>
                        <td>${this.escapeHtml(String(transaction.Fee_Reciept_No || ''))}</td>
                        <td>${this.escapeHtml(transaction.Type || transaction.Details || '')}</td>
                        <td>${this.escapeHtml(transaction.PaidBy || '')}</td>
                        <td>Rs ${feeFormat(transaction.Amount_Paid || 0)}</td>
                        <td><button class="action-btn pay-fee-btn" type="button" data-receipt-index="${index}"><i class="ph ph-download-simple"></i> Receipt</button></td>
                    </tr>
                `);
            });
            feeTransactions.querySelectorAll('[data-receipt-index]').forEach((button) => {
                button.addEventListener('click', () => {
                    const row = (currentFeeData?.transaction_history || [])[Number(button.dataset.receiptIndex)];
                    this.downloadFeeReceipt(row);
                });
            });
            this.syncBulkFeeControls();
            this.updateFeeActions();
            this.labelizeTables();
            this.renderParentSnapshot();
            this.renderSmartAlerts();
        } catch (e) {
            console.error('Fee summary error', e);
            parentSnapshot.feeBalance = null;
            this.renderParentSnapshot();
            this.renderSmartAlerts();
            this.showDashboardStatus('Unable to load fee summary.', 'panelFee');
        }
    },

    renderFeeDueBadge: function(dueDate) {
        if (!dueDate) return '<span class="fee-due-badge gray">No due date</span>';
        const due = new Date(`${String(dueDate).slice(0, 10)}T00:00:00`);
        if (Number.isNaN(due.getTime())) return '<span class="fee-due-badge gray">No due date</span>';
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const days = Math.ceil((due.getTime() - today.getTime()) / 86400000);
        const color = days > 7 ? 'green' : days >= 3 ? 'amber' : 'red';
        const label = days < 0 ? `Overdue ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`;
        return `<span class="fee-due-badge ${color}" title="${this.escapeAttribute(dueDate)}">${this.escapeHtml(label)}</span>`;
    },

    toggleAllPendingFees: function(checked) {
        document.querySelectorAll('.pending-fee-checkbox').forEach((checkbox) => {
            checkbox.checked = checked;
        });
        this.syncBulkFeeControls();
    },

    getSelectedPendingFees: function() {
        const dues = currentFeeData?.unpaid_fee_data || [];
        return Array.from(document.querySelectorAll('.pending-fee-checkbox:checked'))
            .map((checkbox) => dues[Number(checkbox.dataset.feeIndex)])
            .filter((item) => item && Number(item.Balance || 0) > 0);
    },

    syncBulkFeeControls: function() {
        const hasDues = Boolean((currentFeeData?.unpaid_fee_data || []).some((item) => Number(item.Balance || 0) > 0));
        const bulkBtn = document.getElementById('bulkPayFeeBtn');
        const selectAll = document.getElementById('selectAllPendingFees');
        if (bulkBtn) bulkBtn.disabled = !hasDues;
        if (selectAll) {
            selectAll.disabled = !hasDues;
            selectAll.checked = false;
        }
        document.querySelectorAll('.pending-fee-checkbox').forEach((checkbox) => {
            checkbox.addEventListener('change', () => {
                const all = Array.from(document.querySelectorAll('.pending-fee-checkbox'));
                if (selectAll) selectAll.checked = all.length > 0 && all.every((item) => item.checked);
            });
        });
    },

    requestSelectedFeesPayment: function() {
        const selected = this.getSelectedPendingFees();
        if (!selected.length) {
            showToast('Select at least one pending fee head.', 'error');
            return;
        }
        const total = selected.reduce((sum, item) => sum + Number(item.Balance || 0), 0);
        this.requestPayFee(
            selected.map((item) => item.FeeType || 'Pending Fee').join(', '),
            total,
            selected
        );
    },

    downloadFeeReceipt: async function(transaction) {
        if (!transaction) {
            showToast('Receipt details are not available.', 'error');
            return;
        }
        if (typeof window.html2pdf === 'undefined') {
            showToast('PDF generator is not loaded.', 'error');
            return;
        }
        const receiptNo = transaction.Fee_Reciept_No || transaction.ID || 'receipt';
        const receiptRows = transaction.Fee_Reciept_No
            ? (currentFeeData?.transaction_history || []).filter((row) => String(row.Fee_Reciept_No || '') === String(transaction.Fee_Reciept_No || ''))
            : [transaction];
        const receipt = this.buildParentReceiptElement(transaction, receiptRows);
        document.body.appendChild(receipt);
        try {
            const studentName = currentStudent?.Stud_Name || currentStudent?.Stud_ID || 'Student';
            await window.html2pdf().set({
                margin: 8,
                filename: `FeeReceipt_${String(receiptNo).replace(/[^\w.-]+/g, '_')}_${String(studentName).replace(/[^\w.-]+/g, '_')}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            }).from(receipt).save();
        } catch (error) {
            showToast(error.message || 'Unable to download receipt.', 'error');
        } finally {
            receipt.remove();
        }
    },

    buildParentReceiptElement: function(transaction, receiptRows = [transaction]) {
        const wrapper = document.createElement('div');
        const school = currentProfileData?.school_profile || {};
        const student = currentProfileData?.student || currentStudent || {};
        const receiptNo = transaction.Fee_Reciept_No || transaction.ID || '';
        const totalPaid = receiptRows.reduce((sum, row) => sum + Number(row.Amount_Paid || 0), 0);
        const receiptBody = receiptRows.map((row) => `
            <tr>
                <td style="border:1px solid #e2e8f0;padding:8px;">${this.escapeHtml(row.Type || '')}</td>
                <td style="border:1px solid #e2e8f0;padding:8px;">${this.escapeHtml(row.Details || '')}</td>
                <td style="border:1px solid #e2e8f0;padding:8px;text-align:right;font-weight:900;">Rs ${feeFormat(row.Amount_Paid || 0)}</td>
            </tr>
        `).join('');
        wrapper.style.cssText = 'position:fixed;left:-20000px;top:0;width:190mm;background:#ffffff;color:#0f172a;font-family:Inter,Arial,sans-serif;padding:14mm;';
        wrapper.innerHTML = `
            <div style="border:1px solid #cbd5e1;border-radius:16px;padding:18px;">
                <div style="text-align:center;border-bottom:2px solid #dbeafe;padding-bottom:12px;margin-bottom:14px;">
                    <div style="font-size:22px;font-weight:900;color:#1d4ed8;">${this.escapeHtml(school.school_name || school.SchoolName || 'Institute ERP')}</div>
                    <div style="font-size:12px;color:#475569;margin-top:4px;">${this.escapeHtml([school.sub_line, school.address_line1, school.address_line2, school.address_line3].filter(Boolean).join(' | '))}</div>
                    <div style="margin-top:10px;display:inline-block;padding:6px 14px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:800;">Fee Receipt #${this.escapeHtml(String(receiptNo || '-'))}</div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;font-size:13px;">
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#f8fafc;">
                        <div><strong>Student:</strong> ${this.escapeHtml(student.Stud_Name || currentStudent?.Stud_Name || '')}</div>
                        <div><strong>Student ID:</strong> ${this.escapeHtml(student.Stud_ID || currentStudent?.Stud_ID || '')}</div>
                        <div><strong>Class / Section:</strong> ${this.escapeHtml(student.Course || currentStudent?.Course || '')} / ${this.escapeHtml(student.Section || currentStudent?.Section || '')}</div>
                        <div><strong>Academic Year:</strong> ${this.escapeHtml(currentFeeData?.academic_year || currentAcademicYear || '')}</div>
                    </div>
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#f8fafc;">
                        <div><strong>Date:</strong> ${this.escapeHtml(String(transaction.On_Date || '').slice(0, 10))}</div>
                        <div><strong>Time:</strong> ${this.escapeHtml(transaction.Time || '')}</div>
                        <div><strong>Paid By:</strong> ${this.escapeHtml(transaction.PaidBy || '')}</div>
                        <div><strong>Mode:</strong> ${this.escapeHtml(transaction.Payment_Mode || transaction.PaidBy || '')}</div>
                    </div>
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px;">
                    <thead><tr><th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:left;">Fee Type</th><th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:left;">Remarks</th><th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:right;">Amount</th></tr></thead>
                    <tbody>${receiptBody}</tbody>
                </table>
                <div style="display:flex;justify-content:flex-end;font-size:16px;font-weight:900;">Total Paid: Rs ${feeFormat(totalPaid)}</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:36px;text-align:center;font-size:12px;color:#334155;">
                    <div><div style="border-top:1px solid #94a3b8;padding-top:6px;">${this.escapeHtml(school.signature_left || 'Received By')}</div></div>
                    <div><div style="border-top:1px solid #94a3b8;padding-top:6px;">${this.escapeHtml(school.signature_center || 'Authorized Signatory')}</div></div>
                </div>
            </div>
        `;
        return wrapper;
    },

    loadNotifications: async function(studId) {
        try {
            const notifContainer = document.getElementById('notificationsList');
            notifContainer.innerHTML = '<p style="color: #999;">Loading notifications...</p>';

            const response = await apiClient.get(`/parent/notifications?stud_id=${encodeURIComponent(studId)}`);
            if (currentStudent?.Stud_ID !== studId) return;
            if (response.status === 'success') {
                currentNotifications = response.notifications || [];
                this.renderNotifications(studId);
            }
        } catch (e) {
            console.error('Notification load error', e);
            document.getElementById('notificationsList').innerHTML = '<p style="color: #ef4444;">Failed to load notifications.</p>';
            this.showDashboardStatus('Unable to load notifications.', 'panelNotifications');
        }
    },

    getNotificationCategory: function(notif) {
        if (String(notif.message || '').toLowerCase().startsWith('homework reminder:')) return 'homework';
        const text = `${notif.category || ''} ${notif.source || ''} ${notif.title || ''} ${notif.message || ''}`.toLowerCase();
        if (text.includes('fee') || text.includes('payment') || text.includes('receipt') || text.includes('due') || text.includes('balance')) return 'fees';
        if (text.includes('exam') || text.includes('mark') || text.includes('result') || text.includes('report')) return 'exams';
        if (text.includes('attendance') || text.includes('absent') || text.includes('leave') || text.includes('present')) return 'attendance';
        return 'general';
    },

    renderNotifications: function(studId) {
        const notifContainer = document.getElementById('notificationsList');
        if (!notifContainer) return;
        const notifs = currentNotifications || [];
        const unreadCount = notifs.filter((n) => !Number(n.is_read || 0)).length;
        this.updateNotifBadge(unreadCount);
        document.getElementById('heroUnread').textContent = String(unreadCount);
        parentSnapshot.unreadCount = unreadCount;
        this.renderParentSnapshot();
        this.renderSmartAlerts();
        const preview = document.getElementById('notificationPreview');
        if (preview) {
            const unread = notifs.find((n) => !Number(n.is_read || 0));
            preview.textContent = unread
                ? `Unread: ${String(unread.message || '').slice(0, 110)}${String(unread.message || '').length > 110 ? '...' : ''}`
                : 'No unread notification preview yet.';
        }
        document.getElementById('markAllNotificationsRead')?.toggleAttribute('disabled', unreadCount === 0);
        document.querySelectorAll('[data-notification-filter]').forEach((button) => {
            const filter = button.dataset.notificationFilter || 'all';
            button.classList.toggle('active', filter === currentNotificationFilter);
            const count = filter === 'all'
                ? notifs.length
                : notifs.filter((notif) => this.getNotificationCategory(notif) === filter).length;
            const countEl = button.querySelector('span');
            if (countEl) countEl.textContent = String(count);
        });

        const filtered = currentNotificationFilter === 'all'
            ? notifs
            : notifs.filter((notif) => this.getNotificationCategory(notif) === currentNotificationFilter);
        if (!notifs.length) {
            notifContainer.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No notifications yet.</p>';
            return;
        }
        if (!filtered.length) {
            notifContainer.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No notifications in this category.</p>';
            return;
        }

        notifContainer.innerHTML = `
            <div style="display: grid; gap: 12px;">
                ${filtered.map((notif) => this.renderNotificationCard(notif, studId)).join('')}
            </div>
        `;
    },

    renderNotificationCard: function(notif, studId) {
        const createdDate = notif.created_at ? new Date(notif.created_at).toLocaleString() : '';
        const isRead = Number(notif.is_read || 0) === 1;
        const sourceLabel = notif.source === 'parent' ? 'Parent Notice' : 'Institute Notice';
        const category = this.getNotificationCategory(notif);
        const categoryLabel = category.charAt(0).toUpperCase() + category.slice(1);
        const unreadBadge = isRead ? '' : '<span class="notification-new-badge">NEW</span>';
        return `
            <div class="notification-card ${isRead ? 'read' : 'unread'}"
                 onclick="window.parentManager.markNotificationRead('${this.escapeAttribute(notif.source || 'school')}', ${notif.id}, '${this.escapeAttribute(studId)}', this)">
                <div style="display:flex;justify-content:space-between;align-items:start;gap:12px;">
                    <div style="flex:1;">
                        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px;">
                            <span class="notification-source"><i class="ph ph-megaphone"></i>${this.escapeHtml(sourceLabel)}</span>
                            <span class="notification-category">${this.escapeHtml(categoryLabel)}</span>
                            ${unreadBadge}
                        </div>
                        <p style="margin:0;font-weight:700;color:var(--kendo-heading);word-break:break-word;">${this.escapeHtml(notif.message)}</p>
                        <p style="margin:8px 0 0 0;font-size:12px;color:var(--kendo-muted);">
                            <i class="ph ph-calendar" style="font-size:12px;"></i> ${this.escapeHtml(createdDate)}
                        </p>
                    </div>
                </div>
            </div>
        `;
    },

    loadTransport: async function(studId, options = {}) {
        const statusEl = document.getElementById('transportStatus');
        const emptyEl = document.getElementById('transportEmpty');
        const contentEl = document.getElementById('transportContent');
        if (statusEl && !options.silent) {
            statusEl.className = 'transport-status';
            statusEl.innerHTML = '<i class="ph ph-bus"></i> Loading';
        }
        if (!options.silent) {
            if (emptyEl) emptyEl.style.display = 'none';
            if (contentEl) contentEl.style.display = 'none';
            document.getElementById('heroTransport').textContent = '--';
        }

        try {
            const response = await apiClient.get(`/transport/parent/students/${encodeURIComponent(studId)}/summary`);
            if (currentStudent?.Stud_ID !== studId) return;
            const transport = response.transport || {};
            if (response.status !== 'success' || !transport.assigned) {
                this.renderTransportEmpty(transport.tracking_status || 'Not assigned');
                return;
            }
            this.renderTransport(transport);
        } catch (error) {
            console.error('Transport summary error', error);
            this.renderTransportEmpty('Unavailable');
        }
    },

    renderTransportEmpty: function(label) {
        const statusEl = document.getElementById('transportStatus');
        const emptyEl = document.getElementById('transportEmpty');
        const contentEl = document.getElementById('transportContent');
        const normalized = this.getTransportTrackingState(label || 'Offline');
        if (statusEl) {
            statusEl.className = `transport-status ${normalized.key}`;
            statusEl.innerHTML = `<i class="${normalized.icon}"></i> ${this.escapeHtml(normalized.label)}`;
        }
        if (emptyEl) emptyEl.style.display = '';
        if (contentEl) contentEl.style.display = 'none';
        document.getElementById('heroTransport').textContent = normalized.label;
        this.renderTransportEta({ available: false, text: label || 'Unavailable' });
    },

    getTransportTrackingState: function(status, latest = null) {
        const raw = String(status || '').trim().toLowerCase();
        let key = 'not-started';
        if (raw.includes('live') || raw.includes('moving') || raw.includes('running')) key = 'live';
        else if (raw.includes('delay') || raw.includes('late')) key = 'delayed';
        else if (raw.includes('offline') || raw.includes('unavailable') || raw.includes('not assigned')) key = 'offline';
        else if (raw.includes('not started') || raw.includes('waiting') || raw.includes('pending')) key = 'not-started';
        else if (latest) key = 'live';

        const states = {
            live: {
                key: 'live',
                label: 'Live',
                icon: 'ph ph-broadcast',
                text: 'Bus is sharing live location for this route.'
            },
            delayed: {
                key: 'delayed',
                label: 'Delayed',
                icon: 'ph ph-clock-countdown',
                text: 'Bus is assigned, but the route is running behind schedule.'
            },
            offline: {
                key: 'offline',
                label: 'Offline',
                icon: 'ph ph-wifi-slash',
                text: 'Live tracking is currently unavailable from the driver app.'
            },
            'not-started': {
                key: 'not-started',
                label: 'Not Started',
                icon: 'ph ph-play-circle',
                text: 'Route has not started yet. Live location will appear after driver check-in.'
            }
        };
        return states[key];
    },

    updateTrackingStatusCard: function(state, latest, bus, pickup, eta = null) {
        const pill = document.getElementById('trackingStatusPill');
        const text = document.getElementById('trackingStatusText');
        if (pill) {
            pill.className = `transport-status ${state.key}`;
            pill.innerHTML = `<i class="${state.icon}"></i> ${this.escapeHtml(state.label)}`;
        }
        if (text) {
            const route = pickup?.route_no || bus?.Route || '';
            const etaText = eta?.available ? ` ${eta.label || 'ETA'}: ${eta.text || ''}.` : '';
            const suffix = latest?.recorded_at
                ? ` Last update ${latest.recorded_at}${route ? ` on route ${route}` : ''}.`
                : '';
            text.textContent = `${state.text}${etaText}${suffix}`;
        }
        document.querySelectorAll('[data-tracking-status-option]').forEach((item) => {
            item.classList.toggle('active', item.dataset.trackingStatusOption === state.key);
        });
    },

    renderTransport: function(transport) {
        const status = transport.tracking_status || 'Waiting for driver app';
        const statusEl = document.getElementById('transportStatus');
        document.getElementById('transportEmpty').style.display = 'none';
        document.getElementById('transportContent').style.display = '';

        const buses = transport.buses || [];
        const bus = buses[0] || {};
        const pickup = transport.pickup || {};
        const drop = transport.drop || {};
        const latest = transport.latest_location || null;
        const eta = transport.eta || null;
        const trackingState = this.getTransportTrackingState(status, latest);

        if (statusEl) {
            statusEl.className = `transport-status ${trackingState.key}`;
            statusEl.innerHTML = `<i class="${trackingState.icon}"></i> ${this.escapeHtml(trackingState.label)}`;
        }
        document.getElementById('heroTransport').textContent = trackingState.label;
        this.updateTrackingStatusCard(trackingState, latest, bus, pickup, eta);

        document.getElementById('transportBus').textContent =
            [bus.Plate_tag, bus.VIN, bus.Model || bus.Make].filter(Boolean).join(' | ') || 'Bus not linked';
        document.getElementById('transportDriver').innerHTML = this.renderDriverContact(bus);
        this.renderTransportEta(eta);
        document.getElementById('transportLastSeen').textContent = latest
            ? `${latest.recorded_at || '-'} (${latest.age_minutes} min ago)`
            : 'Waiting for Android driver app';
        document.getElementById('transportSpeed').textContent = latest ? `${latest.speed_kmph || 0} km/h` : '--';
        document.getElementById('transportMapCaption').textContent = latest
            ? `Bus ${latest.vin || ''} is reporting on route ${latest.route_no || bus.Route || ''}.`
            : 'Waiting for live bus location from driver app.';

        document.getElementById('pickupRouteLabel').textContent = pickup.route_no ? `Route ${pickup.route_no}` : 'Pickup route not set';
        document.getElementById('pickupStopLabel').textContent = pickup.stop ? `Your stop: ${pickup.stop}` : 'Pickup stop not set';
        document.getElementById('dropRouteLabel').textContent = drop.route_no ? `Route ${drop.route_no}` : 'Drop route not set';
        document.getElementById('dropStopLabel').textContent = drop.stop ? `Your stop: ${drop.stop}` : 'Drop stop not set';
        document.getElementById('transportPrivacyNote').textContent = transport.privacy_note || 'Parents can view only the route linked to their mapped child.';

        this.renderRouteStops('pickupStops', pickup.stops || [], pickup.stop || '', 'PickupTime');
        this.renderRouteStops('dropStops', drop.stops || [], drop.stop || '', 'DropTime');
    },

    renderDriverContact: function(bus) {
        const driver = bus.Current_Driver || 'Driver not assigned';
        const mobile = String(bus.Mobile || '').trim();
        const safeMobile = mobile.replace(/[^\d+]/g, '');
        if (!mobile) return this.escapeHtml(driver);
        return `
            <span>${this.escapeHtml(driver)}</span><br>
            <a class="driver-call-link" href="tel:${this.escapeAttribute(safeMobile)}"><i class="ph ph-phone-call"></i>${this.escapeHtml(mobile)}</a>
        `;
    },

    renderTransportEta: function(eta) {
        const value = document.getElementById('transportEtaValue');
        const meta = document.getElementById('transportEtaMeta');
        if (!value || !meta) return;
        if (!eta?.available) {
            value.textContent = eta?.text || 'ETA unavailable';
            meta.textContent = eta?.refreshed_at ? `Updated ${eta.refreshed_at}` : 'Waiting for route timing';
            return;
        }
        value.textContent = eta.text || 'ETA available';
        meta.textContent = `${eta.stop || 'Stop'}${eta.scheduled_time ? ` at ${eta.scheduled_time}` : ''} · ${eta.source || 'Updated'} · ${eta.refreshed_at || ''}`;
    },

    renderRouteStops: function(containerId, stops, selectedStop, timeKey) {
        const container = document.getElementById(containerId);
        if (!container) return;
        if (!stops.length) {
            container.innerHTML = '<div class="empty-state" style="padding:10px;">No stops configured.</div>';
            return;
        }
        container.innerHTML = stops.map((stop) => {
            const isActive = String(stop.Stop || '') === String(selectedStop || '');
            const time = stop[timeKey] || '';
            return `
                <div class="route-stop${isActive ? ' active' : ''}">
                    <span class="route-stop-order">${this.escapeHtml(String(stop.StopOrder || '-'))}</span>
                    <span><b>${this.escapeHtml(stop.Stop || '')}</b>${isActive ? '<br><small>Your stop</small>' : ''}</span>
                    <span>${this.escapeHtml(time || '--')}</span>
                </div>
            `;
        }).join('');
    },

    loadAssignments: async function(studId) {
        const container = document.getElementById('assignmentList');
        container.innerHTML = '<p style="color: #999;">Loading assignments...</p>';
        try {
            const response = await apiClient.get(`/assignment-tracker/parent/student/${encodeURIComponent(studId)}`);
            if (currentStudent?.Stud_ID !== studId) return;
            if (response.status !== 'success') {
                currentAssignments = [];
                parentSnapshot.homeworkCount = 0;
                this.renderParentSnapshot();
                this.renderSmartAlerts();
                container.innerHTML = '<p style="color: #ef4444;">Failed to load assignments.</p>';
                return;
            }

            const rows = response.assignments || [];
            currentAssignments = rows;
            parentSnapshot.homeworkCount = rows.filter((row) => !['completed', 'reviewed'].includes(String(row.status || '').toLowerCase())).length;
            this.renderParentSnapshot();
            this.renderSmartAlerts();
            this.renderHomeworkList();
        } catch (e) {
            console.error('Assignment load error', e);
            currentAssignments = [];
            parentSnapshot.homeworkCount = 0;
            this.renderParentSnapshot();
            this.renderSmartAlerts();
            container.innerHTML = '<p style="color: #ef4444;">Failed to load assignments.</p>';
            this.showDashboardStatus('Unable to load assignments.', 'panelAssignments');
        }
    },

    renderHomeworkList: function() {
        const container = document.getElementById('assignmentList');
        const query = (document.getElementById('parent-homework-search')?.value || '').trim().toLowerCase();
        const period = document.getElementById('parent-homework-period')?.value;
        const status = document.getElementById('parent-homework-status')?.value;
        const rows = currentAssignments.filter(row => {
            if (query && !`${row.subject_name || ''} ${row.title || ''} ${row.homework_text || ''}`.toLowerCase().includes(query)) return false;
            if (period && (row.period || 'daily') !== period) return false;
            if (status === 'pending' && ['submitted','reviewed','completed'].includes(row.status)) return false;
            if (status && status !== 'pending' && row.status !== status) return false;
            return true;
        });
        if (!rows.length) {
            container.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No assignments available for this student.</p>';
            return;
        }

        const groups = rows.reduce((acc, row) => {
            const day = row.assignment_date || row.due_date || 'No date';
            acc[day] = acc[day] || [];
            acc[day].push(row);
            return acc;
        }, {});

        container.innerHTML = Object.entries(groups).map(([day, items]) => `
            <section class="homework-day">
                <div class="homework-day-head">
                <span><i class="ph ph-calendar"></i> ${this.escapeHtml(day)}</span>
                <span>${items.length} homework item${items.length === 1 ? '' : 's'}</span>
                </div>
                ${items.map((row) => this.renderHomeworkCard(row)).join('')}
            </section>
        `).join('');
        this.labelizeTables();
    },

    renderHomeworkCard: function(row) {
        const status = row.status || 'assigned';
        const isCompleted = status === 'completed' || status === 'reviewed';
        const statusColor = isCompleted ? '#15803d' : '#1d4ed8';
        const statusBg = isCompleted ? '#dcfce7' : '#dbeafe';
        const seenAt = row.parent_seen_at ? String(row.parent_seen_at).slice(0, 19) : '';
        return `
            <article class="homework-card">
                <div style="display:flex; justify-content:space-between; gap:12px; align-items:flex-start; flex-wrap:wrap;">
                    <div>
                        <div style="font-weight:800; color:#0f172a;">${this.escapeHtml(row.subject_name || row.title || 'Homework')}</div>
                        <div style="color:#64748b; font-size:0.9rem; margin-top:4px;">
                            Due: ${this.escapeHtml(row.due_date || '-')} | Type: ${this.escapeHtml(row.period === 'year_goal' ? 'Year goal' : row.period || 'daily')} | ${this.escapeHtml(row.work_type || 'homework')}
                        </div>
                    </div>
                    <span style="display:inline-block; padding:5px 10px; border-radius:999px; font-size:0.8rem; font-weight:800; background:${statusBg}; color:${statusColor};">${this.escapeHtml(this.formatStatus(status))}</span>
                </div>
                <div style="margin-top:8px;font-weight:700">${this.escapeHtml(row.title || '')}</div>
                <div style="margin-top:10px; color:#111827;"><strong>Homework:</strong> ${this.escapeHtml(row.homework_text || '-')}</div>
                ${row.teaching_plan ? `<div style="margin-top:8px; white-space:pre-wrap;"><strong>Teaching plan:</strong> ${this.escapeHtml(row.teaching_plan)}</div>` : ''}
                ${row.classwork_text ? `<div style="margin-top:8px; color:#334155;"><strong>Classwork:</strong> ${this.escapeHtml(row.classwork_text)}</div>` : ''}
                ${row.student_notes ? `<div style="margin-top:8px; color:#334155;"><strong>Teacher Note:</strong> ${this.escapeHtml(row.student_notes)}</div>` : ''}
                ${this.renderAttachments(row.attachments || [])}
                ${this.renderSubmissionAttachments(row.submission_attachments || [])}
                ${row.teacher_feedback ? `<div style="margin-top:8px"><strong>Teacher feedback:</strong> ${this.escapeHtml(row.teacher_feedback)}</div>` : ''}
                ${row.period === 'year_goal' ? `<div style="margin-top:8px"><strong>Goal progress:</strong> ${Number(row.goal_progress) || 0}%<progress max="100" value="${Number(row.goal_progress) || 0}"></progress></div>` : ''}
                ${row.goal_id ? `<div>Milestone for year goal #${Number(row.goal_id)}</div>` : ''}
                ${row.remarks ? `<div style="margin-top:8px; color:#475569;"><strong>Previous note:</strong> ${this.escapeHtml(row.remarks)}</div>` : ''}
                ${seenAt ? `<div style="margin-top:6px;color:#0369a1;font-weight:800;"><i class="ph ph-eye"></i> Seen on ${this.escapeHtml(seenAt)}</div>` : ''}
                ${row.completed_at ? `<div style="margin-top:6px; color:#15803d; font-weight:700;">Completed on ${this.escapeHtml(String(row.completed_at).slice(0, 19))}</div>` : ''}
                <div class="homework-actions">
                    <label for="parent-note-${row.id}">Feedback to class teacher / school administrator</label><textarea class="homework-note" id="parent-note-${row.id}" rows="2" maxlength="8000" placeholder="Your feedback or question">${this.escapeHtml(row.parent_notes || '')}</textarea>
                    <button type="button" class="action-btn secondary" onclick="window.parentManager.markHomeworkSeen(${row.id})" ${seenAt ? 'disabled' : ''}><i class="ph ph-eye"></i> ${seenAt ? 'Seen' : 'Mark as Seen'}</button>
                    <button type="button" class="action-btn secondary" onclick="window.parentManager.saveHomeworkFeedback(${row.id})">Save feedback</button>
                    <button type="button" class="action-btn completed" onclick="window.parentManager.markHomeworkCompleted(${row.id}, 'submitted')" ${status === 'reviewed' ? 'disabled' : ''}><i class="ph ph-check-circle"></i> Submit for Review</button>
                    <button type="button" class="action-btn secondary" onclick="window.parentManager.markHomeworkCompleted(${row.id}, 'processing')" ${status === 'reviewed' ? 'disabled' : ''}>Still Working</button>
                </div>
                <div class="homework-submit-row">
                    <label for="homework-file-${row.id}"><i class="ph ph-upload-simple"></i> Submission file</label>
                    <input id="homework-file-${row.id}" type="file" accept="image/*,.pdf,application/pdf" multiple>
                    <button type="button" class="action-btn secondary" onclick="window.parentManager.uploadHomeworkSubmission(${row.id})" ${status === 'reviewed' ? 'disabled' : ''}>Upload Submission</button>
                </div>
            </article>
        `;
    },

    async saveHomeworkFeedback(trackerId) {
        this.homeworkPending = this.homeworkPending || new Set();
        if (this.homeworkPending.has(trackerId)) return;
        const notes = document.getElementById(`parent-note-${trackerId}`)?.value.trim();
        if (!notes) { showToast('Enter feedback before saving.', 'error'); return; }
        this.homeworkPending.add(trackerId);
        try {
            await apiClient.put(`/assignment-tracker/parent/tracker/${trackerId}/feedback`, {notes});
            const row = currentAssignments.find(row => Number(row.id) === Number(trackerId));
            if (row) row.parent_notes = notes;
            showToast('Feedback shared with the teacher and school administrator.');
        } catch (error) { showToast(error.message || 'Unable to save feedback. Please retry.', 'error'); }
        finally { this.homeworkPending.delete(trackerId); }
    },

    renderAttachments: function(attachments) {
        if (!attachments || !attachments.length) return '';
        return `
            <div class="attachment-list">
                ${attachments.map((file) => `
                    <a class="attachment-pill" href="${this.escapeAttribute(file.download_url ? new URL(file.download_url, new URL(API_BASE, window.location.href)).href : '#')}" download="${this.escapeAttribute(file.name || 'attachment')}">
                        <i class="ph ph-paperclip"></i>${this.escapeHtml(file.name || 'Attachment')}
                    </a>
                `).join('')}
            </div>
        `;
    },

    renderSubmissionAttachments: function(attachments) {
        if (!attachments || !attachments.length) return '';
        return `
            <div class="attachment-list">
                <span class="submission-label"><i class="ph ph-paper-plane-tilt"></i> Submitted:</span>
                ${attachments.map((file) => `
                    <a class="attachment-pill submission" href="${this.escapeAttribute(file.download_url ? new URL(file.download_url, new URL(API_BASE, window.location.href)).href : '#')}" download="${this.escapeAttribute(file.name || 'submission')}">
                        <i class="ph ph-file-arrow-down"></i>${this.escapeHtml(file.name || 'Submission')}
                    </a>
                `).join('')}
            </div>
        `;
    },

    markHomeworkCompleted: async function(trackerId, status = 'submitted') {
        this.homeworkPending = this.homeworkPending || new Set();
        if (this.homeworkPending.has(trackerId)) return;
        this.homeworkPending.add(trackerId);
        try { await this.markHomeworkCompletedImpl(trackerId, status); }
        finally { this.homeworkPending.delete(trackerId); }
    },

    markHomeworkCompletedImpl: async function(trackerId, status = 'completed') {
        try {
            const notes = document.getElementById(`parent-note-${trackerId}`)?.value?.trim() || '';
            const response = await apiClient.put(`/assignment-tracker/parent/tracker/${trackerId}/complete`, { status, notes });
            showToast(response.message || 'Homework status updated.', 'success');
            if (currentStudent?.Stud_ID) await this.loadAssignments(currentStudent.Stud_ID);
        } catch (error) {
            showToast(error.message || 'Unable to update homework.', 'error');
        }
    },

    markHomeworkSeen: async function(trackerId) {
        this.homeworkPending = this.homeworkPending || new Set();
        if (this.homeworkPending.has(trackerId)) return;
        this.homeworkPending.add(trackerId);
        try { await this.markHomeworkSeenImpl(trackerId); }
        finally { this.homeworkPending.delete(trackerId); }
    },

    markHomeworkSeenImpl: async function(trackerId) {
        try {
            const response = await apiClient.put(`/assignment-tracker/parent/tracker/${trackerId}/seen`);
            showToast(response.message || 'Homework marked as seen.', 'success');
            if (currentStudent?.Stud_ID) await this.loadAssignments(currentStudent.Stud_ID);
        } catch (error) {
            showToast(error.message || 'Unable to mark homework as seen.', 'error');
        }
    },

    uploadHomeworkSubmission: async function(trackerId) {
        this.homeworkPending = this.homeworkPending || new Set();
        if (this.homeworkPending.has(trackerId)) return;
        this.homeworkPending.add(trackerId);
        try { await this.uploadHomeworkSubmissionImpl(trackerId); }
        finally { this.homeworkPending.delete(trackerId); }
    },

    uploadHomeworkSubmissionImpl: async function(trackerId) {
        const input = document.getElementById(`homework-file-${trackerId}`);
        const files = Array.from(input?.files || []);
        if (!files.length) {
            showToast('Choose a photo or PDF to upload.', 'warning');
            return;
        }
        if (files.length > 5) {
            showToast('Upload up to 5 files at a time.', 'warning');
            return;
        }
        try {
            const attachments = await Promise.all(files.map((file) => this.readHomeworkSubmissionFile(file)));
            const notes = document.getElementById(`parent-note-${trackerId}`)?.value?.trim() || '';
            const response = await apiClient.put(`/assignment-tracker/parent/tracker/${trackerId}/submission`, { notes, attachments });
            showToast(response.message || 'Homework submission uploaded.', 'success');
            if (input) input.value = '';
            if (currentStudent?.Stud_ID) await this.loadAssignments(currentStudent.Stud_ID);
        } catch (error) {
            showToast(error.message || 'Unable to upload homework submission.', 'error');
        }
    },

    readHomeworkSubmissionFile: function(file) {
        const allowed = file.type.startsWith('image/') || file.type === 'application/pdf' || /\.(pdf|jpg|jpeg|png|webp)$/i.test(file.name);
        if (!allowed) throw new Error('Only photos and PDF files are supported.');
        if (file.size > 2_500_000) throw new Error(`${file.name} is larger than 2.5 MB.`);
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve({
                name: file.name,
                mime: file.type || 'application/octet-stream',
                size: file.size,
                data_url: reader.result,
            });
            reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
            reader.readAsDataURL(file);
        });
    },

    markNotificationRead: async function(source, notificationId, studId, element) {
        try {
            const response = await apiClient.put(`/parent/notifications/${encodeURIComponent(source || 'school')}/${notificationId}/read?stud_id=${encodeURIComponent(studId)}`);
            if (response.status === 'success') {
                currentNotifications = (currentNotifications || []).map((notif) => (
                    Number(notif.id) === Number(notificationId) && String(notif.source || 'school') === String(source || 'school')
                        ? { ...notif, is_read: 1 }
                        : notif
                ));
                if (element) {
                    element.classList.remove('unread');
                    element.classList.add('read');
                    element.querySelector('.notification-new-badge')?.remove();
                }
                this.renderNotifications(studId);
            }
        } catch (e) {
            console.error('Error marking notification as read', e);
        }
    },

    markAllNotificationsRead: async function() {
        if (!currentStudent?.Stud_ID) return;
        const unread = (currentNotifications || []).filter((notif) => !Number(notif.is_read || 0));
        if (!unread.length) return;
        const button = document.getElementById('markAllNotificationsRead');
        button?.setAttribute('disabled', 'disabled');
        try {
            await Promise.all(unread.map((notif) => (
                apiClient.put(`/parent/notifications/${encodeURIComponent(notif.source || 'school')}/${notif.id}/read?stud_id=${encodeURIComponent(currentStudent.Stud_ID)}`)
            )));
            currentNotifications = (currentNotifications || []).map((notif) => ({ ...notif, is_read: 1 }));
            this.renderNotifications(currentStudent.Stud_ID);
            showToast('All notifications marked as read.', 'success');
        } catch (error) {
            showToast(error.message || 'Unable to mark all notifications as read.', 'error');
            this.renderNotifications(currentStudent.Stud_ID);
        }
    },

    runGlobalSearch: function(query) {
        const resultsBox = document.getElementById('searchResults');
        const term = String(query || '').trim().toLowerCase();
        if (!resultsBox) return;
        if (term.length < 2) {
            resultsBox.classList.remove('open');
            resultsBox.innerHTML = '';
            return;
        }
        const results = this.buildSearchIndex()
            .filter((item) => item.searchText.includes(term))
            .slice(0, 8);
        if (!results.length) {
            resultsBox.innerHTML = '<div class="search-result"><strong>No matches found</strong><span>Try another keyword</span></div>';
            resultsBox.classList.add('open');
            return;
        }
        resultsBox.innerHTML = results.map((item, index) => `
            <button type="button" class="search-result" data-result-index="${index}">
                <strong>${this.escapeHtml(item.title)}</strong>
                <span>${this.escapeHtml(item.type)}</span>
            </button>
        `).join('');
        resultsBox.classList.add('open');
        resultsBox.querySelectorAll('[data-result-index]').forEach((button) => {
            button.addEventListener('click', () => {
                const item = results[Number(button.dataset.resultIndex)];
                this.activateTab(item.panelId);
                resultsBox.classList.remove('open');
            });
        });
    },

    buildSearchIndex: function() {
        const items = [];
        (currentFeeData?.fee_data || []).forEach((fee) => {
            const title = `${fee.FeeType || 'Fee'} - Balance Rs ${feeFormat(fee.Balance)}`;
            items.push({
                type: 'Fee',
                title,
                panelId: 'panelFee',
                searchText: `${title} ${fee.TotalFee} ${fee.Paid} ${fee.Concession} ${fee.Balance}`.toLowerCase(),
            });
        });
        (currentFeeData?.transaction_history || []).forEach((txn) => {
            const title = `${txn.Type || txn.Details || 'Fee transaction'} - Rs ${feeFormat(txn.Amount_Paid)}`;
            items.push({
                type: 'Fee Transaction',
                title,
                panelId: 'panelFee',
                searchText: `${title} ${txn.On_Date || ''} ${txn.Fee_Reciept_No || ''} ${txn.PaidBy || ''}`.toLowerCase(),
            });
        });
        (currentExams || []).forEach((exam) => {
            const title = `${exam.exam || 'Exam'} - ${exam.student_percentage || 0}%`;
            items.push({
                type: 'Exam',
                title,
                panelId: 'panelExams',
                searchText: `${title} ${exam.result || ''} ${(exam.subjects || []).map((s) => `${s.name} ${s.student_mark} ${s.status}`).join(' ')}`.toLowerCase(),
            });
        });
        (currentNotifications || []).forEach((notif) => {
            const message = String(notif.message || '');
            items.push({
                type: notif.source === 'parent' ? 'Parent Notice' : 'Notification',
                title: `${message.slice(0, 80)}${message.length > 80 ? '...' : ''}`,
                panelId: 'panelNotifications',
                searchText: `${message} ${notif.created_at || ''}`.toLowerCase(),
            });
        });
        return items;
    },

    updateNotifBadge: function(count) {
        const badge = document.getElementById('notifBadge');
        const moreBadge = document.getElementById('mobileMoreBadge');
        if (count > 0) {
            const label = count > 9 ? '9+' : String(count);
            if (badge) {
                badge.textContent = label;
                badge.style.display = 'inline-block';
            }
            if (moreBadge) {
                moreBadge.textContent = label;
                moreBadge.style.display = 'inline-block';
            }
        } else {
            if (badge) badge.style.display = 'none';
            if (moreBadge) moreBadge.style.display = 'none';
        }
    },

    renderAttendanceChart: function(months) {
        const canvas = document.getElementById('attendanceBarChart');
        if (!canvas) return;
        if (_charts.attendance) { _charts.attendance.destroy(); delete _charts.attendance; }
        if (!months || !months.length) return;

        const labels = months.map((m) => m.label || m.month || '');
        const percentages = months.map((m) => {
            const wd = Number(m.working_days || 0);
            const pd = Number(m.present_days || 0);
            return wd > 0 ? +((pd / wd) * 100).toFixed(1) : 0;
        });

        _charts.attendance = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Attendance %',
                    data: percentages,
                    backgroundColor: percentages.map((v) => v < 75 ? 'rgba(220,38,38,0.72)' : 'rgba(22,163,74,0.72)'),
                    borderColor: percentages.map((v) => v < 75 ? '#dc2626' : '#16a34a'),
                    borderWidth: 1.5,
                    borderRadius: 6,
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (ctx) => `${ctx.parsed.y}%` } }
                },
                scales: {
                    y: {
                        min: 0, max: 100,
                        ticks: { callback: (v) => `${v}%` },
                        grid: { color: 'rgba(0,0,0,0.05)' }
                    }
                }
            }
        });
    },

    renderExamTrendChart: function(exams) {
        const canvas = document.getElementById('examTrendChart');
        if (!canvas || !exams.length) return;
        if (_charts.examTrend) { _charts.examTrend.destroy(); delete _charts.examTrend; }

        const labels = exams.map((e) => e.exam || '');
        const myScores = exams.map((e) => Number(e.student_percentage || 0));
        const classAvgs = exams.map((e) => {
            const subs = e.subjects || [];
            if (!subs.length) return 0;
            const totalClassAvg = subs.reduce((s, sub) => s + Number(sub.class_avg || 0), 0);
            const totalMax = subs.reduce((s, sub) => s + Number(sub.max_mark || 0), 0);
            return totalMax > 0 ? +((totalClassAvg / totalMax) * 100).toFixed(1) : 0;
        });

        _charts.examTrend = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Your Score %',
                        data: myScores,
                        borderColor: '#3b82f6',
                        backgroundColor: 'rgba(59,130,246,0.12)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 5,
                        pointBackgroundColor: '#3b82f6',
                    },
                    {
                        label: 'Class Average %',
                        data: classAvgs,
                        borderColor: '#f59e0b',
                        backgroundColor: 'transparent',
                        tension: 0.4,
                        borderDash: [5, 3],
                        pointRadius: 4,
                        pointBackgroundColor: '#f59e0b',
                    }
                ]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { position: 'bottom', labels: { font: { size: 11 } } },
                    tooltip: { mode: 'index', intersect: false }
                },
                scales: {
                    y: { min: 0, max: 100, ticks: { callback: (v) => `${v}%` }, grid: { color: 'rgba(0,0,0,0.05)' } }
                }
            }
        });
    },

    renderExamSubjectChart: function(exam) {
        const canvas = document.getElementById('examSubjectChart');
        if (!canvas || !exam) return;
        if (_charts.examSubject) { _charts.examSubject.destroy(); delete _charts.examSubject; }

        const subjects = exam.subjects || [];
        if (!subjects.length) return;

        _charts.examSubject = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: subjects.map((s) => s.name || ''),
                datasets: [
                    {
                        label: 'Your Marks',
                        data: subjects.map((s) => Number(s.student_mark || 0)),
                        backgroundColor: 'rgba(59,130,246,0.75)',
                        borderRadius: 6,
                    },
                    {
                        label: 'Class Avg',
                        data: subjects.map((s) => Number(s.class_avg || 0)),
                        backgroundColor: 'rgba(245,158,11,0.65)',
                        borderRadius: 6,
                    },
                    {
                        label: 'Pass Mark',
                        data: subjects.map((s) => Number(s.pass_mark || 0)),
                        type: 'line',
                        borderColor: 'rgba(220,38,38,0.8)',
                        backgroundColor: 'transparent',
                        borderWidth: 2,
                        borderDash: [4, 3],
                        pointRadius: 0,
                        fill: false,
                    }
                ]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { position: 'bottom', labels: { font: { size: 11 } } }
                },
                scales: { y: { beginAtZero: true } }
            }
        });
    },

    requestPayFee: function(feeType, balance, feeItems = []) {
        if (switchingStudent) return;
        const studentName = currentStudent?.Stud_Name || 'student';
        const details = document.getElementById('payFeeDetails');
        const itemList = feeItems.length ? `
            <div style="margin-top:10px;border-top:1px solid #e2e8f0;padding-top:8px;">
                ${feeItems.map((item) => `<div style="display:flex;justify-content:space-between;gap:10px;margin-top:5px;"><span>${this.escapeHtml(item.FeeType || '')}</span><b>Rs ${feeFormat(item.Balance || 0)}</b></div>`).join('')}
            </div>
        ` : '';
        if (details) {
            details.innerHTML = `
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;font-size:.9rem;">
                    <div style="margin-bottom:6px;"><b>Student:</b> ${this.escapeHtml(studentName)}</div>
                    <div style="margin-bottom:8px;"><b>Fee Type${feeItems.length > 1 ? 's' : ''}:</b> ${this.escapeHtml(feeType)}</div>
                    ${itemList}
                    <div style="font-size:1.2rem;font-weight:700;color:#dc2626;">Balance: Rs ${feeFormat(balance)}</div>
                </div>
                <p style="font-size:.85rem;color:#64748b;margin-top:10px;">Contact the institute office to complete payment, or tap <b>WhatsApp Institute</b> to send a payment request message.</p>
            `;
        }
        const whatsAppBtn = document.getElementById('payFeeWhatsApp');
        if (whatsAppBtn) {
            const msg = `Hello, I am the parent of ${studentName}. I would like to pay the ${feeType} fee of Rs ${feeFormat(balance)}. Kindly guide me for online payment.`;
            whatsAppBtn.onclick = () => window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
        }
        const confirmBtn = document.getElementById('payFeeConfirm');
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                showToast(`Payment request submitted for ${feeType} (Rs ${feeFormat(balance)}).`, 'success', 4000);
                document.getElementById('payFeeModal').classList.remove('open');
            };
        }
        document.getElementById('payFeeModal').classList.add('open');
    },

    downloadReportCard: async function(examName) {
        if (!currentStudent?.Stud_ID) {
            showToast('Select a student first', 'error');
            return;
        }
        if (typeof window.html2pdf === 'undefined') {
            showToast('PDF generator is not loaded', 'error');
            return;
        }

        let reportCardElement = null;
        try {
            showToast(`Preparing ${examName || 'report card'}...`, 'success', 2000);
            const query = new URLSearchParams({
                exam: examName || '',
                academic_year: currentAcademicYear || '',
            });
            const payload = await apiClient.get(`/parent/students/${encodeURIComponent(currentStudent.Stud_ID)}/report-card?${query.toString()}`);
            if (payload.status !== 'success') {
                throw new Error(payload.detail || 'Unable to prepare report card');
            }

            reportCardElement = this.buildReportCardElement(payload);
            document.body.appendChild(reportCardElement);
            const safeExam = String(payload.exam_report?.exam || examName || 'Report').replace(/[^\w.-]+/g, '_');
            const safeStudent = String(payload.student?.Stud_Name || currentStudent.Stud_Name || currentStudent.Stud_ID).replace(/[^\w.-]+/g, '_');
            await window.html2pdf().set({
                margin: 8,
                filename: `ReportCard_${safeStudent}_${safeExam}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            }).from(reportCardElement).save();
            reportCardElement.remove();
        } catch (error) {
            console.error('Report card download failed', error);
            showToast(error.message || 'Failed to download report card', 'error');
        } finally {
            reportCardElement?.remove();
        }
    },

    buildReportCardElement: function(payload) {
        const wrapper = document.createElement('div');
        const school = payload.school_profile || {};
        const student = payload.student || {};
        const exam = payload.exam_report || {};
        const attendance = payload.attendance || {};
        const subjects = exam.subjects || [];
        const absentDates = (attendance.absent_dates || []).slice(0, 12);

        wrapper.style.cssText = 'position:fixed;left:-20000px;top:0;width:210mm;background:#ffffff;color:#0f172a;font-family:Inter,Arial,sans-serif;padding:14mm 12mm;';
        wrapper.innerHTML = `
            <div style="border:1px solid #cbd5e1;border-radius:18px;padding:14px 18px;">
                <div style="text-align:center;border-bottom:2px solid #dbeafe;padding-bottom:12px;margin-bottom:14px;">
                    <div style="font-size:22px;font-weight:800;color:#1d4ed8;">${this.escapeHtml(school.school_name || school.SchoolName || school.name || 'Institute ERP')}</div>
                    <div style="font-size:12px;color:#475569;margin-top:4px;">${this.escapeHtml([school.sub_line, school.address_line1, school.address_line2, school.address_line3].filter(Boolean).join(' | '))}</div>
                    <div style="font-size:11px;color:#64748b;margin-top:4px;">${this.escapeHtml(school.contact_info || '')}</div>
                    <div style="margin-top:10px;display:inline-block;padding:6px 14px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:700;">Progress Report Card | AY ${this.escapeHtml(payload.academic_year || '')}</div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#f8fafc;">
                        <div><strong>Student Name:</strong> ${this.escapeHtml(student.Stud_Name || currentStudent?.Stud_Name || '')}</div>
                        <div><strong>Student ID:</strong> ${this.escapeHtml(student.Stud_ID || currentStudent?.Stud_ID || '')}</div>
                        <div><strong>Admission No:</strong> ${this.escapeHtml(student.AdmnNo || '')}</div>
                        <div><strong>PEN:</strong> ${this.escapeHtml(student.PEN || '')}</div>
                        <div><strong>APAAR No:</strong> ${this.escapeHtml(student.APAAR_Number || '')}</div>
                        <div><strong>Student Aadhar:</strong> ${this.escapeHtml(student.Student_Aadhar_Number || '')}</div>
                        <div><strong>Father Aadhar:</strong> ${this.escapeHtml(student.Father_Aadhar_Number || '')}</div>
                        <div><strong>Mother Aadhar:</strong> ${this.escapeHtml(student.Mother_Aadhar_Number || '')}</div>
                        <div><strong>Course / Section:</strong> ${this.escapeHtml(student.Course || '')} / ${this.escapeHtml(student.Section || '')}</div>
                    </div>
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#f8fafc;">
                        <div><strong>Exam:</strong> ${this.escapeHtml(exam.exam || '')}</div>
                        <div><strong>Total:</strong> ${this.escapeHtml(String(exam.student_total || 0))} / ${this.escapeHtml(String(exam.total_max || 0))}</div>
                        <div><strong>Percentage:</strong> ${this.escapeHtml(String(exam.student_percentage || 0))}%</div>
                        <div><strong>Result:</strong> ${this.escapeHtml(exam.result || 'N/A')}</div>
                    </div>
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
                    <thead>
                        <tr>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:left;">Subject</th>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:center;">Max</th>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:center;">Pass</th>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:center;">Marks</th>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:center;">Class Avg</th>
                            <th style="border:1px solid #cbd5e1;background:#e7edf7;padding:8px;text-align:center;">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${subjects.map((subject) => `
                            <tr>
                                <td style="border:1px solid #e2e8f0;padding:8px;">${this.escapeHtml(subject.name || '')}</td>
                                <td style="border:1px solid #e2e8f0;padding:8px;text-align:center;">${this.escapeHtml(String(subject.max_mark || 0))}</td>
                                <td style="border:1px solid #e2e8f0;padding:8px;text-align:center;">${this.escapeHtml(String(subject.pass_mark || '-'))}</td>
                                <td style="border:1px solid #e2e8f0;padding:8px;text-align:center;font-weight:700;">${this.escapeHtml(String(subject.student_mark || 0))}</td>
                                <td style="border:1px solid #e2e8f0;padding:8px;text-align:center;">${this.escapeHtml(String(subject.class_avg || subject.class_average_mark || 0))}</td>
                                <td style="border:1px solid #e2e8f0;padding:8px;text-align:center;color:${subject.status === 'Pass' ? '#15803d' : '#dc2626'};font-weight:700;">${this.escapeHtml(subject.status || '')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#f8fafc;">
                        <div style="font-size:13px;font-weight:700;margin-bottom:6px;">Attendance Snapshot</div>
                        <div><strong>Working Days:</strong> ${this.escapeHtml(String(attendance.total_working_days || 0))}</div>
                        <div><strong>Present Days:</strong> ${this.escapeHtml(String(attendance.total_present_days || 0))}</div>
                        <div><strong>Absent Days:</strong> ${this.escapeHtml(String(attendance.total_absent_days || 0))}</div>
                        <div><strong>Attendance %:</strong> ${this.escapeHtml(String(attendance.percentage || 0))}%</div>
                    </div>
                    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#f8fafc;">
                        <div style="font-size:13px;font-weight:700;margin-bottom:6px;">Absent Dates</div>
                        ${absentDates.length ? absentDates.map((entry) => `<div style="font-size:11px;margin-bottom:4px;">${this.escapeHtml(entry.date || '')} - ${this.escapeHtml(entry.status || 'Absent')}</div>`).join('') : '<div style="font-size:11px;">No absent dates recorded.</div>'}
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:24px;text-align:center;font-size:12px;color:#334155;">
                    <div><div style="border-top:1px solid #94a3b8;padding-top:6px;">${this.escapeHtml(school.signature_left || 'Class Teacher')}</div></div>
                    <div><div style="border-top:1px solid #94a3b8;padding-top:6px;">${this.escapeHtml(school.signature_center || 'Principal')}</div></div>
                    <div><div style="border-top:1px solid #94a3b8;padding-top:6px;">${this.escapeHtml(school.signature_right || 'Parent / Guardian')}</div></div>
                </div>
            </div>
        `;
        return wrapper;
    },

    updateFeeActions: function() {
        const hasDue = Number(lastDueFee.balance || 0) > 0;
        const dock = document.getElementById('floatingFeeDock');
        const dockText = document.getElementById('floatingFeeText');
        const panelBtn = document.getElementById('panelPayFeeBtn');
        const shortcut = document.getElementById('mobilePayShortcut');
        if (dock) dock.classList.toggle('show', hasDue);
        if (dockText) dockText.textContent = hasDue ? `Balance Rs ${feeFormat(lastDueFee.balance)}` : 'No fee balance';
        [panelBtn, shortcut].forEach((button) => {
            if (!button) return;
            button.disabled = !hasDue;
            button.style.opacity = hasDue ? '1' : '.55';
        });
    },

    requestLastDueFee: function() {
        if (switchingStudent) return;
        if (Number(lastDueFee.balance || 0) <= 0) {
            showToast('No pending fee balance for this student.', 'success');
            return;
        }
        this.activateTab('panelFee');
        this.requestPayFee(lastDueFee.feeType || 'Pending Fee', Number(lastDueFee.balance || 0));
    },

    downloadLatestReportCard: function() {
        const latestExam = currentExams[currentExams.length - 1];
        if (!latestExam) {
            showToast('No exam report is available yet.', 'error');
            return;
        }
        this.downloadReportCard(latestExam.exam || '');
    },

    downloadMarksAnalysisPdf: async function() {
        if (!currentStudent?.Stud_ID) {
            showToast('Select a student first.', 'error');
            return;
        }
        if (!currentMarksAnalysis?.analysis?.has_marks) {
            showToast('Marks analysis is not available yet.', 'error');
            return;
        }
        if (typeof window.html2pdf === 'undefined') {
            showToast('PDF generator is not loaded', 'error');
            return;
        }

        let exportElement = null;
        try {
            showToast('Preparing marks analysis PDF...', 'success', 2000);
            exportElement = this.buildMarksAnalysisPdfElement(currentMarksAnalysis);
            document.body.appendChild(exportElement);
            const safeStudent = this.safeFileToken(currentStudent.Stud_Name || currentStudent.Stud_ID || 'Student');
            const safeYear = this.safeFileToken(currentMarksAnalysis.academic_year || currentAcademicYear || 'AcademicYear');
            await window.html2pdf().set({
                margin: 6,
                filename: `MarksAnalysis_${safeStudent}_${safeYear}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            }).from(exportElement).save();
        } catch (error) {
            console.error('Marks analysis PDF failed', error);
            showToast(error.message || 'Unable to download marks analysis.', 'error');
        } finally {
            exportElement?.remove();
        }
    },

    buildMarksAnalysisPdfElement: function(payload) {
        const analysis = payload.analysis || {};
        const latest = analysis.latest_exam || {};
        const summary = analysis.summary || {};
        const student = payload.student || currentStudent || {};
        const wrapper = document.createElement('div');
        const trendImage = this.chartImageData('marksTrendChart');
        const subjectImage = this.chartImageData('marksSubjectCompareChart');
        const movementImage = this.chartImageData('marksMovementChart');
        const notes = analysis.parent_notes || [];
        const subjects = analysis.subject_comparison || [];

        wrapper.className = 'marks-export-card';
        wrapper.innerHTML = `
            <div class="marks-export-header">
                <p>${this.escapeHtml(currentAcademicYear || payload.academic_year || '')}</p>
                <h1>Student Marks Analysis</h1>
                <p>${this.escapeHtml(student.Stud_Name || currentStudent?.Stud_Name || 'Student')} | ID ${this.escapeHtml(student.Stud_ID || currentStudent?.Stud_ID || '')} | ${this.escapeHtml(student.Course || currentStudent?.Course || '')} ${this.escapeHtml(student.Section || currentStudent?.Section || '')}</p>
            </div>
            <div class="marks-export-grid">
                <div class="marks-export-kpi"><span>Latest Exam</span><strong>${this.escapeHtml(latest.exam || '-')}</strong></div>
                <div class="marks-export-kpi"><span>Score</span><strong>${this.escapeHtml(latest.student_percentage ?? 0)}%</strong></div>
                <div class="marks-export-kpi"><span>Class Avg Diff</span><strong>${Number(summary.latest_vs_class_average || 0) >= 0 ? '+' : ''}${this.escapeHtml(summary.latest_vs_class_average ?? 0)}%</strong></div>
                <div class="marks-export-kpi"><span>Attention</span><strong>${this.escapeHtml(summary.failed_subjects_count ?? 0)}</strong></div>
            </div>
            <div class="marks-export-section">
                <h2>Parent Notes</h2>
                <div class="marks-export-list">
                    ${(notes.length ? notes : ['Marks analysis is ready for this child.']).map((note) => `<div>${this.escapeHtml(note)}</div>`).join('')}
                </div>
            </div>
            <div class="marks-export-chart-row">
                ${trendImage ? `<div class="marks-export-chart"><h2>Exam Trend</h2><img src="${this.escapeAttribute(trendImage)}" alt="Exam trend chart"></div>` : ''}
                ${subjectImage ? `<div class="marks-export-chart"><h2>Subject Comparison</h2><img src="${this.escapeAttribute(subjectImage)}" alt="Subject comparison chart"></div>` : ''}
            </div>
            ${movementImage ? `<div class="marks-export-section"><h2>Movement From Previous Exam</h2><img src="${this.escapeAttribute(movementImage)}" alt="Movement chart" style="width:100%;display:block;"></div>` : ''}
            <div class="marks-export-section">
                <h2>Subject Records</h2>
                <table class="marks-export-table">
                    <thead><tr><th>Subject</th><th>Marks</th><th>Class Avg</th><th>Delta</th><th>Movement</th><th>Status</th></tr></thead>
                    <tbody>
                        ${subjects.map((subject) => `
                            <tr>
                                <td>${this.escapeHtml(subject.name || '-')}</td>
                                <td>${this.escapeHtml(subject.student_mark ?? 0)} / ${this.escapeHtml(subject.max_mark ?? '-')}</td>
                                <td>${this.escapeHtml(subject.class_avg ?? 0)}</td>
                                <td>${Number(subject.class_delta || 0) >= 0 ? '+' : ''}${this.escapeHtml(subject.class_delta ?? 0)}</td>
                                <td>${subject.movement_from_previous === null || subject.movement_from_previous === undefined ? '-' : `${Number(subject.movement_from_previous || 0) >= 0 ? '+' : ''}${this.escapeHtml(subject.movement_from_previous)}`}</td>
                                <td>${this.escapeHtml(subject.status || '-')}</td>
                            </tr>
                        `).join('') || '<tr><td colspan="6">No subject records available.</td></tr>'}
                    </tbody>
                </table>
            </div>
            <div class="marks-export-section">
                <h2>Strengths And Attention</h2>
                <div class="marks-export-list">
                    <div><strong>Strengths</strong><br>${this.formatMarksExportList(analysis.strengths || [])}</div>
                    <div><strong>Needs Attention</strong><br>${this.formatMarksExportList(analysis.attention || [])}</div>
                    <div><strong>Improved Subjects</strong><br>${this.formatMarksExportList(analysis.improvements || [])}</div>
                    <div><strong>Declined Subjects</strong><br>${this.formatMarksExportList(analysis.declines || [])}</div>
                </div>
            </div>
            <div class="marks-export-footer">Generated from Parent Portal. Records are scoped to this parent login and selected academic year.</div>
        `;
        return wrapper;
    },

    formatMarksExportList: function(rows) {
        if (!rows.length) return 'No records in this group.';
        return rows.slice(0, 6).map((row) => {
            const delta = row.movement_from_previous !== null && row.movement_from_previous !== undefined
                ? row.movement_from_previous
                : row.class_delta;
            const deltaText = delta === null || delta === undefined ? '' : ` (${Number(delta || 0) >= 0 ? '+' : ''}${delta})`;
            return `${this.escapeHtml(row.name || '-')}${this.escapeHtml(deltaText)}`;
        }).join('<br>');
    },

    chartImageData: function(canvasId) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return '';
        try {
            return canvas.toDataURL('image/png', 1.0);
        } catch {
            return '';
        }
    },

    safeFileToken: function(value) {
        return String(value || 'file').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'file';
    },

    openSchoolWhatsApp: function() {
        const studentName = currentStudent?.Stud_Name || 'my child';
        const msg = `Hello, I am the parent of ${studentName}. I need assistance from the institute office.`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    },

    labelizeTables: function() {
        document.querySelectorAll('.panel table').forEach((table) => {
            const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
            table.querySelectorAll('tbody tr').forEach((row) => {
                Array.from(row.children).forEach((cell, index) => {
                    if (!cell.getAttribute('data-label')) {
                        cell.setAttribute('data-label', headers[index] || '');
                    }
                });
            });
        });
    },

    loadParentRequests: async function() {
        const body = document.getElementById('parentRequestsBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="6">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/requests');
            body.innerHTML = (res.requests || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td><td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td><td>${this.escapeHtml(row.request_type || '-')}</td><td>${this.escapeHtml(row.subject || '-')}</td><td>${this.escapeHtml(this.formatStatus(row.status || '-'))}</td><td>${this.escapeHtml(row.admin_note || '-')}</td></tr>
            `).join('') || '<tr><td colspan="6">No requests submitted yet.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="6">Unable to load requests.</td></tr>';
        }
    },

    submitParentRequest: async function() {
        if (!currentStudent?.Stud_ID) return showToast('Select a student first.', 'error');
        const payload = {
            stud_id: currentStudent.Stud_ID,
            request_type: document.getElementById('parentRequestType')?.value || 'General Grievance',
            subject: document.getElementById('parentRequestSubject')?.value?.trim() || '',
            description: document.getElementById('parentRequestDescription')?.value?.trim() || '',
            preferred_date: document.getElementById('parentRequestDate')?.value || '',
            priority: document.getElementById('parentRequestPriority')?.value || 'normal',
        };
        if (!payload.subject) return showToast('Enter request subject.', 'error');
        await apiClient.post('/parent/requests', payload);
        ['parentRequestSubject', 'parentRequestDescription', 'parentRequestDate'].forEach((id) => { const node = document.getElementById(id); if (node) node.value = ''; });
        showToast('Request submitted.', 'success');
        await this.loadParentRequests();
    },

    loadParentDocuments: async function() {
        if(!this.driveDocumentsPanel){
            this.driveDocumentsPanel=attachDocuments({host:'#panelDocuments',readOnly:true,title:'Published school documents',context:()=>({record_type:'student',record_id:currentStudent?.Stud_ID||''})});
        }else this.driveDocumentsPanel.refresh();

        const body = document.getElementById('parentDocumentsBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="6">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/documents');
            body.innerHTML = (res.documents || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td><td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td><td>${this.escapeHtml(row.document_type || '-')}</td><td>${row.file_url ? `<a href="${this.escapeAttribute(row.file_url)}" target="_blank" rel="noopener">${this.escapeHtml(row.document_name || '-')}</a>` : this.escapeHtml(row.document_name || '-')}</td><td>${this.escapeHtml(this.formatStatus(row.verification_status || '-'))}</td><td>${this.escapeHtml(row.admin_note || '-')}</td></tr>
            `).join('') || '<tr><td colspan="6">No documents submitted.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="6">Unable to load documents.</td></tr>';
        }
    },

    submitParentDocument: async function() {
        if (!currentStudent?.Stud_ID) return showToast('Select a student first.', 'error');
        const payload = {
            stud_id: currentStudent.Stud_ID,
            document_type: document.getElementById('parentDocumentType')?.value || 'Other',
            document_name: document.getElementById('parentDocumentName')?.value?.trim() || '',
            file_url: document.getElementById('parentDocumentUrl')?.value?.trim() || '',
        };
        if (!payload.document_name) return showToast('Enter document name.', 'error');
        await apiClient.post('/parent/documents', payload);
        ['parentDocumentName', 'parentDocumentUrl'].forEach((id) => { const node = document.getElementById(id); if (node) node.value = ''; });
        showToast('Document submitted.', 'success');
        await this.loadParentDocuments();
    },

    loadParentConsents: async function() {
        const body = document.getElementById('parentConsentsBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/me/consents');
            body.innerHTML = (res.consents || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.updated_at || row.created_at || '').slice(0, 10))}</td><td>${this.escapeHtml(row.Stud_Name || row.stud_id || '-')}</td><td>${this.escapeHtml(row.consent_type || '-')}</td><td>${this.escapeHtml(this.formatStatus(row.consent_status || '-'))}</td><td>${this.escapeHtml(String(row.signed_at || '-'))}</td></tr>
            `).join('') || '<tr><td colspan="5">No consent records yet.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="5">Unable to load consents.</td></tr>';
        }
    },

    submitParentConsent: async function() {
        const payload = {
            stud_id: currentStudent?.Stud_ID || '',
            consent_type: document.getElementById('parentConsentType')?.value || 'Policy Acceptance',
            consent_status: document.getElementById('parentConsentStatus')?.value || 'accepted',
            consent_text: document.getElementById('parentConsentText')?.value?.trim() || '',
        };
        await apiClient.put('/parent/me/consents', payload);
        const note = document.getElementById('parentConsentText');
        if (note) note.value = '';
        showToast('Consent saved.', 'success');
        await this.loadParentConsents();
    },

    loadParentPreferences: async function() {
        const grid = document.getElementById('parentPreferencesGrid');
        if (!grid) return;
        try {
            const res = await apiClient.get('/parent/me/preferences');
            const p = res.preferences || {};
            const boolFields = [
                ['whatsapp_enabled', 'WhatsApp'],
                ['sms_enabled', 'SMS'],
                ['email_enabled', 'Email'],
                ['attendance_alerts', 'Attendance Alerts'],
                ['fee_alerts', 'Fee Alerts'],
                ['exam_alerts', 'Exam Alerts'],
                ['homework_alerts', 'Homework Alerts'],
            ];
            grid.innerHTML = boolFields.map(([key, label]) => `
                <label class="info-card"><b>${label}</b><br><input type="checkbox" data-parent-pref="${key}" ${Number(p[key] ?? 1) ? 'checked' : ''}> Enabled</label>
            `).join('') + `
                <label class="info-card"><b>Language</b><br><input id="parentPrefLanguage" value="${this.escapeAttribute(p.language || 'English')}" style="width:100%;box-sizing:border-box;margin-top:6px;"></label>
                <label class="info-card"><b>Quiet Hours</b><br><input id="parentPrefQuietHours" value="${this.escapeAttribute(p.quiet_hours || '')}" placeholder="Example: 9 PM - 7 AM" style="width:100%;box-sizing:border-box;margin-top:6px;"></label>
            `;
        } catch {
            grid.innerHTML = '<div class="empty-state">Unable to load preferences.</div>';
        }
    },

    saveParentPreferences: async function() {
        const payload = {
            language: document.getElementById('parentPrefLanguage')?.value || 'English',
            quiet_hours: document.getElementById('parentPrefQuietHours')?.value || '',
        };
        document.querySelectorAll('[data-parent-pref]').forEach((node) => {
            payload[node.dataset.parentPref] = node.checked;
        });
        await apiClient.put('/parent/me/preferences', payload);
        showToast('Preferences saved.', 'success');
    },

    loadProfileChangeRequests: async function() {
        if (!currentParentAccount) await this.loadParentAccount();
        const parent = currentParentAccount || {};
        const fill = (id, value) => {
            const node = document.getElementById(id);
            if (node && !node.value) node.value = value || '';
        };
        fill('profileReqFirstName', parent.first_name);
        fill('profileReqMiddleName', parent.middle_name);
        fill('profileReqLastName', parent.last_name);
        fill('profileReqEmail', parent.email);
        fill('profileReqMobile1', parent.mobile1);
        fill('profileReqMobile2', parent.mobile2);
        fill('profileReqAddress', parent.address);
        const body = document.getElementById('profileChangeRequestsBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/me/profile-change-requests');
            body.innerHTML = (res.requests || []).map((row) => {
                const payload = row.requested_payload || {};
                const details = [
                    payload.first_name || '',
                    payload.middle_name || '',
                    payload.last_name || '',
                    payload.mobile1 ? `Mobile: ${payload.mobile1}` : '',
                    payload.email ? `Email: ${payload.email}` : '',
                    payload.address ? `Address: ${payload.address}` : '',
                ].filter(Boolean).map((value) => this.escapeHtml(value)).join('<br>');
                return `<tr><td>${this.escapeHtml(String(row.created_at || '').slice(0, 10))}</td><td>${details || '-'}</td><td>${this.escapeHtml(row.status || '-')}</td><td>${this.escapeHtml(row.admin_note || '-')}</td></tr>`;
            }).join('') || '<tr><td colspan="4">No profile change requests yet.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="4">Unable to load profile change requests.</td></tr>';
        }
    },

    submitProfileChangeRequest: async function() {
        const payload = {
            first_name: document.getElementById('profileReqFirstName')?.value?.trim() || '',
            middle_name: document.getElementById('profileReqMiddleName')?.value?.trim() || '',
            last_name: document.getElementById('profileReqLastName')?.value?.trim() || '',
            email: document.getElementById('profileReqEmail')?.value?.trim() || '',
            mobile1: document.getElementById('profileReqMobile1')?.value?.trim() || '',
            mobile2: document.getElementById('profileReqMobile2')?.value?.trim() || '',
            address: document.getElementById('profileReqAddress')?.value?.trim() || '',
            relationship_type: 'Guardian',
            reason: document.getElementById('profileReqReason')?.value?.trim() || '',
        };
        if (!payload.first_name || !payload.last_name || !payload.mobile1) {
            showToast('First name, last name, and mobile #1 are required.', 'error');
            return;
        }
        const res = await apiClient.post('/parent/me/profile-change-requests', payload);
        showToast(res.message || 'Profile change request submitted.', 'success');
        const reason = document.getElementById('profileReqReason');
        if (reason) reason.value = '';
        await this.loadProfileChangeRequests();
    },

    loadParentSessions: async function() {
        const body = document.getElementById('parentSessionsBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/me/sessions');
            const summary = document.getElementById('activeSessionsSummary');
            if (summary) {
                summary.innerHTML = `
                    <div><span class="summary-label">Active Sessions</span><strong>${this.escapeHtml(String((res.active_sessions || []).length))}</strong></div>
                    <div><span class="summary-label">Remembered Devices</span><strong>${this.escapeHtml(String((res.remembered_devices || []).length))}</strong></div>
                `;
            }
            body.innerHTML = (res.sessions || []).map((row) => {
                const ts = Number(row.login_at || 0);
                const dateText = ts ? new Date(ts * 1000).toLocaleString() : '-';
                return `<tr><td>${this.escapeHtml(dateText)}</td><td>${this.escapeHtml(row.method || '-')}</td><td>${this.escapeHtml(row.ip_address || '-')}</td><td>${this.escapeHtml(String(row.user_agent || '-').slice(0, 90))}</td></tr>`;
            }).join('') || '<tr><td colspan="4">No session activity yet.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="4">Unable to load sessions.</td></tr>';
        }
    },

    revokeOtherSessions: async function() {
        if (!confirm('Revoke all other active sessions for this parent account?')) return;
        const res = await apiClient.delete('/parent/me/sessions');
        showToast(res.message || 'Other sessions revoked.', 'success');
        await this.loadParentSessions();
    },

    clearRememberedDevices: async function() {
        if (!confirm('Clear all remembered devices for this parent account?')) return;
        const res = await apiClient.delete('/parent/me/devices');
        showToast(res.message || 'Remembered devices cleared.', 'success');
        await this.loadParentSessions();
    },

    loadParentAccessAudit: async function() {
        const body = document.getElementById('parentAuditBody');
        if (!body) return;
        body.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';
        try {
            const res = await apiClient.get('/parent/access-audit');
            body.innerHTML = (res.audit || []).map((row) => `
                <tr><td>${this.escapeHtml(String(row.created_at || ''))}</td><td>${this.escapeHtml(this.formatStatus(row.action || '-'))}</td><td>${this.escapeHtml(row.stud_id || '-')}</td><td>${this.escapeHtml(row.details || '-')}</td></tr>
            `).join('') || '<tr><td colspan="4">No access log yet.</td></tr>';
            this.labelizeTables();
        } catch {
            body.innerHTML = '<tr><td colspan="4">Unable to load access log.</td></tr>';
        }
    },

    getInitials: function(value) {
        const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return 'ST';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
    },

    escapeHtml: function(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    escapeAttribute: function(text) {
        return String(text || '')
            .replaceAll('&', '&amp;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;');
    },

    formatStatus: function(status) {
        return String(status || '').replaceAll('_', ' ');
    }
};

function feeFormat(value) {
    return Number(value || 0).toFixed(2);
}

window.addEventListener('DOMContentLoaded', () => parentManager.init());
