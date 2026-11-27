import { apiClient } from './common/common.js';

const types = ['institution', 'college', 'campus', 'department', 'programme', 'batch'];
const labels = Object.fromEntries(types.map(value => [value, value[0].toUpperCase() + value.slice(1)]));
const typeSelect = document.querySelector('#node-type');
const parentSelect = document.querySelector('#parent-id');
const filterSelect = document.querySelector('#filter-type');
const table = document.querySelector('#org-table');
const status = document.querySelector('#form-status');
const accessNode = document.querySelector('#access-node');
const accessStatus = document.querySelector('#access-status');

function options(select, includeAll = false) {
  select.innerHTML = includeAll ? '<option value="">All types</option>' : '';
  types.forEach(type => select.insertAdjacentHTML('beforeend', `<option value="${type}">${labels[type]}</option>`));
}
options(typeSelect); options(filterSelect, true);
typeSelect.value = 'institution';

async function loadParents() {
  const current = typeSelect.value;
  const index = types.indexOf(current);
  parentSelect.innerHTML = '<option value="">No parent</option>';
  if (index <= 0) return;
  const parentType = types[index - 1];
  const result = await apiClient.get(`/university-organization/nodes?node_type=${encodeURIComponent(parentType)}`);
  (result.nodes || []).forEach(node => parentSelect.insertAdjacentHTML('beforeend', `<option value="${node.id}">${node.name}${node.code ? ` (${node.code})` : ''}</option>`));
}

async function loadNodes() {
  const query = filterSelect.value ? `?node_type=${encodeURIComponent(filterSelect.value)}` : '';
  const result = await apiClient.get(`/university-organization/nodes${query}`);
  const nodes = result.nodes || [];
  accessNode.innerHTML = nodes.length ? nodes.map(node => `<option value="${node.id}">${labels[node.node_type] || node.node_type}: ${node.name}</option>`).join('') : '<option value="">No nodes</option>';
  table.innerHTML = nodes.length ? `<table><thead><tr><th>Type</th><th>Name</th><th>Code</th><th>Parent</th><th>Active</th><th>Action</th></tr></thead><tbody>${nodes.map(node => `<tr><td>${labels[node.node_type] || node.node_type}</td><td>${node.name}</td><td>${node.code || '—'}</td><td>${node.parent_id || '—'}</td><td>${node.active ? 'Yes' : 'No'}</td><td><button class="link-button" data-edit="${node.id}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No organization nodes found.</p>';
  table.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', async () => {
    const node = nodes.find(item => String(item.id) === button.dataset.edit);
    const name = window.prompt('Organization name', node.name);
    if (!name || !name.trim()) return;
    const promptedCode = window.prompt('Organization code', node.code || '');
    const code = promptedCode === null ? (node.code || '') : promptedCode;
    const active = window.confirm('Keep this node active?');
    await apiClient.patch(`/university-organization/nodes/${node.id}`, { name: name.trim(), code: code.trim(), parent_id: node.parent_id, active, metadata_json: node.metadata_json || '{}' });
    await loadNodes();
  }));
}

async function loadAccess() {
  const username = document.querySelector('#access-username').value.trim();
  if (!username) return;
  const result = await apiClient.get(`/university-organization/access/${encodeURIComponent(username)}`);
  document.querySelector('#access-table').innerHTML = (result.access || []).map(item => `<div>${item.node_type}: ${item.name} — ${item.scope_role} <button class="link-button" data-revoke="${item.node_id}">Revoke</button></div>`).join('') || '<p class="muted">No active grants.</p>';
  document.querySelectorAll('[data-revoke]').forEach(button => button.addEventListener('click', async () => { await apiClient.delete(`/university-organization/access/${encodeURIComponent(username)}/${button.dataset.revoke}`); await loadAccess(); }));
}

typeSelect.addEventListener('change', () => loadParents().catch(error => { status.textContent = error.message; }));
filterSelect.addEventListener('change', () => loadNodes().catch(error => { table.textContent = error.message; }));
document.querySelector('#refresh').addEventListener('click', () => loadNodes());
document.querySelector('#access-username').addEventListener('change', () => loadAccess().catch(error => { accessStatus.textContent = error.message; }));
document.querySelector('#access-form').addEventListener('submit', async event => {
  event.preventDefault(); accessStatus.textContent = 'Saving…';
  try { await apiClient.post('/university-organization/access', { username: document.querySelector('#access-username').value.trim(), node_id: Number(accessNode.value), scope_role: document.querySelector('#access-role').value.trim() || 'member' }); accessStatus.textContent = 'Access granted'; await loadAccess(); } catch (error) { accessStatus.textContent = error.message || 'Unable to grant access'; }
});
document.querySelector('#org-form').addEventListener('submit', async event => {
  event.preventDefault(); status.textContent = 'Saving…';
  try {
    JSON.parse(document.querySelector('#metadata-json').value || '{}');
    await apiClient.post(`/university-organization/${typeSelect.value}`, {
      name: document.querySelector('#node-name').value.trim(), code: document.querySelector('#node-code').value.trim(),
      parent_id: parentSelect.value ? Number(parentSelect.value) : null, metadata_json: document.querySelector('#metadata-json').value || '{}', active: true,
    });
    event.target.reset(); typeSelect.value = 'institution'; await loadParents(); await loadNodes(); status.textContent = 'Saved';
  } catch (error) { status.textContent = error.message || 'Unable to save'; }
});

await loadParents(); await loadNodes();
