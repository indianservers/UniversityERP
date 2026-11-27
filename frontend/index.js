import { apiClient, ERP_SOFTWARE_VERSION, getSchoolProfileCached, SOFTWARE_VERSION_LABEL } from './common/common.js?v=20260619-tenant-branding';

function formatIndianCurrency(amount) {
    const numeric = Number(amount || 0);
    return `Rs. ${new Intl.NumberFormat('en-IN', {
        maximumFractionDigits: 0,
    }).format(numeric)}`;
}

function formatIndianNumber(value) {
    return new Intl.NumberFormat('en-IN').format(Number(value || 0));
}

function setMetric(id, value) {
    const node = document.getElementById(id);
    if (!node) return;
    node.textContent = value;
    node.classList.remove('is-loading');
    node.setAttribute('aria-busy', 'false');
}

function setMetricLoading(id, isLoading = true, loadingText = 'Loading...') {
    const node = document.getElementById(id);
    if (!node) return;
    if (isLoading) {
        node.textContent = loadingText;
        node.classList.add('is-loading');
        node.setAttribute('aria-busy', 'true');
        return;
    }
    node.classList.remove('is-loading');
    node.setAttribute('aria-busy', 'false');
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

function setNodeText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function setHomeLogo(logoSource, fallbackText) {
    const topLogo = document.getElementById('homeBrandLogo');
    const initials = getInitials(fallbackText);
    const source = String(logoSource || '').trim();
    const imageSrc = source
        ? (source.startsWith('data:') || source.startsWith('http') || source.startsWith('/') ? source : `data:image/*;base64,${source}`)
        : '';

    if (topLogo) {
        topLogo.innerHTML = imageSrc
            ? `<img src="${escapeHtml(imageSrc)}" alt="">`
            : `<span>${initials}</span>`;
    }
}

async function loadHomeBranding() {
    try {
        const data = await getSchoolProfileCached();
        const schoolName = data.school_name || data.SchoolName || data.name || 'Institute ERP';
        const subLine = data.sub_line || data.motto || data.address_line1 || data.address || 'Command center personalized from school setup.';
        const addressParts = [data.address_line2, data.address_line3, data.contact_info || data.phone].filter(Boolean);

        document.title = `${schoolName} - Command Center`;
        setNodeText('homeBrandName', schoolName);
        setNodeText('homeBrandMeta', [subLine, ...addressParts].filter(Boolean).join(' - ') || 'Unified academic, attendance, finance, and communication operations.');
        setNodeText('homeHeroTitle', document.body.classList.contains('ui-advanced') ? 'Your school, at a glance.' : `${schoolName} Command Center`);
        setNodeText('homeHeroDescription', document.body.classList.contains('ui-advanced') ? 'Open your daily tools, check priorities, and keep school work moving.' : `${schoolName} is running on Indian Servers Private Limited ${ERP_SOFTWARE_VERSION}. Track admissions, academics, finance, and communication from one connected operational dashboard.`);
        setNodeText('homeFocusLine', `${schoolName} dashboard keeps the daily work organized by category, so staff can move from admissions to fee desk to communication without hunting through pages.`);
        setNodeText('homeFooterVersion', SOFTWARE_VERSION_LABEL);
        document.getElementById('homeSoftwareVersion')?.querySelector('span')?.replaceChildren(document.createTextNode(SOFTWARE_VERSION_LABEL));
        setHomeLogo(data.logo_base64 || data.logo_url || '', schoolName);
    } catch (error) {
        console.error('Failed to load home branding', error);
        setHomeLogo('', 'Indian Servers');
    }
}

async function loadHomeMetrics() {
    [
        'metric-active-students',
        'metric-fee-realized',
        'metric-open-tickets',
        'metric-unread-notices',
    ].forEach((id) => {
        setMetricLoading(id, true);
    });

    try {
        const result = await apiClient.get('/stats/dashboard');
        const data = result.data || {};

        setMetric('metric-active-students', formatIndianNumber(data.total_students || 0));
        setMetric('metric-fee-realized', formatIndianCurrency(data.fee_realized || 0));
        setMetric('metric-open-tickets', formatIndianNumber(data.open_tickets || 0));
        setMetric('metric-unread-notices', formatIndianNumber(data.unread_notices || 0));
    } catch (error) {
        console.error('Failed to load homepage metrics', error);
        setMetric('metric-active-students', 'N/A');
        setMetric('metric-fee-realized', 'N/A');
        setMetric('metric-open-tickets', 'N/A');
        setMetric('metric-unread-notices', 'N/A');
    }
}

function renderAdvancedQualityChecks(checks = []) {
    const target = document.getElementById('advancedQualityList');
    if (!target) return;
    const rows = checks.length
        ? checks.slice(0, 8)
        : [{ count: 0, label: 'All clear', description: 'No open student data alerts', severity: 'info' }];
    target.innerHTML = rows.map((item) => `
        <div class="quality-pill is-${escapeHtml(item.severity || 'info')}">
            <b>${formatIndianNumber(item.count || 0)}</b>
            <span>${escapeHtml(item.label || 'Data alert')}</span>
            <small>${escapeHtml(item.description || '')}</small>
        </div>
    `).join('');
}

async function loadAdvancedQualityChecks() {
    const button = document.getElementById('advancedQualityRefreshBtn');
    const progress = document.getElementById('advancedQualityProgress');
    button?.classList.add('is-loading');
    button?.setAttribute('disabled', 'disabled');
    progress?.classList.add('is-loading');
    try {
        const result = await apiClient.get('/stats/student-data-quality');
        const data = result.data || result || {};
        renderAdvancedQualityChecks(data.checks || []);
    } catch (error) {
        console.error('Failed to load student data quality metrics', error);
        renderAdvancedQualityChecks([{ count: 0, label: 'Unavailable', description: 'Could not load alerts now', severity: 'info' }]);
    } finally {
        button?.classList.remove('is-loading');
        button?.removeAttribute('disabled');
        progress?.classList.remove('is-loading');
    }
}

function renderAdvancedActionQueue(items = []) {
    const target = document.getElementById('advancedActionQueueList');
    if (!target) return;
    const rows = items.length
        ? items.slice(0, 5)
        : [{ label: 'No urgent actions', detail: 'Core queues look clear right now', value: 0, severity: 'info', href: 'AdvancedHome.html' }];
    target.innerHTML = rows.map((item) => `
        <a class="advanced-action-item is-${escapeHtml(item.severity || 'info')}" href="${escapeHtml(item.href || 'AdvancedHome.html')}">
            <div><strong>${escapeHtml(item.label || 'Action')}</strong><span>${escapeHtml(item.detail || '')}</span></div>
            <b>${formatIndianNumber(item.value || 0)}</b>
        </a>
    `).join('');
}

async function loadAdvancedActionQueue() {
    const progress = document.getElementById('advancedActionQueueProgress');
    progress?.classList.add('is-loading');
    try {
        const result = await apiClient.get('/stats/home-action-queue');
        const data = result.data || result || {};
        renderAdvancedActionQueue(data.items || []);
    } catch (error) {
        console.error('Failed to load advanced action queue', error);
        renderAdvancedActionQueue([{ label: 'Queue unavailable', detail: 'Could not load action priorities now', value: 0, severity: 'info', href: 'AdvancedHome.html' }]);
    } finally {
        progress?.classList.remove('is-loading');
    }
}

function deferHomeMetricsLoad() {
    const run = () => {
        loadHomeMetrics().catch((error) => {
            console.error('Deferred homepage metrics load failed', error);
        });
    };

    if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
            window.setTimeout(run, 0);
        });
        return;
    }

    window.setTimeout(run, 0);
}

