import { getSessionUserCached } from './common/common.js';
import { mountMenu } from './common/menu.js';
import { createMeetingPortal } from './common/meeting-portal.js';
const root = document.getElementById('teacher-meetings');
let navigationMounted = false;
async function loadMeetings() {
  root.setAttribute('aria-busy', 'true');
  try {
    const user = await getSessionUserCached();
    if (!user || !['faculty', 'admin'].includes(user.role)) {
      root.textContent = 'Sign in with a teacher account to view your assigned meetings.';
      return;
    }
    if (!navigationMounted) {
      await mountMenu('#teacher-meetings-menu', { activeHref: 'TeacherMeetings.html' });
      navigationMounted = true;
    }
    await createMeetingPortal(root, 'teacher').load();
  } catch {
    root.replaceChildren();
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.textContent = 'Your meetings couldn’t be loaded. Check your connection and retry. Your meeting records have not been changed.';
    const retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'Retry loading meetings';
    retry.addEventListener('click', loadMeetings);
    root.append(message, retry);
  } finally { root.setAttribute('aria-busy', 'false'); }
}
loadMeetings();
