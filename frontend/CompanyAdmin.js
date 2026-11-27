import { API_BASE, ERP_SOFTWARE_VERSION } from './common/runtime-config.js';
import { initializeOperations, refreshOperations, lockOperations } from './company-operations.js?v=20261107-client-management';
import { loadCompanyLoginBranding, lockCompanyLoginBranding } from './company-login-branding.js';

const STORAGE_KEY = 'company_core_admin_password';

const state = {
    password: sessionStorage.getItem(STORAGE_KEY) || '',
    schools: [],
    selectedId: null,
    includeHealth: false,
    search: '',
    sourceVersion: ERP_SOFTWARE_VERSION,
};

const el = {
    loginScreen: document.getElementById('loginScreen'),
    loginForm: document.getElementById('companyLoginForm'),
    loginPassword: document.getElementById('companyPassword'),
    loginStatus: document.getElementById('loginStatus'),
    refreshBtn: document.getElementById('refreshBtn'),
    readinessBtn: document.getElementById('readinessBtn'),
    dryRunBtn: document.getElementById('dryRunBtn'),
    bulkHealthBtn: document.getElementById('bulkHealthBtn'),
    bulkUpdateBtn: document.getElementById('bulkUpdateBtn'),
    bulkRepairBtn: document.getElementById('bulkRepairBtn'),
    bulkOutdatedBtn: document.getElementById('bulkOutdatedBtn'),
    bulkStoppedBtn: document.getElementById('bulkStoppedBtn'),
    reloadProxyBtn: document.getElementById('reloadProxyBtn'),
    auditBtn: document.getElementById('auditBtn'),
    emergencyBackupBtn: document.getElementById('emergencyBackupBtn'),
    lockBtn: document.getElementById('lockBtn'),
    generateInstallBtn: document.getElementById('generateInstallBtn'),
    clearDeploymentBtn: document.getElementById('clearDeploymentBtn'),
    masterDbForm: document.getElementById('masterDbForm'),
    testMasterBtn: document.getElementById('testMasterBtn'),
    saveMasterBtn: document.getElementById('saveMasterBtn'),
    masterStatus: document.getElementById('masterStatus'),
    newBtn: document.getElementById('newBtn'),
    healthBtn: document.getElementById('healthBtn'),
    searchInput: document.getElementById('searchInput'),
    schoolsBody: document.getElementById('schoolsBody'),
    schoolForm: document.getElementById('schoolForm'),
    formTitle: document.getElementById('formTitle'),
    formStatus: document.getElementById('formStatus'),
    saveBtn: document.getElementById('saveBtn'),
    provisionBtn: document.getElementById('provisionBtn'),
    verifySelectedBtn: document.getElementById('verifySelectedBtn'),
    repairSelectedBtn: document.getElementById('repairSelectedBtn'),
    startSelectedBtn: document.getElementById('startSelectedBtn'),
    stopSelectedBtn: document.getElementById('stopSelectedBtn'),
    restartSelectedBtn: document.getElementById('restartSelectedBtn'),
    logsSelectedBtn: document.getElementById('logsSelectedBtn'),
    urlTestSelectedBtn: document.getElementById('urlTestSelectedBtn'),
    backupSelectedBtn: document.getElementById('backupSelectedBtn'),
    dbBackupSelectedBtn: document.getElementById('dbBackupSelectedBtn'),
    updateSelectedBtn: document.getElementById('updateSelectedBtn'),
    deleteSelectedBtn: document.getElementById('deleteSelectedBtn'),
    metricSchools: document.getElementById('metricSchools'),
    metricActive: document.getElementById('metricActive'),
    metricDatabases: document.getElementById('metricDatabases'),
    metricFolders: document.getElementById('metricFolders'),
    reportTitle: document.getElementById('reportTitle'),
    reportReachable: document.getElementById('reportReachable'),
    reportTables: document.getElementById('reportTables'),
    reportMissingTables: document.getElementById('reportMissingTables'),
    reportVerification: document.getElementById('reportVerification'),
    reportLogs: document.getElementById('reportLogs'),
};

const fields = {
    baseDeployFolder: document.getElementById('baseDeployFolder'),
    publicHost: document.getElementById('publicHost'),
    backendHost: document.getElementById('backendHost'),
    masterHost: document.getElementById('masterHost'),
    masterPort: document.getElementById('masterPort'),
    masterDatabase: document.getElementById('masterDatabase'),
    masterUser: document.getElementById('masterUser'),
    masterPassword: document.getElementById('masterPassword'),
    tenantId: document.getElementById('tenantId'),
    branchCode: document.getElementById('branchCode'),
    schoolCode: document.getElementById('schoolCode'),
    schoolName: document.getElementById('schoolName'),
    dbName: document.getElementById('dbName'),
    dbHost: document.getElementById('dbHost'),
    dbPort: document.getElementById('dbPort'),
    dbUserEnv: document.getElementById('dbUserEnv'),
    dbPasswordEnv: document.getElementById('dbPasswordEnv'),
    hostnames: document.getElementById('hostnames'),
    backendPort: document.getElementById('backendPort'),
    serviceName: document.getElementById('serviceName'),
    proxyType: document.getElementById('proxyType'),
    urlMode: document.getElementById('urlMode'),
    deploymentMode: document.getElementById('deploymentMode'),
    isActive: document.getElementById('isActive'),
    deployFolder: document.getElementById('deployFolder'),
    frontendUrl: document.getElementById('frontendUrl'),
    backendUrl: document.getElementById('backendUrl'),
    proxyConfigPath: document.getElementById('proxyConfigPath'),
    notes: document.getElementById('notes'),
    adminUsername: document.getElementById('adminUsername'),
    adminPassword: document.getElementById('adminPassword'),
};

function normalizeSchoolCode(value = '') {
    return String(value || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
}

function normalizeTenantId(value = '') {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
}

function normalizeEnvName(value = '') {
    return String(value || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^([^A-Z_])/, '_$1');
}

function normalizeHost(value = '') {
    return String(value || '')
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/g, '');
}

function parseHostnames(value = '') {
    return String(value || '')
        .split(/[\n,]+/)
        .map(normalizeHost)
        .map((host) => host.split(':')[0])
        .filter(Boolean);
}

function joinDeploymentPath(base, code) {
    const cleanBase = String(base || '').trim().replace(/[\\/]+$/g, '');
    if (!cleanBase) return code;
    const separator = cleanBase.includes('/') && !cleanBase.includes('\\') ? '/' : '\\';
    return `${cleanBase}${separator}${String(code || '').toLowerCase().replace(/_/g, '-')}`;
}

function codeSlug(value = '') {
    return normalizeSchoolCode(value).toLowerCase().replace(/_/g, '-');
}

