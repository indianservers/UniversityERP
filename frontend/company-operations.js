const $ = id => document.getElementById(id);
const number = value => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value || 0);
const date = value => value ? new Date(value).toLocaleString() : '—';
function node(tag, text = '', className = '') {
    const el = document.createElement(tag); el.textContent = text; el.className = className; return el;
}
function tag(status) { return node('span', status.replaceAll('_',' '), `ops-tag ${status}`); }
let api, snapshot, selectedAction, loading = false, generation = 0;
const names = { pause: 'Pause subscription', resume: 'Resume subscription', extend_trial: 'Extend trial', activate: 'Activate ongoing subscription' };

export async function refreshOperations() {
    if (!api || loading) return;
    loading = true; $('opsRefresh').disabled = true;
    const currentGeneration = generation;
    $('opsStatus').textContent = 'Loading school operations…';
    try {
        const result = await api('/operations');
        if (generation !== currentGeneration) return;
        snapshot = result;
        $('companyOperations').hidden = false;
        $('companyIdentity').textContent = `${snapshot.owner_email} · Owner`;
        $('opsMetrics').replaceChildren(...[
            ['School clients', snapshot.summary.schools], ['Awaiting approval', snapshot.summary.pending],
            ['Access enabled', snapshot.summary.active], ['Paused', snapshot.summary.paused],
            ['Expired trials', snapshot.summary.expired], ['Monthly API requests', snapshot.summary.monthly_requests],
        ].map(([label, value]) => { const el = node('article'); el.append(node('span', label), node('strong', number(value))); return el; }));
        $('opsPendingCount').textContent = `(${number(snapshot.summary.pending)} pending)`;
        renderApplications(); renderSchools(); renderHistory();
        $('opsStatus').textContent = `Updated ${date(snapshot.updated_at)}${snapshot.multi_tenant_mode ? '' : ' · Multi-tenant mode is OFF; trial approvals require it to be enabled.'}`;
    } catch (error) { $('opsStatus').textContent = error.message; }
    finally { loading = false; $('opsRefresh').disabled = false; }
}

function renderApplications() {
    if (!snapshot) return;
    const filter = $('opsApplicationFilter').value;
    const applications = snapshot.applications.filter(a => filter === 'all' || a.status === filter);
    $('opsApplications').replaceChildren();
    if (!applications.length) $('opsApplications').append(node('p', 'No applications in this view.', 'muted'));
    for (const item of applications) {
        const card = node('article', '', 'ops-application');
        card.append(tag(item.status), node('h3', item.college), node('p', `${item.contact} · ${item.email}`), node('p', `${item.phone} · ${item.city}`, 'muted'), node('p', `Applied ${date(item.created_at)}`, 'muted'));
        if (item.notes) card.append(node('p', item.notes));
        const link = node('a', 'Open platform review workspace ↗');
        link.href = '/platform/index.html'; card.append(link);
        if (item.tenant_id) card.append(node('p', `School ID: ${item.tenant_id}`, 'muted'));
        $('opsApplications').append(card);
    }
}

function renderSchools() {
    if (!snapshot) return;
    const search = $('opsSearch').value.trim().toLowerCase(), status = $('opsSchoolFilter').value;
    const schools = snapshot.schools.filter(s => (status === 'all' || s.status === status) &&
        [s.name, s.id, ...s.hostnames, s.contact?.email, s.contact?.contact].join(' ').toLowerCase().includes(search));
    $('opsSchools').replaceChildren();
    for (const school of schools) {
        const row = node('tr'), u = school.usage;
        const identity = node('td'); identity.append(node('strong', school.name), node('small', school.hostnames.join(', ') || school.id));
        if (school.contact) identity.append(node('small', `${school.contact.contact} · ${school.contact.email}`));
        const lifecycle = node('td'); lifecycle.append(tag(school.status), node('small', school.access_enabled ? 'Access enabled' : 'Access blocked'));
        if (school.subscription === 'trial') lifecycle.append(node('small', `Trial ends ${date(school.trial_expires_at)}`));
        if (school.pause_reason) lifecycle.append(node('small', school.pause_reason));
        const pack = node('td'); pack.append(node('strong', school.pack), node('small', school.quota === null ? 'Allowance not configured' : `${number(u.month)} / ${number(school.quota)} monthly requests`));
        if (school.billing) pack.append(node('small', school.billing.estimated_monthly_inr == null ? 'Monthly quote required' : `${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(school.billing.estimated_monthly_inr)} estimated this month`));
        const traffic = node('td', `${number(u.today)} / ${number(u.week)} / ${number(u.month)}`);
        traffic.append(node('small', `Last API activity ${date(u.last_api_at ? u.last_api_at + 'Z' : null)} (hour bucket)`));
        const health = node('td', `${number(u.errors)} server errors`);
        health.append(node('small', u.month ? `${number(u.duration_ms / u.month)} ms avg. response` : 'Response time: no data'), node('small', `${number(u.outbound / 1048576)} MB API data sent`));
        const check = node('small', school.health); health.append(check);
        const actions = node('td'), group = node('div', '', 'actions');
        const statistics = node('a', 'School statistics ↗', 'btn-light'); statistics.href = 'platform/index.html#statistics?' + new URLSearchParams({school:school.id}); group.append(statistics);
        const usage = node('a', 'Usage & pack', 'btn-light'); usage.href = `Usage.html?${new URLSearchParams({ company: '1', school: school.id })}`; group.append(usage);
        const add = (text, handler, className = 'btn-light') => { const b = node('button', text, className); b.type = 'button'; b.addEventListener('click', handler); group.append(b); return b; };
        add(school.status === 'paused' ? 'Resume' : 'Pause', () => openAction(school, school.status === 'paused' ? 'resume' : 'pause'), school.status === 'paused' ? 'btn-green' : 'btn-amber');
        if (school.subscription === 'trial') {
            add('Extend trial', () => openAction(school, 'extend_trial'));
            add('Activate ongoing', () => openAction(school, 'activate'));
        }
        const verify = add('Check database', async () => {
            verify.disabled = true; check.textContent = 'Checking database…';
            try {
                const result = await api(`/tenants/${encodeURIComponent(school.id)}/verify`, { method: 'POST' });
                school.health = result.verification_passed ? 'Database verified' : result.health?.reachable ? 'Database reachable; repair needed' : 'Database unavailable';
                check.textContent = school.health;
            } catch (error) { check.textContent = error.message; }
            finally { verify.disabled = false; }
        });
        actions.append(group); row.append(identity, lifecycle, pack, traffic, health, actions); $('opsSchools').append(row);
    }
    if (!schools.length) { const row = node('tr'), cell = node('td', 'No school clients match this view. Approved applications appear here after provisioning.'); cell.colSpan = 6; row.append(cell); $('opsSchools').append(row); }
}

