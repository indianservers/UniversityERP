// Calendar-day checks avoid timezone and daylight-saving shifts in expiry dates.
function dayNumber(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const [, year, month, day] = match.map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(0, 0, 0, 0);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.getTime() / 86400000;
}

export function credentialState(expiry, now = new Date()) {
    if (!expiry) return { tone: 'neutral', label: 'No expiry recorded' };
    const end = dayNumber(expiry);
    if (end === null) return { tone: 'warning', label: 'Check expiry date' };
    const today = dayNumber(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
    const days = end - today;
    if (days < 0) return { tone: 'danger', label: 'Expired' };
    if (days === 0) return { tone: 'warning', label: 'Expires today' };
    if (days <= 30) return { tone: 'warning', label: `Expires in ${days} day(s)` };
    return { tone: 'good', label: 'Valid' };
}

export function safeWebUrl(value) {
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
}

export function profileAttention(profile, now = new Date()) {
    const academic = profile.academic_data || {};
    const items = [];
    const present = value => Boolean(String(value || '').trim());
    const add = (title, detail, section, action) => items.push({ title, detail, section, action });
    if (!present(profile.mobile_no) || !present(profile.email)) add('Complete contact details', 'Primary mobile and official email are needed for faculty communication.', 'Other Details', 'Update contacts');
    const contacts = academic.emergency_contacts || [];
    if (!contacts.some(c => present(c.name) && present(c.mobile)) && !(present(profile.emergency_contact_name) && present(profile.emergency_contact_no))) add('Add an emergency contact', 'Record a contact name and phone number for urgent situations.', 'Emergency Contacts', 'Add contact');
    if (!present(profile.department) || !present(profile.designation)) add('Complete professional details', 'Record the department and designation.', 'Profile', 'Update profile');
    if (String(profile.teaching_nonteaching || '').toLowerCase() === 'teaching' && !present(profile.primary_subject)) add('Assign a primary subject', 'Teaching faculty need a primary academic subject.', 'Specialization & Skills', 'Update subjects');
    if (!(profile.education_background || []).length) add('Record qualifications', 'Add academic history so qualifications can be reviewed.', 'Education', 'Add education');
    for (const credential of academic.credentials || []) {
        const status = credentialState(credential.expiry_date, now);
        if (['danger', 'warning'].includes(status.tone)) add(credential.name || 'Credential needs review', status.label, 'Certificates', 'Review credential');
    }
    return items;
}