function serviceNameForCode(value = '') {
    return `erp-${codeSlug(value)}.service`;
}

function envPrefixForTenant(value = '') {
    return normalizeTenantId(value).toUpperCase() || 'TENANT';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function setBox(node, message, type = '') {
    node.innerHTML = message;
    node.className = `status${type ? ` ${type}` : ''}`;
}

function formatDeploymentResult(deployment = {}) {
    if (!deployment || !deployment.created) return '';
    return `<br><small>Root: <code>${escapeHtml(deployment.root || '')}</code></small>`
        + `<br><small>Frontend: <code>${escapeHtml(deployment.frontend_folder || '')}</code></small>`
        + `<br><small>Backend: <code>${escapeHtml(deployment.backend_folder || '')}</code></small>`;
}

async function readJson(response) {
    const text = await response.text();
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        return { detail: text };
    }
}

async function api(path, options = {}) {
    const response = await fetch(`${API_BASE}/company-admin${path}`, {
        ...options,
        credentials: 'include',
        headers: {
            ...(options.body instanceof FormData ? {} : {'Content-Type': 'application/json'}),
            'X-Company-Admin-Password': state.password,
            ...(options.headers || {}),
        },
    });
    const data = await readJson(response);
    if (!response.ok) {
        throw new Error(data.detail || data.message || `Request failed (${response.status})`);
    }
    return data;
}

function showLogin(show) {
    el.loginScreen.classList.toggle('hidden', !show);
    if (show) lockCompanyLoginBranding();
}

async function unlock(password) {
    state.password = password.trim();
    const data = await api('/login', {
        method: 'POST',
        body: JSON.stringify({ password: state.password, email: document.getElementById('companyEmail').value.trim() }),
    });
    sessionStorage.removeItem(STORAGE_KEY);
    state.password = '';
    el.loginPassword.value = '';
    showLogin(false);
    await initializeOperations(api);
    await loadCompanyLoginBranding(api);
    setBox(el.formStatus, escapeHtml(data.message || 'Company admin unlocked.'), 'success');
    await loadMasterConfig();
    await loadSchools(false);
}

function buildMasterPayload() {
    return {
        host: fields.masterHost.value.trim() || '127.0.0.1',
        port: Number(fields.masterPort.value || 3306),
        database: fields.masterDatabase.value.trim() || 'erp_master',
        user: fields.masterUser.value.trim() || 'root',
        password: fields.masterPassword.value,
    };
}

function applyMasterConfig(config = {}) {
    fields.masterHost.value = config.host || '127.0.0.1';
    fields.masterPort.value = config.port || 3306;
    fields.masterDatabase.value = config.database || 'erp_master';
    fields.masterUser.value = config.user || 'root';
    fields.masterPassword.value = '';
}

async function loadMasterConfig() {
    try {
        const data = await api('/master-db');
        applyMasterConfig(data.config || {});
        const suffix = data.config?.password_set ? ' Saved password exists.' : ' No saved password.';
        setBox(el.masterStatus, `Loaded saved master DB settings.${suffix}`, 'success');
    } catch (error) {
        setBox(el.masterStatus, escapeHtml(error.message || 'Unable to load master DB settings'), 'error');
    }
}

