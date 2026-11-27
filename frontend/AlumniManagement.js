import { apiClient, showToast } from './common/common.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const state = { profiles: [], events: [] };
const form = document.getElementById('alumni-form');

function editProfile(profile = {}) {
  for (const field of form.elements) {
    if (!field.name) continue;
    if (field.type === 'checkbox') field.checked = profile[field.name] !== false;
    else field.value = profile[field.name] ?? '';
  }
}

async function load() {
  const search = document.getElementById('alumni-search').value.trim();
  const [profiles, events] = await Promise.all([
    apiClient.get(`/alumni/profiles?search=${encodeURIComponent(search)}`),
    apiClient.get('/alumni/events'),
  ]);
  state.profiles = profiles.profiles || [];
  state.events = events.events || [];
  document.getElementById('alumni-rows').innerHTML = state.profiles.length
    ? state.profiles.map(row => `<tr data-profile-id="${Number(row.id)}" tabindex="0"><td>${escapeHtml(row.student_id)}</td><td>${escapeHtml(row.programme || '—')}</td><td>${escapeHtml(row.graduation_year || '—')}</td><td>${escapeHtml(row.employer || '—')}</td><td>${escapeHtml(row.city || '—')}</td><td>${row.consent_to_contact ? 'Yes' : 'No'}</td></tr>`).join('')
    : '<tr><td colspan="6">No alumni profiles found.</td></tr>';
  document.getElementById('alumni-events').innerHTML = state.events.length
    ? state.events.map(event => `<article class="panel"><h3>${escapeHtml(event.title)}</h3><p>${escapeHtml(event.event_date)}${event.location ? ` · ${escapeHtml(event.location)}` : ''}</p><p>${escapeHtml(event.description || '')}</p><label>Register profile<select data-event-profile="${Number(event.id)}"><option value="">Select profile</option>${state.profiles.map(profile => `<option value="${Number(profile.id)}">${escapeHtml(profile.student_id)}</option>`).join('')}</select></label><button class="btn btn-secondary" type="button" data-event-register="${Number(event.id)}">Register</button></article>`).join('')
    : '<p>No alumni events have been published.</p>';
  document.querySelectorAll('[data-profile-id]').forEach(row => row.addEventListener('click', () => editProfile(state.profiles.find(profile => Number(profile.id) === Number(row.dataset.profileId)) || {})));
  document.querySelectorAll('[data-event-register]').forEach(button => button.addEventListener('click', async () => {
    const eventId = Number(button.dataset.eventRegister);
    const profileId = Number(document.querySelector(`[data-event-profile="${eventId}"]`)?.value);
    if (!profileId) return showToast('Select an alumni profile first', 'error');
    button.disabled = true;
    try { await apiClient.post(`/alumni/events/${eventId}/registrations`, { profile_id: profileId, response: 'registered' }); showToast('Registered for event', 'success'); }
    catch (error) { showToast(error.message || 'Unable to register', 'error'); }
    finally { button.disabled = false; }
  }));
}

document.getElementById('alumni-refresh')?.addEventListener('click', () => load().catch(error => showToast(error.message || 'Unable to load alumni data', 'error')));
document.getElementById('alumni-search')?.addEventListener('keydown', event => { if (event.key === 'Enter') load().catch(error => showToast(error.message || 'Unable to search alumni', 'error')); });
document.getElementById('alumni-new')?.addEventListener('click', () => editProfile({ consent_to_contact: true }));
form?.addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.consent_to_contact = form.elements.consent_to_contact.checked;
  data.graduation_year = data.graduation_year ? Number(data.graduation_year) : null;
  const id = data.profile_id;
  delete data.profile_id;
  try {
    await (id ? apiClient.put(`/alumni/profiles/${encodeURIComponent(id)}`, data) : apiClient.post('/alumni/profiles', data));
    showToast('Alumni profile saved', 'success');
    await load();
  } catch (error) { showToast(error.message || 'Unable to save alumni profile', 'error'); }
});
load().catch(error => { document.getElementById('alumni-status').textContent = error.message || 'Unable to load alumni data'; });
