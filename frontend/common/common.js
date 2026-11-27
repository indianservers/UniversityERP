import './grid-headers.js';
import './button-colors.js';
import { styleSchoolBrands } from './school-brand.js';
import { initDailyBackupReminder } from './backup-reminder.mjs';
import {retryReadResponse} from './http-retry.mjs';
import { hallTicketPage } from '../parent/hall-ticket-link.mjs';
import { API_BASE, API_BASE_CANDIDATES, ERP_SOFTWARE_VERSION } from './runtime-config.js';
export { API_BASE, ERP_SOFTWARE_VERSION };

function absoluteUrl(value) {
    try {
        return new URL(value, window.location.href).toString();
    } catch {
        return String(value || '');
    }
}

function apiEndpointFromUrl(value) {
    try {
        const url = new URL(value, window.location.href);
        const marker = '/api/';
        const markerIndex = url.pathname.toLowerCase().indexOf(marker);
        if (markerIndex < 0) return '';
        return `${url.pathname.slice(markerIndex + marker.length)}${url.search}`;
    } catch {
        return '';
    }
}

function installApiImageFallback() {
    if (window.__ERP_API_IMAGE_FALLBACK_INSTALLED__) return;
    window.__ERP_API_IMAGE_FALLBACK_INSTALLED__ = true;

    document.addEventListener('error', (event) => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;

        const endpoint = apiEndpointFromUrl(img.currentSrc || img.src);
        if (!endpoint.toLowerCase().startsWith('studentdetailedview/photo/')) return;

        const attempts = new Set(String(img.dataset.erpApiImageAttempts || '').split('|').filter(Boolean));
        attempts.add(absoluteUrl(img.currentSrc || img.src));

        const nextUrl = API_BASE_CANDIDATES
            .map((base) => absoluteUrl(`${base.replace(/\/+$/, '')}/${endpoint.replace(/^\/+/, '')}`))
            .find((candidate) => !attempts.has(candidate));

        if (!nextUrl) return;

        img.dataset.erpApiImageAttempts = Array.from(attempts).join('|');
        img.src = nextUrl;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
}

installApiImageFallback();

export const SOFTWARE_VERSION_LABEL = `Software Version ${ERP_SOFTWARE_VERSION.replace(/^ERP\s*/i, '')}`;
const UPDATE_CHECK_STORAGE_KEY = 'erp_update_check_last_result';
const UPDATE_CHECK_DISMISSED_VERSION_KEY = 'erp_update_dismissed_version';
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FRONTEND_LOG_SESSION_ID = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
const API_ERROR_LOG_THROTTLE_MS = 5 * 60 * 1000;
const apiErrorLogTimestamps = new Map();

const THEME_CLASS_NAMES = [
    'theme-light',
    'theme-ocean',
    'theme-neo-tactile',
    'theme-ember-graphite',
    'theme-harvest-pulse',
    'theme-aurora-bloom',
    'theme-arctic-breeze',
];

const THEME_OPTIONS = [
    { value: 'default', label: 'Neo Dark' },
    { value: 'theme-light', label: 'Snow (Light)' },
    { value: 'theme-ocean', label: 'Ocean Deep' },
    { value: 'theme-neo-tactile', label: 'Neo Tactile' },
    { value: 'theme-ember-graphite', label: 'Ember Graphite' },
    { value: 'theme-harvest-pulse', label: 'Harvest Pulse' },
    { value: 'theme-aurora-bloom', label: 'Aurora Bloom' },
    { value: 'theme-arctic-breeze', label: 'Arctic Breeze' },
];

const THEME_FAB_PAGES = new Set([
    'masteringexams.html',
    'masteringmarks.html',
    'masteringgrades.html',
    'marksanalysis.html',
    'classwiseanalysis.html',
    'progressreport.html',
    'halltickets.html',
    'studentattendance.html',
    'facultyattendance.html',
    'attendanceanalysis.html',
    'attendanceabsenteesshare.html',
    'faceattendanceviewer.html',
    'studentdetailedview.html',
    'addstudent.html',
]);

function buildPageUrl(targetPath) {
    return new URL(targetPath, window.location.href).toString();
}

function buildParentLoginUrl() {
    return new URL('/parent/ParentLogin.html', window.location.origin).toString();
}

function isHomePage() {
    if (document.body?.dataset?.homePage === 'true' || document.documentElement?.dataset?.homePage === 'true') {
        return true;
    }
    const pathname = (window.location.pathname || '').toLowerCase();
    const page = pathname.split('/').pop() || 'index.html';
    return page === '' || page === 'index.html' || page === 'advancedhome.html' || page === 'homepage2.html' || page === 'homepage3.html' || pathname.endsWith('/index.html') || pathname === '/';
}

function isIndexPageOnly() {
    const pathname = (window.location.pathname || '').toLowerCase();
    const page = pathname.split('/').pop() || 'index.html';
    return page === '' || page === 'index.html' || pathname.endsWith('/index.html') || pathname === '/';
}

function shouldSkipGlobalChrome() {
    return document.body?.dataset?.skipGlobalChrome === 'true'
        || document.documentElement?.dataset?.skipGlobalChrome === 'true';
}

function stripSecondaryPageNavigation() {
    if (isHomePage()) return;
    const page = (window.location.pathname.split('/').pop() || '').toLowerCase();
    if (page === 'administration.html') return;

    document.body.classList.add('erp-secondary-page');

    const selectors = [
        '.erp-topmenu-wrap',
        'header .nav-links',
        'header .nav-link',
        'header .nav-chip',
        'header .chip[href]',
        'header .faculty-chip',
        'header .dt-chip',
        'header .top-actions a[href]',
        '.top-nav .nav-link',
        '.top-nav .nav-links',
        '.top-nav a[href].faculty-chip',
        '.top-nav a[href].dt-chip',
    ];

    selectors.forEach((selector) => {
        document.querySelectorAll(selector).forEach((node) => node.remove());
    });
}

function isAuthOrSetupPage() {
    const page = (window.location.pathname.split('/').pop() || '').toLowerCase();
    return ['login.html', 'collegelogin.html', 'coelogin.html', 'universityaccess.html', 'install.html', 'reinstall.html', 'companyadmin.html', 'parentlogin.html'].includes(page);
}

function isParentFolderPage() {
    return window.location.pathname.toLowerCase().includes('/parent/');
}

function getDashboardTargetPath() {
    return isParentFolderPage() ? '../ParentDashboard.html' : 'index.html';
}

function hasExistingDashboardLink(targetPath) {
    const targetUrl = buildPageUrl(targetPath);
    return Array.from(document.querySelectorAll('a[href], button[onclick]')).some((node) => {
        if (node.tagName === 'A') {
            const href = node.getAttribute('href');
            if (!href) return false;
            try {
                return new URL(href, window.location.href).toString() === targetUrl;
            } catch {
                return false;
            }
        }

        const onclick = node.getAttribute('onclick') || '';
        return onclick.includes(targetPath);
    });
}

function injectBackToDashboardLink() {
    const page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (isAuthOrSetupPage() || page === 'index.html' || page === 'parentdashboard.html') return;

    const targetPath = getDashboardTargetPath();
    if (hasExistingDashboardLink(targetPath) || document.querySelector('.erp-auto-backlink')) return;

    const link = document.createElement('a');
    link.className = 'erp-nav-chip erp-auto-backlink';
    link.href = targetPath;
    link.innerHTML = '<i class="ph ph-arrow-left"></i> Back to Dashboard';

    const actionContainer = document.querySelector(
        '.erp-page-topbar__actions, header .header-actions, .topbar-right, header .actions, .topbar-actions'
    );

    if (actionContainer) {
        actionContainer.prepend(link);
        return;
    }

    const row = document.createElement('div');
    row.className = 'erp-backlink-row';
    row.appendChild(link);

    const layoutContainer = document.querySelector('.shell, .page, #app, .command-center, main, .dashboard-content');
    if (layoutContainer) {
        if (layoutContainer.matches('main, .dashboard-content')) {
            layoutContainer.parentNode?.insertBefore(row, layoutContainer);
        } else {
            layoutContainer.prepend(row);
        }
        return;
    }

    document.body.prepend(row);
}

function normalizeBackToDashboardLinks() {
    document.querySelectorAll('a, button').forEach((node) => {
        const label = (node.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const ariaLabel = (node.getAttribute('aria-label') || '').trim().toLowerCase();
        if (label === 'back to dashboard' || ariaLabel === 'back to dashboard') {
            node.classList.add('erp-auto-backlink');
            node.setAttribute('aria-label', 'Back to Dashboard');
        }
    });
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getInitials(value = 'IS') {
    const words = String(value || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (!words.length) return 'IS';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

function normalizeSchoolProfile(profile = {}) {
    const schoolName = profile.school_name || profile.SchoolName || profile.name || profile.schoolName || 'Institute ERP';
    const logoValue = profile.logo_base64 || profile.LogoBase64 || '';
    const logoUrl = profile.logo_url || profile.logoUrl || '';
    return {
        schoolName,
        subLine: profile.sub_line || profile.SubLine || profile.motto || '',
        addressLine1: profile.address_line1 || profile.AddressLine1 || profile.address || '',
        addressLine2: profile.address_line2 || profile.AddressLine2 || '',
        addressLine3: profile.address_line3 || profile.AddressLine3 || '',
        contactInfo: profile.contact_info || profile.ContactInfo || profile.phone || '',
        logoBase64: logoValue,
        logoUrl,
    };
}

function applySchoolBrandingToDocument(profile = {}) {
    const normalizedProfile = normalizeSchoolProfile(profile);
    const schoolName = normalizedProfile.schoolName;
    const selectorMap = [
        ['#wa-school-name', schoolName],
        ['#feeSchoolName', schoolName],
        ['#cw-school-name', schoolName],
        ['#pr-school-name', schoolName],
        ['#homeBrandName', schoolName],
        ['#school-name', schoolName],
        ['#schoolName', schoolName],
        ['#school-name-display', schoolName],
        ['#currentSchoolName', schoolName],
        ['[data-school-name]', schoolName],
        ['.brand-name', schoolName],
        ['.school-name', schoolName],
        ['.school-name-display', schoolName],
        ['.school-title', schoolName],
        ['.org-name', schoolName],
        ['.page-school-name', schoolName],
    ];

    selectorMap.forEach(([selector, value]) => {
        const scopedSelector = selector === '[data-school-name]'
            ? '[data-school-name]:not(body):not(html)'
            : selector;
        document.querySelectorAll(scopedSelector).forEach((node) => {
            node.textContent = value;
        });
    });

    if (/Institute ERP|AI Institute ERP|Institute Name/i.test(document.title || '')) {
        document.title = document.title.replace(/AI Institute ERP|Institute ERP|Institute Name/gi, schoolName);
    }

    document.documentElement?.setAttribute('data-school-name', schoolName);
    document.body?.setAttribute('data-school-name', schoolName);

    document.querySelectorAll('.cw-school-logo, [data-school-logo]').forEach((node) => {
        if (normalizedProfile.logoBase64 || normalizedProfile.logoUrl) {
            const logoSrc = normalizedProfile.logoBase64
                ? `data:image/*;base64,${escapeHtml(normalizedProfile.logoBase64)}`
                : escapeHtml(normalizedProfile.logoUrl);
            node.innerHTML = `<img src="${logoSrc}" alt="">`;
            node.classList.add('has-image');
        } else if (!node.querySelector('img')) {
            node.textContent = getInitials(schoolName);
        }
    });

    return schoolName;
}

function buildSchoolLogoMarkup(profile) {
    if (profile.logoBase64 || profile.logoUrl) {
        const logoSrc = profile.logoBase64
            ? `data:image/*;base64,${escapeHtml(profile.logoBase64)}`
            : escapeHtml(profile.logoUrl);
        return `
            <div class="erp-school-frame__logo erp-school-frame__logo--image" aria-hidden="true">
                <img src="${logoSrc}" alt="">
            </div>
        `;
    }

    return `
        <div class="erp-school-frame__logo" aria-hidden="true">${escapeHtml(getInitials(profile.schoolName))}</div>
    `;
}

function collectSchoolMetaLines(profile) {
    return [
        profile.subLine,
        profile.addressLine1,
        [profile.addressLine2, profile.addressLine3].filter(Boolean).join(' '),
        profile.contactInfo,
    ].filter(Boolean);
}

function buildSupportFooterMarkup(profile) {
    const workspaceText = profile?.schoolName ? `${escapeHtml(profile.schoolName)} ERP workspace` : 'Institute ERP workspace';
    return `
        <div class="erp-company-footer__inner">
            <span class="erp-company-footer__company">Powered By Indian Servers Private Limited</span>
            <span class="erp-company-footer__divider">&bull;</span>
            <span class="erp-company-footer__text">${escapeHtml(SOFTWARE_VERSION_LABEL)}</span>
            <span class="erp-company-footer__divider">&bull;</span>
            <span class="erp-company-footer__text">${workspaceText}</span>
            <span class="erp-company-footer__divider">&bull;</span>
            <a class="erp-company-footer__support" href="tel:+919603982748">Call Mr Vishnu +91-9603982748 for support</a>
        </div>
    `;
}

function ensureGlobalSupportFooter(profile) {
    const footer = document.querySelector('.erp-company-footer');
    if (footer) {
        footer.classList.add('erp-support-footer');
        footer.innerHTML = buildSupportFooterMarkup(profile);
        return;
    }

    const newFooter = document.createElement('footer');
    newFooter.className = 'erp-company-footer erp-support-footer';
    newFooter.innerHTML = buildSupportFooterMarkup(profile);
    document.body.appendChild(newFooter);
}

async function injectGlobalSchoolFrame() {
    if (isAuthOrSetupPage()) {
        const profileRaw = await getSchoolProfileCached().catch(() => ({}));
        styleSchoolBrands(profileRaw);
        ensureGlobalSupportFooter(normalizeSchoolProfile(profileRaw));
        return;
    }

    const [profileRaw, sessionUser] = await Promise.all([
        getSchoolProfileCached().catch(() => ({})),
        getSessionUserCached().catch(() => null),
    ]);

    const profile = normalizeSchoolProfile(profileRaw);
    applySchoolBrandingToDocument(profileRaw);
    const metaLines = collectSchoolMetaLines(profile);
    const userLine = [sessionUser?.username, sessionUser?.role].filter(Boolean).join(' • ');
    const hasMenu = Boolean(document.querySelector('.erp-topmenu-wrap'));
    const homePage = isHomePage();
    const hasCustomTopbar = Boolean(document.querySelector('.app-global-header, .erp-page-topbar, .top-nav, .glass-header, .admin-sidebar, .side-nav, .sidebar'));

    if (!homePage && !hasMenu && !hasCustomTopbar && !document.querySelector('.erp-school-frame')) {
        const frame = document.createElement('section');
        frame.className = 'erp-school-frame';
        frame.innerHTML = `
            <div class="erp-school-frame__inner">
                <div class="erp-school-frame__brand">
                    ${buildSchoolLogoMarkup(profile)}
                    <div class="erp-school-frame__identity">
                        <p class="erp-school-frame__eyebrow">Indian Servers Private Limited</p>
                        <h1 class="erp-school-frame__name">${escapeHtml(profile.schoolName)}</h1>
                        ${metaLines.length ? `<div class="erp-school-frame__meta">${metaLines.map((line) => `<span>${escapeHtml(line)}</span>`).join('')}</div>` : ''}
                    </div>
                </div>
                <div class="erp-school-frame__side">
                    ${userLine ? `<span class="erp-school-frame__session">${escapeHtml(userLine)}</span>` : ''}
                </div>
            </div>
        `;

        const anchor = document.querySelector('main, .dashboard-content, .command-center');
        if (anchor?.parentNode) {
            anchor.parentNode.insertBefore(frame, anchor);
        } else {
            document.body.prepend(frame);
        }
    }

    styleSchoolBrands(profileRaw, { addMissing: true });
    ensureGlobalSupportFooter(profile);

    if (!document.querySelector('.erp-company-footer') && !document.querySelector('body > footer, main footer')) {
        const footer = document.createElement('footer');
        footer.className = 'erp-company-footer';
        footer.innerHTML = `
            <div class="erp-company-footer__inner">
                <span class="erp-company-footer__company">Indian Servers Private Limited</span>
                <span class="erp-company-footer__divider">•</span>
                <span class="erp-company-footer__text">${escapeHtml(SOFTWARE_VERSION_LABEL)}</span>
                <span class="erp-company-footer__divider">&bull;</span>
                <span class="erp-company-footer__text">${escapeHtml(profile.schoolName)} ERP workspace</span>
            </div>
        `;
        document.body.appendChild(footer);
    }
}

export async function apiFetch(endpoint, options = {}) {
    // Every page uses this configured value; a stalled year lookup must settle.
    if (endpoint.split('?')[0] === '/admin/currentAcademicYear') {
        const timeoutSignal = AbortSignal.timeout(15000);
        options = { ...options, signal: options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal };
    }
    let lastError = null;
    // Cashbook requests stay on the configured institution API, including retries.
    const candidates = endpoint.startsWith('/cashbook/') ? [API_BASE] : API_BASE_CANDIDATES;
    for (const base of candidates) {
        try {
            const res = await fetch(`${base}${endpoint}`, { credentials: 'include', ...options });
            const contentType = (res.headers.get('content-type') || '').toLowerCase();
            if (res.ok && contentType.includes('text/html')) {
                lastError = new Error(`API endpoint returned HTML from ${base}${endpoint}. Check the backend/proxy target.`);
                if (base !== candidates[candidates.length - 1]) {
                    continue;
                }
                throw lastError;
            }
            // JSON errors come from the API, including domain errors such as
            // an unknown school. Preserve them instead of probing other servers.
            if ((res.status === 404 || res.status === 501) && !contentType.includes('application/json') && base !== candidates[candidates.length - 1]) {
                lastError = new Error(`${res.status} from ${base}${endpoint}`);
                continue;
            }
            return res;
        } catch (error) {
            if (options.signal?.aborted) throw error;
            error.isNetworkError = true;
            lastError = error;
        }
    }
    throw lastError || new Error('Unable to Fetch');
}

export async function parseResponsePayload(res) {
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    try {
        if (contentType.includes('application/json')) {
            return await res.json();
        }
        const text = await res.text();
        if (!text) return null;
        try {
            return JSON.parse(text);
        } catch {
            return { detail: text };
        }
    } catch {
        return null;
    }
}

function resolveErrorMessage(payload, fallback) {
    if (!payload) return fallback;
    if (typeof payload === 'string') return normalizeApiErrorMessage(payload, fallback);
    if (typeof payload.detail === 'string' && payload.detail.trim()) return normalizeApiErrorMessage(payload.detail, fallback);
    if (typeof payload.message === 'string' && payload.message.trim()) return normalizeApiErrorMessage(payload.message, fallback);
    return fallback;
}

function normalizeApiErrorMessage(message, fallback) {
    const raw = String(message || '').trim();
    if (!raw) return fallback;
    if (/<html[\s>]/i.test(raw) || /<!doctype\s+html/i.test(raw)) {
        const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const h1Match = raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const title = stripHtml(titleMatch?.[1] || h1Match?.[1] || '').trim();
        if (/503/i.test(title) || /service unavailable/i.test(title)) {
            return 'Service temporarily unavailable. Please try again in a minute.';
        }
        return title || fallback;
    }
    return raw.length > 500 ? `${raw.slice(0, 500)}...` : raw;
}

function stripHtml(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
}

function isMissingTokenApiError(error) {
    const message = String(error?.message || '').toLowerCase();
    return message.includes('missing token') || message.includes('unauthorized - missing token');
}

function isInsufficientRoleApiError(error) {
    const message = String(error?.message || '').toLowerCase();
    return message.includes('forbidden: insufficient role') || message.includes('insufficient role');
}

function isInvalidLoginApiError(error, endpoint = '') {
    const message = String(error?.message || '').toLowerCase();
    return endpoint === '/auth/login' && (
        message.includes('invalid username or password') ||
        message.includes('invalid credentials')
    );
}

function isSilentProfileEndpoint(endpoint = '') {
    return endpoint === '/admin/school-profile' || endpoint === '/admin/settings/school_profile';
}

function shouldSuppressExpectedApiError(error, endpoint = '') {
    if (isInsufficientRoleApiError(error)) return true;
    if (isInvalidLoginApiError(error, endpoint)) return true;
    if (!isMissingTokenApiError(error)) return false;
    return isAuthOrSetupPage() || isSilentProfileEndpoint(endpoint);
}

function isNetworkFetchApiError(error) {
    const message = String(error?.message || '').toLowerCase();
    return message === 'failed to fetch' || message.includes('networkerror') || message.includes('unable to fetch');
}

function shouldThrottleApiErrorLog(eventName, message, endpoint = '') {
    if (!isNetworkFetchApiError({ message })) return false;
    const key = `${eventName}|${endpoint}|${message}`;
    const now = Date.now();
    const lastLoggedAt = apiErrorLogTimestamps.get(key) || 0;
    if (now - lastLoggedAt < API_ERROR_LOG_THROTTLE_MS) return true;
    apiErrorLogTimestamps.set(key, now);
    return false;
}

async function sendFrontendLog(payload) {
    const body = JSON.stringify({
        level: payload.level || 'INFO',
        event_type: payload.event_type || 'client_event',
        message: payload.message || '',
        page: payload.page || window.location.pathname,
        details: {
            session_id: FRONTEND_LOG_SESSION_ID,
            user_agent: navigator.userAgent,
            ...payload.details,
        },
    });
    for (const base of API_BASE_CANDIDATES) {
        try {
            await fetch(`${base}/system/logs/frontend`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body,
            });
            return;
        } catch (_) {
            // swallow logging failures
        }
    }
}

export function logFrontendEvent(event_type, message, details = {}, level = 'INFO') {
    sendFrontendLog({ event_type, message, details, level }).catch(() => {});
}

function describePayloadForLog(payload) {
    if (!payload || typeof payload !== 'object') return undefined;
    if (Array.isArray(payload)) {
        return { type: 'array', item_count: payload.length };
    }
    return {
        type: 'object',
        field_count: Object.keys(payload).length,
        fields: Object.keys(payload).slice(0, 24),
    };
}

export async function getSetupStatus() {
    let lastError = null;
    for (const base of API_BASE_CANDIDATES) {
        try {
            const res = await fetch(`${base}/setup/status`, { credentials: 'include' });
            if (res.ok) {
                const contentType = (res.headers.get('content-type') || '').toLowerCase();
                if (contentType.includes('text/html') && base !== API_BASE_CANDIDATES[API_BASE_CANDIDATES.length - 1]) {
                    lastError = new Error(`Unexpected HTML response from ${base}/setup/status`);
                    continue;
                }
                return await parseResponsePayload(res);
            }
        } catch (error) {
            lastError = error;
        }
    }
    if (lastError) throw lastError;
    throw new Error('Unable to determine setup status');
}

export async function redirectIfSetupRequired(statusPromise) {
    if (isCompanyAdminPage()) return false;
    const page = window.location.pathname.split('/').pop().toLowerCase();
    const isInstallWizard = page === 'install.html';
    const isRepairPage = page === 'reinstall.html';
    const isInstallOrRepairPage = isInstallWizard || isRepairPage;
    const isParentFolder = window.location.pathname.toLowerCase().includes('/parent/');
    const installUrl = buildPageUrl(isParentFolder ? '../Install.html' : 'Install.html');
    const repairUrl = buildPageUrl(isParentFolder ? '../Reinstall.html' : 'Reinstall.html');
    const loginUrl = buildPageUrl(isParentFolder ? '../Login.html' : 'Login.html');

    try {
        const status = await (statusPromise ?? getSetupStatus());
        const installedEnoughForLogin = Boolean(status?.installed || status?.tenant_installed);
        const repairRequired = Boolean(status?.repair_required && !installedEnoughForLogin);
        const firstRunSetupRequired = Boolean((status?.first_run_required || status?.needs_setup) && !repairRequired);

        if (repairRequired && !isRepairPage && !isInstallWizard) {
            window.location.href = repairUrl;
            return true;
        }

        if (firstRunSetupRequired && !isInstallWizard) {
            window.location.href = installUrl;
            return true;
        }

        if (!firstRunSetupRequired && !repairRequired && isInstallWizard) {
            window.location.href = loginUrl;
            return true;
        }

        if (!firstRunSetupRequired && isInstallOrRepairPage) {
            return false;
        }
    } catch (error) {
        if (!isInstallOrRepairPage) {
            console.warn('Setup status check failed', error);
        }
    }
    return false;
}

function normalizeAccessPage(value = '') {
    const clean = String(value || '')
        .replace(/\\/g, '/')
        .split('#')[0]
        .split('?')[0]
        .trim()
        .toLowerCase();
    return clean.split('/').filter(Boolean).pop() || clean;
}

function buildAllowedPageSet(user = {}) {
    if (user?.role === 'admin') return null;
    const pages = Array.isArray(user?.allowed_pages) ? user.allowed_pages : [];
    return new Set(pages.map(normalizeAccessPage).filter(Boolean));
}

function userCanOpenPage(user, page) {
    const normalized = normalizeAccessPage(page);
    if (!normalized || user?.role === 'admin') return true;
    if (normalized === 'examseating.html') return false;
    if (normalized === 'collegesubjectattendance.html' && user?.role === 'faculty') return true;
    if (normalized === 'collegeattendancealerts.html' && ['staff', 'faculty', 'college_hod'].includes(user?.role)) return true;
    if (normalized === 'collegedepartmentreports.html' && user?.role === 'college_hod') return true;
    if (normalized === 'collegeexamapplications.html' && ['college_student', 'coe'].includes(user?.role)) return true;
    if (normalized === 'collegesubjectattendancereport.html' && ['staff', 'faculty', 'college_hod'].includes(user?.role)) return true;
    if (normalized === 'collegepromotion.html' && ['staff', 'faculty', 'college_hod'].includes(user?.role)) return true;
    if (normalized === 'collegetermregistration.html' && user?.role === 'cashier') return true;
    if (user?.role === 'parent') {
        return normalized === 'parentdashboard.html' || normalized === 'parentlogin.html' || normalized.startsWith('parent');
    }
    if (normalized === 'index.html') return true;
    const allowed = buildAllowedPageSet(user);
    return Boolean(allowed?.has(normalized));
}

function filterPageLinksForUser(user) {
    if (!user || user.role === 'admin') return;
    const allowed = buildAllowedPageSet(user);
    if (!allowed) return;

    document.querySelectorAll('a[href]').forEach((link) => {
        const href = link.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
        const page = normalizeAccessPage(href);
        if (!page.endsWith('.html')) return;
        if (userCanOpenPage(user, page)) return;

        const card = link.closest('.launcher-card, .all-link, .erp-topmenu__link, .nav-item, .chip, .nav-link');
        const target = card || link;
        target.style.display = 'none';
        target.setAttribute('aria-hidden', 'true');
    });
}

const COMPACT_INDEX_MENU_GROUPS = [
    {
        title: 'Home',
        items: [
            { label: 'Dashboard', href: 'index.html', icon: 'ph-house' },
            { label: 'Advanced Home', href: 'AdvancedHome.html', icon: 'ph-squares-four' },
            { label: 'Project Guide', href: 'ProjectGuide.html', icon: 'ph-compass' },
        ],
    },
    {
        title: 'Students',
        items: [
            { label: 'College Department Reports', href: 'CollegeDepartmentReports.html', icon: 'ph-chart-bar', collegeOnly: true },
            { label: 'Statistics', href: 'Statistics.html', icon: 'ph-chart-bar' },
            { label: 'Usage & Statistics', href: 'Usage.html', icon: 'ph-gauge' },
            { label: 'Search Students', href: 'SearchStudent.html', icon: 'ph-magnifying-glass' },
            { label: 'Students Browser', href: 'BrowserStudents.html', icon: 'ph-address-book-tabs' },
            { label: 'College Exam Applications', href: 'CollegeExamApplications.html', icon: 'ph-clipboard-text', collegeOnly: true },
            { label: 'Class Marks Browser', href: 'ClassExamMarks.html', icon: 'ph-chart-bar' },
            { label: 'Classwise View', href: 'ClasswiseView.html', icon: 'ph-users-four' },
            { label: 'Add Student', href: 'addStudent.html', icon: 'ph-user-plus' },
            { label: 'Edit Students', href: 'editStudent.html', icon: 'ph-pencil-simple' },
            { label: 'Student Detail', href: 'StudentDetailedView.html', icon: 'ph-identification-card' },
            { label: 'Parent Meetings & Student Support', href: 'StudentSupport.html', icon: 'ph-users-three' },
            { label: 'My Parent Meetings', href: 'TeacherMeetings.html', icon: 'ph-users-three' },
            { label: 'Admissions', href: 'AdmissionsPipeline.html', icon: 'ph-student' },
            { label: 'Classwise Analysis', href: 'ClasswiseAnalysis.html', icon: 'ph-users-three' },
            { label: 'Student Performance', href: 'StudentPerformance.html', icon: 'ph-trend-up' },
        ],
    },
    {
        title: 'Fees',
        items: [
            { label: 'Fee Payment', href: 'FeePayment.html', icon: 'ph-currency-inr' },
            { label: 'Fee Reports', href: 'FeeReports.html', icon: 'ph-receipt' },
            { label: 'Fee Mastering', href: 'FeeMastering.html', icon: 'ph-stack' },
            { label: 'Fee Audit Log', href: 'FeeAuditLog.html', icon: 'ph-shield-check' },
            { label: 'Fee Intelligence', href: 'FeeIntelligence.html', icon: 'ph-lightbulb' },
        ],
    },
    {
        title: 'Attendance',
        items: [
            { label: 'Attendance Alerts & Mentor Follow-up', href: 'CollegeAttendanceAlerts.html', icon: 'ph-bell', collegeOnly: true },
            { label: 'College Timetable to Attendance', href: 'CollegeTimetableAttendance.html', icon: 'ph-calendar-plus', collegeOnly: true },
            { label: 'ClassAttendance', href: 'ClassAttendance.html', icon: 'ph-calendar-blank' },
            { label: 'Student Attendance', href: 'StudentAttendance.html', icon: 'ph-calendar-check' },
            { label: 'Attendance Analysis', href: 'AttendanceAnalysis.html', icon: 'ph-chart-line-up' },
            { label: 'Attendance Intelligence', href: 'AttendanceIntelligence.html', icon: 'ph-sparkle' },
            { label: 'Attendance Info Sharing', href: 'AttendanceAbsenteesShare.html', icon: 'ph-whatsapp-logo' },
            { label: 'Face Attendance', href: 'FaceAttendanceViewer.html', icon: 'ph-camera' },
            { label: 'Transport', href: 'TransportManagement.html', icon: 'ph-bus' },
        ],
    },
    {
        title: 'Exams',
        items: [
            { label: 'Master Exams', href: 'MasteringExams.html', icon: 'ph-exam' },
            { label: 'Master Marks', href: 'MasteringMarks.html', icon: 'ph-list-checks' },
            { label: 'Master Grades', href: 'MasteringGrades.html', icon: 'ph-seal-check' },
            { label: 'Marks Analysis', href: 'MarksAnalysis.html', icon: 'ph-chart-pie-slice' },
            { label: 'Class Marks Browser', href: 'ClassExamMarks.html', icon: 'ph-chart-bar' },
            { label: 'Progress Report', href: 'ProgressReport.html', icon: 'ph-file-text' },
            { label: 'Hall Tickets', href: 'HallTickets.html', icon: 'ph-ticket' },
            { label: 'TC Certificate', href: 'TransferCertificate.html', icon: 'ph-certificate' },
            { label: 'Certificate Templates', href: 'CertificateTemplates.html', icon: 'ph-file-dashed' },
        ],
    },
    {
        title: 'Faculty',
        items: [
            { label: 'Faculty Management', href: 'FacultyManagement.html', icon: 'ph-chalkboard-teacher' },
            { label: 'Add New Faculty', href: 'FacultyRegistration.html', icon: 'ph-user-plus' },
            { label: 'Faculty Basic Details', href: 'FacultyManagement.html?section=basic', icon: 'ph-identification-card' },
            { label: 'Faculty Contact Details', href: 'FacultyManagement.html?section=contact', icon: 'ph-address-book' },
            { label: 'Faculty Employment Details', href: 'FacultyManagement.html?section=employment', icon: 'ph-briefcase' },
            { label: 'Faculty Payroll IDs', href: 'FacultyManagement.html?section=payroll', icon: 'ph-bank' },
            { label: 'Faculty Subjects', href: 'FacultyManagement.html?section=subjects', icon: 'ph-book-open' },
            { label: 'Faculty Family & Nominee', href: 'FacultyManagement.html?section=family', icon: 'ph-users-three' },
            { label: 'Faculty Health Profile', href: 'FacultyManagement.html?section=health', icon: 'ph-heartbeat' },
            { label: 'Faculty Certificates', href: 'FacultyManagement.html?section=certificates', icon: 'ph-certificate' },
            { label: 'Faculty Education', href: 'FacultyManagement.html?section=education', icon: 'ph-graduation-cap' },
            { label: 'Faculty Publications', href: 'FacultyManagement.html?section=publications', icon: 'ph-books' },
            { label: 'Profile 360', href: 'FacultyProfile360.html', icon: 'ph-user-focus' },
            { label: 'Document Vault', href: 'FacultyDocumentVault.html', icon: 'ph-folder-lock' },
            { label: 'Faculty Attendance', href: 'FacultyAttendance.html', icon: 'ph-clock' },
            { label: 'HRM', href: 'FacultyHRM.html', icon: 'ph-briefcase' },
            { label: 'Leaves', href: 'FacultyLeaves.html', icon: 'ph-calendar-minus' },
            { label: 'Payroll', href: 'FacultyPayroll.html', icon: 'ph-wallet' },
            { label: 'Homework & Learning Goals', href: 'AssignmentTracker.html', icon: 'ph-clipboard-text' },
            { label: 'Lesson Plans', href: 'LessonsPlan.html', icon: 'ph-book-open-text' },
        ],
    },
    {
        title: 'University Community',
        items: [
            { label: 'Organization Hierarchy', href: 'UniversityOrganization.html', icon: 'ph-tree-structure' },
            { label: 'Alumni Engagement', href: 'AlumniManagement.html', icon: 'ph-users-four' },
            { label: 'Strong Communication', href: 'StrongCommunication.html', icon: 'ph-chats-circle' },
        ],
    },
    {
        title: 'Security',
        items: [
            { label: 'Multi-factor Authentication', href: 'SecurityMFA.html', icon: 'ph-shield-check' },
        ],
    },
    {
        title: 'Communication',
        items: [
            { label: 'Mega Communication', href: 'MegaCommunication.html', icon: 'ph-megaphone' },
            { label: 'University Communication', href: 'StrongCommunication.html', icon: 'ph-chats-circle' },
            { label: 'WhatsApp Web', href: 'WhatsAppWebCommunication.html', icon: 'ph-whatsapp-logo' },
            { label: 'SMS Bridge', href: 'SmsBridgeConsole.html', icon: 'ph-chat-text' },
            { label: 'Telegram Bot', href: 'TelegramBotConnector.html', icon: 'ph-telegram-logo' },
            { label: 'Message Queue', href: 'MessageQueue.html', icon: 'ph-queue' },
            { label: 'Templates', href: 'MessageTemplates.html', icon: 'ph-files' },
            { label: 'Parent Management', href: 'ParentManagement.html', icon: 'ph-users' },
        ],
    },
    {
        title: 'Operations',
        items: [
            { label: 'Timetable', href: 'TimetableBuilder.html', icon: 'ph-calendar-dots' },
            { label: 'Events', href: 'SchoolEventPlanner.html', icon: 'ph-calendar-star' },
            { label: 'Manage Events', href: 'SchoolEventPlannerManage.html', icon: 'ph-calendar-blank' },
            { label: 'Hostel', href: 'HostelManagement.html', icon: 'ph-bed' },
            { label: 'Visitors', href: 'VisitorManagement.html', icon: 'ph-identification-badge' },
            { label: 'Grievances', href: 'GrievanceManagement.html', icon: 'ph-warning-circle' },
            { label: 'Excel Import', href: 'ImportFromExcel.html', icon: 'ph-file-xls' },
        ],
    },
    {
        title: 'Library',
        items: [
            { label: 'Library Overview', href: 'LibraryManagement.html#overview', icon: 'ph-books' },
            { label: 'Books & Copies', href: 'LibraryManagement.html#books', icon: 'ph-book-open' },
            { label: 'Racks', href: 'LibraryManagement.html#racks', icon: 'ph-archive' },
            { label: 'Issue Book', href: 'LibraryManagement.html#issue', icon: 'ph-hand-arrow-up' },
            { label: 'Loans & Returns', href: 'LibraryManagement.html#loans', icon: 'ph-arrows-left-right' },
            { label: 'Library Reports', href: 'LibraryManagement.html#reports', icon: 'ph-chart-bar' },
        ],
    },
    {
        title: 'Miscellaneous',
        items: [
            { label: 'Petty Cash Book', href: 'Cashbook.html', icon: 'ph-wallet' },
            { label: 'Inventory', href: 'Inventory.html', icon: 'ph-package' },
            { label: 'Purchases', href: 'Inventory.html#purchases', icon: 'ph-shopping-cart-simple' },
            { label: 'Sales', href: 'Inventory.html#sales', icon: 'ph-receipt' },
            { label: 'Inventory Reports', href: 'Inventory.html#reports', icon: 'ph-chart-bar' },
        ],
    },
    {
        title: 'Admin',
        items: [
            { label: 'Administration', href: 'Administration.html', icon: 'ph-sliders-horizontal' },
            { label: 'Exam Seating Arrangement', href: 'ExamSeating.html', icon: 'ph-chair', adminOnly: true },
            { label: 'School Details', href: 'SetUpSchoolDetails.html', icon: 'ph-buildings' },
            { label: 'User Management', href: 'UserManagement.html', icon: 'ph-user-gear' },
            { label: 'Payment Gateway', href: 'PaymentGatewaySetup.html', icon: 'ph-credit-card' },
            { label: 'WhatsApp API', href: 'WhatsAppApiSetup.html', icon: 'ph-whatsapp-logo' },
            { label: 'SMS API', href: 'SmsApiSetup.html', icon: 'ph-chat-circle-dots' },
            { label: 'Application Logs', href: 'ApplicationLogs.html', icon: 'ph-terminal-window' },
            { label: 'Data Transfer Center', href: 'DataTransfer.html', icon: 'ph-arrows-left-right' },
        ],
    },
];

function shouldSkipCompactIndexMenu() {
    if (shouldSkipGlobalChrome() || isAuthOrSetupPage() || isParentFolderPage()) return true;

    const page = normalizeAccessPage(window.location.pathname || '');
    if (!page || page === 'parentdashboard.html') return true;
    if (page.includes('receipt') || page === 'feepayment.html') return true;
    if (new URLSearchParams(window.location.search).has('print')) return true;

    return document.body?.dataset?.skipIndexMenu === 'true'
        || document.documentElement?.dataset?.skipIndexMenu === 'true';
}

function ensureCompactIndexMenuStyles() {
    if (document.getElementById('erp-compact-index-style')) return;
    const style = document.createElement('style');
    style.id = 'erp-compact-index-style';
    style.textContent = `
        .erp-compact-index {
            position: fixed;
            right: max(14px, env(safe-area-inset-right));
            bottom: max(16px, env(safe-area-inset-bottom));
            z-index: 1600;
            font-family: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
        }
        .erp-compact-index__toggle {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            min-height: 42px;
            max-width: 118px;
            padding: 0 14px;
            border: 1px solid rgba(148, 163, 184, 0.36);
            border-radius: 999px;
            background: rgba(15, 23, 42, 0.92);
            color: #fff;
            box-shadow: 0 16px 38px rgba(15, 23, 42, 0.26);
            cursor: pointer;
            font-size: 13px;
            font-weight: 800;
            letter-spacing: 0;
            backdrop-filter: blur(14px);
        }
        .erp-compact-index__toggle:hover,
        .erp-compact-index__toggle:focus-visible {
            background: #0f172a;
            outline: 3px solid rgba(14, 165, 233, 0.22);
        }
        .erp-compact-index__toggle i {
            font-size: 18px;
        }
        .erp-compact-index__panel {
            position: absolute;
            right: 0;
            bottom: 52px;
            width: min(372px, calc(100vw - 24px));
            max-height: min(72vh, 680px);
            overflow: hidden;
            border: 1px solid rgba(148, 163, 184, 0.28);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.97);
            color: #111827;
            box-shadow: 0 26px 70px rgba(15, 23, 42, 0.28);
            transform-origin: bottom right;
        }
        .erp-compact-index__panel[hidden] {
            display: none;
        }
        .erp-compact-index__head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 12px 12px 10px 14px;
            border-bottom: 1px solid rgba(226, 232, 240, 0.9);
            background: linear-gradient(135deg, rgba(248, 250, 252, 0.98), rgba(236, 253, 245, 0.86));
        }
        .erp-compact-index__title {
            display: grid;
            gap: 2px;
            min-width: 0;
        }
        .erp-compact-index__title strong {
            font-size: 14px;
            color: #0f172a;
        }
        .erp-compact-index__title span {
            overflow: hidden;
            color: #64748b;
            font-size: 11px;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .erp-compact-index__close {
            width: 32px;
            height: 32px;
            border: 0;
            border-radius: 10px;
            background: rgba(15, 23, 42, 0.08);
            color: #0f172a;
            cursor: pointer;
            font-size: 18px;
            line-height: 1;
        }
        .erp-compact-index__search {
            padding: 10px 12px;
            border-bottom: 1px solid rgba(226, 232, 240, 0.9);
        }
        .erp-compact-index__search input {
            width: 100%;
            min-height: 38px;
            border: 1px solid rgba(148, 163, 184, 0.45);
            border-radius: 12px;
            padding: 0 12px;
            background: #f8fafc;
            color: #0f172a;
            font-size: 13px;
            outline: none;
        }
        .erp-compact-index__search input:focus {
            border-color: #0ea5e9;
            box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.16);
        }
        .erp-compact-index__body {
            max-height: calc(min(72vh, 680px) - 118px);
            overflow: auto;
            padding: 10px;
        }
        .erp-compact-index__group {
            margin-bottom: 10px;
        }
        .erp-compact-index__group:last-child {
            margin-bottom: 0;
        }
        .erp-compact-index__group-title {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 5px 4px 7px;
            color: #475569;
            font-size: 11px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 0;
        }
        .erp-compact-index__links {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
        }
        .erp-compact-index__link {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            min-height: 38px;
            padding: 8px 9px;
            border: 1px solid rgba(226, 232, 240, 0.95);
            border-radius: 10px;
            background: #fff;
            color: #1f2937;
            text-decoration: none;
            font-size: 12px;
            font-weight: 750;
        }
        .erp-compact-index__link:hover,
        .erp-compact-index__link:focus-visible,
        .erp-compact-index__link.is-active {
            border-color: rgba(14, 165, 233, 0.45);
            background: #eff6ff;
            color: #075985;
            outline: none;
        }
        .erp-compact-index__link i {
            flex: 0 0 auto;
            color: #0f766e;
            font-size: 16px;
        }
        .erp-compact-index__link span {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .erp-compact-index__empty {
            display: none;
            padding: 18px 8px;
            color: #64748b;
            font-size: 13px;
            text-align: center;
        }
        .erp-compact-index.is-empty .erp-compact-index__empty {
            display: block;
        }
        @media (max-width: 520px) {
            .erp-compact-index {
                right: 10px;
                bottom: calc(72px + env(safe-area-inset-bottom, 0px));
            }
            .erp-compact-index__toggle span {
                display: none;
            }
            .erp-compact-index__toggle {
                width: 44px;
                max-width: 44px;
                padding: 0;
                justify-content: center;
            }
            .erp-compact-index__panel {
                position: fixed;
                left: 10px;
                right: 10px;
                bottom: 50px;
                width: auto;
                max-height: min(58dvh, 440px);
                border-radius: 14px;
            }
            .erp-compact-index__links {
                grid-template-columns: 1fr;
            }
            .erp-compact-index__body {
                max-height: calc(min(58dvh, 440px) - 118px);
            }
        }
        @media print {
            .erp-compact-index {
                display: none !important;
            }
        }
        .erp-compact-index--inline {
            position: relative;
            right: auto;
            bottom: auto;
            display: inline-flex;
            align-items: center;
        }
        .erp-compact-index--inline .erp-compact-index__toggle {
            min-height: 34px;
            max-width: none;
            padding: 0 12px;
            background: rgba(37, 99, 235, 0.92);
            box-shadow: 0 8px 20px rgba(37, 99, 235, 0.22);
        }
        .erp-compact-index--inline .erp-compact-index__panel {
            top: calc(100% + 8px);
            right: 0;
            bottom: auto;
            z-index: 1800;
        }
    `;
    document.head.appendChild(style);
}

async function injectCompactIndexMenu(user) {
    if (document.body.classList.contains('app-full-width')) return;
    if (shouldSkipCompactIndexMenu() || document.querySelector('.erp-compact-index')) return;
    const profile = user?.role === 'admin' ? await getSchoolProfileCached().catch(() => null) : null;
    const college = Boolean(profile?.institution_profile && profile.institution_profile !== 'school');
    const groups = COMPACT_INDEX_MENU_GROUPS
        .map((group) => ({
            ...group,
            items: group.items.filter((item) => (!item.collegeOnly || college) && userCanOpenPage(user, item.href)),
        }))
        .filter((group) => group.items.length);

    if (!groups.length) return;

    ensureCompactIndexMenuStyles();
    const currentPage = normalizeAccessPage(window.location.pathname || 'index.html');
    const wrapper = document.createElement('div');
    wrapper.className = 'erp-compact-index';
    wrapper.innerHTML = `
        <button type="button" class="erp-compact-index__toggle" aria-expanded="false" aria-controls="erp-compact-index-panel" title="Open index menu">
            <i class="ph ph-list" aria-hidden="true"></i><span>Menu</span>
        </button>
        <section class="erp-compact-index__panel" id="erp-compact-index-panel" hidden>
            <div class="erp-compact-index__head">
                <div class="erp-compact-index__title">
                    <strong>Index Menu</strong>
                    <span>${ERP_SOFTWARE_VERSION}</span>
                </div>
                <button type="button" class="erp-compact-index__close" aria-label="Close index menu"><i class="ph ph-x" aria-hidden="true"></i></button>
            </div>
            <div class="erp-compact-index__search">
                <input type="search" placeholder="Search page" aria-label="Search pages" autocomplete="off">
            </div>
            <div class="erp-compact-index__body">
                ${groups.map((group) => `
                    <div class="erp-compact-index__group">
                        <div class="erp-compact-index__group-title">${group.title}</div>
                        <div class="erp-compact-index__links">
                            ${group.items.map((item) => {
                                const page = normalizeAccessPage(item.href);
                                const active = page === currentPage ? ' is-active' : '';
                                return `<a class="erp-compact-index__link${active}" href="${item.href}" data-menu-label="${item.label.toLowerCase()} ${group.title.toLowerCase()}" ${active ? 'aria-current="page"' : ''}>
                                    <i class="ph ${item.icon}" aria-hidden="true"></i><span>${item.label}</span>
                                </a>`;
                            }).join('')}
                        </div>
                    </div>
                `).join('')}
                <div class="erp-compact-index__empty">No page found</div>
            </div>
        </section>
    `;

    const toggle = wrapper.querySelector('.erp-compact-index__toggle');
    const panel = wrapper.querySelector('.erp-compact-index__panel');
    const closeButton = wrapper.querySelector('.erp-compact-index__close');
    const searchInput = wrapper.querySelector('input[type="search"]');
    const links = Array.from(wrapper.querySelectorAll('.erp-compact-index__link'));
    const groupsEls = Array.from(wrapper.querySelectorAll('.erp-compact-index__group'));

    const openMenu = () => {
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        window.setTimeout(() => searchInput?.focus(), 0);
    };
    const closeMenu = () => {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
    };

    toggle?.addEventListener('click', () => (panel.hidden ? openMenu() : closeMenu()));
    closeButton?.addEventListener('click', closeMenu);
    document.addEventListener('click', (event) => {
        if (panel.hidden || wrapper.contains(event.target)) return;
        closeMenu();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !panel.hidden) closeMenu();
    });
    searchInput?.addEventListener('input', () => {
        const query = searchInput.value.trim().toLowerCase();
        let visibleCount = 0;
        links.forEach((link) => {
            const match = !query || (link.dataset.menuLabel || '').includes(query);
            link.style.display = match ? '' : 'none';
            if (match) visibleCount += 1;
        });
        groupsEls.forEach((group) => {
            const hasVisible = Array.from(group.querySelectorAll('.erp-compact-index__link'))
                .some((link) => link.style.display !== 'none');
            group.style.display = hasVisible ? '' : 'none';
        });
        wrapper.classList.toggle('is-empty', visibleCount === 0);
    });

    const target = document.querySelector(
        '.cw-school-actions, .erp-page-topbar__actions, header .header-actions, .topbar-right, .topbar-actions, .simple-topbar, #erpGlobalOfflineSyncControl, .erp-school-frame__side'
    );
    if (target) {
        wrapper.classList.add('erp-compact-index--inline');
        target.appendChild(wrapper);
    } else {
        document.body.appendChild(wrapper);
    }
}

// --- Toast Notification System ---
export function showToast(message, type = 'success', duration = 3000) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

function normalizeAppVersion(value) {
    return String(value || '').trim().replace(/^ERP\s*/i, '').replace(/^v/i, '');
}

function versionParts(value) {
    return normalizeAppVersion(value)
        .split('.')
        .map((part) => Number((part.match(/\d+/) || ['0'])[0]));
}

function isNewerAppVersion(latest, current) {
    const latestParts = versionParts(latest);
    const currentParts = versionParts(current);
    const width = Math.max(latestParts.length, currentParts.length, 1);
    while (latestParts.length < width) latestParts.push(0);
    while (currentParts.length < width) currentParts.push(0);
    for (let i = 0; i < width; i += 1) {
        if (latestParts[i] > currentParts[i]) return true;
        if (latestParts[i] < currentParts[i]) return false;
    }
    return false;
}

function saveUpdateCheckResult(result) {
    try {
        localStorage.setItem(UPDATE_CHECK_STORAGE_KEY, JSON.stringify({
            ...result,
            checked_at: new Date().toISOString(),
        }));
    } catch {
        // Ignore private browsing or quota restrictions.
    }
}

function getDismissedUpdateVersion() {
    try {
        return localStorage.getItem(UPDATE_CHECK_DISMISSED_VERSION_KEY) || '';
    } catch {
        return '';
    }
}

function dismissUpdateVersion(version) {
    try {
        localStorage.setItem(UPDATE_CHECK_DISMISSED_VERSION_KEY, normalizeAppVersion(version));
    } catch {
        // Ignore private browsing or quota restrictions.
    }
}

function safeExternalUpdateUrl(value) {
    try {
        const url = new URL(value, window.location.href);
        return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
    } catch {
        return '';
    }
}

function renderUpdateAvailableBanner(updateInfo) {
    const latestVersion = normalizeAppVersion(updateInfo?.latest_version);
    if (!latestVersion || getDismissedUpdateVersion() === latestVersion) return;

    let banner = document.getElementById('erpUpdateAvailableBanner');
    if (!banner) {
        banner = document.createElement('section');
        banner.id = 'erpUpdateAvailableBanner';
        banner.className = 'erp-update-banner';
        banner.setAttribute('role', 'status');
        document.body.prepend(banner);
    }

    const releaseUrl = safeExternalUpdateUrl(updateInfo.release_notes_url || updateInfo.download_url || '');
    const actionMarkup = releaseUrl
        ? `<a class="erp-update-banner__action" href="${escapeHtml(releaseUrl)}" target="_blank" rel="noopener">View update</a>`
        : '<span class="erp-update-banner__action erp-update-banner__action--muted">Contact support</span>';

    banner.innerHTML = `
        <div class="erp-update-banner__inner">
            <div class="erp-update-banner__copy">
                <strong>New version available: ${escapeHtml(latestVersion)}</strong>
                <span>Installed version ${escapeHtml(normalizeAppVersion(updateInfo.current_version || ERP_SOFTWARE_VERSION))}. ${escapeHtml(updateInfo.message || 'Download the latest release when internet is available.')}</span>
            </div>
            <div class="erp-update-banner__actions">
                ${actionMarkup}
                <button type="button" class="erp-update-banner__close" aria-label="Dismiss update notice">
                    <i class="ph ph-x" aria-hidden="true"></i>
                </button>
            </div>
        </div>
    `;

    banner.querySelector('.erp-update-banner__close')?.addEventListener('click', () => {
        dismissUpdateVersion(latestVersion);
        banner.remove();
    });
}

async function checkForSoftwareUpdates({ force = false } = {}) {
    if (!force && !navigator.onLine) return null;
    try {
        const cachedRaw = localStorage.getItem(UPDATE_CHECK_STORAGE_KEY);
        if (!force && cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            const checkedAt = Date.parse(cached.checked_at || '');
            if (checkedAt && Date.now() - checkedAt < UPDATE_CHECK_INTERVAL_MS) {
                if (cached.update_available) renderUpdateAvailableBanner(cached);
                return cached;
            }
        }
    } catch {
        // Continue with a fresh check.
    }

    try {
        const res = await apiFetch('/system/version-check');
        const data = await parseResponsePayload(res);
        if (!res.ok || !data || data.status !== 'ok') return data || null;
        const currentVersion = data.current_version || ERP_SOFTWARE_VERSION;
        const latestVersion = data.latest_version || '';
        const updateInfo = {
            ...data,
            current_version: currentVersion,
            latest_version: latestVersion,
            update_available: Boolean(data.update_available || isNewerAppVersion(latestVersion, currentVersion)),
        };
        saveUpdateCheckResult(updateInfo);
        if (updateInfo.update_available) renderUpdateAvailableBanner(updateInfo);
        return updateInfo;
    } catch {
        return null;
    }
}

// --- Offline Sync Cache ---
const OFFLINE_SYNC_ENABLED_KEY = 'erp_offline_sync_enabled';
const OFFLINE_SYNC_DB_NAME = 'erp-offline-sync-cache';
const OFFLINE_SYNC_DB_VERSION = 4;
const OFFLINE_SYNC_STORE = 'responses';
const STUDENT_SEARCH_INDEX_STORE = 'studentSearchIndex';
const STUDENT_SEARCH_INDEX_KEY = 'students';
const MASTER_DATA_STORE = 'masterData';
const OFFLINE_WRITE_QUEUE_STORE = 'writeQueue';
const OFFLINE_SYNC_EVENT = 'erp-offline-sync-status';
const OFFLINE_WRITE_QUEUE_EVENT = 'erp-offline-write-queue-status';
const OFFLINE_SYNC_WARMUP_KEY = 'erp_offline_sync_last_warmup';
const OFFLINE_SYNC_WARMUP_INTERVAL_MS = 5 * 60 * 1000;
const IMPORTANT_PAGE_PRELOAD_KEY = 'erp_important_pages_preloaded_at';
const IMPORTANT_PAGE_PRELOAD_INTERVAL_MS = 24 * 60 * 60 * 1000;
const IMPORTANT_PAGES = [
    'SearchStudent.html',
    'FeePayment.html',
    'StudentAttendance.html',
    'BrowserStudents.html',
    'ClasswiseView.html',
    'StudentDetailedView.html',
    'FeeReports.html',
    'ProgressReport.html',
    'MarksAnalysis.html',
    'ClassExamMarks.html',
    'AttendanceAnalysis.html',
    'AttendanceAbsenteesShare.html',
    'TransferCertificate.html',
    'FacultyManagement.html',
    'FacultyRegistration.html',
    'FacultyProfile360.html',
    'FacultyDocumentVault.html',
    'FacultyAttendance.html',
    'TransportManagement.html',
    'MegaCommunication.html',
    'ParentManagement.html',
    'Statistics.html',
];
const ATTENDANCE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let offlineSyncDbPromise = null;

function getOfflineSyncPreferenceRaw() {
    try {
        return localStorage.getItem(OFFLINE_SYNC_ENABLED_KEY);
    } catch {
        return null;
    }
}

export function isOfflineSyncEnabled() {
    const raw = getOfflineSyncPreferenceRaw();
    return raw === null ? true : raw === 'true';
}

export function setOfflineSyncEnabled(enabled) {
    try {
        localStorage.setItem(OFFLINE_SYNC_ENABLED_KEY, enabled ? 'true' : 'false');
    } catch {
        // ignore storage failures
    }
    window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, {
        detail: { enabled: Boolean(enabled), syncing: false },
    }));
}

function openOfflineSyncDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB unavailable'));
    if (offlineSyncDbPromise) return offlineSyncDbPromise;
    offlineSyncDbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(OFFLINE_SYNC_DB_NAME, OFFLINE_SYNC_DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(OFFLINE_SYNC_STORE)) {
                db.createObjectStore(OFFLINE_SYNC_STORE, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(STUDENT_SEARCH_INDEX_STORE)) {
                db.createObjectStore(STUDENT_SEARCH_INDEX_STORE, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(MASTER_DATA_STORE)) {
                db.createObjectStore(MASTER_DATA_STORE, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(OFFLINE_WRITE_QUEUE_STORE)) {
                db.createObjectStore(OFFLINE_WRITE_QUEUE_STORE, { keyPath: 'id' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Unable to open offline cache'));
    });
    return offlineSyncDbPromise;
}

async function withOfflineStore(mode, callback, storeName = OFFLINE_SYNC_STORE) {
    const db = await openOfflineSyncDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('Offline cache transaction failed'));
        const request = callback(store);
        if (request && typeof request === 'object' && 'onsuccess' in request) {
            request.onsuccess = () => {
                result = request.result;
            };
            request.onerror = () => reject(request.error || new Error('Offline cache request failed'));
        } else {
            result = request;
        }
    });
}

function offlineCacheKey(method, endpoint, payload = null) {
    return `${String(method || 'GET').toUpperCase()} ${endpoint}${payload ? ` ${stableStringify(payload)}` : ''}`;
}

function stableStringify(value) {
    if (!value || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function isOfflineCacheable(method, endpoint) {
    const cleanEndpoint = String(endpoint || '').split('#')[0];
    // Financial balances, approvals and vouchers must never fall back to stale offline data.
    if (cleanEndpoint.startsWith('/cashbook/')) return false;
    // Bed availability and circulation must always reflect committed server state.
    if (cleanEndpoint.startsWith('/library/') || cleanEndpoint.startsWith('/hostel-management/')) return false;
    // The active year must reflect Administration, including after a year change.
    if (cleanEndpoint.split('?')[0] === '/admin/currentAcademicYear') return false;
    // Parent mappings and permissions can change between requests. Never
    // return a previous account's child list, profile, fees or assignments.
    if (cleanEndpoint.startsWith('/parent/')
        || cleanEndpoint.startsWith('/assignment-tracker/parent/')
        || cleanEndpoint.startsWith('/transport/parent/')) return false;
    const upperMethod = String(method || 'GET').toUpperCase();
    if (upperMethod === 'POST' && cleanEndpoint === '/search/students') return true;
    if (upperMethod !== 'GET') return false;
    if (
        cleanEndpoint.includes('/students')
        || cleanEndpoint.includes('/filters')
        || cleanEndpoint.includes('/profile/')
        || cleanEndpoint.includes('/summary')
    ) {
        return true;
    }
    return [
        '/addStudent/config',
        '/admissions-pipeline/leads',
        '/admissions-pipeline/meta',
        '/admin/data-transfer/catalog',
        '/admin/data-transfer/secure-options',
        '/admin/currentAcademicYear',
        '/admin/integrations/payment-gateway',
        '/admin/integrations/sms',
        '/admin/integrations/whatsapp',
        '/admin/notifications',
        '/admin/school-profile',
        '/admin/settings/',
        '/admin/setup-readiness',
        '/admin/templates/certificates',
        '/admin/templates/messages',
        '/ai-academic-intelligence/overview',
        '/assignment-tracker/classwise',
        '/assignment-tracker/meta',
        '/assignment-tracker/studentwise',
        '/assignment-tracker/students',
        '/cashbook/entries',
        '/classwise/filters',
        '/classwise/students',
        '/editStudent/get/',
        '/event-planner/events',
        '/event-planner/meta',
        '/exams/courses',
        '/exams/list',
        '/exams/papers',
        '/exams/sections',
        '/exams/students',
        '/face-attendance/devices',
        '/face-attendance/records',
        '/face-attendance/status',
        '/face-attendance/sync-bootstrap',
        '/face-attendance/users',
        '/faculty-hrm/attendance/day',
        '/faculty-hrm/attendance/late-register',
        '/faculty-hrm/attendance/summary',
        '/faculty-hrm/dashboard',
        '/faculty-hrm/documents',
        '/faculty-hrm/holidays',
        '/faculty-hrm/leaves/applications',
        '/faculty-hrm/leaves/balances',
        '/faculty-hrm/manage/',
        '/faculty-hrm/manage/list',
        '/faculty-hrm/meta',
        '/faculty-hrm/payroll/',
        '/faculty-hrm/payroll/slips/history',
        '/faculty-hrm/profile360/',
        '/feepayment/audit-logs',
        '/feepayment/concessions',
        '/feepayment/fines',
        '/feepayment/misc-groups',
        '/feepayment/misc-subgroups',
        '/feepayment/receipt/',
        '/feepayment/students',
        '/feepayment/student-fees',
        '/feepayment/summary',
        '/feepayment/structure',
        '/feepayment/transactions-list',
        '/feemaster/meta',
        '/frmFeesReport/filters/initial',
        '/frmFeesReport/filters/dependent',
        '/frmFeesReport/reports',
        '/frmFeesReport/summary',
        '/grades/rules',
        '/halltickets/batches',
        '/halltickets/courses',
        '/halltickets/exams',
        '/halltickets/meta',
        '/halltickets/sections',
        '/halltickets/students',
        '/hostel-management/filters',
        '/hostel-management/meta',
        '/hostel-management/students',
        '/lesson-plan/meta',
        '/lesson-plan/plans',
        '/marks/classwise-analysis',
        '/marks/exams-for-course',
        '/marks/list',
        '/marks/student-all-exams',
        '/marks/student-analysis',
        '/mega-communication/exams',
        '/mega-communication/meta',
        '/mega-communication/preview/',
        '/mega-communication/queue',
        '/parent/admin/assignments',
        '/parent/admin/audit-log',
        '/parent/admin/communication-log',
        '/parent/admin/parents',
        '/parent/admin/students',
        '/progress-report/exams',
        '/search/filters',
        '/sms-bridge/connection-info',
        '/sms-bridge/history',
        '/sms-bridge/overview',
        '/stats/birthdays',
        '/stats/course-section',
        '/stats/dashboard',
        '/student-attendance/meta',
        '/student-attendance/defaults',
        '/student-attendance/day',
        '/student-attendance/day-overview',
        '/student-attendance/share-absentees',
        '/student-attendance/analysis/summary',
        '/student-attendance/audit-log',
        '/studentDetailedView/filters',
        '/studentDetailedView/photo/',
        '/studentDetailedView/students',
        '/studentDetailedView/profile/',
        '/system/logs/catalog',
        '/system/logs/entries',
        '/telegram-bot/config',
        '/telegram-bot/queries',
        '/telegram-bot/services',
        '/telegram-bot/status',
        '/timetable-builder-v2/state',
        '/transfer-certificate',
        '/transport/assignments',
        '/transport/buses',
        '/transport/live/latest',
        '/transport/meta',
        '/transport/routes',
        '/transport/stops',
        '/users/admin/list',
        '/users/admin/sessions/list',
        '/visitor-management/meta',
        '/visitor-management/visitors',
        '/wellbeing/grievances/filters',
        '/wellbeing/grievances/meta',
        '/wellbeing/grievances/tickets',
        '/wellbeing/health/',
    ].some((prefix) => cleanEndpoint.startsWith(prefix));
}

async function offlineCacheGet(key) {
    try {
        return await withOfflineStore('readonly', (store) => store.get(key));
    } catch {
        return null;
    }
}

export async function getCachedApiResponse(method, endpoint, payload = null) {
    const cached = await offlineCacheGet(offlineCacheKey(method, endpoint, payload));
    return cached?.data;
}

async function offlineCacheSet(key, method, endpoint, payload, data) {
    const now = Date.now();
    const record = {
        key,
        method,
        endpoint,
        payload,
        data,
        hash: stableStringify(data),
        updatedAt: now,
        checkedAt: now,
    };
    try {
        await withOfflineStore('readwrite', (store) => store.put(record));
        updateStudentSearchIndexFromResponse(method, endpoint, data);
        updateMasterDataFromResponse(method, endpoint, data);
    } catch {
        // ignore cache write failures
    }
    return record;
}

async function offlineCacheTouch(record, checkedAt = Date.now()) {
    try {
        await withOfflineStore('readwrite', (store) => store.put({ ...record, checkedAt }));
    } catch {
        // ignore cache write failures
    }
}

async function offlineCacheAll() {
    try {
        return await withOfflineStore('readonly', (store) => store.getAll()) || [];
    } catch {
        return [];
    }
}

async function offlineCacheClearAll(notify = false) {
    try {
        await withOfflineStore('readwrite', (store) => store.clear());
        await withOfflineStore('readwrite', (store) => store.clear(), STUDENT_SEARCH_INDEX_STORE);
        await withOfflineStore('readwrite', (store) => store.clear(), MASTER_DATA_STORE);
        if (notify) {
            window.dispatchEvent(new CustomEvent('erp-offline-cache-cleared', {
                detail: { updatedAt: Date.now() },
            }));
        }
    } catch {
        // ignore cache clear failures
    }
}

export async function clearOfflineSyncCache() {
    await offlineCacheClearAll(true);
    dispatchOfflineSyncStatus({ cleared: true, updatedAt: Date.now() });
    return { cleared: true };
}

function dispatchOfflineWriteQueueStatus(detail = {}) {
    window.dispatchEvent(new CustomEvent(OFFLINE_WRITE_QUEUE_EVENT, {
        detail: {
            pending: 0,
            syncing: false,
            ...detail,
        },
    }));
}

function isOfflineWriteQueueable(method, endpoint) {
    const upperMethod = String(method || 'GET').toUpperCase();
    if (!['POST', 'PUT', 'DELETE'].includes(upperMethod)) return false;
    const cleanEndpoint = String(endpoint || '').split('?')[0].split('#')[0];
    const blockedPrefixes = [
        '/cashbook/', // Financial writes require a live server acknowledgement.
        '/auth/',
        '/setup/',
        '/system/logs/',
        '/search/students',
        '/progress-report/generate',
        '/feepayment/process-payment',
        '/mega-communication/queue/process',
        '/mega-communication/send',
        '/sms-bridge/messages/queue',
        '/telegram-bot/start',
        '/telegram-bot/stop',
    ];
    if (blockedPrefixes.some((prefix) => cleanEndpoint.startsWith(prefix))) return false;
    return [
        '/addStudent/save',
        '/admissions-pipeline/',
        '/assignment-tracker',
        '/cashbook/entries',
        '/editStudent/update/',
        '/event-planner/',
        '/faculty-hrm/attendance/save',
        '/faculty-hrm/holidays',
        '/faculty-hrm/leaves/',
        '/faculty-hrm/manage',
        '/feepayment/add-concession',
        '/feepayment/add-misc-collection',
        '/feepayment/student-fee/',
        '/feepayment/update-student-fee',
        '/lesson-plan/',
        '/student-attendance/defaults',
        '/student-attendance/save',
        '/transfer-certificate',
        '/transport/',
        '/visitor-management/',
        '/wellbeing/',
    ].some((prefix) => cleanEndpoint.startsWith(prefix));
}

function isNetworkFailure(error) {
    return Boolean(error?.isNetworkError || error instanceof TypeError || !navigator.onLine);
}

function isRetryableWriteFailure(error) {
    const status = Number(error?.httpStatus || 0);
    return isNetworkFailure(error) || status === 408 || status === 429 || status >= 500;
}

async function getOfflineWriteQueue() {
    try {
        return await withOfflineStore('readonly', (store) => store.getAll(), OFFLINE_WRITE_QUEUE_STORE) || [];
    } catch {
        return [];
    }
}

async function putOfflineWriteQueueItem(item) {
    await withOfflineStore('readwrite', (store) => store.put(item), OFFLINE_WRITE_QUEUE_STORE);
}

async function deleteOfflineWriteQueueItem(id) {
    await withOfflineStore('readwrite', (store) => store.delete(id), OFFLINE_WRITE_QUEUE_STORE);
}

async function enqueueOfflineWrite(method, endpoint, payload = null) {
    const queue = await getOfflineWriteQueue();
    const fingerprint = offlineCacheKey(method, endpoint, payload);
    const existing = queue.find((item) => item.status === 'pending' && item.fingerprint === fingerprint);
    const now = Date.now();
    const item = existing || {
        id: `${now}-${Math.random().toString(16).slice(2, 10)}`,
        fingerprint,
        method: String(method || 'POST').toUpperCase(),
        endpoint,
        payload,
        attempts: 0,
        status: 'pending',
        createdAt: now,
    };
    item.updatedAt = now;
    item.lastError = '';
    await putOfflineWriteQueueItem(item);
    const pending = (await getOfflineWriteQueue()).filter((entry) => entry.status === 'pending').length;
    dispatchOfflineWriteQueueStatus({ pending, queued: true, endpoint, updatedAt: now });
    return {
        status: 'pending_offline',
        queued: true,
        queue_id: item.id,
        message: 'Saved locally. It will sync automatically when the server is reachable.',
    };
}

async function sendQueuedWrite(item) {
    const options = {
        method: item.method,
        headers: { 'Content-Type': 'application/json' },
    };
    if (item.method !== 'GET' && item.method !== 'DELETE') {
        options.body = JSON.stringify(item.payload || {});
    }
    const res = await apiFetch(item.endpoint, options);
    const data = await parseResponsePayload(res);
    if (!res.ok) {
        const error = new Error(resolveErrorMessage(data, `${item.method} ${item.endpoint} failed (${res.status})`));
        error.httpStatus = res.status;
        throw error;
    }
    return data ?? {};
}

export async function flushOfflineWriteQueue(options = {}) {
    if (!navigator.onLine && !options.force) {
        const pending = (await getOfflineWriteQueue()).filter((item) => item.status === 'pending').length;
        dispatchOfflineWriteQueueStatus({ pending, syncing: false });
        return { checked: 0, synced: 0, pending };
    }
    const queue = (await getOfflineWriteQueue())
        .filter((item) => item.status === 'pending')
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
    dispatchOfflineWriteQueueStatus({ pending: queue.length, syncing: queue.length > 0 });
    let synced = 0;
    let checked = 0;
    for (const item of queue) {
        checked += 1;
        try {
            await sendQueuedWrite(item);
            await deleteOfflineWriteQueueItem(item.id);
            synced += 1;
            window.dispatchEvent(new CustomEvent('erp-offline-write-synced', {
                detail: { id: item.id, endpoint: item.endpoint, method: item.method },
            }));
        } catch (error) {
            const retryable = isRetryableWriteFailure(error);
            if (!retryable) {
                item.status = 'failed';
            }
            item.attempts = Number(item.attempts || 0) + 1;
            item.lastError = error?.message || 'Sync failed';
            item.updatedAt = Date.now();
            await putOfflineWriteQueueItem(item).catch(() => {});
            if (retryable) break;
        }
    }
    const remaining = (await getOfflineWriteQueue()).filter((item) => item.status === 'pending').length;
    dispatchOfflineWriteQueueStatus({ pending: remaining, syncing: false, synced, checked, updatedAt: Date.now() });
    if (synced > 0) {
        offlineCacheClearAll(false).catch(() => {});
    }
    return { checked, synced, pending: remaining };
}

export async function getOfflineWriteQueueStatus() {
    const queue = await getOfflineWriteQueue();
    return {
        pending: queue.filter((item) => item.status === 'pending').length,
        failed: queue.filter((item) => item.status === 'failed').length,
        total: queue.length,
        lastQueuedAt: queue.reduce((latest, item) => Math.max(latest, Number(item.updatedAt || item.createdAt || 0)), 0),
    };
}

function dispatchOfflineSyncStatus(detail = {}) {
    window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, {
        detail: {
            enabled: isOfflineSyncEnabled(),
            syncing: false,
            ...detail,
        },
    }));
}

async function fetchOfflineCacheable(method, endpoint, payload = null) {
    const upperMethod = String(method || 'GET').toUpperCase();
    const options = upperMethod === 'POST'
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {}),
        }
        : undefined;
    const res = await apiFetch(endpoint, options);
    const data = await parseResponsePayload(res);
    if (!res.ok) {
        throw new Error(resolveErrorMessage(data, `${upperMethod} ${endpoint} failed (${res.status})`));
    }
    return data ?? {};
}