async function testMasterConfig(save = false) {
    const payload = buildMasterPayload();
    if (!/^[A-Za-z0-9_]+$/.test(payload.database)) {
        setBox(el.masterStatus, 'Master database name can only include letters, numbers, and underscores.', 'error');
        return;
    }
    el.testMasterBtn.disabled = true;
    el.saveMasterBtn.disabled = true;
    setBox(el.masterStatus, save ? 'Saving and connecting master database...' : 'Testing master database connection...');
    try {
        const data = await api(save ? '/master-db/save' : '/master-db/test', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        applyMasterConfig(data.config || payload);
        setBox(el.masterStatus, escapeHtml(data.message || 'Master DB connected.'), 'success');
        await loadSchools(state.includeHealth);
    } catch (error) {
        setBox(el.masterStatus, escapeHtml(error.message || 'Master DB connection failed'), 'error');
    } finally {
        el.testMasterBtn.disabled = false;
        el.saveMasterBtn.disabled = false;
    }
}

function buildPayload() {
    return {
        tenant_id: fields.tenantId.value.trim(),
        school_code: fields.schoolCode.value.trim().toUpperCase(),
        branch_code: fields.branchCode.value.trim().toUpperCase() || 'MAIN',
        display_name: fields.schoolName.value.trim(),
        school_name: fields.schoolName.value.trim(),
        hostnames: parseHostnames(fields.hostnames.value),
        database_name: fields.dbName.value.trim(),
        db_name: fields.dbName.value.trim(),
        db_host: fields.dbHost.value.trim() || null,
        db_port: fields.dbPort.value ? Number(fields.dbPort.value) : null,
        db_user_env: normalizeEnvName(fields.dbUserEnv.value || 'ERP_DB_USER'),
        db_password_env: normalizeEnvName(fields.dbPasswordEnv.value || 'ERP_DB_PASSWORD'),
        backend_port: fields.backendPort.value ? Number(fields.backendPort.value) : null,
        service_name: fields.serviceName.value.trim(),
        proxy_type: fields.proxyType.value || 'apache',
        url_mode: fields.urlMode.value || 'subfolder',
        deployment_mode: fields.deploymentMode.value || 'linux',
        is_active: Boolean(fields.isActive.checked),
        status: fields.isActive.checked ? 'active' : 'inactive',
        deploy_folder: fields.deployFolder.value.trim(),
        frontend_url: fields.frontendUrl.value.trim(),
        backend_url: fields.backendUrl.value.trim(),
        proxy_config_path: fields.proxyConfigPath.value.trim(),
        notes: fields.notes.value.trim(),
        admin_username: fields.adminUsername.value.trim() || 'admin',
        admin_password: fields.adminPassword.value || 'Admin@12345',
    };
}

function generateInstallPlan() {
    const code = normalizeSchoolCode(fields.schoolCode.value || fields.schoolName.value);
    if (!code) {
        setBox(el.formStatus, 'Enter a institute code first, then generate the install plan.', 'error');
        fields.schoolCode.focus();
        return;
    }

    fields.schoolCode.value = code;
    const tenantId = normalizeTenantId(fields.tenantId.value || `${code}_main`);
    fields.tenantId.value = tenantId;
    fields.branchCode.value = normalizeSchoolCode(fields.branchCode.value || 'MAIN');
    if (!fields.dbName.value.trim()) {
        fields.dbName.value = `school_${code.toLowerCase()}_db`;
    }
    if (!fields.dbHost.value.trim()) {
        fields.dbHost.value = fields.masterHost.value.trim() || '127.0.0.1';
    }
    if (!fields.dbPort.value.trim()) {
        fields.dbPort.value = fields.masterPort.value || '3306';
    }
    if (!fields.backendPort.value.trim()) {
        const existingPorts = state.schools.map((school) => Number(school.backend_port || 0)).filter(Boolean);
        let nextPort = 8001;
        while (existingPorts.includes(nextPort)) nextPort += 1;
        fields.backendPort.value = String(nextPort);
    }
    if (!fields.serviceName.value.trim()) {
        fields.serviceName.value = serviceNameForCode(code);
    }

    const publicHost = normalizeHost(fields.publicHost.value || window.location.host || '127.0.0.1:5173');
    const backendHost = normalizeHost(fields.backendHost.value || publicHost);
    const slug = codeSlug(code);
    if (!fields.hostnames.value.trim() && publicHost) {
        fields.hostnames.value = publicHost.split(':')[0];
    }
    const prefix = envPrefixForTenant(tenantId);
    if (!fields.dbUserEnv.value.trim() || fields.dbUserEnv.value === 'ERP_DB_USER') {
        fields.dbUserEnv.value = `${prefix}_DB_USER`;
    }
    if (!fields.dbPasswordEnv.value.trim() || fields.dbPasswordEnv.value === 'ERP_DB_PASSWORD') {
        fields.dbPasswordEnv.value = `${prefix}_DB_PASSWORD`;
    }
    fields.deployFolder.value = joinDeploymentPath(fields.baseDeployFolder.value, code);
    fields.frontendUrl.value = publicHost ? `https://${publicHost}/` : '';
    fields.backendUrl.value = backendHost ? `https://${backendHost}/api` : '';
    fields.proxyConfigPath.value = fields.proxyType.value === 'nginx'
        ? `/etc/nginx/sites-available/${slug}.conf`
        : `/etc/apache2/sites-available/${slug}.conf`;

    if (!fields.notes.value.trim()) {
        fields.notes.value = `Tenant plan generated for ${code}. Add ${fields.dbUserEnv.value} and ${fields.dbPasswordEnv.value} to the shared backend environment.`;
    }

    setBox(el.formStatus, `Tenant plan generated for ${escapeHtml(code)}. Review hostnames and DB env names, then Save Details.`, 'success');
}

function clearDeploymentFields() {
    fields.deployFolder.value = '';
    fields.frontendUrl.value = '';
    fields.backendUrl.value = '';
    fields.notes.value = '';
    setBox(el.formStatus, 'Deployment folder, URLs, and notes cleared.');
}

function validatePayload(payload) {
    if (!/^[a-z0-9_]+$/.test(payload.tenant_id)) {
        setBox(el.formStatus, 'Tenant ID can only include lowercase letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!/^[A-Za-z0-9_]+$/.test(payload.school_code)) {
        setBox(el.formStatus, 'Institute code can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!/^[A-Za-z0-9_]+$/.test(payload.db_name)) {
        setBox(el.formStatus, 'Database name can only include letters, numbers, and underscores.', 'error');
        return false;
    }
    if (!payload.school_name) {
        setBox(el.formStatus, 'Institute name is required.', 'error');
        return false;
    }
    if (!payload.hostnames.length) {
        setBox(el.formStatus, 'At least one tenant hostname is required.', 'error');
        return false;
    }
    if (!/^[A-Z_][A-Z0-9_]*$/.test(payload.db_user_env) || !/^[A-Z_][A-Z0-9_]*$/.test(payload.db_password_env)) {
        setBox(el.formStatus, 'DB env names must be valid uppercase environment variable names.', 'error');
        return false;
    }
    if (payload.admin_username && payload.admin_username.length < 3) {
        setBox(el.formStatus, 'ERP admin username must be at least 3 characters.', 'error');
        return false;
    }
    if (payload.admin_password && payload.admin_password.length < 8) {
        setBox(el.formStatus, 'ERP admin password must be at least 8 characters.', 'error');
        return false;
    }
    if (payload.backend_port && (payload.backend_port < 1 || payload.backend_port > 65535)) {
        setBox(el.formStatus, 'Backend port must be between 1 and 65535.', 'error');
        return false;
    }
    return true;
}

function resetForm() {
    state.selectedId = null;
    el.schoolForm.reset();
    fields.tenantId.value = '';
    fields.branchCode.value = 'MAIN';
    fields.isActive.checked = true;
    fields.dbPort.value = '3306';
    fields.dbUserEnv.value = 'ERP_DB_USER';
    fields.dbPasswordEnv.value = 'ERP_DB_PASSWORD';
    fields.hostnames.value = '';
    fields.backendPort.value = '';
    fields.serviceName.value = '';
    fields.proxyType.value = 'apache';
    fields.urlMode.value = 'subfolder';
    fields.deploymentMode.value = 'linux';
    fields.proxyConfigPath.value = '';
    fields.adminUsername.value = 'admin';
    fields.adminPassword.value = 'Admin@12345';
    el.formTitle.textContent = 'Add / Update Tenant';
    el.verifySelectedBtn.disabled = true;
    el.repairSelectedBtn.disabled = true;
    el.startSelectedBtn.disabled = true;
    el.stopSelectedBtn.disabled = true;
    el.restartSelectedBtn.disabled = true;
    el.logsSelectedBtn.disabled = true;
    el.urlTestSelectedBtn.disabled = true;
    el.backupSelectedBtn.disabled = true;
    el.dbBackupSelectedBtn.disabled = true;
    el.updateSelectedBtn.disabled = true;
    el.deleteSelectedBtn.disabled = true;
    setBox(el.formStatus, 'Enter tenant details for the shared backend registry, then Save Details.');
}

function fillForm(school) {
    state.selectedId = String(school.id || school.tenant_id || '');
    const isTenant = school.source === 'tenant_registry' || Boolean(school.tenant_id);
    fields.tenantId.value = school.tenant_id || normalizeTenantId(school.school_code || '');
    fields.branchCode.value = school.branch_code || 'MAIN';
    fields.schoolCode.value = school.school_code || '';
    fields.schoolName.value = school.school_name || school.display_name || '';
    fields.dbName.value = school.db_name || school.database_name || '';
    fields.dbHost.value = school.db_host || '';
    fields.dbPort.value = school.db_port || '';
    fields.dbUserEnv.value = school.db_user_env || 'ERP_DB_USER';
    fields.dbPasswordEnv.value = school.db_password_env || 'ERP_DB_PASSWORD';
    fields.hostnames.value = (school.hostnames || []).join(', ');
    fields.backendPort.value = school.backend_port || '';
    fields.serviceName.value = school.service_name || '';
    fields.proxyType.value = school.proxy_type || 'apache';
    fields.urlMode.value = school.url_mode || 'subfolder';
    fields.deploymentMode.value = school.deployment_mode || 'linux';
    fields.isActive.checked = isTenant ? school.status !== 'inactive' : Boolean(Number(school.is_active));
    fields.deployFolder.value = school.deploy_folder || '';
    fields.frontendUrl.value = school.frontend_url || '';
    fields.backendUrl.value = school.backend_url || '';
    fields.proxyConfigPath.value = school.proxy_config_path || '';
    fields.notes.value = school.notes || '';
    fields.adminUsername.value = 'admin';
    fields.adminPassword.value = '';
    el.formTitle.textContent = `Editing ${isTenant ? 'tenant' : 'institute'} ${school.school_code || school.tenant_id || 'record'}`;
    el.verifySelectedBtn.disabled = false;
    el.repairSelectedBtn.disabled = isTenant;
    el.startSelectedBtn.disabled = isTenant;
    el.stopSelectedBtn.disabled = isTenant;
    el.restartSelectedBtn.disabled = isTenant;
    el.logsSelectedBtn.disabled = isTenant;
    el.urlTestSelectedBtn.disabled = false;
    el.backupSelectedBtn.disabled = isTenant;
    el.dbBackupSelectedBtn.disabled = isTenant;
    el.updateSelectedBtn.disabled = isTenant;
    el.deleteSelectedBtn.disabled = Number(school.id) === 0;
    setBox(el.formStatus, `Selected ${escapeHtml(school.school_name || school.display_name || school.school_code || school.tenant_id)}.`, 'success');
}

function getFilteredSchools() {
    const query = state.search.trim().toLowerCase();
    if (!query) return state.schools;
    return state.schools.filter((school) => [
        school.tenant_id,
        school.school_code,
        school.branch_code,
        school.school_name,
        school.display_name,
        school.db_name,
        school.database_name,
        school.db_host,
        ...(school.hostnames || []),
        school.db_user_env,
        school.db_password_env,
        school.deploy_folder,
        school.frontend_url,
        school.backend_url,
        school.backend_port,
        school.service_name,
        school.installed_version,
        school.notes,
    ].some((value) => String(value || '').toLowerCase().includes(query)));
}

function renderMetrics() {
    const dbNames = new Set(state.schools.map((school) => school.db_name || school.database_name).filter(Boolean));
    el.metricSchools.textContent = String(state.schools.length);
    el.metricActive.textContent = String(state.schools.filter((school) => school.status ? school.status !== 'inactive' : Number(school.is_active)).length);
    el.metricDatabases.textContent = String(dbNames.size);
    el.metricFolders.textContent = String(new Set(state.schools.flatMap((school) => school.hostnames || []).filter(Boolean)).size);
}

function healthText(school) {
    if (!school.health) return '<span class="muted">Not loaded</span>';
    if (!school.health.reachable) {
        return `<span class="pill bad"><i class="ph ph-warning"></i> Failed</span><div class="muted">${escapeHtml(school.health.error || 'DB not reachable')}</div>`;
    }
    const frontend = school.frontend_health;
    const frontendLine = frontend?.checked
        ? `<div class="muted">Frontend: ${frontend.ok ? 'OK' : escapeHtml(frontend.error || 'Failed')}</div>`
        : '<div class="muted">Frontend: not checked</div>';
    return `<span class="pill active"><i class="ph ph-check"></i> DB Reachable</span>`
        + `<div class="muted">${Number(school.health.table_count || 0)} tables</div>`
        + frontendLine;
}

function serviceText(school) {
    const service = school.service || {};
    const active = service.active || 'not loaded';
    const tone = active === 'active' ? 'active' : active === 'failed' ? 'bad' : 'inactive';
    const process = school.backend_process_health || {};
    const processLine = process.checked
        ? `<div class="muted">Process: ${process.ok ? 'OK' : escapeHtml(process.error || 'Failed')}</div>`
        : '<div class="muted">Process: not checked</div>';
    return `<span class="pill ${tone}">${escapeHtml(active)}</span>`
        + `<div class="muted">${escapeHtml(school.service_name || 'No service')}</div>`
        + `${school.backend_port ? `<div class="muted">127.0.0.1:${Number(school.backend_port)}</div>` : ''}`
        + processLine;
}

function versionText(school) {
    const installed = school.installed_version || school.deployment_info?.installed_version || '';
    const current = state.sourceVersion || ERP_SOFTWARE_VERSION;
    const same = installed && current && installed === current;
    return `<span class="pill ${same ? 'active' : 'inactive'}">${escapeHtml(installed || 'Unknown')}</span>`
        + `<div class="muted">Current: ${escapeHtml(current || 'Unknown')}</div>`
        + `${school.last_updated_at ? `<div class="muted">${escapeHtml(String(school.last_updated_at))}</div>` : ''}`;
}

function renderSchools() {
    renderMetrics();
    const schools = getFilteredSchools();
    if (!schools.length) {
        el.schoolsBody.innerHTML = '<tr><td colspan="8" class="muted">No tenants found.</td></tr>';
        return;
    }

    el.schoolsBody.innerHTML = schools.map((school) => {
        const isTenant = school.source === 'tenant_registry' || Boolean(school.tenant_id);
        const rowId = String(school.id || school.tenant_id || '');
        const active = isTenant ? school.status !== 'inactive' : Boolean(Number(school.is_active));
        const isConfiguredFallback = Number(school.id) === 0 || school.source === 'db_config';
        const folder = school.deploy_folder || '';
        const frontendFolder = school.frontend_folder || school.deployment_info?.frontend_folder || (folder ? `${folder.replace(/[\\/]+$/g, '')}/frontend` : '');
        const backendFolder = school.backend_folder || school.deployment_info?.backend_folder || (folder ? `${folder.replace(/[\\/]+$/g, '')}/backend` : '');
        const urls = [school.frontend_url, school.backend_url].filter(Boolean).join('<br>');
        const hostnames = (school.hostnames || []).map(escapeHtml).join('<br>');
        const displayName = school.school_name || school.display_name || school.tenant_id || '';
        const dbName = school.db_name || school.database_name || '';
        return `
            <tr data-school-id="${escapeHtml(rowId)}">
                <td>
                    <div class="school-name">${escapeHtml(displayName)}</div>
                    <div class="muted">${escapeHtml(school.school_code || '')} / ${escapeHtml(school.branch_code || '')}</div>
                    <div class="muted">${isTenant ? `Tenant: ${escapeHtml(school.tenant_id)}` : `ID ${Number(school.id)}`}</div>
                </td>
                <td>
                    <strong>${escapeHtml(dbName)}</strong>
                    <div class="muted">${escapeHtml(school.db_host || 'master host')} ${school.db_port ? `:${Number(school.db_port)}` : ''}</div>
                    ${isTenant ? `<div class="muted">${escapeHtml(school.db_user_env || '')} / ${escapeHtml(school.db_password_env || '')}</div>` : ''}
                </td>
                <td>
                    <div>${isTenant ? `<strong>${hostnames || '<span class="muted">No hostnames</span>'}</strong>` : (folder ? escapeHtml(folder) : '<span class="muted">No folder saved</span>')}</div>
                    ${isTenant ? '<div class="muted">Shared backend via preserved Host header</div>' : `<div class="muted">Frontend: ${frontendFolder ? escapeHtml(frontendFolder) : 'Not set'}</div><div class="muted">Backend: ${backendFolder ? escapeHtml(backendFolder) : 'Not set'}</div>`}
                    <div class="muted">${urls || 'No URLs saved'}</div>
                    <div class="muted">${isTenant ? 'tenant_registry' : `${escapeHtml(school.deployment_mode || 'linux')} / ${escapeHtml(school.proxy_type || 'apache')} / ${escapeHtml(school.url_mode || 'subfolder')}`}</div>
                </td>
                <td>${serviceText(school)}</td>
                <td>${versionText(school)}</td>
                <td><span class="pill ${active ? 'active' : 'inactive'}">${active ? 'Active' : 'Inactive'}</span></td>
                <td>${healthText(school)}</td>
                <td>
                    <div class="row-actions">
                        <button class="btn-light" type="button" data-action="edit"><i class="ph ph-pencil"></i> Edit</button>
                        <button class="btn-green" type="button" data-action="verify"><i class="ph ph-shield-check"></i> Verify</button>
                        ${isTenant ? '' : '<button class="btn-amber" type="button" data-action="repair"><i class="ph ph-wrench"></i> Repair</button>'}
                        ${isTenant ? '' : '<button class="btn-green" type="button" data-action="start"><i class="ph ph-play"></i> Start</button>'}
                        ${isTenant ? '' : '<button class="btn-red" type="button" data-action="stop"><i class="ph ph-stop"></i> Stop</button>'}
                        ${isTenant ? '' : '<button class="btn-light" type="button" data-action="restart"><i class="ph ph-power"></i> Restart</button>'}
                        ${isTenant ? '' : '<button class="btn-light" type="button" data-action="logs"><i class="ph ph-list"></i> Logs</button>'}
                        <button class="btn-light" type="button" data-action="url-test"><i class="ph ph-globe"></i> URL</button>
                        ${isTenant ? '' : '<button class="btn-light" type="button" data-action="backups"><i class="ph ph-archive"></i> Backups</button>'}
                        ${isTenant ? '' : '<button class="btn-light" type="button" data-action="db-backup"><i class="ph ph-database"></i> DB Backup</button>'}
                        ${isTenant ? '' : '<button class="btn-dark" type="button" data-action="update"><i class="ph ph-upload-simple"></i> Update</button>'}
                        ${isConfiguredFallback ? '' : `<button class="${active ? 'btn-red' : 'btn-dark'}" type="button" data-action="toggle">${active ? 'Disable' : 'Enable'}</button>`}
                        ${isConfiguredFallback ? '' : '<button class="btn-red" type="button" data-action="delete"><i class="ph ph-trash"></i> Delete</button>'}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function loadSchools(includeHealth = state.includeHealth) {
    state.includeHealth = includeHealth;
    el.refreshBtn.disabled = true;
    el.healthBtn.disabled = true;
    try {
        const data = await api(`/tenants?include_health=${includeHealth ? 'true' : 'false'}`);
        state.schools = (data.tenants || []).map((tenant) => ({
            ...tenant,
            school_name: tenant.display_name,
            db_name: tenant.database_name,
        }));
        state.sourceVersion = data.source_version || ERP_SOFTWARE_VERSION;
        renderSchools();
        const modeNote = data.multi_tenant_mode ? ' Multi-tenant mode is ON.' : ' Multi-tenant mode is currently OFF.';
        const pathNote = data.registry_path ? ` Registry: ${escapeHtml(data.registry_path)}.` : '';
        setBox(el.formStatus, `Loaded ${state.schools.length} tenant record(s).${modeNote}${pathNote}`, data.multi_tenant_mode ? 'success' : '');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Unable to load tenants'), 'error');
        if (/password|required|401/i.test(error.message || '')) showLogin(true);
    } finally {
        el.refreshBtn.disabled = false;
        el.healthBtn.disabled = false;
    }
}

async function provisionSchool() {
    const payload = buildPayload();
    if (!validatePayload(payload)) return;
    el.provisionBtn.disabled = true;
    el.saveBtn.disabled = true;
    setBox(el.formStatus, 'Installing new institute ERP: creating DB, importing schema, saving deployment details, and preparing admin account...');
    try {
        const data = await api('/schools/provision', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        setBox(el.formStatus, `${escapeHtml(data.message || 'Institute ERP created.')}${formatDeploymentResult(data.deployment)}`, data.verification_passed ? 'success' : 'error');
        await loadSchools(true);
        const saved = state.schools.find((school) => String(school.id) === String(data.school_id));
        if (saved) fillForm(saved);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Create ERP failed'), 'error');
    } finally {
        el.provisionBtn.disabled = false;
        el.saveBtn.disabled = false;
    }
}

async function saveSchool() {
    const payload = buildPayload();
    if (!validatePayload(payload)) return;
    el.saveBtn.disabled = true;
    setBox(el.formStatus, 'Saving tenant registry entry...');
    try {
        const data = await api('/tenants', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        setBox(el.formStatus, `${escapeHtml(data.message || 'Tenant saved.')} Registry: ${escapeHtml(data.registry_path || '')}`, 'success');
        await loadSchools(state.includeHealth);
        const saved = state.schools.find((school) => String(school.tenant_id) === String(data.tenant_id));
        if (saved) fillForm(saved);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Save failed'), 'error');
    } finally {
        el.saveBtn.disabled = false;
    }
}

function renderReport(school, data) {
    const health = data.health || {};
    const missingTables = data.missing_tables_after || data.missing_tables_before || [];
    el.reportTitle.textContent = `${school.school_code || school.tenant_id || school.id} - ${data.message || 'Database report'}`;
    el.reportReachable.textContent = health.reachable ? 'YES' : 'NO';
    el.reportTables.textContent = String(health.table_count ?? '-');
    el.reportMissingTables.textContent = String(Array.isArray(missingTables) ? missingTables.length : 0);
    el.reportVerification.textContent = data.verification_passed ? 'PASSED' : 'CHECK';
    renderLogs(data.logs || []);
}

function renderLogs(logs) {
    if (!Array.isArray(logs) || !logs.length) {
        el.reportLogs.innerHTML = '<div class="log-item warn"><div class="log-stage">Info</div><div class="log-message">No repair logs were returned.</div></div>';
        return;
    }

    el.reportLogs.innerHTML = logs.map((entry) => {
        const message = entry.message || '';
        const tone = /failed|error|missing|not/i.test(message)
            ? 'bad'
            : /created|saved|verified|completed|ensured|passed/i.test(message)
                ? 'good'
                : 'warn';
        return `
            <div class="log-item ${tone}">
                <div class="log-stage">${escapeHtml(entry.stage || 'step')}</div>
                <div class="log-message">${escapeHtml(message)}</div>
            </div>
        `;
    }).join('');
}

async function runSchoolAction(schoolId, action) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    const isTenant = school.source === 'tenant_registry' || Boolean(school.tenant_id);
    if (isTenant) {
        if (action !== 'verify') {
            setBox(el.formStatus, 'Registry tenants use the shared backend. Repair/start/stop belong to the shared backend service, not one tenant.', 'error');
            return;
        }
        setBox(el.formStatus, `Verifying tenant ${escapeHtml(school.tenant_id)} database...`);
        try {
            const data = await api(`/tenants/${encodeURIComponent(school.tenant_id)}/verify`, { method: 'POST' });
            renderReport(school, data);
            setBox(el.formStatus, `Tenant ${escapeHtml(school.tenant_id)} verification completed.`, data.verification_passed ? 'success' : 'error');
            await loadSchools(state.includeHealth);
        } catch (error) {
            setBox(el.formStatus, escapeHtml(error.message || 'Tenant verification failed'), 'error');
        }
        return;
    }
    setBox(el.formStatus, `${action === 'repair' ? 'Repairing' : 'Verifying'} ${escapeHtml(school.school_code)} database...`);
    try {
        const data = await api(`/schools/${schoolId}/${action}`, { method: 'POST' });
        renderReport(school, data);
        setBox(el.formStatus, `${escapeHtml(school.school_code)} database ${action === 'repair' ? 'repair' : 'verification'} completed.`, data.verification_passed ? 'success' : 'error');
        await loadSchools(state.includeHealth);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || `${action} failed`), 'error');
    }
}

async function runServiceAction(schoolId, action = 'restart') {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    setBox(el.formStatus, `${action} backend service for ${escapeHtml(school.school_code)}...`);
    try {
        const data = await api(`/schools/${schoolId}/service/${action}`, { method: 'POST' });
        renderLogs([
            { stage: 'service', message: `${data.service?.service_name || school.service_name}: ${data.service?.active || 'unknown'}` },
            { stage: 'systemctl', message: data.result?.stdout || data.result?.stderr || `${action} completed` },
        ]);
        setBox(el.formStatus, `${escapeHtml(school.school_code)} backend ${action} completed.`, data.status === 'success' ? 'success' : 'error');
        await loadSchools(true);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || `${action} failed`), 'error');
    }
}

async function loadServiceLogs(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    setBox(el.formStatus, `Loading backend logs for ${escapeHtml(school.school_code)}...`);
    try {
        const data = await api(`/schools/${schoolId}/service/logs?lines=160`);
        el.reportTitle.textContent = `${school.school_code || school.id} - Backend Logs`;
        renderLogs(String(data.logs || 'No logs returned').split('\n').slice(-160).map((line) => ({ stage: data.service_name || 'journalctl', message: line })));
        setBox(el.formStatus, `Loaded backend logs for ${escapeHtml(school.school_code)}.`, data.status === 'success' ? 'success' : 'error');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Log load failed'), 'error');
    }
}

async function updateSchoolApp(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    if (!window.confirm(`Update ${school.school_code} from the current source files?\n\nA backup of the deployment folder will be created first.`)) return;
    setBox(el.formStatus, `Updating ${escapeHtml(school.school_code)} app files and metadata...`);
    try {
        const data = await api(`/schools/${schoolId}/update-app`, { method: 'POST' });
        renderLogs([
            { stage: 'backup', message: data.backup_path || 'No existing folder backup was needed' },
            { stage: 'version', message: `Installed ${data.source_version || state.sourceVersion}` },
            { stage: 'deployment', message: data.deployment?.root || 'Deployment files refreshed' },
        ]);
        setBox(el.formStatus, `${escapeHtml(school.school_code)} updated.`, 'success');
        await loadSchools(true);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Update failed'), 'error');
    }
}

async function runBulkAction(action) {
    const labels = {
        'bulk-update': 'update all deployed schools',
        'bulk-repair': 'repair all school databases',
        'bulk-health': 'check health for all schools',
        'bulk-update-outdated': 'update only outdated schools',
        'bulk-restart-stopped': 'restart only stopped backends',
    };
    const label = labels[action] || action;
    if (!window.confirm(`Run ${label}?`)) return;
    setBox(el.formStatus, `Running ${label}...`);
    try {
        const data = await api(`/schools/${action}`, { method: 'POST' });
        if (action === 'bulk-health') {
            const summary = data.summary || {};
            renderLogs([
                { stage: 'schools', message: `${summary.schools || 0} schools checked` },
                { stage: 'database', message: `${summary.db_ok || 0} database(s) reachable` },
                { stage: 'service', message: `${summary.backend_service_ok || 0} backend service(s) active` },
                { stage: 'process', message: `${summary.backend_process_ok || 0} backend process health check(s) OK` },
                { stage: 'frontend', message: `${summary.frontend_ok || 0} frontend URL(s) OK` },
                { stage: 'version', message: `${summary.version_current || 0} deployment(s) on current version` },
            ]);
            state.schools = data.schools || [];
            state.sourceVersion = data.source_version || state.sourceVersion;
            renderSchools();
        } else {
            renderLogs((data.results || []).map((item) => ({
                stage: `${item.school_id || 'school'}`,
                message: item.message || item.status || 'Completed',
            })));
            await loadSchools(true);
        }
        setBox(el.formStatus, `${label} completed.`, 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || `${label} failed`), 'error');
    }
}

async function loadAuditLog() {
    setBox(el.formStatus, 'Loading company admin audit log...');
    try {
        const data = await api('/audit?limit=120');
        renderLogs((data.logs || []).map((item) => ({
            stage: `${item.action || 'action'} ${item.school_code || ''}`,
            message: `${item.status || ''} ${item.message || ''} ${item.created_at || ''}`,
        })));
        setBox(el.formStatus, 'Audit log loaded.', 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Audit log failed'), 'error');
    }
}

async function reloadProxy() {
    const proxyType = fields.proxyType.value || 'apache';
    setBox(el.formStatus, `Reloading ${proxyType} proxy...`);
    try {
        const data = await api(`/proxy/reload?proxy_type=${encodeURIComponent(proxyType)}`, { method: 'POST' });
        renderLogs([{ stage: 'proxy', message: data.result?.stdout || data.result?.stderr || `${proxyType} reload completed` }]);
        setBox(el.formStatus, `${proxyType} proxy reload completed.`, data.status === 'success' ? 'success' : 'error');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Proxy reload failed'), 'error');
    }
}

async function runReadiness() {
    setBox(el.formStatus, 'Checking server readiness...');
    try {
        const data = await api('/readiness');
        renderLogs([
            { stage: 'mode', message: data.mode || 'unknown' },
            ...(data.commands || []).map((item) => ({ stage: item.name, message: item.found ? `${item.path} ${item.version || ''}` : 'Missing' })),
            ...(data.paths || []).map((item) => ({ stage: item.path, message: `readable=${Boolean(item.readable)} writable=${Boolean(item.writable)}` })),
        ]);
        setBox(el.formStatus, 'Server readiness check completed.', 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Readiness check failed'), 'error');
    }
}

async function runDryPreview() {
    const payload = buildPayload();
    if (!validatePayload(payload)) return;
    setBox(el.formStatus, 'Building dry-run deployment preview...');
    try {
        const data = await api('/schools/dry-run', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        const preview = data.preview || {};
        renderLogs([
            { stage: 'mode', message: preview.mode || '' },
            { stage: 'database', message: preview.db_name || '' },
            { stage: 'backend_port', message: `${preview.backend_port || ''} available=${preview.port_available?.available ?? 'not checked'}` },
            { stage: 'deploy_folder', message: preview.deploy_folder || '' },
            { stage: 'frontend_folder', message: preview.frontend_folder || '' },
            { stage: 'backend_folder', message: preview.backend_folder || '' },
            { stage: 'service', message: preview.service_name || '' },
            { stage: 'proxy', message: preview.proxy_config_path || '' },
            ...(preview.steps || []).map((step) => ({ stage: 'step', message: step })),
        ]);
        setBox(el.formStatus, 'Dry-run preview ready.', 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Preview failed'), 'error');
    }
}

async function runUrlTest(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    if (school.source === 'tenant_registry' || school.tenant_id) {
        renderLogs([
            { stage: 'hostnames', message: (school.hostnames || []).join(', ') || 'No hostnames configured' },
            { stage: 'frontend', message: school.frontend_url || 'No frontend URL saved' },
            { stage: 'backend', message: 'Shared backend must receive the tenant frontend Host header through the proxy.' },
            { stage: 'apache', message: 'Use ProxyPreserveHost On for /api.' },
        ]);
        setBox(el.formStatus, `Tenant URL checklist loaded for ${escapeHtml(school.tenant_id)}.`, 'success');
        return;
    }
    setBox(el.formStatus, `Testing URLs for ${escapeHtml(school.school_code)}...`);
    try {
        const data = await api(`/schools/${schoolId}/url-test`);
        renderLogs([
            { stage: 'frontend', message: data.frontend?.ok ? `OK ${data.frontend.status || ''}` : data.frontend?.error || 'Failed' },
            { stage: 'backend_url', message: data.backend?.ok ? `OK ${data.backend.status || ''}` : data.backend?.error || 'Failed' },
            { stage: 'backend_process', message: data.backend_process?.ok ? `OK ${data.backend_process.url}` : data.backend_process?.error || 'Failed' },
            { stage: 'ssl', message: data.ssl?.ok ? `OK ${data.ssl.not_after || ''}` : data.ssl?.error || 'Failed' },
            { stage: 'certbot', message: data.certbot_command || '' },
        ]);
        setBox(el.formStatus, `${escapeHtml(school.school_code)} URL test completed.`, 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'URL test failed'), 'error');
    }
}

async function loadBackups(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    setBox(el.formStatus, `Loading backups for ${escapeHtml(school.school_code)}...`);
    try {
        const data = await api(`/schools/${schoolId}/backups`);
        renderLogs([
            ...(data.folder_backups || []).slice(0, 20).map((item) => ({ stage: 'folder backup', message: item.path })),
            ...(data.db_backups || []).slice(0, 20).map((item) => ({ stage: 'db backup', message: item.path })),
        ]);
        setBox(el.formStatus, `Loaded backups for ${escapeHtml(school.school_code)}.`, 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Backup list failed'), 'error');
    }
}

async function loadEmergencyBackups() {
    setBox(el.formStatus, 'Loading company-only encrypted emergency backups...');
    try {
        const [vault, keyPayload] = await Promise.all([
            api('/emergency-backups'),
            api('/emergency-backups/key'),
        ]);
        const key = keyPayload.key || {};
        const backups = vault.backups || [];
        el.reportTitle.textContent = 'Company Emergency Backup Vault';
        el.reportReachable.textContent = 'COMPANY';
        el.reportTables.textContent = String(backups.length);
        el.reportMissingTables.textContent = '0';
        el.reportVerification.textContent = key.algorithm || 'AES';
        renderLogs([
            { stage: 'AES key', message: key.key_base64 || 'Key unavailable' },
            { stage: 'Key SHA256', message: key.key_sha256 || '' },
            { stage: 'Key file', message: key.key_file || '' },
            ...backups.slice(0, 30).map((item) => ({
                stage: 'encrypted backup',
                message: `${item.file_name || item.path || ''} | ${item.reason || ''} | rows ${item.row_count ?? '-'} | ${item.created_at || ''}`,
            })),
        ]);
        setBox(el.formStatus, 'Company-only AES emergency backup key loaded. Do not share it with institute admins.', 'success');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Emergency backup vault failed'), 'error');
    }
}

async function createDbBackup(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    setBox(el.formStatus, `Creating database backup for ${escapeHtml(school.school_code)}...`);
    try {
        const data = await api(`/schools/${schoolId}/db-backup`, { method: 'POST' });
        renderLogs([{ stage: 'db backup', message: data.ok ? data.path : data.error || 'Backup failed' }]);
        setBox(el.formStatus, data.ok ? 'Database backup created.' : 'Database backup failed.', data.ok ? 'success' : 'error');
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'DB backup failed'), 'error');
    }
}

async function toggleSchool(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    const isTenant = school.source === 'tenant_registry' || Boolean(school.tenant_id);
    const nextActive = isTenant ? school.status === 'inactive' : !Boolean(Number(school.is_active));
    try {
        const path = isTenant
            ? `/tenants/${encodeURIComponent(school.tenant_id)}/active?is_active=${nextActive ? 'true' : 'false'}`
            : `/schools/${schoolId}/active?is_active=${nextActive ? 'true' : 'false'}`;
        await api(path, { method: 'POST' });
        await loadSchools(state.includeHealth);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Status update failed'), 'error');
    }
}

async function deleteSchool(schoolId) {
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    const isTenant = school.source === 'tenant_registry' || Boolean(school.tenant_id);
    const label = `${school.school_code || school.tenant_id || school.id} / ${school.db_name || school.database_name || ''}`;
    if (!window.confirm(`Delete ${label} from Company Admin registry?\n\nThis does not drop the physical MySQL database.`)) return;
    try {
        const path = isTenant ? `/tenants/${encodeURIComponent(school.tenant_id)}` : `/schools/${schoolId}`;
        const data = await api(path, { method: 'DELETE' });
        setBox(el.formStatus, escapeHtml(data.message || 'Registry entry deleted.'), 'success');
        resetForm();
        await loadSchools(state.includeHealth);
    } catch (error) {
        setBox(el.formStatus, escapeHtml(error.message || 'Delete failed'), 'error');
    }
}

el.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBox(el.loginStatus, 'Checking company admin password...');
    try {
        await unlock(el.loginPassword.value);
        setBox(el.loginStatus, 'Access granted.', 'success');
    } catch (error) {
        setBox(el.loginStatus, escapeHtml(error.message || 'Invalid password'), 'error');
    }
});

el.schoolForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveSchool();
});

el.generateInstallBtn.addEventListener('click', generateInstallPlan);
el.clearDeploymentBtn.addEventListener('click', clearDeploymentFields);

fields.schoolCode.addEventListener('blur', () => {
    const normalized = normalizeSchoolCode(fields.schoolCode.value);
    if (normalized && normalized !== fields.schoolCode.value) {
        fields.schoolCode.value = normalized;
    }
});

fields.tenantId.addEventListener('blur', () => {
    const normalized = normalizeTenantId(fields.tenantId.value || `${fields.schoolCode.value}_main`);
    if (normalized) fields.tenantId.value = normalized;
});

fields.branchCode.addEventListener('blur', () => {
    const normalized = normalizeSchoolCode(fields.branchCode.value || 'MAIN');
    fields.branchCode.value = normalized || 'MAIN';
});

[fields.dbUserEnv, fields.dbPasswordEnv].forEach((input) => {
    input.addEventListener('blur', () => {
        input.value = normalizeEnvName(input.value || input.placeholder || 'ERP_DB_USER');
    });
});

el.masterDbForm.addEventListener('submit', (event) => {
    event.preventDefault();
    testMasterConfig(true);
});

el.testMasterBtn.addEventListener('click', () => testMasterConfig(false));
el.provisionBtn.addEventListener('click', provisionSchool);
el.refreshBtn.addEventListener('click', () => { refreshOperations(); loadSchools(state.includeHealth); });
el.readinessBtn.addEventListener('click', runReadiness);
el.dryRunBtn.addEventListener('click', runDryPreview);
el.bulkHealthBtn.addEventListener('click', () => runBulkAction('bulk-health'));
el.bulkUpdateBtn.addEventListener('click', () => runBulkAction('bulk-update'));
el.bulkRepairBtn.addEventListener('click', () => runBulkAction('bulk-repair'));
el.bulkOutdatedBtn.addEventListener('click', () => runBulkAction('bulk-update-outdated'));
el.bulkStoppedBtn.addEventListener('click', () => runBulkAction('bulk-restart-stopped'));
el.reloadProxyBtn.addEventListener('click', reloadProxy);
el.auditBtn.addEventListener('click', loadAuditLog);
el.emergencyBackupBtn.addEventListener('click', loadEmergencyBackups);
el.healthBtn.addEventListener('click', () => loadSchools(true));
el.newBtn.addEventListener('click', resetForm);
el.lockBtn.addEventListener('click', async () => {
    try { await api('/logout', { method: 'POST' }); }
    catch (error) { setBox(el.formStatus, escapeHtml(`Could not end the server session: ${error.message}`), 'error'); return; }
    state.password = '';
    sessionStorage.removeItem(STORAGE_KEY);
    lockOperations();
    showLogin(true);
});

el.verifySelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runSchoolAction(state.selectedId, 'verify');
});

el.repairSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runSchoolAction(state.selectedId, 'repair');
});

el.startSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runServiceAction(state.selectedId, 'start');
});

el.stopSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runServiceAction(state.selectedId, 'stop');
});

el.restartSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runServiceAction(state.selectedId, 'restart');
});

el.logsSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) loadServiceLogs(state.selectedId);
});

el.urlTestSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) runUrlTest(state.selectedId);
});

el.backupSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) loadBackups(state.selectedId);
});

el.dbBackupSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) createDbBackup(state.selectedId);
});

el.updateSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) updateSchoolApp(state.selectedId);
});

el.deleteSelectedBtn.addEventListener('click', () => {
    if (state.selectedId !== null) deleteSchool(state.selectedId);
});

el.searchInput.addEventListener('input', () => {
    state.search = el.searchInput.value;
    renderSchools();
});

el.schoolsBody.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    const row = event.target.closest('tr[data-school-id]');
    if (!button || !row) return;
    const schoolId = row.dataset.schoolId;
    const school = state.schools.find((item) => String(item.id || item.tenant_id) === String(schoolId));
    if (!school) return;
    const action = button.dataset.action;
    if (action === 'edit') fillForm(school);
    if (action === 'verify') runSchoolAction(schoolId, 'verify');
    if (action === 'repair') runSchoolAction(schoolId, 'repair');
    if (action === 'start') runServiceAction(schoolId, 'start');
    if (action === 'stop') runServiceAction(schoolId, 'stop');
    if (action === 'restart') runServiceAction(schoolId, 'restart');
    if (action === 'logs') loadServiceLogs(schoolId);
    if (action === 'url-test') runUrlTest(schoolId);
    if (action === 'backups') loadBackups(schoolId);
    if (action === 'db-backup') createDbBackup(schoolId);
    if (action === 'update') updateSchoolApp(schoolId);
    if (action === 'toggle') toggleSchool(schoolId);
    if (action === 'delete') deleteSchool(schoolId);
});

document.addEventListener('DOMContentLoaded', async () => {
    resetForm();
    try {
        if (state.password) { await unlock(state.password); return; }
        await api('/session');
        sessionStorage.removeItem(STORAGE_KEY);
        state.password = '';
        showLogin(false);
        await initializeOperations(api);
        await loadCompanyLoginBranding(api);
        await loadMasterConfig();
        await loadSchools(false);
    } catch {
        if (state.password) {
            try {
                await unlock(state.password);
            } catch {
                sessionStorage.removeItem(STORAGE_KEY);
                state.password = '';
                showLogin(true);
            }
        } else {
            showLogin(true);
        }
    }
});