function renderHistory() {
    $('opsHistory').replaceChildren(...snapshot.history.map(item => {
        let details = {}; try { details = JSON.parse(item.details); } catch { /* Preserve the audit row even if old metadata cannot be parsed. */ }
        const entry = node('div', '', 'ops-history-item');
        entry.append(node('strong', `${names[item.action] || item.action} · ${item.school}`), node('small', `${date(item.at * 1000)} · ${item.actor}`), node('div', details.reason || ''));
        return entry;
    }));
    if (!snapshot.history.length) $('opsHistory').append(node('p', 'No subscription changes recorded yet.', 'muted'));
}

function openAction(school, action) {
    selectedAction = { school, action };
    $('opsActionTitle').textContent = `${names[action]} · ${school.name}`;
    $('opsActionDescription').textContent = action === 'pause' ? 'School access will be blocked. Data is preserved; trial dates continue running.' : action === 'resume' ? 'The pause will be removed. Expired trials and administratively disabled schools will remain blocked.' : action === 'activate' ? 'Remove trial-only expiry and mark the subscription ongoing. The selected pack remains unchanged. No payment is recorded or collected; an existing pause remains in effect.' : 'Add days to the later of the current expiry or today. An existing pause remains in effect.';
    $('opsTrialDaysControl').hidden = action !== 'extend_trial';
    $('opsReason').value = ''; $('opsActionStatus').textContent = ''; $('opsActionDialog').showModal();
}

export function initializeOperations(client) {
    if (api) return refreshOperations();
    api = client;
    $('opsRefresh').addEventListener('click', refreshOperations);
    $('opsApplicationFilter').addEventListener('change', renderApplications);
    $('opsSearch').addEventListener('input', renderSchools);
    $('opsSchoolFilter').addEventListener('change', renderSchools);
    $('opsCancel').addEventListener('click', () => $('opsActionDialog').close());
    const clearCredentials = () => { $('opsCredentials').textContent = ''; };
    $('opsCredentialsDialog').addEventListener('close', clearCredentials);
    $('opsCloseCredentials').addEventListener('click', () => $('opsCredentialsDialog').close());
    $('opsActionForm').addEventListener('submit', async event => {
        event.preventDefault();
        if (!selectedAction) return;
        const { school, action } = selectedAction;
        $('opsConfirm').disabled = true; $('opsCancel').disabled = true; $('opsActionStatus').textContent = 'Saving…';
        try {
            const result = await api(`/operations/schools/${encodeURIComponent(school.id)}/subscription`, { method: 'POST', body: JSON.stringify({ action, reason: $('opsReason').value.trim(), trial_days: Number($('opsTrialDays').value) }) });
            $('opsActionDialog').close(); await refreshOperations();
            $('opsStatus').textContent = `${school.name}: ${result.status}. Access ${result.access_enabled ? 'enabled' : 'blocked'}. ${result.message}`;
        } catch (error) { $('opsActionStatus').textContent = error.message; }
        finally { $('opsConfirm').disabled = false; $('opsCancel').disabled = false; }
    });
    return refreshOperations();
}

export function lockOperations() {
    generation++;
    snapshot = null; selectedAction = null;
    $('companyOperations').hidden = true;
    $('opsCredentials').textContent = '';
    $('opsCredentialsDialog').close(); $('opsActionDialog').close();
    for (const id of ['opsApplications', 'opsSchools', 'opsHistory', 'opsMetrics']) $(id).replaceChildren();
}
