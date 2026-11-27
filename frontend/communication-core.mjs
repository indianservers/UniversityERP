export function normalizeMobile(value, country = '91') {
  const raw = String(value || '').trim();
  if (!/^\+?[\d\s()-]+$/.test(raw)) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.length === 10) digits = country + digits;
  return /^[1-9]\d{10,14}$/.test(digits) ? digits : '';
}
export function reviewRecipients(rows, {deduplicate = false} = {}) {
  const seen = new Set(), recipients = [], excluded = [];
  for (const row of rows) {
    const mobile = normalizeMobile(row.mobile_number);
    const missing = String((row.subject || '') + '\n' + (row.message || '')).match(/\{\{[^}]+\}\}|\[[^\]]*(?:missing|unavailable|not selected)[^\]]*\]/gi);
    const reason = !mobile ? 'Missing or invalid mobile' : missing ? 'Personalization needs attention: ' + missing.join(', ') : deduplicate && seen.has(mobile + '|' + (row.delivery_part || 'message')) ? 'Duplicate mobile excluded' : '';
    if (reason) excluded.push({...row, reason});
    else { seen.add(mobile + '|' + (row.delivery_part || 'message')); recipients.push({...row, mobile_number: mobile}); }
  }
  const counts = new Map();
  for (const row of recipients) {const identities=counts.get(row.mobile_number) || new Set();identities.add(row.stud_id || row.parent_username || row.recipient_name || row.message);counts.set(row.mobile_number,identities);}
  return {recipients, excluded, shared: [...counts.values()].filter(values => values.size > 1).length};
}
export function selectedContacts(contacts, selectedIds, mode, activeId) {
  return mode === 'chat' ? contacts.filter(row => row.id === activeId) : contacts.filter(row => selectedIds.has(row.id));
}
export function futureSchedule(value, now = Date.now()) {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time <= now) throw new Error('Choose a future delivery time.');
  return new Date(time).toISOString();
}
