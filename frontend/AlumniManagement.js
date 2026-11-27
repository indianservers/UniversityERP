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
  const [mentorshipResult, donationResult] = await Promise.allSettled([
    apiClient.get('/alumni/mentorships'),
    apiClient.get('/alumni/donations'),
  ]);
  const mentorships = mentorshipResult.status === 'fulfilled' ? mentorshipResult.value : { mentorships: [] };
  const donations = donationResult.status === 'fulfilled' ? donationResult.value : { donations: [] };
  state.profiles = profiles.profiles || [];
  state.events = events.events || [];
  document.querySelectorAll('#mentor-profile,#donor-profile').forEach(select => { select.innerHTML = state.profiles.map(profile => `<option value="${Number(profile.id)}">${escapeHtml(profile.student_id)}${profile.username ? ` — ${escapeHtml(profile.username)}` : ''}</option>`).join(''); });
  document.getElementById('mentorship-list').innerHTML = (mentorships.mentorships || []).map(row => `<p>${escapeHtml(row.mentor_student_id)} → ${escapeHtml(row.mentee_student_id)} · <span>${escapeHtml(row.status)}</span>${row.focus_area ? ` · ${escapeHtml(row.focus_area)}` : ''} <select data-mentorship-status="${Number(row.id)}">${['requested','accepted','active','completed','declined','cancelled'].map(status => `<option${status === row.status ? ' selected' : ''}>${status}</option>`).join('')}</select><button class="btn btn-secondary" type="button" data-mentorship-update="${Number(row.id)}">Update</button></p>`).join('') || '<p>No mentorship records.</p>';
  document.getElementById('donation-list').innerHTML = (donations.donations || []).map(row => `<p>${escapeHtml(row.student_id)} · ${escapeHtml(row.amount)} · ${escapeHtml(row.purpose)} · <span>${escapeHtml(row.status)}</span> <select data-donation-status="${Number(row.id)}">${['pledged','received','refunded','cancelled'].map(status => `<option${status === row.status ? ' selected' : ''}>${status}</option>`).join('')}</select><button class="btn btn-secondary" type="button" data-donation-update="${Number(row.id)}">Update</button></p>`).join('') || '<p>No donations recorded.</p>';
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
  document.querySelectorAll('[data-mentorship-update]').forEach(button => button.addEventListener('click', async () => {
    const id = Number(button.dataset.mentorshipUpdate);
    const status = document.querySelector(`[data-mentorship-status="${id}"]`)?.value;
    try { await apiClient.put(`/alumni/mentorships/${id}`, { status }); showToast('Mentorship updated', 'success'); await load(); }
    catch (error) { showToast(error.message || 'Unable to update mentorship', 'error'); }
  }));
  document.querySelectorAll('[data-donation-update]').forEach(button => button.addEventListener('click', async () => {
    const id = Number(button.dataset.donationUpdate);
    const status = document.querySelector(`[data-donation-status="${id}"]`)?.value;
    try { await apiClient.put(`/alumni/donations/${id}`, { status }); showToast('Donation updated', 'success'); await load(); }
    catch (error) { showToast(error.message || 'Unable to update donation', 'error'); }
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
document.getElementById('mentorship-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try { await apiClient.post('/alumni/mentorships', { mentor_profile_id: Number(document.getElementById('mentor-profile').value), mentee_student_id: document.getElementById('mentee-student').value.trim(), focus_area: document.getElementById('mentee-focus').value.trim() || null }); showToast('Mentorship request saved', 'success'); event.target.reset(); await load(); } catch (error) { showToast(error.message || 'Unable to save mentorship', 'error'); }
});
document.getElementById('donation-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  try { await apiClient.post('/alumni/donations', { profile_id: Number(document.getElementById('donor-profile').value), amount: Number(document.getElementById('donation-amount').value), purpose: document.getElementById('donation-purpose').value.trim(), payment_reference: document.getElementById('donation-reference').value.trim() || null }); showToast('Donation pledge saved', 'success'); event.target.reset(); await load(); } catch (error) { showToast(error.message || 'Unable to save donation', 'error'); }
});
load().catch(error => { document.getElementById('alumni-status').textContent = error.message || 'Unable to load alumni data'; });
