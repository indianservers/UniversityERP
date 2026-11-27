import { apiClient, showToast } from './common/common.js';

const $ = (id) => document.getElementById(id);
const state = {
  actions: [],
  selected: null,
  preview: null,
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function setStatus(text) {
  $('status').textContent = text || '';
}

function groupByCategory(actions) {
  return actions.reduce((groups, action) => {
    const category = action.category || 'Other';
    if (!groups[category]) groups[category] = [];
    groups[category].push(action);
    return groups;
  }, {});
}

function renderActions() {
  const groups = groupByCategory(state.actions);
  $('actionsRoot').innerHTML = Object.entries(groups).map(([category, actions]) => `
    <section class="arc-category">
      <h2>${esc(category)}</h2>
      <div class="arc-grid">
        ${actions.map((action) => `
          <article class="reset-card ${esc(action.color || 'gray')}">
            <header>
              <div class="reset-icon"><i class="${esc(action.icon || 'ph ph-trash')}"></i></div>
              <div>
                <h3>${esc(action.title)}</h3>
                <div class="reset-meta">
                  <span class="reset-chip"><i class="ph ph-table"></i> ${Number(action.table_count || 0)} tables</span>
                  <span class="reset-chip"><i class="ph ph-keyboard"></i> ${esc(action.confirmation)}</span>
                </div>
              </div>
            </header>
            <p>${esc(action.impact)}</p>
            <footer>
              <button class="arc-btn" type="button" data-preview="${esc(action.key)}"><i class="ph ph-eye"></i> Preview</button>
              <button class="arc-btn execute" type="button" data-execute="${esc(action.key)}"><i class="ph ph-warning"></i> Reset</button>
            </footer>
          </article>
        `).join('')}
      </div>
    </section>
  `).join('');
}

function renderPreview(preview) {
  const tables = preview?.tables || [];
  $('previewPanel').innerHTML = `
    <div class="preview-summary">
      <div class="preview-kpi"><span>Tables Found</span><strong>${tables.filter((item) => item.exists).length}</strong></div>
      <div class="preview-kpi"><span>Rows Affected</span><strong>${Number(preview?.total_rows || 0)}</strong></div>
    </div>
    <div class="table-list">
      ${tables.length ? tables.map((item) => `
        <div class="table-row ${item.exists ? '' : 'missing'}">
          <strong>${esc(item.label || item.table)}</strong>
          <span>${item.exists ? Number(item.count || 0) : 'missing'}</span>
        </div>
      `).join('') : '<div class="table-row"><strong>No preview selected.</strong><span>-</span></div>'}
    </div>
  `;
}

function renderAudit(items = []) {
  $('auditList').innerHTML = items.length ? items.map((item) => `
    <div class="audit-row">
      <strong>${esc(item.action_title)}</strong>
      <span>${esc(item.executed_at || '')}</span>
    </div>
  `).join('') : '<div class="audit-row"><strong>No reset history.</strong><span>-</span></div>';
}

async function loadActions() {
  setStatus('Loading reset actions...');
  const result = await apiClient.get('/admin-reset-center/actions');
  state.actions = result.actions || [];
  renderActions();
  setStatus('Ready. Preview before running any reset.');
}

async function loadAudit() {
  const result = await apiClient.get('/admin-reset-center/audit');
  renderAudit(result.items || []);
}

async function previewAction(actionKey) {
  const action = state.actions.find((item) => item.key === actionKey);
  state.selected = action || null;
  try {
    setStatus(`Previewing ${action?.title || actionKey}...`);
    const preview = await apiClient.get(`/admin-reset-center/actions/${encodeURIComponent(actionKey)}/preview`);
    state.preview = preview;
    renderPreview(preview);
    setStatus(`${preview.title}: ${Number(preview.total_rows || 0)} rows currently found.`);
    return preview;
  } catch (error) {
    setStatus(error?.message || 'Preview failed.');
    throw error;
  }
}

async function openConfirm(actionKey) {
  const action = state.actions.find((item) => item.key === actionKey);
  if (!action) return;
  try {
    if (!state.preview || state.preview.key !== actionKey) {
      await previewAction(actionKey);
    }
  } catch {
    return;
  }
  state.selected = action;
  $('confirmTitle').textContent = action.title;
  $('confirmImpact').textContent = action.impact;
  $('requiredPhrase').textContent = action.confirmation;
  $('confirmPhrase').value = '';
  $('finalConfirm').checked = false;
  $('confirmDialog').showModal();
}

async function runSelectedReset() {
  const action = state.selected;
  if (!action) return;
  const phrase = $('confirmPhrase').value.trim();
  const finalConfirm = $('finalConfirm').checked;
  if (phrase !== action.confirmation) {
    showToast(`Type exactly: ${action.confirmation}`, 'error');
    return;
  }
  if (!finalConfirm) {
    showToast('Final confirmation is required.', 'error');
    return;
  }
  const first = confirm(`${action.title}\n\nThis will delete live database rows. Continue?`);
  if (!first) return;
  const second = confirm(`Final confirmation for ${action.confirmation}. This cannot be undone from this page.`);
  if (!second) return;

  $('runResetBtn').disabled = true;
  setStatus(`Running ${action.title}...`);
  try {
    const result = await apiClient.post(`/admin-reset-center/actions/${encodeURIComponent(action.key)}/execute`, {
      typed_confirmation: phrase,
      final_confirmation: finalConfirm,
    });
    const deletedRows = (result.deleted || []).reduce((sum, item) => sum + Number(item.deleted || 0), 0);
    showToast(`${action.title} completed. ${deletedRows} rows deleted.`, 'success');
    $('confirmDialog').close();
    await previewAction(action.key);
    await loadAudit();
  } finally {
    $('runResetBtn').disabled = false;
  }
}

function bindEvents() {
  $('actionsRoot').addEventListener('click', (event) => {
    const previewButton = event.target.closest('[data-preview]');
    const executeButton = event.target.closest('[data-execute]');
    if (previewButton) previewAction(previewButton.dataset.preview).catch(() => {});
    if (executeButton) openConfirm(executeButton.dataset.execute).catch(() => {});
  });
  $('runResetBtn').addEventListener('click', runSelectedReset);
}

async function init() {
  bindEvents();
  try {
    await loadActions();
    await loadAudit();
  } catch (error) {
    setStatus(error?.message || 'Unable to load reset center.');
  }
}

init();
