import { API_BASE, apiClient } from './common.js';

export function setupBackgroundBackup(button) {
const backupStatus = document.createElement('div');
backupStatus.setAttribute('role', 'status');
backupStatus.setAttribute('aria-live', 'polite');
button.after(backupStatus);
let backupPoll;

async function pollBackup(jobId) {
    clearTimeout(backupPoll);
    try {
        const job = await apiClient.get(`/admin/data-transfer/backup-jobs/${encodeURIComponent(jobId)}`);
        if (job.status === 'running') {
            button.disabled = true;
            backupStatus.textContent = `Backup running in background. ${job.tables || 0}/${job.total_tables || '?'} tables, ${Number(job.rows || 0).toLocaleString('en-IN')} rows. You can leave this page.`;
            backupPoll = setTimeout(() => pollBackup(jobId), 3000);
            return;
        }
        localStorage.removeItem('erp-full-backup-job');
        button.disabled = false;
        button.textContent = 'Complete DB Backup';
        backupStatus.textContent = job.message;
        if (job.status === 'completed') {
            const link = document.createElement('a');
            link.href = `${API_BASE}/admin/data-transfer/full-backups/${encodeURIComponent(job.backup.file_name)}/download`;
            link.textContent = ` Download verified backup (${(job.backup.size_bytes / 1048576).toFixed(1)} MB)`;
            link.download = job.backup.file_name;
            backupStatus.append(link);
            // Keep the completed job so a refresh restores the download link.
            localStorage.setItem('erp-full-backup-job', jobId);
        }
    } catch (error) {
        backupStatus.textContent = 'Cannot check backup status. Retrying automatically; your backup may still be running.';
        backupPoll = setTimeout(() => pollBackup(jobId), 10000);
    }
}

async function downloadCompleteDbBackup() {
    button.disabled = true;
    backupStatus.textContent = 'Starting background backup...';
    try {
        const job = await apiClient.post('/admin/data-transfer/full-backup', {});
        localStorage.setItem('erp-full-backup-job', job.id);
        await pollBackup(job.id);
    } catch (error) {
        backupStatus.textContent = error.message || 'Could not start backup. Please retry.';
        button.disabled = false;
    }
}


return { start: downloadCompleteDbBackup, resume() { const id = localStorage.getItem('erp-full-backup-job'); if (id) pollBackup(id); } };
}
