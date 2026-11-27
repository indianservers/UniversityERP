const memory = new Map();
const shown = new Set();
const schoolKey = () => {
    let code = 'LOCAL';
    try { code = localStorage.getItem('erp_school_code') || code; } catch { /* Storage may be disabled. */ }
    return `erp_daily_backups:${code}`;
};
const read = key => {
    try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return memory.get(key) || {}; }
};
const write = (key, value) => {
    memory.set(key, value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* In-page fallback. */ }
};
const dayStamp = now => {
    const date = new Date(now);
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};
export function recordDailyBackup(kind, now = Date.now()) {
    if (kind !== 'zip') return;
    write(schoolKey(), { ...read(schoolKey()), lastLocalZipAt: now });
}
export function backupReminderDue(now = Date.now()) {
    const saved = read(schoolKey());
    // Old multi-day pauses no longer suppress the requested daily reminder.
    return !saved.lastLocalZipAt || dayStamp(saved.lastLocalZipAt) !== dayStamp(now);
}
export function initDailyBackupReminder(user, now = Date.now()) {
    if (user?.role !== 'admin' || document.getElementById('daily-backup-reminder')) return;
    const key = `${schoolKey()}:${user.id || user.username || 'admin'}:shown_on`;
    const today = dayStamp(now);
    const memoryKey = `${key}:${today}`;
    if (!backupReminderDue(now) || shown.has(memoryKey) || read(key).day === today) return;
    const suppress = () => {
        shown.add(memoryKey);
        write(key, { day: today });
    };
    const dialog = document.createElement('dialog');
    dialog.id = 'daily-backup-reminder';
    dialog.setAttribute('aria-labelledby', 'daily-backup-title');
    dialog.style.cssText = 'max-width:480px;width:calc(100% - 40px);box-sizing:border-box;border:1px solid #cbd5e1;border-radius:16px;padding:28px;color:#172554;background:#fff;box-shadow:0 24px 80px #0004;font:16px/1.6 system-ui';
    dialog.innerHTML = `
        <h2 id="daily-backup-title" style="margin:0 0 12px;font-size:22px">Daily backup reminder</h2>
        <p>Download today's backup ZIP and save it on your computer. This reminder appears once each day after sign-in.</p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
            <a href="DataTransfer.html#secure-bundles" style="background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Download backup ZIP</a>
            <button type="button" data-dismiss>Remind me tomorrow</button>
        </div>`;
    dialog.addEventListener('click', event => {
        if (event.target.closest('button')) {
            event.preventDefault();
            event.stopPropagation();
            dialog.close();
            dialog.remove();
        }
    });
    dialog.addEventListener('cancel', suppress);
    dialog.addEventListener('close', () => { suppress(); dialog.remove(); });
    document.body.appendChild(dialog);
    dialog.showModal();
    suppress();
}
