import { API_BASE, clearSessionCache } from './common/common.js';

const form = document.querySelector('#college-login');
const error = document.querySelector('#error');
const code = document.querySelector('#school_code');
const params = new URLSearchParams(location.search);
code.value = params.get('school_code') || '';

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  error.hidden = true;
  try {
    const credentials = Object.fromEntries(new FormData(form));
    credentials.school_code = String(credentials.school_code || '').trim().toUpperCase();
    credentials.username = String(credentials.username || '').trim();
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST', credentials: 'include',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(credentials), signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'College sign-in failed.');
    if (!['college_hod', 'college_student', 'admin'].includes(data.role)) {
      throw new Error('This account is not assigned to an affiliated college role.');
    }
    clearSessionCache();
    location.replace('CollegePortal.html');
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});
