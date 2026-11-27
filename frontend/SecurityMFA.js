import { apiClient } from './common/common.js';
const status = document.querySelector('#status');
const state = document.createElement('p');
state.className = 'muted';
document.querySelector('#setup').before(state);
apiClient.get('/auth/mfa/status').then(result => { state.textContent = result.mfa_enabled ? 'MFA is enabled for this account.' : 'MFA is not enabled for this account.'; }).catch(error => { state.textContent = error.message; });
document.querySelector('#setup').addEventListener('click', async () => {
  try { const result = await apiClient.post('/auth/mfa/setup', {}); document.querySelector('#secret').textContent = result.secret; document.querySelector('#uri').textContent = result.otpauth_uri; document.querySelector('#enrollment').hidden = false; status.textContent = 'Confirm the code before leaving this page.'; } catch (error) { status.textContent = error.message; }
});
document.querySelector('#enable').addEventListener('click', async () => {
  try { await apiClient.post('/auth/mfa/enable', { secret: document.querySelector('#secret').textContent, code: document.querySelector('#enable-code').value }); status.textContent = 'MFA enabled for this account.'; } catch (error) { status.textContent = error.message; }
});
document.querySelector('#disable').addEventListener('click', async () => {
  try { await apiClient.post('/auth/mfa/disable', { code: document.querySelector('#disable-code').value }); status.textContent = 'MFA disabled for this account.'; } catch (error) { status.textContent = error.message; }
});
