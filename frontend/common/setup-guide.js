import { apiFetch, parseResponsePayload } from './common.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function refreshSetupGuide() {
 const host = document.getElementById('setupGuide'); if (!host) return;
 try {
  const response = await apiFetch('/admin/setup-readiness',{cache:'no-store'});
  if (!response.ok) throw new Error('Setup check failed');
  const {data} = await parseResponsePayload(response);
  host.hidden = Boolean(data.ready);
  const tasks = data.tasks || [], required = tasks.filter(t=>t.mandatory), done = required.filter(t=>t.complete).length;
  host.innerHTML = `<header class="setup-guide-header"><div><small>GET STARTED / YOUR TO-DO LIST</small><h2>School setup guide</h2><p>${data.ready?'Mandatory setup complete. ERP modules are ready.':'Complete mandatory tasks to unlock student entry and ERP modules.'}</p></div><div><strong>${done} of ${required.length}</strong><p>mandatory tasks complete</p><progress value="${done}" max="${required.length}" aria-label="Mandatory setup progress"></progress></div></header>` + [true,false].map(mandatory=>{
   const group=tasks.filter(t=>t.mandatory===mandatory);
   return `<details ${mandatory||data.ready?'open':''}><summary>${mandatory?'Mandatory school setup':'Recommended student details'} <span>${group.filter(t=>t.complete).length} of ${group.length} complete</span></summary>${group.map(t=>`<div class="setup-task"><span class="setup-check ${t.complete?'done':''}" aria-label="${t.complete?'Complete':'Pending'}">${t.complete?'&#10003;':'&#9675;'}</span><div><strong>${esc(t.title)}</strong><small>${mandatory?'Mandatory':'Recommended'}</small><p>${esc(t.description)}</p>${!t.complete && t.missing?.length ? `<div class="setup-missing"><strong>What’s missing</strong><ul>${t.missing.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>` : ''}</div><a href="Administration.html?tab=${encodeURIComponent(t.tab)}">${t.complete?'Review':'Set up'} &rarr;</a></div>`).join('')}</details>`;
  }).join('')+'<p>Progress follows your saved school settings. Recommended tasks do not block modules.</p>';
  const ready = Boolean(data.ready);
  const expanded = host.dataset.ready === String(ready) && host.dataset.expanded !== undefined
   ? host.dataset.expanded === 'true' : !ready;
  const content = host.innerHTML;
  host.innerHTML = `<details class="setup-guide-panel" ${expanded ? 'open' : ''}><summary class="setup-guide-toggle"><span>School setup guide</span><span>${ready ? 'Mandatory setup complete' : `${done} of ${required.length} mandatory tasks complete`}</span></summary><div class="setup-guide-content">${content}</div></details>`;
  host.dataset.ready = String(ready);
  host.dataset.expanded = String(expanded);
  host.querySelector('.setup-guide-panel').addEventListener('toggle', event => {
   host.dataset.expanded = String(event.currentTarget.open);
  });
  document.body.classList.toggle('setup-locked',!data.ready);
  document.querySelectorAll('a[href]').forEach(link=>{
   const page=(link.getAttribute('href')||'').split('?')[0].split('#')[0].split('/').pop().toLowerCase();
   const locked=!data.ready&&!link.closest('#setupGuide')&&/\.html$/i.test(page)&&!['index.html','administration.html','login.html','install.html','reinstall.html'].includes(page);
   link.classList.toggle('is-setup-locked',locked);
   if(locked) link.setAttribute('aria-disabled','true'); else if(link.getAttribute('aria-disabled')==='true') link.removeAttribute('aria-disabled');
  });
 } catch(error) {host.hidden=false;host.innerHTML='<p>Unable to verify school setup. <button type="button">Retry</button></p>'; host.querySelector('button').onclick=refreshSetupGuide;}
}
document.addEventListener('click',event=>{if(event.target.closest('a.is-setup-locked')){event.preventDefault();event.stopPropagation();document.getElementById('setupGuide')?.scrollIntoView({behavior:'smooth'});}},true);
window.addEventListener('erp-setup-changed',refreshSetupGuide);
window.addEventListener('focus',refreshSetupGuide);
window.addEventListener('pageshow',refreshSetupGuide);
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',refreshSetupGuide); else refreshSetupGuide();
