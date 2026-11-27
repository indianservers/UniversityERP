import test from 'node:test';
import assert from 'node:assert/strict';
import { backupReminderDue, recordDailyBackup, initDailyBackupReminder } from './backup-reminder.mjs';
const values = new Map();
globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
const today = new Date(2026, 10, 15, 10).getTime();
const tomorrow = new Date(2026, 10, 16, 8).getTime();
function fakeDialog() {
    const listeners = {};
    const state = { opened: 0, closed: 0 };
    globalThis.document = {
        getElementById: () => null,
        createElement() { return {
            style: {}, setAttribute() {}, remove() {},
            addEventListener: (name, fn) => { listeners[name] = fn; },
            showModal() { state.opened++; },
            close() { state.closed++; listeners.close?.(); },
        }; }, body: { appendChild() {} },
    };
    return { listeners, state };
}
test('local ZIP suppresses today only; cloud uploads do not suppress daily reminders', () => {
    values.clear();
    recordDailyBackup('drive', today);
    assert.equal(backupReminderDue(today), true);
    recordDailyBackup('zip', today);
    assert.equal(backupReminderDue(today), false);
    assert.equal(backupReminderDue(tomorrow), true);
    localStorage.setItem('erp_school_code', 'OTHER');
    assert.equal(backupReminderDue(today), true);
});
test('first authenticated page shows once per calendar day, scoped to admin and school', () => {
    values.clear();
    const { state } = fakeDialog();
    const user = { role: 'admin', username: 'daily-check' };
    initDailyBackupReminder({ role: 'parent' }, today);
    initDailyBackupReminder({ role: 'faculty' }, today);
    assert.equal(state.opened, 0);
    initDailyBackupReminder(user, today);
    initDailyBackupReminder(user, today + 3600000);
    assert.equal(state.opened, 1);
    initDailyBackupReminder(user, tomorrow);
    assert.equal(state.opened, 2);
    initDailyBackupReminder({ ...user, username: 'another-admin' }, today);
    assert.equal(state.opened, 3);
    localStorage.setItem('erp_school_code', 'OTHER');
    initDailyBackupReminder(user, today);
    assert.equal(state.opened, 4);
});
test('dismissal does not submit a form; old multi-day pauses cannot disable daily reminders', () => {
    values.clear();
    values.set('erp_daily_backups:LOCAL', JSON.stringify({ nextReminderAt: tomorrow + 7 * 86400000 }));
    const { state, listeners } = fakeDialog();
    const user = { role: 'admin', username: 'dismiss-check' };
    initDailyBackupReminder(user, today);
    let prevented = false;
    listeners.click({ target: { closest: () => ({}) }, preventDefault() { prevented = true; }, stopPropagation() {} });
    initDailyBackupReminder(user, today);
    assert.ok(prevented);
    assert.equal(state.closed, 1);
    assert.equal(state.opened, 1);
    initDailyBackupReminder(user, tomorrow);
    assert.equal(state.opened, 2);
});