async function applyRoleVisibility() {
    try {
        const session = await apiClient.get('/auth/verify');
        const isAdmin = session.role === 'admin';
        document.querySelectorAll('[data-admin-only="true"]').forEach((node) => {
            node.style.display = isAdmin ? '' : 'none';
        });
    } catch (error) {
        console.error('Failed to load role visibility', error);
    }
}

function initThemeMenu() {
    const toggle = document.getElementById('themeToggleBtn');
    const menu = document.getElementById('themeMenu');
    if (!toggle || !menu) return;

    const closeMenu = () => { menu.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); };

    toggle.addEventListener('click', (event) => {
        event.stopPropagation();
        menu.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(menu.classList.contains('is-open')));
    });

    menu.addEventListener('click', (event) => {
        event.stopPropagation();
    });

    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeMenu();
    });
}

function initSectionNavigation() {
    document.querySelectorAll('[data-scroll-target]').forEach((node) => {
        node.addEventListener('click', (event) => {
            const targetSelector = node.getAttribute('data-scroll-target');
            const target = targetSelector ? document.querySelector(targetSelector) : null;
            if (!target) return;
            event.preventDefault();
            if (target.tagName === 'DETAILS') target.open = true;
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

const PIN_STORAGE_KEY = 'erpPinnedModuleLinks';

function readPinnedLinks() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PIN_STORAGE_KEY) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writePinnedLinks(links) {
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(links.slice(0, 18)));
}

function getCardPinData(card) {
    const title = card.dataset.pinTitle
        || card.querySelector('.mod-title')?.textContent?.trim()
        || card.textContent.trim();
    const tag = card.querySelector('.mod-tag')?.textContent?.trim() || 'Module';
    const icon = card.querySelector('.mod-icon i')?.className || 'ph ph-link';
    return {
        href: card.getAttribute('href') || '#',
        title,
        tag,
        icon,
    };
}

function renderPinnedLinks() {
    const panel = document.getElementById('pinnedPanel');
    const host = document.getElementById('pinnedLinks');
    if (!panel || !host) return;

    const links = readPinnedLinks();
    panel.classList.toggle('has-pins', links.length > 0);
    host.innerHTML = links.map((link) => `
        <a class="pinned-link" href="${escapeHtml(link.href)}">
            <i class="${escapeHtml(link.icon || 'ph ph-link')}"></i>
            <span>${escapeHtml(link.title)}</span>
        </a>
    `).join('');

    document.querySelectorAll('.pin-btn').forEach((button) => {
        const card = button.closest('.mod-card');
        const href = card?.getAttribute('href');
        const isPinned = links.some((link) => link.href === href);
        button.classList.toggle('is-pinned', isPinned);
        button.setAttribute('aria-label', isPinned ? 'Unpin this link' : 'Pin this link');
        button.setAttribute('title', isPinned ? 'Unpin this link' : 'Pin this link');
        button.innerHTML = '<i class="ph ph-push-pin"></i>';
    });
}

function togglePinnedCard(card) {
    const data = getCardPinData(card);
    const links = readPinnedLinks();
    const exists = links.some((link) => link.href === data.href);
    const nextLinks = exists
        ? links.filter((link) => link.href !== data.href)
        : [data, ...links.filter((link) => link.href !== data.href)];
    writePinnedLinks(nextLinks);
    renderPinnedLinks();
}

function initPinnedLinks() {
    document.querySelectorAll('a.mod-card[href]').forEach((card) => {
        if (card.querySelector('.pin-btn')) return;
        const pin = document.createElement('span');
        pin.className = 'pin-btn';
        pin.setAttribute('role', 'button');
        pin.setAttribute('tabindex', '0');
        pin.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            togglePinnedCard(card);
        });
        pin.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            togglePinnedCard(card);
        });
        card.appendChild(pin);
    });

    document.getElementById('clearPinnedLinks')?.addEventListener('click', () => {
        writePinnedLinks([]);
        renderPinnedLinks();
    });

    renderPinnedLinks();
}

document.addEventListener('DOMContentLoaded', () => {
    initThemeMenu();
    initSectionNavigation();
    initPinnedLinks();
    deferHomeMetricsLoad();
    loadAdvancedQualityChecks().catch((error) => {
        console.error('Student data quality load failed', error);
    });
    loadAdvancedActionQueue().catch((error) => {
        console.error('Action queue load failed', error);
    });
    document.getElementById('advancedQualityRefreshBtn')?.addEventListener('click', () => {
        loadAdvancedQualityChecks().catch((error) => {
            console.error('Student data quality refresh failed', error);
        });
    });
    applyRoleVisibility().catch((error) => {
        console.error('Role visibility load failed', error);
    });
    loadHomeBranding().catch((error) => {
        console.error('Home branding load failed', error);
    });
});