async function revalidateOfflineCache(record) {
    try {
        dispatchOfflineSyncStatus({ syncing: true, endpoint: record.endpoint });
        const freshData = await fetchOfflineCacheable(record.method, record.endpoint, record.payload);
        const freshHash = stableStringify(freshData);
        if (freshHash !== record.hash) {
            const nextRecord = await offlineCacheSet(record.key, record.method, record.endpoint, record.payload, freshData);
            window.dispatchEvent(new CustomEvent('erp-offline-cache-updated', {
                detail: { endpoint: record.endpoint, method: record.method, data: freshData, updatedAt: nextRecord.updatedAt },
            }));
            dispatchOfflineSyncStatus({ syncing: false, endpoint: record.endpoint, updated: true, updatedAt: nextRecord.updatedAt });
            return freshData;
        }
        await offlineCacheTouch(record);
        dispatchOfflineSyncStatus({ syncing: false, endpoint: record.endpoint, updated: false, updatedAt: record.updatedAt });
        return record.data;
    } catch (error) {
        dispatchOfflineSyncStatus({ syncing: false, endpoint: record.endpoint, error: error?.message || 'Sync failed' });
        return record.data;
    }
}

function addOfflineRecord(recordsByKey, method, endpoint, payload = null) {
    if (!isOfflineCacheable(method, endpoint)) return;
    const key = offlineCacheKey(method, endpoint, payload);
    if (!recordsByKey.has(key)) {
        recordsByKey.set(key, { key, method, endpoint, payload, data: undefined, hash: '' });
    }
}

function collectCourseSections(payload = {}) {
    const pairs = [];
    const sections = payload.sections || {};
    Object.entries(sections).forEach(([course, sectionList]) => {
        (Array.isArray(sectionList) ? sectionList : []).forEach((section) => {
            if (course && section) pairs.push({ course, section });
        });
    });
    return pairs;
}

function addCourseSection(recordsByKey, course, section, academicYear = '') {
    if (!course || !section) return;
    const courseParam = encodeURIComponent(course);
    const sectionParam = encodeURIComponent(section);
    addOfflineRecord(recordsByKey, 'GET', `/classwise/students?course=${courseParam}&section=${sectionParam}`);
    addOfflineRecord(recordsByKey, 'GET', `/studentDetailedView/students?course=${courseParam}&section=${sectionParam}`);
    addOfflineRecord(recordsByKey, 'GET', `/feepayment/students?course=${courseParam}&section=${sectionParam}`);
    addOfflineRecord(recordsByKey, 'GET', `/student-attendance/defaults?course=${courseParam}&section=${sectionParam}`);
    if (academicYear) {
        addOfflineRecord(recordsByKey, 'GET', `/frmFeesReport/filters/dependent?course=${courseParam}&academic_year=${encodeURIComponent(academicYear)}`);
        addOfflineRecord(recordsByKey, 'GET', `/feepayment/structure?course=${courseParam}&academic_year=${encodeURIComponent(academicYear)}`);
        addOfflineRecord(recordsByKey, 'GET', `/marks/exams-for-course?course=${courseParam}&academic_year=${encodeURIComponent(academicYear)}`);
    }
    addOfflineRecord(recordsByKey, 'GET', `/exams/list?course=${courseParam}${academicYear ? `&academic_year=${encodeURIComponent(academicYear)}` : ''}`);
    addOfflineRecord(recordsByKey, 'GET', `/exams/sections?course=${courseParam}`);
}

function normalizeStudentId(student = {}) {
    return student.Stud_ID || student.stud_id || student.id || student.StudentID || '';
}

function firstNonEmptyValue(source = {}, keys = []) {
    for (const key of keys) {
        const value = source?.[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
    return '';
}

function normalizeSearchText(value = '') {
    return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizeStudentForSearch(student = {}, fallback = {}) {
    const studId = firstNonEmptyValue(student, ['Stud_ID', 'stud_id', 'id', 'StudentID', 'student_id']);
    if (!studId) return null;
    const course = firstNonEmptyValue(student, ['Course', 'course', 'StudCourse', 'class', 'Class']) || fallback.course || '';
    const section = firstNonEmptyValue(student, ['Section', 'section', 'StudSection']) || fallback.section || '';
    const name = firstNonEmptyValue(student, ['Stud_Name', 'StudName', 'Student_Name', 'student_name', 'name', 'Name']);
    const father = firstNonEmptyValue(student, ['Father_Name', 'FatherName', 'father_name', 'father', 'Father']);
    const mother = firstNonEmptyValue(student, ['Mother_Name', 'MotherName', 'mother_name', 'mother', 'Mother']);
    const admNo = firstNonEmptyValue(student, ['AdmnNo', 'Admn_No', 'admn_no', 'AdmissionNo', 'admission_no']);
    const mobile = firstNonEmptyValue(student, ['MobileNumber', 'Mobile', 'mobile', 'Phone', 'phone', 'Mobile_No']);
    const normalized = {
        ...student,
        Stud_ID: studId,
        Stud_Name: name || student.Stud_Name || '',
        Father_Name: father || student.Father_Name || '',
        Mother_Name: mother || student.Mother_Name || '',
        AdmnNo: admNo || student.AdmnNo || '',
        MobileNumber: mobile || student.MobileNumber || '',
        Course: course,
        Section: section,
        _offlineIndexedAt: Date.now(),
        _offlineSearchText: normalizeSearchText([
            studId,
            name,
            admNo,
            mobile,
            father,
            mother,
            course,
            section,
            student.SurName,
            student.PEN,
            student.APAAR_Number,
        ].filter(Boolean).join(' ')),
    };
    return normalized;
}

function getEndpointParam(endpoint, name) {
    try {
        const url = new URL(String(endpoint || ''), window.location.origin);
        return url.searchParams.get(name) || '';
    } catch {
        return '';
    }
}

function collectStudentRowsFromPayload(payload = {}) {
    if (Array.isArray(payload)) return payload;
    return []
        .concat(Array.isArray(payload.data) ? payload.data : [])
        .concat(Array.isArray(payload.students) ? payload.students : [])
        .concat(Array.isArray(payload.rows) ? payload.rows : []);
}

function uniqueList(values = []) {
    return [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function normalizeSectionsMap(sections = {}) {
    const output = {};
    Object.entries(sections || {}).forEach(([course, list]) => {
        if (!course) return;
        output[course] = uniqueList(Array.isArray(list) ? list : []);
    });
    return output;
}

function mergeSectionsMap(current = {}, next = {}) {
    const merged = { ...current };
    Object.entries(next || {}).forEach(([course, list]) => {
        merged[course] = uniqueList([...(merged[course] || []), ...(Array.isArray(list) ? list : [])]);
    });
    return merged;
}

async function readMasterRecord(key) {
    try {
        return await withOfflineStore('readonly', (store) => store.get(key), MASTER_DATA_STORE);
    } catch {
        return null;
    }
}

async function writeMasterRecord(key, data) {
    const previous = await readMasterRecord(key);
    const now = Date.now();
    const next = {
        key,
        data,
        hash: stableStringify(data),
        updatedAt: now,
        checkedAt: now,
        previousUpdatedAt: previous?.updatedAt || 0,
    };
    try {
        await withOfflineStore('readwrite', (store) => store.put(next), MASTER_DATA_STORE);
        window.dispatchEvent(new CustomEvent('erp-master-data-updated', {
            detail: { key, data, updatedAt: now },
        }));
    } catch {
        // ignore master-data write failures
    }
    return next;
}

async function mergeMasterRecord(key, patch = {}) {
    const previous = await readMasterRecord(key);
    const base = previous?.data && typeof previous.data === 'object' ? previous.data : {};
    const next = { ...base, ...patch };
    if (base.classes || patch.classes) next.classes = uniqueList([...(base.classes || []), ...(patch.classes || [])]);
    if (base.sectionsByClass || patch.sectionsByClass) next.sectionsByClass = mergeSectionsMap(base.sectionsByClass || {}, patch.sectionsByClass || {});
    if (base.feeHeads || patch.feeHeads) next.feeHeads = uniqueList([...(base.feeHeads || []), ...(patch.feeHeads || [])]);
    if (base.concessions || patch.concessions) next.concessions = uniqueList([...(base.concessions || []), ...(patch.concessions || [])]);
    if (base.exams || patch.exams) next.exams = uniqueList([...(base.exams || []), ...(patch.exams || [])]);
    if (base.subjects || patch.subjects) next.subjects = uniqueList([...(base.subjects || []), ...(patch.subjects || [])]);
    if (base.attendanceMonths || patch.attendanceMonths) next.attendanceMonths = uniqueList([...(base.attendanceMonths || []), ...(patch.attendanceMonths || [])]);
    return writeMasterRecord(key, next);
}

function collectFeeHeads(payload = {}) {
    const rows = []
        .concat(Array.isArray(payload.structure) ? payload.structure : [])
        .concat(Array.isArray(payload.items) ? payload.items : [])
        .concat(Array.isArray(payload.fees) ? payload.fees : [])
        .concat(Array.isArray(payload.data) ? payload.data : []);
    const direct = []
        .concat(Array.isArray(payload.fee_heads) ? payload.fee_heads : [])
        .concat(Array.isArray(payload.feeHeads) ? payload.feeHeads : []);
    rows.forEach((row) => {
        const value = firstNonEmptyValue(row, ['FeeType', 'Feetype', 'fee_type', 'Type', 'type', 'name']);
        if (value) direct.push(value);
    });
    return uniqueList(direct);
}

function collectConcessions(payload = {}) {
    const rows = []
        .concat(Array.isArray(payload.concessions) ? payload.concessions : [])
        .concat(Array.isArray(payload.concession_rows) ? payload.concession_rows : [])
        .concat(Array.isArray(payload.data?.concessions) ? payload.data.concessions : []);
    return uniqueList(rows.map((row) => firstNonEmptyValue(row, ['Feetype', 'FeeType', 'fee_type', 'Type', 'type', 'name'])));
}

function collectSubjects(payload = {}) {
    const direct = []
        .concat(Array.isArray(payload.subjects) ? payload.subjects : [])
        .concat(Array.isArray(payload.papers) ? payload.papers : [])
        .concat(Array.isArray(payload.data?.subjects) ? payload.data.subjects : [])
        .concat(Array.isArray(payload.data?.papers) ? payload.data.papers : []);
    return uniqueList(direct.map((item) => (
        typeof item === 'string' ? item : firstNonEmptyValue(item, ['Subject', 'subject', 'SubjectName', 'subject_name', 'name', 'Paper', 'paper'])
    )));
}

function updateMasterDataFromResponse(method, endpoint, data) {
    if (String(method || 'GET').toUpperCase() !== 'GET') return;
    const cleanEndpoint = String(endpoint || '').split('#')[0];
    const patch = {};
    const sectionsMap = normalizeSectionsMap(data?.sections || data?.sections_map || data?.sectionsByClass || {});
    const courses = uniqueList([
        ...(Array.isArray(data?.courses) ? data.courses : []),
        ...Object.keys(sectionsMap),
        getEndpointParam(cleanEndpoint, 'course'),
    ]);
    if (courses.length) patch.classes = courses;
    if (Object.keys(sectionsMap).length) patch.sectionsByClass = sectionsMap;
    if (Array.isArray(data?.sections) && getEndpointParam(cleanEndpoint, 'course')) {
        patch.sectionsByClass = {
            ...(patch.sectionsByClass || {}),
            [getEndpointParam(cleanEndpoint, 'course')]: uniqueList(data.sections),
        };
    }
    if (cleanEndpoint.includes('/student-attendance/')) {
        patch.attendanceMonths = ATTENDANCE_MONTHS;
    }
    const feeHeads = collectFeeHeads(data || {});
    if (feeHeads.length) patch.feeHeads = feeHeads;
    const concessions = collectConcessions(data || {});
    if (concessions.length) patch.concessions = concessions;
    const exams = uniqueList([
        ...(Array.isArray(data?.exams) ? data.exams.map((item) => (typeof item === 'string' ? item : item.Exam || item.exam || item.name)) : []),
        ...(Array.isArray(data?.data?.exams) ? data.data.exams : []),
    ]);
    if (exams.length) patch.exams = exams;
    const subjects = collectSubjects(data || {});
    if (subjects.length) patch.subjects = subjects;
    if (!Object.keys(patch).length) return;
    mergeMasterRecord('common', patch).catch(() => {});
}

export async function getLocalMasterData() {
    const common = await readMasterRecord('common');
    const index = await readStudentSearchIndex().catch(() => ({ students: [] }));
    const data = common?.data || {
        classes: [],
        sectionsByClass: {},
        feeHeads: [],
        concessions: [],
        attendanceMonths: ATTENDANCE_MONTHS,
        exams: [],
        subjects: [],
    };
    return {
        ...data,
        students: index.students || [],
    };
}

function collectStudents(payload = {}) {
    const rows = []
        .concat(Array.isArray(payload.data) ? payload.data : [])
        .concat(Array.isArray(payload.students) ? payload.students : []);
    const seen = new Set();
    return rows.filter((row) => {
        const studId = normalizeStudentId(row);
        if (!studId || seen.has(String(studId))) return false;
        seen.add(String(studId));
        return true;
    });
}

async function readStudentSearchIndex() {
    try {
        const record = await withOfflineStore('readonly', (store) => store.get(STUDENT_SEARCH_INDEX_KEY), STUDENT_SEARCH_INDEX_STORE);
        return record || { key: STUDENT_SEARCH_INDEX_KEY, students: [], updatedAt: 0 };
    } catch {
        return { key: STUDENT_SEARCH_INDEX_KEY, students: [], updatedAt: 0 };
    }
}

async function writeStudentSearchIndex(students) {
    const record = {
        key: STUDENT_SEARCH_INDEX_KEY,
        students,
        updatedAt: Date.now(),
    };
    try {
        await withOfflineStore('readwrite', (store) => store.put(record), STUDENT_SEARCH_INDEX_STORE);
        window.dispatchEvent(new CustomEvent('erp-student-search-index-updated', {
            detail: { count: students.length, updatedAt: record.updatedAt },
        }));
    } catch {
        // ignore index write failures
    }
    return record;
}

async function updateStudentSearchIndex(rows = [], fallback = {}) {
    const normalizedRows = rows
        .map((row) => normalizeStudentForSearch(row, fallback))
        .filter(Boolean);
    if (!normalizedRows.length) return null;

    const current = await readStudentSearchIndex();
    const byId = new Map((current.students || []).map((student) => [String(student.Stud_ID), student]));
    normalizedRows.forEach((student) => {
        const previous = byId.get(String(student.Stud_ID)) || {};
        byId.set(String(student.Stud_ID), {
            ...previous,
            ...student,
            Course: student.Course || previous.Course || '',
            Section: student.Section || previous.Section || '',
            _offlineSearchText: student._offlineSearchText || previous._offlineSearchText || '',
            _offlineIndexedAt: Date.now(),
        });
    });
    return writeStudentSearchIndex([...byId.values()]);
}

function updateStudentSearchIndexFromResponse(method, endpoint, data) {
    const upperMethod = String(method || 'GET').toUpperCase();
    const cleanEndpoint = String(endpoint || '').split('#')[0];
    const canIndex = (
        cleanEndpoint.includes('/students')
        || cleanEndpoint.includes('/profile/')
        || cleanEndpoint === '/search/students'
    );
    if (!canIndex) return;

    const fallback = {
        course: getEndpointParam(cleanEndpoint, 'course'),
        section: getEndpointParam(cleanEndpoint, 'section'),
    };
    const rows = cleanEndpoint.includes('/profile/')
        ? [data?.data || data?.student || data]
        : collectStudentRowsFromPayload(data);
    if (!rows.length) return;
    updateStudentSearchIndex(rows, fallback).catch(() => {});
}

function valueMatches(filterValue, studentValue, exact = false) {
    if (filterValue === null || filterValue === undefined || String(filterValue).trim() === '') return true;
    const needle = normalizeSearchText(filterValue);
    const haystack = normalizeSearchText(studentValue);
    if (!needle) return true;
    return exact ? haystack === needle : haystack.includes(needle);
}

function studentMatchesLocalFilters(student, filters = {}) {
    const query = filters.Query || filters.query;
    if (query && !['Stud_ID', 'AdmnNo', 'Stud_Name', 'SecondName', 'SurName', 'Father_Name', 'Mother_Name', 'MobileNumber', 'Res_Phone_Number', 'OfficePhone_Number', 'PEN', 'APAAR_Number', 'Student_Aadhar_Number'].some(key => valueMatches(query, student[key]))) return false;
    if (filters.Student_Status && filters.Student_Status !== 'all') {
        const inactive = Number(student.Deactive || 0) !== 0;
        if (inactive !== (filters.Student_Status === 'inactive')) return false;
    }
    if (!valueMatches(filters.Stud_ID, student.Stud_ID)) return false;
    if (!valueMatches(filters.AdmnNo, student.AdmnNo)) return false;
    if (!valueMatches(filters.Course, student.Course, true)) return false;
    if (!valueMatches(filters.Section, student.Section, true)) return false;
    if (!valueMatches(filters.Stud_Name, student.Stud_Name)) return false;
    if (!valueMatches(filters.Father_Name, student.Father_Name)) return false;
    if (!valueMatches(filters.Mother_Name, student.Mother_Name)) return false;
    if (!valueMatches(filters.Phone, student.MobileNumber)) return false;
    if (!valueMatches(filters.SurName, student.SurName)) return false;
    if (!valueMatches(filters.PEN, student.PEN)) return false;
    if (!valueMatches(filters.APAAR_Number, student.APAAR_Number)) return false;
    if (!valueMatches(filters.Student_Aadhar_Number, student.Student_Aadhar_Number)) return false;
    if (!valueMatches(filters.Father_Aadhar_Number, student.Father_Aadhar_Number)) return false;
    if (!valueMatches(filters.Mother_Aadhar_Number, student.Mother_Aadhar_Number)) return false;
    if (!valueMatches(filters.Sex, student.Sex || student.Gender, true)) return false;
    if (filters.Hostler !== null && filters.Hostler !== undefined && filters.Hostler !== '') {
        const studentHostler = String(student.Hostler ?? '').toLowerCase();
        const desired = filters.Hostler ? 'true' : 'false';
        const numericDesired = filters.Hostler ? '1' : '0';
        if (studentHostler !== desired && studentHostler !== numericDesired) return false;
    }
    if (!valueMatches(filters.Category, student.Category, true)) return false;
    if (!valueMatches(filters.SubCategory, student.Sub_Category || student.SubCategory, true)) return false;
    if (!valueMatches(filters.Seattype, student.Seat_Type || student.Seattype || student.SeatType, true)) return false;
    if (!valueMatches(filters.BloodGroup, student.Blood_Group || student.BloodGroup, true)) return false;
    if (!valueMatches(filters.Village, student.Village)) return false;
    return true;
}

export async function searchStudentsFromLocalIndex(filters = {}, options = {}) {
    if (!isOfflineSyncEnabled()) return null;
    const index = await readStudentSearchIndex();
    const students = Array.isArray(index.students) ? index.students : [];
    if (!students.length) return null;
    const limit = Number(options.limit || 1000);
    const rows = students
        .filter((student) => studentMatchesLocalFilters(student, filters))
        .slice(0, limit);
    return {
        status: 'success',
        data: rows,
        total_count: rows.length,
        from_local_index: true,
        index_updated_at: index.updatedAt || 0,
    };
}

export async function warmStudentSearchIndex() {
    const cachedRecords = await offlineCacheAll();
    const fallbackRows = [];
    cachedRecords.forEach((record) => {
        const endpoint = record.endpoint || '';
        if (!endpoint.includes('/students') && !endpoint.includes('/profile/') && endpoint !== '/search/students') return;
        const fallback = {
            course: getEndpointParam(endpoint, 'course'),
            section: getEndpointParam(endpoint, 'section'),
        };
        const rows = endpoint.includes('/profile/')
            ? [record.data?.data || record.data?.student || record.data]
            : collectStudentRowsFromPayload(record.data || {});
        rows.forEach((row) => fallbackRows.push({ row, fallback }));
    });
    for (const item of fallbackRows) {
        await updateStudentSearchIndex([item.row], item.fallback);
    }
    const index = await readStudentSearchIndex();
    return {
        count: index.students?.length || 0,
        updatedAt: index.updatedAt || 0,
    };
}

export async function getStudentSearchIndexStatus() {
    const index = await readStudentSearchIndex();
    return {
        count: index.students?.length || 0,
        updatedAt: index.updatedAt || 0,
    };
}

async function expandOfflineSyncCrawl(recordsByKey, options = {}) {
    const deep = Boolean(options.deep);
    const maxProfiles = Number.isFinite(Number(options.maxProfiles)) ? Number(options.maxProfiles) : 0;
    const classwiseFilters = await fetchOfflineCacheable('GET', '/classwise/filters').catch(() => null);
    const detailFilters = await fetchOfflineCacheable('GET', '/studentDetailedView/filters').catch(() => null);
    const feeFilters = await fetchOfflineCacheable('GET', '/frmFeesReport/filters/initial').catch(() => null);
    const attendanceMeta = await fetchOfflineCacheable('GET', '/student-attendance/meta').catch(() => null);
    const currentYearData = await fetchOfflineCacheable('GET', '/admin/currentAcademicYear').catch(() => null);
    const academicYear = currentYearData?.data?.AcademicYear || attendanceMeta?.academic_year || '';
    const pairMap = new Map();

    [classwiseFilters, detailFilters, attendanceMeta].forEach((payload) => {
        collectCourseSections(payload || {}).forEach(({ course, section }) => {
            pairMap.set(`${course}|||${section}`, { course, section });
        });
    });

    (feeFilters?.courses || []).forEach((course) => {
        if (!course || !academicYear) return;
        addOfflineRecord(recordsByKey, 'GET', `/frmFeesReport/filters/dependent?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(academicYear)}`);
    });

    pairMap.forEach(({ course, section }) => addCourseSection(recordsByKey, course, section, academicYear));
    if (!deep) return;

    const profileIds = new Set();
    for (const { course, section } of pairMap.values()) {
        const endpoint = `/classwise/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`;
        const roster = await fetchOfflineCacheable('GET', endpoint).catch(() => null);
        await offlineCacheSet(offlineCacheKey('GET', endpoint), 'GET', endpoint, null, roster || {});
        collectStudents(roster || {}).forEach((student) => profileIds.add(String(normalizeStudentId(student))));
    }

    let added = 0;
    for (const studId of profileIds) {
        if (maxProfiles > 0 && added >= maxProfiles) break;
        addOfflineRecord(recordsByKey, 'GET', `/studentDetailedView/profile/${encodeURIComponent(studId)}`);
        if (academicYear) {
            addOfflineRecord(recordsByKey, 'GET', `/feepayment/summary?stud_id=${encodeURIComponent(studId)}&academic_year=${encodeURIComponent(academicYear)}`);
        }
        added += 1;
    }
}

async function getWithOfflineSync(method, endpoint, payload = null, fresh = false) {
    const key = offlineCacheKey(method, endpoint, payload);
    const cached = await offlineCacheGet(key);
    try {
        const data = await fetchOfflineCacheable(method, endpoint, payload);
        await offlineCacheSet(key, method, endpoint, payload, data);
        dispatchOfflineSyncStatus({ endpoint, fromCache: false, updatedAt: Date.now() });
        return data;
    } catch (error) {
        // An online refresh must reflect saved changes and permission revocations.
        // Only a transport failure can fall back to previously downloaded data.
        if (!fresh && cached?.data !== undefined && (error?.isNetworkError || isNetworkFetchApiError(error))) {
            dispatchOfflineSyncStatus({ endpoint, fromCache: true, updatedAt: cached.updatedAt });
            return cached.data;
        }
        throw error;
    }
}

export function prefetchApiCache(endpoint, options = {}) {
    if (!isOfflineSyncEnabled()) return Promise.resolve(null);
    const method = options.method || 'GET';
    const payload = options.payload || null;
    if (!isOfflineCacheable(method, endpoint)) return Promise.resolve(null);
    return getWithOfflineSync(method, endpoint, payload).catch(() => null);
}

function revalidateStudentSearchFromServer(endpoint, payload) {
    const key = offlineCacheKey('POST', endpoint, payload || {});
    fetchOfflineCacheable('POST', endpoint, payload || {})
        .then((freshData) => offlineCacheSet(key, 'POST', endpoint, payload || {}, freshData))
        .then((record) => {
            window.dispatchEvent(new CustomEvent('erp-offline-cache-updated', {
                detail: { endpoint, method: 'POST', data: record.data, updatedAt: record.updatedAt },
            }));
            dispatchOfflineSyncStatus({ syncing: false, endpoint, updated: true, updatedAt: record.updatedAt });
        })
        .catch((error) => {
            dispatchOfflineSyncStatus({ syncing: false, endpoint, error: error?.message || 'Search refresh failed' });
        });
}

export async function forceOfflineSync(options = {}) {
    setOfflineSyncEnabled(true);
    dispatchOfflineSyncStatus({ syncing: true, force: true });
    const seededEndpoints = [
        { method: 'GET', endpoint: '/admin/currentAcademicYear', payload: null },
        { method: 'GET', endpoint: '/admin/school-profile', payload: null },
        { method: 'GET', endpoint: '/admin/setup-readiness', payload: null },
        { method: 'GET', endpoint: '/classwise/filters', payload: null },
        { method: 'GET', endpoint: '/frmFeesReport/filters/initial', payload: null },
        { method: 'GET', endpoint: '/student-attendance/meta', payload: null },
        { method: 'GET', endpoint: '/studentDetailedView/filters', payload: null },
        { method: 'GET', endpoint: '/search/filters', payload: null },
        { method: 'GET', endpoint: '/addStudent/config', payload: null },
        { method: 'GET', endpoint: '/feemaster/meta', payload: null },
        { method: 'GET', endpoint: '/exams/courses', payload: null },
        { method: 'GET', endpoint: '/faculty-hrm/meta', payload: null },
        { method: 'GET', endpoint: '/faculty-hrm/dashboard', payload: null },
        { method: 'GET', endpoint: '/faculty-hrm/manage/list', payload: null },
        { method: 'GET', endpoint: '/transport/meta', payload: null },
        { method: 'GET', endpoint: '/transport/routes', payload: null },
        { method: 'GET', endpoint: '/transport/stops', payload: null },
        { method: 'GET', endpoint: '/transport/buses', payload: null },
        { method: 'GET', endpoint: '/mega-communication/meta', payload: null },
        { method: 'GET', endpoint: '/admin/templates/messages', payload: null },
        { method: 'GET', endpoint: '/admin/templates/certificates', payload: null },
        { method: 'GET', endpoint: '/parent/admin/parents', payload: null },
        { method: 'GET', endpoint: '/parent/admin/students', payload: null },
        { method: 'GET', endpoint: '/assignment-tracker/meta', payload: null },
        { method: 'GET', endpoint: '/lesson-plan/meta', payload: null },
        { method: 'GET', endpoint: '/admissions-pipeline/meta', payload: null },
        { method: 'GET', endpoint: '/event-planner/meta', payload: null },
        { method: 'GET', endpoint: '/hostel-management/meta', payload: null },
        { method: 'GET', endpoint: '/visitor-management/meta', payload: null },
        { method: 'GET', endpoint: '/halltickets/courses', payload: null },
        { method: 'GET', endpoint: '/stats/dashboard', payload: null },
        { method: 'GET', endpoint: '/transfer-certificate/meta', payload: null },
        { method: 'GET', endpoint: '/transfer-certificate?status=issued', payload: null },
    ];
    const cachedRecords = await offlineCacheAll();
    const recordsByKey = new Map();
    [...seededEndpoints, ...cachedRecords].forEach((record) => {
        const key = record.key || offlineCacheKey(record.method, record.endpoint, record.payload);
        recordsByKey.set(key, { key, method: record.method, endpoint: record.endpoint, payload: record.payload || null, data: record.data, hash: record.hash });
    });
    await expandOfflineSyncCrawl(recordsByKey, options).catch(() => {});

    let updated = 0;
    let checked = 0;
    for (const record of recordsByKey.values()) {
        try {
            const before = record.hash || '';
            const freshData = await fetchOfflineCacheable(record.method, record.endpoint, record.payload);
            const next = await offlineCacheSet(record.key, record.method, record.endpoint, record.payload, freshData);
            checked += 1;
            if (before && before !== next.hash) updated += 1;
        } catch {
            // keep going; a partial sync is still useful
        }
    }
    await warmStudentSearchIndex().catch(() => {});
    dispatchOfflineSyncStatus({ syncing: false, force: true, checked, updated, updatedAt: Date.now() });
    return { checked, updated };
}

export async function getOfflineSyncStatus() {
    const records = await offlineCacheAll();
    const lastUpdated = records.reduce((latest, record) => Math.max(latest, Number(record.updatedAt || 0)), 0);
    const searchIndex = await getStudentSearchIndexStatus().catch(() => ({ count: 0, updatedAt: 0 }));
    const master = await readMasterRecord('common').catch(() => null);
    return {
        enabled: isOfflineSyncEnabled(),
        count: records.length,
        lastUpdated,
        studentIndexCount: searchIndex.count,
        studentIndexUpdatedAt: searchIndex.updatedAt,
        masterUpdatedAt: master?.updatedAt || 0,
        masterData: master?.data || {},
    };
}

function shouldRunOfflineWarmup() {
    if (!isOfflineSyncEnabled()) return false;
    try {
        const lastWarmup = Number(localStorage.getItem(OFFLINE_SYNC_WARMUP_KEY) || 0);
        return Date.now() - lastWarmup > OFFLINE_SYNC_WARMUP_INTERVAL_MS;
    } catch {
        return true;
    }
}

function markOfflineWarmupStarted() {
    try {
        localStorage.setItem(OFFLINE_SYNC_WARMUP_KEY, String(Date.now()));
    } catch {
        // ignore storage failures
    }
}

function scheduleOfflineSyncWarmup() {
    if (!shouldRunOfflineWarmup()) return;
    const run = () => {
        if (!shouldRunOfflineWarmup()) return;
        markOfflineWarmupStarted();
        forceOfflineSync({ deep: true, maxProfiles: 80 }).then(() => warmStudentSearchIndex()).catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(run, { timeout: 6000 });
    } else {
        window.setTimeout(run, 1800);
    }
}

function shouldPreloadImportantPages() {
    if (!isHomePage() || isAuthOrSetupPage()) return false;
    try {
        const lastRun = Number(localStorage.getItem(IMPORTANT_PAGE_PRELOAD_KEY) || 0);
        return Date.now() - lastRun > IMPORTANT_PAGE_PRELOAD_INTERVAL_MS;
    } catch {
        return true;
    }
}

function markImportantPagesPreloaded() {
    try {
        localStorage.setItem(IMPORTANT_PAGE_PRELOAD_KEY, String(Date.now()));
    } catch {
        // ignore storage failures
    }
}

function addPrefetchLink(url, asType = '') {
    const absoluteUrl = new URL(url, window.location.href).toString();
    if ([...document.querySelectorAll('link[data-erp-prefetch]')].some((link) => link.dataset.erpPrefetch === absoluteUrl)) return;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = absoluteUrl;
    link.dataset.erpPrefetch = absoluteUrl;
    if (asType) link.as = asType;
    document.head.appendChild(link);
}

async function preloadPageAndAssets(page) {
    const pageUrl = new URL(page, window.location.href).toString();
    addPrefetchLink(pageUrl, 'document');
    const response = await fetch(pageUrl, { credentials: 'same-origin', cache: 'force-cache' });
    if (!response.ok) return;
    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const assetSelectors = [
        ['link[rel="stylesheet"][href]', 'style'],
        ['script[src]', 'script'],
    ];
    assetSelectors.forEach(([selector, asType]) => {
        doc.querySelectorAll(selector).forEach((node) => {
            const attr = node.tagName === 'SCRIPT' ? 'src' : 'href';
            const value = node.getAttribute(attr);
            if (!value || value.startsWith('http') || value.startsWith('//')) return;
            addPrefetchLink(new URL(value, pageUrl).toString(), asType);
        });
    });
}

export function preloadImportantPages(pages = IMPORTANT_PAGES, options = {}) {
    if (!Array.isArray(pages) || !pages.length) return Promise.resolve({ checked: 0 });
    const force = Boolean(options.force);
    if (!force && !shouldPreloadImportantPages()) return Promise.resolve({ checked: 0, skipped: true });
    markImportantPagesPreloaded();
    const run = async () => {
        let checked = 0;
        for (const page of pages) {
            try {
                await preloadPageAndAssets(page);
                checked += 1;
            } catch {
                // keep preloading the rest
            }
        }
        window.dispatchEvent(new CustomEvent('erp-important-pages-preloaded', {
            detail: { checked, pages: pages.slice(0, checked), updatedAt: Date.now() },
        }));
        return { checked };
    };
    if (typeof window.requestIdleCallback === 'function' && !force) {
        return new Promise((resolve) => {
            window.requestIdleCallback(() => run().then(resolve), { timeout: 8000 });
        });
    }
    return new Promise((resolve) => window.setTimeout(() => run().then(resolve), force ? 0 : 2200));
}

function formatOfflineSyncTime(value) {
    if (!value) return 'Never synced';
    try {
        return `Last synced: ${new Intl.DateTimeFormat('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(value))}`;
    } catch {
        return 'Last synced: saved';
    }
}

function buildGlobalOfflineSyncControlMarkup() {
    return `
        <section class="erp-global-offline-sync" id="erpGlobalOfflineSyncControl" aria-label="Offline sync">
            <button class="erp-global-offline-sync__toggle" type="button" data-offline-sync-toggle aria-pressed="true" title="Use downloaded data when the connection is unavailable">
                <span class="erp-global-offline-sync__dot" aria-hidden="true"></span>
                <i class="ph ph-database"></i>
                <span>Offline Sync</span>
            </button>
            <button class="erp-global-offline-sync__icon" type="button" data-offline-sync-force title="Cache more details now" aria-label="Cache more details now">
                <i class="ph ph-arrows-clockwise"></i>
            </button>
            <button class="erp-global-offline-sync__icon erp-global-offline-sync__clear" type="button" data-offline-sync-clear title="Clear cache">
                <i class="ph ph-broom"></i>
            </button>
            <span class="erp-global-offline-sync__status" data-offline-sync-status>Cache ready</span>
        </section>
    `;
}

function bindOfflineSyncControl(root) {
    if (!root || root.dataset.offlineSyncBound === 'true') return;
    root.dataset.offlineSyncBound = 'true';
    const toggle = root.querySelector('[data-offline-sync-toggle]');
    const force = root.querySelector('[data-offline-sync-force]');
    const clear = root.querySelector('[data-offline-sync-clear]');
    const status = root.querySelector('[data-offline-sync-status]');
    if (!toggle || !force || !status) return;

    const setSyncing = (syncing) => {
        root.classList.toggle('is-syncing', syncing);
        force.disabled = syncing;
        if (clear) clear.disabled = syncing;
    };

    const render = async (message = '') => {
        const enabled = isOfflineSyncEnabled();
        toggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        root.classList.toggle('is-off', !enabled);
        const info = await getOfflineSyncStatus().catch(() => ({ count: 0, lastUpdated: 0, studentIndexCount: 0 }));
        const queue = await getOfflineWriteQueueStatus().catch(() => ({ pending: 0, failed: 0 }));
        const lastValue = Math.max(Number(info.lastUpdated || 0), Number(info.studentIndexUpdatedAt || 0), Number(info.masterUpdatedAt || 0));
        const queueText = queue.pending
            ? ` | ${queue.pending} pending`
            : queue.failed
                ? ` | ${queue.failed} failed`
                : '';
        status.textContent = message || (enabled
            ? `${info.count || 0} cached | ${info.studentIndexCount || 0} students${queueText} | ${formatOfflineSyncTime(lastValue)}`
            : 'Server fetch only');
    };

    toggle.addEventListener('click', async () => {
        const enabled = !isOfflineSyncEnabled();
        setOfflineSyncEnabled(enabled);
        await render(enabled ? 'Offline sync on' : 'Offline sync off');
        if (enabled) forceOfflineSync({ deep: false }).catch(() => {});
    });

    force.addEventListener('click', async () => {
        setSyncing(true);
        status.textContent = 'Syncing in background...';
        try {
            const result = await forceOfflineSync({ deep: true });
            const queued = await flushOfflineWriteQueue({ force: true });
            status.textContent = queued.synced
                ? `Synced ${queued.synced} pending change${queued.synced === 1 ? '' : 's'}`
                : `Synced ${result.checked || 0} item${result.checked === 1 ? '' : 's'}`;
        } catch {
            status.textContent = 'Sync will retry';
        } finally {
            setSyncing(false);
            window.setTimeout(() => render(), 1200);
        }
    });

    clear?.addEventListener('click', async () => {
        setSyncing(true);
        status.textContent = 'Clearing local cache...';
        try {
            await clearOfflineSyncCache();
            status.textContent = 'Cache cleared';
        } catch {
            status.textContent = 'Could not clear cache';
        } finally {
            setSyncing(false);
            window.setTimeout(() => render(), 1200);
        }
    });

    window.addEventListener(OFFLINE_SYNC_EVENT, (event) => {
        const detail = event.detail || {};
        setSyncing(Boolean(detail.syncing));
        if (detail.syncing) {
            status.textContent = 'Checking server updates...';
            return;
        }
        if (detail.cleared) {
            status.textContent = 'Cache cleared';
            return;
        }
        if (detail.error) {
            status.textContent = 'Using saved cache';
            return;
        }
        if (detail.force && typeof detail.checked === 'number') {
            status.textContent = `Synced ${detail.checked} item${detail.checked === 1 ? '' : 's'}`;
            window.setTimeout(() => render(), 1200);
            return;
        }
        render(detail.updated ? 'Updated from server' : '').catch(() => {});
    });

    window.addEventListener(OFFLINE_WRITE_QUEUE_EVENT, (event) => {
        const detail = event.detail || {};
        setSyncing(Boolean(detail.syncing));
        if (detail.syncing) {
            status.textContent = 'Syncing pending changes...';
            return;
        }
        if (detail.queued) {
            status.textContent = `${detail.pending || 1} pending sync`;
            return;
        }
        if (detail.synced) {
            status.textContent = `Synced ${detail.synced} pending change${detail.synced === 1 ? '' : 's'}`;
            window.setTimeout(() => render(), 1200);
            return;
        }
        render().catch(() => {});
    });

    window.addEventListener('erp-master-data-updated', () => render().catch(() => {}));
    window.addEventListener('erp-student-search-index-updated', () => render().catch(() => {}));
    render().catch(() => {});
}

function injectGlobalOfflineSyncControl() {
    if (isAuthOrSetupPage()) return;
    if (!isIndexPageOnly()) return;
    if (document.getElementById('erpGlobalOfflineSyncControl')) return;
    if (document.querySelector('.offline-sync-control')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = buildGlobalOfflineSyncControlMarkup();
    const control = wrap.firstElementChild;
    const target = document.querySelector('.erp-school-frame__side, .erp-page-topbar__actions, header .header-actions, .topbar-right, .topbar-actions, .simple-topbar');
    if (target) {
        target.appendChild(control);
    } else {
        document.body.prepend(control);
        control.classList.add('erp-global-offline-sync--floating');
    }
    bindOfflineSyncControl(control);
}

// --- API Client ---
export const apiClient = {
    async get(endpoint, options = {}) {
        try {
            if (isOfflineSyncEnabled() && isOfflineCacheable('GET', endpoint)) {
                const data = await getWithOfflineSync('GET', endpoint, null, options.fresh === true);
                logFrontendEvent('api_get_cached', `GET ${endpoint}`, { endpoint, method: 'GET' });
                return data ?? {};
            }
            const res = await apiFetch(endpoint);
            const data = await parseResponsePayload(res);
            if (!res.ok) {
                throw new Error(resolveErrorMessage(data, `GET ${endpoint} failed (${res.status})`));
            }
            logFrontendEvent('api_get_success', `GET ${endpoint}`, { endpoint, method: 'GET' });
            return data ?? {};
        } catch (error) {
            const message = error?.message || `GET ${endpoint} failed`;
            const suppressExpectedError = shouldSuppressExpectedApiError(error, endpoint);
            const throttleRepeatedNetworkError = shouldThrottleApiErrorLog('api_get_error', message, endpoint);
            if (!suppressExpectedError && !throttleRepeatedNetworkError) {
                logFrontendEvent('api_get_error', message, { endpoint, method: 'GET' }, isMissingTokenApiError(error) ? 'WARN' : 'ERROR');
            }
            if (!isMissingTokenApiError(error) && !suppressExpectedError) {
                if (typeof options.onError === 'function') options.onError(error);
                else showToast(message, 'error');
            }
            throw error;
        }
    },
    async post(endpoint, payload) {
        try {
            if (isOfflineSyncEnabled() && endpoint === '/search/students') {
                const localResult = await searchStudentsFromLocalIndex(payload || {});
                if (localResult) {
                    dispatchOfflineSyncStatus({ endpoint, fromCache: true, localIndex: true, updatedAt: localResult.index_updated_at });
                    revalidateStudentSearchFromServer(endpoint, payload || {});
                    logFrontendEvent('api_post_local_student_index', `POST ${endpoint}`, { endpoint, method: 'POST' });
                    return localResult;
                }
            }
            if (isOfflineSyncEnabled() && isOfflineCacheable('POST', endpoint)) {
                const data = await getWithOfflineSync('POST', endpoint, payload || {});
                logFrontendEvent('api_post_cached', `POST ${endpoint}`, { endpoint, method: 'POST' });
                return data ?? {};
            }
            const res = await apiFetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await parseResponsePayload(res);
            if (!res.ok) throw new Error(resolveErrorMessage(data, `POST ${endpoint} failed (${res.status})`));
            logFrontendEvent('api_post_success', `POST ${endpoint}`, { endpoint, method: 'POST' });
            if (isOfflineSyncEnabled()) offlineCacheClearAll().catch(() => {});
            return data ?? {};
        } catch (error) {
            if (isOfflineSyncEnabled() && isOfflineWriteQueueable('POST', endpoint) && isNetworkFailure(error)) {
                const queued = await enqueueOfflineWrite('POST', endpoint, payload || {});
                logFrontendEvent('api_post_queued_offline', `POST ${endpoint}`, { endpoint, method: 'POST' });
                showToast(queued.message, 'warning');
                return queued;
            }
            const message = error?.message || `POST ${endpoint} failed`;
            const suppressExpectedError = shouldSuppressExpectedApiError(error, endpoint);
            if (!suppressExpectedError) {
                logFrontendEvent('api_post_error', message, { endpoint, method: 'POST', payload_summary: describePayloadForLog(payload) }, 'ERROR');
                showToast(message, 'error');
            }
            throw error;
        }
    },
    async postForm(endpoint, formData) {
        try {
            const res = await apiFetch(endpoint, {
                method: 'POST',
                body: formData
            });
            const data = await parseResponsePayload(res);
            if (!res.ok) throw new Error(resolveErrorMessage(data, `POST ${endpoint} failed (${res.status})`));
            logFrontendEvent('api_post_form_success', `POST ${endpoint}`, { endpoint, method: 'POST_FORM' });
            if (isOfflineSyncEnabled()) offlineCacheClearAll().catch(() => {});
            return data ?? {};
        } catch (error) {
            const message = error?.message || `POST ${endpoint} failed`;
            logFrontendEvent('api_post_form_error', message, { endpoint, method: 'POST_FORM' }, 'ERROR');
            showToast(message, 'error');
            throw error;
        }
    },
    async put(endpoint, payload) {
        try {
            const res = await apiFetch(endpoint, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await parseResponsePayload(res);
            if (!res.ok) throw new Error(resolveErrorMessage(data, `PUT ${endpoint} failed (${res.status})`));
            logFrontendEvent('api_put_success', `PUT ${endpoint}`, { endpoint, method: 'PUT' });
            if (isOfflineSyncEnabled()) offlineCacheClearAll().catch(() => {});
            return data ?? {};
        } catch (error) {
            if (isOfflineSyncEnabled() && isOfflineWriteQueueable('PUT', endpoint) && isNetworkFailure(error)) {
                const queued = await enqueueOfflineWrite('PUT', endpoint, payload || {});
                logFrontendEvent('api_put_queued_offline', `PUT ${endpoint}`, { endpoint, method: 'PUT' });
                showToast(queued.message, 'warning');
                return queued;
            }
            const message = error?.message || `PUT ${endpoint} failed`;
            const suppressExpectedError = shouldSuppressExpectedApiError(error, endpoint);
            if (!suppressExpectedError) {
                logFrontendEvent('api_put_error', message, { endpoint, method: 'PUT', payload_summary: describePayloadForLog(payload) }, 'ERROR');
                showToast(message, 'error');
            }
            throw error;
        }
    },
    async delete(endpoint) {
        try {
            const res = await apiFetch(endpoint, { method: 'DELETE' });
            const data = await parseResponsePayload(res);
            if (!res.ok) throw new Error(resolveErrorMessage(data, `DELETE ${endpoint} failed (${res.status})`));
            logFrontendEvent('api_delete_success', `DELETE ${endpoint}`, { endpoint, method: 'DELETE' });
            if (isOfflineSyncEnabled()) offlineCacheClearAll().catch(() => {});
            return data ?? {};
        } catch (error) {
            if (isOfflineSyncEnabled() && isOfflineWriteQueueable('DELETE', endpoint) && isNetworkFailure(error)) {
                const queued = await enqueueOfflineWrite('DELETE', endpoint, null);
                logFrontendEvent('api_delete_queued_offline', `DELETE ${endpoint}`, { endpoint, method: 'DELETE' });
                showToast(queued.message, 'warning');
                return queued;
            }
            const message = error?.message || `DELETE ${endpoint} failed`;
            const suppressExpectedError = shouldSuppressExpectedApiError(error, endpoint);
            if (!suppressExpectedError) {
                logFrontendEvent('api_delete_error', message, { endpoint, method: 'DELETE' }, 'ERROR');
                showToast(message, 'error');
            }
            throw error;
        }
    }
};

// --- Theme Management ---
export function initThemeSwitcher() {
    // Look for global select or create it and bind to it
    const select = document.getElementById('globalThemeSelect');

    // Allow pages to declare their own fallback theme while still honoring user choice.
    const pageDefaultTheme = select?.dataset.defaultTheme || document.body.dataset.defaultTheme || 'theme-light';
    const forcePageDefault = select?.dataset.forceDefaultTheme === 'true'
        || document.body.dataset.forceDefaultTheme === 'true'
        || document.documentElement.dataset.forceDefaultTheme === 'true';
    const savedTheme = forcePageDefault ? pageDefaultTheme : (localStorage.getItem('erp_theme') || pageDefaultTheme);
    document.body.classList.remove(...THEME_CLASS_NAMES);
    if (savedTheme !== 'default') {
        document.body.classList.add(savedTheme);
    }
    if (!select) return;
    select.value = savedTheme;

    select.addEventListener('change', (e) => {
        const theme = e.target.value;
        document.body.classList.remove(...THEME_CLASS_NAMES);
        if (theme !== 'default') {
            document.body.classList.add(theme);
        }
        localStorage.setItem('erp_theme', theme);
    });
}

function shouldInjectThemeSwitcher() {
    if (isAuthOrSetupPage()) return false;
    const page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    return THEME_FAB_PAGES.has(page);
}

function buildThemeSwitcherMarkup() {
    return `
        <button class="theme-fab-btn" id="themeFabToggle" type="button" aria-label="Theme settings">
            <i class="ph ph-palette"></i>
            <span>Theme</span>
        </button>
        <div class="theme-fab-panel hidden" id="themeFabPanel">
            <label for="globalThemeSelect">Theme</label>
            <select class="theme-select" id="globalThemeSelect" aria-label="Theme selector">
                ${THEME_OPTIONS.map((option) => `<option value="${option.value}">${option.label}</option>`).join('')}
            </select>
        </div>
    `;
}

function injectThemeSwitcherFallback() {
    if (!shouldInjectThemeSwitcher()) return;
    if (document.getElementById('globalThemeSelect')) return;
    if (document.querySelector('.theme-fab-wrap')) return;

    const wrap = document.createElement('div');
    wrap.className = 'theme-fab-wrap erp-theme-fab';
    wrap.innerHTML = buildThemeSwitcherMarkup();
    document.body.appendChild(wrap);

    const toggle = wrap.querySelector('#themeFabToggle');
    const panel = wrap.querySelector('#themeFabPanel');

    toggle?.addEventListener('click', (event) => {
        event.preventDefault();
        panel?.classList.toggle('hidden');
    });

    document.addEventListener('click', (event) => {
        if (!wrap.contains(event.target)) {
            panel?.classList.add('hidden');
        }
    });
}

function normalizeThemeSwitcherControls() {
    document.querySelectorAll('.theme-fab-wrap').forEach((wrap) => {
        wrap.classList.add('erp-theme-fab');

        const button = wrap.querySelector('.theme-fab-btn');
        if (button) {
            button.innerHTML = '<i class="ph ph-palette"></i><span>Theme</span>';
            button.setAttribute('aria-label', 'Theme settings');
        }
    });
}

// --- Auth Management ---
export function isCompanyAdminPage() {
    const page = window.location.pathname.split('/').pop().toLowerCase();
    return page === 'companyadmin.html' || page === 'collegeapprovals.html'
        || (page === 'usage.html' && new URLSearchParams(window.location.search).get('company') === '1');
}

// Workload throttling is temporary, not an invalid session. Keep credentials
// intact and honor the server's retry interval rather than creating login loops.
const sessionCheckResponse = endpoint => retryReadResponse(() => apiFetch(endpoint));

export async function verifySessionAsync() {
    if (isCompanyAdminPage()) return null;
    const path = window.location.pathname;
    const page = path.split('/').pop().toLowerCase();
    const isInstallPage = page === 'install.html' || page === 'reinstall.html';

    if (isInstallPage) return null;

    const setupRedirected = await redirectIfSetupRequired();
    if (setupRedirected) return null;

    const isLogin = ['login.html', 'collegelogin.html', 'coelogin.html', 'universityaccess.html'].includes(page);
    const isParentLogin = page === 'parentlogin.html';
    if (isLogin || isParentLogin) return null; // don't loop on login screens

    // Page access routing
    const forceAdminPages = new Set([
        'googledrivedocuments.html',
        'academicintelligence3d.html',
        'admissionspipeline.html',
        'adminresetcenter.html',
        'administration.html',
        'aiacademicintelligence.html',
        'applicationlogs.html',
        'cashbook.html',
        'certificatetemplates.html',
        'datatransfer.html',
        'attendanceabsenteesshare.html',
        'faceattendanceviewer.html',
        'grievancemanagement.html',
        'halltickets.html',
        'hostelmanagement.html',
        'importfromexcel.html',
        'megacommunication.html',
        'messagequeue.html',
        'messagetemplates.html',
        'parentmanagement.html',
        'parentnotifications.html',
        'paymentgatewaysetup.html',
        'projectgovernance.html',
        'projectguide.html',
        'schooleventplannermanage.html',
        'schooleventplanner.html',
        'securedatatransfer.html',
        'setupschooldetails.html',
        'smsapisetup.html',
        'smsbridgeconsole.html',
        'timetablebuilder.html',
        'transfercertificate.html',
        'transportmanagement.html',
        'usermanagement.html',
        'visitormanagement.html',
        'whatsappapisetup.html',
    ]);
    const forceParentPages = new Set(['parentdashboard.html']);
    const isParentPage = forceParentPages.has(page) || (page.startsWith('parent') && !forceAdminPages.has(page));
    const verifyUrl = isParentPage ? '/auth/parent/verify' : '/auth/verify';
    const redirectUrl = isParentPage
        ? hallTicketPage(buildParentLoginUrl(), window.location.search)
        : buildPageUrl(window.location.pathname.toLowerCase().includes('/parent/') ? '../Login.html' : 'Login.html');
    const tryParentDeviceRestore = async () => {
        if (!isParentPage) return null;
        let remembered = null;
        try {
            remembered = JSON.parse(localStorage.getItem('erp_parent_device_token') || 'null');
        } catch {
            remembered = null;
        }
        if (!remembered?.token || !remembered?.school_code) return null;
        if (remembered.expires_at && Number(remembered.expires_at) * 1000 < Date.now()) {
            localStorage.removeItem('erp_parent_device_token');
            return null;
        }
        try {
            const restoreRes = await apiFetch('/auth/parent/device-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ school_code: remembered.school_code, device_token: remembered.token }),
            });
            if (!restoreRes.ok) {
                if (restoreRes.status === 401) localStorage.removeItem('erp_parent_device_token');
                return null;
            }
            return await parseResponsePayload(restoreRes);
        } catch {
            return null;
        }
    };

    try {
        const res = await sessionCheckResponse(verifyUrl);
        if (!res.ok) {
            if ([429, 502, 504].includes(res.status)) {
                showToast('The school service is busy. Please refresh in a moment; your sign-in is unchanged.', 'error');
                return null;
            }
            if (res.status === 503) {
                const redirected = await redirectIfSetupRequired();
                if (redirected) return null;
            }
            const restored = await tryParentDeviceRestore();
            if (restored?.role === 'parent') return restored;
            window.location.href = redirectUrl;
            return null;
        }
        const data = await parseResponsePayload(res);
        const role = data.role;
        if (['coe', 'coe_scanner', 'coe_evaluator', 'coe_operator', 'coe_reviewer', 'coe_faculty_marks'].includes(role)) {
            if (page === 'strongcommunication.html') return data;
            const allowed = page === 'coe.html' || (role === 'coe' && page === 'collegeexamapplications.html');
            if (!allowed) window.location.replace(buildPageUrl('COE.html'));
            return allowed ? data : null;
        }
        const isCollegePortal = page === 'collegeportal.html';
        if (role === 'college_student' || role === 'college_hod') {
            const allowed = isCollegePortal || (role === 'college_hod'
                ? ['collegesubjectattendancereport.html', 'collegepromotion.html', 'collegeattendancealerts.html', 'collegedepartmentreports.html'].includes(page)
                : ['collegetermregistration.html', 'collegeexamapplications.html'].includes(page));
            if (page === 'strongcommunication.html') return data;
            if (!allowed) window.location.href = buildPageUrl('CollegePortal.html');
            return allowed ? data : null;
        }
        if (isCollegePortal) return data;
        filterPageLinksForUser(data);

        const setupPages = ['index.html', 'administration.html', 'install.html', 'reinstall.html', 'applicationlogs.html',
            'setupschooldetails.html', 'schoolpromotion.html', 'collegeacademics.html', 'collegeacademicsetup.html', 'collegeexamanalysis.html',
            'collegeuniversitysubjectmappings.html',
            'collegemarksentry.html', 'collegesubjectattendance.html', 'collegesubjectattendancereport.html',
            'collegefacultyattendanceaccess.html', 'collegeattendancemappings.html', 'collegemasteringexams.html', 'collegemasteringgrades.html',
            'collegepromotion.html', 'collegetermregistration.html',
            'collegeresultpublication.html', 'collegeattendancealerts.html', 'collegetimetableattendance.html',
            'collegeexamapplications.html', 'collegedepartmentreports.html'];
        if (!isParentPage && role !== 'parent' && !setupPages.includes(page)) {
            const readinessResponse = await sessionCheckResponse('/admin/setup-readiness');
            if ([429, 502, 503, 504].includes(readinessResponse.status)) {
                showToast('The school service is busy. Please refresh in a moment.', 'error');
                return null;
            }
            if (!readinessResponse.ok) {
                window.location.href = buildPageUrl('index.html');
                return null;
            }
            const readiness = await parseResponsePayload(readinessResponse);
            if (readiness?.data?.ready === false) {
                window.location.href = buildPageUrl('index.html');
                return null;
            }
        }

        // Admin can access everything
        if (role === 'admin') return data;

        if (isParentPage) {
            if (role !== 'parent') window.location.href = redirectUrl;
            return role === 'parent' ? data : null;
        }

        if (role === 'parent') {
            window.location.href = buildPageUrl('Login.html');
            return null;
        }

        if (!isHomePage() && !userCanOpenPage(data, page)) {
            window.location.href = buildPageUrl('index.html');
            return null;
        }
        return data;
    } catch (e) {
        console.error("Session verification failed", e);
        const restored = await tryParentDeviceRestore();
        if (restored?.role === 'parent') return restored;
        window.location.href = redirectUrl;
        return null;
    }
}

export async function logoutAsync() {
    const path = window.location.pathname.toLowerCase();
    const page = path.split('/').pop() || '';
    const isParentArea = path.includes('/parent/') || page === 'parentdashboard.html' || page === 'parentlogin.html';
    const loginUrl = isParentArea ? buildParentLoginUrl() : buildPageUrl('Login.html');
    clearSessionCache();
    await clearOfflineSyncCache();
    if (isParentArea) {
        localStorage.removeItem('erp_parent_device_token');
    }
    try {
        await apiFetch('/auth/logout', { method: 'POST' });
        window.location.href = loginUrl;
    } catch (e) {
        window.location.href = loginUrl;
    }
}

const SESSION_WARNING_SECONDS = 5 * 60;
let sessionCountdownTimer = null;

function formatCountdown(seconds) {
    const safeSeconds = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safeSeconds / 60);
    const remainder = safeSeconds % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function getSessionExpirySeconds(sessionUser) {
    const expiresAt = Number(sessionUser?.expires_at || 0);
    if (expiresAt > 0) return expiresAt;
    const secondsRemaining = Number(sessionUser?.seconds_remaining || 0);
    return secondsRemaining > 0 ? Math.floor(Date.now() / 1000) + secondsRemaining : 0;
}

function ensureSessionWarningPanel() {
    let panel = document.getElementById('erpSessionWarning');
    if (panel) return panel;

    panel = document.createElement('aside');
    panel.id = 'erpSessionWarning';
    panel.className = 'erp-session-warning';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-live', 'assertive');
    panel.setAttribute('aria-label', 'Session timeout warning');
    panel.innerHTML = `
        <div class="erp-session-warning__icon"><i class="ph ph-timer"></i></div>
        <div class="erp-session-warning__body">
            <strong>Session timeout soon</strong>
            <span>Your session expires in <b data-session-countdown>--:--</b>.</span>
        </div>
        <div class="erp-session-warning__actions">
            <button type="button" data-session-refresh>Stay signed in</button>
            <button type="button" data-session-logout>Logout</button>
        </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector('[data-session-logout]')?.addEventListener('click', () => logoutAsync());
    return panel;
}

function initSessionTimeoutWarning(sessionUser) {
    if (isAuthOrSetupPage()) return;

    let expiresAt = getSessionExpirySeconds(sessionUser);
    if (!expiresAt) return;

    const panel = ensureSessionWarningPanel();
    const countdown = panel.querySelector('[data-session-countdown]');
    const refreshButton = panel.querySelector('[data-session-refresh]');

    refreshButton?.addEventListener('click', async () => {
        refreshButton.disabled = true;
        refreshButton.textContent = 'Refreshing...';
        try {
            const refreshed = await apiClient.post('/auth/refresh', {});
            expiresAt = getSessionExpirySeconds(refreshed);
            panel.classList.remove('is-visible');
            showToast('Session refreshed', 'success');
        } catch (error) {
            showToast('Unable to refresh session. Please sign in again.', 'error');
        } finally {
            refreshButton.disabled = false;
            refreshButton.textContent = 'Stay signed in';
        }
    });

    clearInterval(sessionCountdownTimer);
    sessionCountdownTimer = setInterval(() => {
        const remaining = Math.max(0, expiresAt - Math.floor(Date.now() / 1000));
        if (countdown) countdown.textContent = formatCountdown(remaining);
        panel.classList.toggle('is-visible', remaining <= SESSION_WARNING_SECONDS);
        if (remaining <= 0) {
            clearInterval(sessionCountdownTimer);
            logoutAsync();
        }
    }, 1000);
}

function humanizePageName(pageName) {
    if (String(pageName).toLowerCase() === 'assignmenttracker.html') return 'Homework & Learning Goals';
    return String(pageName || 'Page')
        .replace(/\.html$/i, '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getBreadcrumbCategory(page) {
    const groups = [
        ['Students', ['admissionspipeline.html', 'addstudent.html', 'editstudent.html', 'searchstudent.html', 'browserstudents.html', 'classwiseview.html', 'studentdetailedview.html', 'certificatetemplates.html', 'transfercertificate.html', 'hostelmanagement.html', 'grievancemanagement.html']],
        ['Fees', ['feepayment.html', 'feereports.html', 'feemastering.html', 'feeintelligence.html', 'feeauditlog.html', 'paymentgatewaysetup.html', 'cashbook.html', 'statistics.html']],
        ['Exams', ['masteringexams.html', 'masteringmarks.html', 'masteringgrades.html', 'halltickets.html', 'marksanalysis.html', 'classexammarks.html', 'classwiseanalysis.html', 'progressreport.html', 'studentperformance.html', 'academicintelligence3d.html', 'aiacademicintelligence.html']],
        ['Attendance', ['studentattendance.html', 'attendanceanalysis.html', 'attendanceabsenteesshare.html', 'faceattendanceviewer.html', 'facultyattendance.html']],
        ['Faculty', ['assignmenttracker.html', 'facultymanagement.html', 'facultyhrm.html', 'facultyleaves.html', 'facultypayroll.html', 'lessonsplan.html', 'facultyprofile360.html', 'facultydocumentvault.html']],
        ['Communication', ['megacommunication.html', 'whatsappwebcommunication.html', 'messagequeue.html', 'messagetemplates.html', 'smsbridgeconsole.html', 'smsapisetup.html', 'whatsappapisetup.html', 'telegrambotconnector.html']],
        ['Operations', ['transportmanagement.html', 'timetablebuilder.html', 'timetablebuilder2.html', 'visitormanagement.html', 'schooleventplanner.html', 'schooleventplannermanage.html']],
        ['Parent Portal', ['parentlogin.html', 'parentdashboard.html', 'parentmanagement.html']],
        ['Admin', ['setupschooldetails.html', 'usermanagement.html', 'administration.html', 'importfromexcel.html', 'securedatatransfer.html', 'datatransfer.html', 'applicationlogs.html', 'projectguide.html']],
    ];

    return groups.find(([, pages]) => pages.includes(page))?.[0] || '';
}

// Match each page's own layout instead of imposing a second fixed-width rail.
function alignBreadcrumbs(crumb, anchor) {
    const reference = document.querySelector('.erp-page-purpose, .cw-school-strip.erp-page-topbar') || anchor;
    if (!reference || reference === crumb || !crumb.parentElement) return;
    crumb.classList.add('erp-breadcrumbs--aligned');
    let frame;
    const align = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            if (!crumb.isConnected || !reference.isConnected) return;
            const rect = reference.getBoundingClientRect();
            const parent = crumb.parentElement;
            const parentRect = parent.getBoundingClientRect();
            const css = getComputedStyle(parent);
            const origin = parentRect.left + parseFloat(css.borderLeftWidth || 0) + parseFloat(css.paddingLeft || 0) - parent.scrollLeft;
            const available = parent.clientWidth - parseFloat(css.paddingLeft || 0) - parseFloat(css.paddingRight || 0);
            const left = Math.max(0, rect.left - origin);
            const width = Math.max(0, Math.min(rect.width, available - left));
            if (!width) return;
            crumb.style.setProperty('--breadcrumb-width', `${width}px`);
            crumb.style.setProperty('width', `${width}px`, 'important');
            crumb.style.setProperty('max-width', 'none', 'important');
            crumb.style.setProperty('--breadcrumb-left', `${left}px`);
            crumb.style.setProperty('margin-left', `${left}px`, 'important');
            crumb.style.setProperty('margin-right', '0', 'important');
        });
    };
    align();
    window.addEventListener('resize', align, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(align);
        observer.observe(reference);
        observer.observe(crumb.parentElement);
    }
    document.fonts?.ready.then(align);
}

function initBreadcrumbs() {
    if (isAuthOrSetupPage() || isHomePage()) return;
    const existing = document.querySelector('.erp-breadcrumbs');
    if (existing) { alignBreadcrumbs(existing, document.querySelector('main, .dashboard-content, .command-center, .shell, .page')); return; }

    const page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const category = getBreadcrumbCategory(page);
    const pageLabel = humanizePageName(window.location.pathname.split('/').pop());
    const dashboardPath = getDashboardTargetPath();
    const crumb = document.createElement('nav');
    crumb.className = 'erp-breadcrumbs';
    crumb.setAttribute('aria-label', 'Breadcrumb');
    crumb.innerHTML = `
        <a href="${dashboardPath}"><i class="ph ph-house"></i><span>Home</span></a>
        ${category ? `<span class="erp-breadcrumbs__sep">/</span><span>${escapeHtml(category)}</span>` : ''}
        <span class="erp-breadcrumbs__sep">/</span><strong>${escapeHtml(pageLabel)}</strong>
    `;

    const anchor = document.querySelector('.erp-page-purpose') || document.querySelector('.cw-school-strip.erp-page-topbar, .erp-school-frame, .erp-backlink-row, main, .dashboard-content, .command-center, .shell, .page');
    if (anchor?.classList?.contains('erp-school-frame') || anchor?.classList?.contains('erp-backlink-row') || anchor?.matches?.('.erp-page-purpose, .cw-school-strip.erp-page-topbar')) {
        anchor.insertAdjacentElement('afterend', crumb);
    } else if (anchor?.matches?.('main') && anchor.parentElement?.classList?.contains('app-container')) {
        anchor.prepend(crumb);
    } else if (anchor?.parentNode) {
        anchor.parentNode.insertBefore(crumb, anchor);
    } else {
        document.body.prepend(crumb);
    }
    alignBreadcrumbs(crumb, anchor);
}

function initBackToTopButton() {
    if (document.getElementById('erpBackToTop')) return;

    const button = document.createElement('button');
    button.id = 'erpBackToTop';
    button.className = 'erp-back-to-top';
    button.type = 'button';
    button.setAttribute('aria-label', 'Back to top');
    button.innerHTML = '<i class="ph ph-arrow-up"></i>';
    document.body.appendChild(button);

    button.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    const update = () => {
        const longPage = document.documentElement.scrollHeight > window.innerHeight + 420;
        button.classList.toggle('is-visible', longPage && window.scrollY > 360);
    };

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    setTimeout(update, 500);
}

function tableHasVisibleDataRows(table) {
    const rows = Array.from(table.tBodies || []).flatMap((body) => Array.from(body.rows || []));
    if (!rows.length) return false;
    return rows.some((row) => {
        if (row.hidden || row.style.display === 'none') return false;
        const text = (row.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!text) return false;
        return !/^(no data|no records|no rows|no matching|nothing found|not found|empty|loading)/i.test(text);
    });
}

function ensureTableEmptyState(table) {
    if (table.dataset.skipEmptyState === 'true' || table.closest('[data-skip-empty-state="true"]')) return;
    if (!table.tHead && !table.tBodies.length) return;

    let emptyState = table.nextElementSibling;
    if (!emptyState?.classList?.contains('erp-table-empty-state')) {
        emptyState = document.createElement('div');
        emptyState.className = 'erp-table-empty-state';
        emptyState.innerHTML = `
            <div class="erp-table-empty-state__art" aria-hidden="true">
                <i class="ph ph-tray"></i>
            </div>
            <strong>No records to show</strong>
            <span>Once data is available, it will appear in this table.</span>
        `;
        table.insertAdjacentElement('afterend', emptyState);
    }

    emptyState.classList.toggle('is-visible', !tableHasVisibleDataRows(table));
}

function initEmptyTableStates() {
    let refreshTimer = null;
    const refresh = () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            document.querySelectorAll('table').forEach(ensureTableEmptyState);
        }, 120);
    };

    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

const TABLE_DENSITY_KEY = 'erp_table_density';

function applyTableDensity(density = 'comfortable') {
    const normalized = density === 'compact' ? 'compact' : 'comfortable';
    document.body.classList.toggle('table-density-compact', normalized === 'compact');
    document.body.classList.toggle('table-density-comfortable', normalized !== 'compact');
    document.documentElement.dataset.tableDensity = normalized;
    document.querySelectorAll('[data-table-density]').forEach((scope) => {
        scope.dataset.tableDensity = normalized;
    });
    document.querySelectorAll('[data-table-density-choice]').forEach((button) => {
        const active = button.dataset.tableDensityChoice === normalized;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
}

function initTableDensityControls() {
    const saved = localStorage.getItem(TABLE_DENSITY_KEY) || 'comfortable';
    applyTableDensity(saved);

    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-table-density-choice]');
        if (!button) return;
        const density = button.dataset.tableDensityChoice === 'compact' ? 'compact' : 'comfortable';
        localStorage.setItem(TABLE_DENSITY_KEY, density);
        applyTableDensity(density);
    });
}

function inputLooksLikeSearch(input) {
    const id = (input.id || '').toLowerCase();
    const name = (input.name || '').toLowerCase();
    const placeholder = (input.getAttribute('placeholder') || '').toLowerCase();
    const aria = (input.getAttribute('aria-label') || '').toLowerCase();
    return input.type === 'search'
        || id.includes('search')
        || name.includes('search')
        || placeholder.includes('search')
        || aria.includes('search');
}

function ensureInputPlaceholders() {
    document.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea').forEach((input) => {
        if (input.getAttribute('placeholder')) return;
        const label = input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
        const labelText = (label?.textContent || input.closest('label')?.textContent || input.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        const type = (input.getAttribute('type') || input.tagName).toLowerCase();
        if (type === 'date') {
            input.setAttribute('placeholder', 'Select date');
            return;
        }
        if (type === 'time') {
            input.setAttribute('placeholder', 'Select time');
            return;
        }
        if (type === 'number') {
            input.setAttribute('placeholder', labelText ? `Enter ${labelText.toLowerCase()}` : 'Enter amount');
            return;
        }
        input.setAttribute('placeholder', labelText ? `Enter ${labelText.toLowerCase()}` : 'Type here');
    });
}

function initSearchClearButtons() {
    document.querySelectorAll('input[type="search"], input[type="text"]').forEach((input) => {
        if (!inputLooksLikeSearch(input) || input.dataset.clearButtonReady === 'true') return;
        input.dataset.clearButtonReady = 'true';

        const wrapper = document.createElement('span');
        wrapper.className = 'erp-search-wrap';
        input.parentNode?.insertBefore(wrapper, input);
        wrapper.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'erp-search-clear';
        button.setAttribute('aria-label', 'Clear search');
        button.textContent = '×';
        wrapper.appendChild(button);

        const sync = () => wrapper.classList.toggle('has-value', Boolean(input.value));
        button.addEventListener('click', () => {
            input.value = '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.focus();
            sync();
        });
        input.addEventListener('input', sync);
        sync();
    });
}

function initActiveNavigationHighlight() {
    const currentPage = normalizeAccessPage(window.location.pathname.split('/').pop() || 'index.html');
    if (!currentPage) return;
    document.querySelectorAll('a[href]').forEach((link) => {
        const href = link.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        const page = normalizeAccessPage(href);
        if (!page || page !== currentPage) return;
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
    });
}

// One-section classes should load their dependent data without another click.
import { initAutoSection } from './auto-section.mjs';

// Auto-init on DOM load
document.addEventListener('DOMContentLoaded', async () => {
    if (['coe.html', 'coelogin.html'].includes(window.location.pathname.split('/').pop().toLowerCase())) return;
    initAutoSection();
    if (isCompanyAdminPage()) return;
    if (window.location.pathname.split('/').pop().toLowerCase() === 'collegeportal.html') {
        await verifySessionAsync();
        return;
    }
    // Inventory owns its reference-matched shell and empty states. Keep session
    // verification and expiry controls without adding a second header or menus.
    if (document.body.dataset.inventoryWorkspace === 'true') {
        const sessionUser = await verifySessionAsync();
        if (sessionUser) {
            initDailyBackupReminder(sessionUser);
            initSessionTimeoutWarning(sessionUser);
        }
        return;
    }
    logFrontendEvent('page_load', `Loaded ${window.location.pathname}`, { page_title: document.title });
    stripSecondaryPageNavigation();
    injectThemeSwitcherFallback();
    initThemeSwitcher();
    normalizeThemeSwitcherControls();
    const sessionUser = await verifySessionAsync();
    if (!sessionUser && !isAuthOrSetupPage()) return;
    if (sessionUser && !isAuthOrSetupPage()) initDailyBackupReminder(sessionUser);
    if (!shouldSkipGlobalChrome()) {
        await injectGlobalSchoolFrame().catch(() => {});
        injectBackToDashboardLink();
        normalizeBackToDashboardLinks();
        initBreadcrumbs();
    }
    injectGlobalOfflineSyncControl();
    if (!shouldSkipGlobalChrome()) {
        injectCompactIndexMenu(sessionUser);
    }
    initBackToTopButton();
    ensureInputPlaceholders();
    initSearchClearButtons();
    initActiveNavigationHighlight();
    initEmptyTableStates();
    initTableDensityControls();
    // Heavy workspaces load/cache their selected cohort. The manual Sync
    // action remains available without starting a school-wide background scan.
    if (document.body.dataset.deferOfflineWarmup !== 'true') scheduleOfflineSyncWarmup();
    preloadImportantPages().catch(() => {});
    checkForSoftwareUpdates().catch(() => {});
    window.setTimeout(() => flushOfflineWriteQueue().catch(() => {}), 1200);
    if (!shouldSkipGlobalChrome()) {
        initSessionTimeoutWarning(sessionUser);
    }

    // Attach to logout buttons if any. Supports legacy id and reusable data attribute.
    document.querySelectorAll('#btnLogout, [data-logout]').forEach((logoutBtn) => {
        logoutBtn.addEventListener('click', (event) => {
            event.preventDefault();
            logoutAsync();
        });
    });
});

window.addEventListener('online', () => {
    flushOfflineWriteQueue().catch(() => {});
    checkForSoftwareUpdates({ force: true }).catch(() => {});
});

window.addEventListener('error', (event) => {
    logFrontendEvent(
        'window_error',
        event.message || 'Unhandled window error',
        {
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno,
        },
        'ERROR'
    );
});

window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || String(event.reason || 'Unhandled promise rejection');
    logFrontendEvent('unhandled_rejection', reason, {}, 'ERROR');
});

// --- Unified Dropdown Fetching ---
export async function loadDependentSections(courseName, academicYear, labelElement) {
    if (!courseName) return [];
    
    // UI Feedback
    let spinner = null;
    if (labelElement) {
        spinner = document.createElement('div');
        spinner.className = 'spinner-inline';
        labelElement.appendChild(spinner);
    }

    try {
        // Sections are school master data, available to staff without fee privileges.
        const res = await apiClient.get('/studentDetailedView/filters');
        return res.sections?.[courseName] || [];
    } catch (error) {
        console.error("Failed fetching dependent sections.", error);
        return [];
    } finally {
        if (spinner) spinner.remove();
    }
}

const SMART_DEFAULT_PREFIX = 'erp_smart_';
let currentAcademicYearRequest = null;

// Share concurrent lookups only. Persisted years can belong to a previous login
// or remain stale after Administration changes the active year.
export async function getCurrentAcademicYearCached(forceRefresh = false) {
    if (!forceRefresh && currentAcademicYearRequest) return currentAcademicYearRequest;
    const request = apiClient.get('/admin/currentAcademicYear').then(data => {
        const year = String(data?.data?.AcademicYear || '').trim();
        if (!year) throw new Error('Current academic year is not configured in Administration.');
        return year;
    });
    currentAcademicYearRequest = request;
    try {
        return await request;
    } finally {
        if (currentAcademicYearRequest === request) currentAcademicYearRequest = null;
    }
}

export function setCurrentAcademicYearField(element, value) {
    if (typeof element === 'string') element = document.getElementById(element);
    const year = String(value || '').trim();
    if (!element) return year;
    if (element.tagName === 'SELECT') element.replaceChildren(new Option(year || 'Not configured', year));
    element.value = year;
    element.hidden = true;
    element.classList.add('hidden');
    let display = document.getElementById(`${element.id}-current-display`);
    if (!display) {
        display = document.createElement('strong');
        display.id = `${element.id}-current-display`;
        display.className = 'current-academic-year-display';
        element.insertAdjacentElement('afterend', display);
    }
    display.textContent = year || 'Not configured in Administration';
    const label = document.querySelector(`label[for="${element.id}"]`);
    if (label) label.textContent = 'Current Academic Year';
    if (!year) throw new Error('Current academic year is not configured in Administration.');
    return year;
}

// ---------------------------------------------------------------------------
// Session-scoped cache helpers
// Uses sessionStorage so data is cleared when the browser tab closes.
// These values can change between logins; the active academic year above
// is fetched fresh instead of being stored in this session cache.
// ---------------------------------------------------------------------------

const SESSION_CACHE_PREFIX = 'erp_sess_';

function sessionCacheGet(key) {
    try {
        const raw = sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${key}`);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function sessionCacheSet(key, value) {
    try {
        sessionStorage.setItem(`${SESSION_CACHE_PREFIX}${key}`, JSON.stringify(value));
    } catch {
        // sessionStorage quota exceeded — silently ignore
    }
}

function sessionCacheClear(key) {
    try {
        sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${key}`);
    } catch {
        // ignore
    }
}

/** Clear all session-scoped cache entries (call on logout). */
export function clearSessionCache() {
    try {
        const keysToRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(SESSION_CACHE_PREFIX)) keysToRemove.push(k);
        }
        keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {
        // ignore
    }
}

// Invalidate cached sample identities in other tabs without discarding unsaved forms.
window.addEventListener('storage',event=>{
    if(event.key==='erp-sample-data-cache-change'){
        clearSessionCache();
        clearOfflineSyncCache().catch(()=>{});
    }
});

let _schoolProfilePromise = null;

function getSchoolProfileCacheKey() {
    const host = (window.location.host || window.location.hostname || 'local').toLowerCase();
    return `school_profile:${host}`;
}

/**
 * Returns the institute profile object, fetching once per session.
 * Shape: { SchoolName, Address, Phone, LogoBase64, ... }
 */
export async function getSchoolProfileCached(forceRefresh = false) {
    const cacheKey = getSchoolProfileCacheKey();
    if (!forceRefresh) {
        const cached = sessionCacheGet(cacheKey);
        if (cached) return cached;
    }
    if (!forceRefresh && _schoolProfilePromise) return _schoolProfilePromise;

    _schoolProfilePromise = (async () => {
        const candidates = ['/school/info', '/admin/school-profile', '/admin/settings/school_profile'];
        for (const endpoint of candidates) {
            try {
                const res = await apiFetch(endpoint);
                const data = await parseResponsePayload(res);
                if (res.status === 401 || res.status === 403) {
                    continue;
                }
                if (!res.ok) {
                    throw new Error(resolveErrorMessage(data, `GET ${endpoint} failed (${res.status})`));
                }
                const profile = data?.data || data || {};
                if (profile && Object.keys(profile).length) {
                    sessionCacheSet(cacheKey, profile);
                    return profile;
                }
            } catch {
                // try next endpoint
            }
        }
        return {};
    })()
        .then((profile) => {
            _schoolProfilePromise = null;
            return profile;
        })
        .catch(() => {
            _schoolProfilePromise = null;
            return {};
        });
    return _schoolProfilePromise;
}

let _sessionUserPromise = null;

/**
 * Returns the currently logged-in user object from the session verify endpoint.
 * Shape: { username, role, ... }
 * Cached for the lifetime of the browser tab.
 */
export async function getSessionUserCached(forceRefresh = false) {
    const parentAudience = isParentFolderPage() || window.location.pathname.split('/').pop().toLowerCase() === 'parentdashboard.html';
    const userCacheKey = parentAudience ? 'parent_session_user' : 'session_user';
    if (!forceRefresh) {
        const cached = sessionCacheGet(userCacheKey);
        if (cached) return cached;
    }
    if (!forceRefresh && _sessionUserPromise) return _sessionUserPromise;

    _sessionUserPromise = apiFetch(parentAudience ? '/auth/parent/verify' : '/auth/verify')
        .then(async (res) => {
            if (!res.ok) return null;
            const data = await parseResponsePayload(res);
            sessionCacheSet(userCacheKey, data);
            _sessionUserPromise = null;
            return data;
        })
        .catch(() => {
            _sessionUserPromise = null;
            return null;
        });
    return _sessionUserPromise;
}

let _coursesPromise = null;

/**
 * Returns the list of active course names, fetching once per session.
 * Uses shared student master data so faculty and staff need no fee privileges.
 */
export async function getCoursesCached(forceRefresh = false) {
    if (!forceRefresh) {
        const cached = sessionCacheGet('courses_list');
        if (cached) return cached;
    }
    if (!forceRefresh && _coursesPromise) return _coursesPromise;

    _coursesPromise = apiClient.get('/studentDetailedView/filters')
        .then((data) => {
            const courses = (data?.courses || []).filter(Boolean);
            sessionCacheSet('courses_list', courses);
            _coursesPromise = null;
            return courses;
        })
        .catch(() => {
            _coursesPromise = null;
            return [];
        });
    return _coursesPromise;
}

export function getTodayIsoDate() {
    const today = new Date();
    return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
}

export function applyCurrentDateDefaults(selector = 'input[type="date"]') {
    document.querySelectorAll(selector).forEach((input) => {
        if (input && !input.value) {
            input.value = getTodayIsoDate();
        }
    });
}

export function rememberFieldValue(storageKey, element) {
    if (!storageKey || !element) return;
    element.addEventListener('change', () => {
        localStorage.setItem(`${SMART_DEFAULT_PREFIX}${storageKey}`, element.value || '');
    });
}

export function getRememberedValue(storageKey) {
    return localStorage.getItem(`${SMART_DEFAULT_PREFIX}${storageKey}`) || '';
}

export function applyRememberedValue(storageKey, element, options = {}) {
    if (!storageKey || !element) return '';
    const remembered = getRememberedValue(storageKey);
    if (!remembered) return '';
    const matches = Array.from(element.options || []).some((option) => option.value === remembered);
    if (matches || element.tagName !== 'SELECT') {
        element.value = remembered;
        if (options.triggerChange) {
            element.dispatchEvent(new Event('change'));
        }
        return remembered;
    }
    return '';
}

export async function initStudentGlobalSearch(mountSelector, options = {}) {
    const mount = typeof mountSelector === 'string' ? document.querySelector(mountSelector) : mountSelector;
    if (!mount) return null;

    const currentYear = await getCurrentAcademicYearCached();
    const today = getTodayIsoDate();
    const actionButtons = options.showActions === false ? '' : `
            <div class="student-ux-actions">
                <a href="SearchStudent.html" class="btn-outline"><i class="ph ph-list-magnifying-glass"></i> Search Page</a>
                <a href="addStudent.html" class="btn-outline"><i class="ph ph-user-plus"></i> Add Student</a>
                <a href="BrowserStudents.html" class="btn-outline"><i class="ph ph-chats-circle"></i> Browser</a>
                <a href="ClasswiseView.html" class="btn-outline"><i class="ph ph-users-three"></i> Classwise</a>
            </div>
    `;
    mount.innerHTML = `
        <div class="glass-panel student-ux-bar">
            <div class="student-ux-search">
                <div class="student-ux-input-wrap">
                    <i class="ph ph-magnifying-glass"></i>
                    <input type="text" class="student-ux-input" id="student-global-search-input" placeholder="Search student by ID, name, admission no, or mobile">
                </div>
                <button type="button" class="btn btn-primary" id="student-global-search-btn"><i class="ph ph-magnifying-glass"></i> Search</button>
            </div>
            ${actionButtons}
            <div class="student-ux-meta">
                <span class="student-ux-chip"><i class="ph ph-calendar-star"></i> AY ${currentYear || '---'}</span>
                <span class="student-ux-chip"><i class="ph ph-calendar-blank"></i> ${today}</span>
            </div>
        </div>
    `;

    const input = mount.querySelector('#student-global-search-input');
    const triggerSearch = () => {
        const query = input?.value?.trim() || '';
        if (!query) {
            showToast('Enter student ID, name, admission no, or mobile', 'error');
            return;
        }
        if (typeof options.onSearch === 'function') {
            options.onSearch(query);
            return;
        }
        window.location.href = buildPageUrl(`SearchStudent.html?q=${encodeURIComponent(query)}`);
    };

    mount.querySelector('#student-global-search-btn')?.addEventListener('click', triggerSearch);
    input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            triggerSearch();
        }
    });

    return { input, currentYear, today };
}
