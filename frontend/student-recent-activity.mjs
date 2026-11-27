const money = value => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', maximumFractionDigits:2}).format(value);
const timestamp = value => Date.parse(String(value || '').replace(' ', 'T')) || 0;

export function recentStudentActivity(profile, reports = []) {
  const records = (profile.parent_engagement?.queue_messages || []).map(m => ({
    title: m.subject || 'Parent communication', detail: [m.channel || 'Message', m.status].filter(Boolean).join(' · '),
    when: m.created_at, icon: 'chat-circle', kind: 'message',
  }));
  const receipts = new Map(), seen = new Set();
  for (const [index, row] of (profile.fee_transactions || []).entries()) {
    if (row.ID != null && seen.has(String(row.ID))) continue;
    if (row.ID != null) seen.add(String(row.ID));
    const number = row.Fee_Reciept_No;
    const key = number != null && String(number) !== '' ? `${number}|${String(row.On_Date || '').slice(0,10)}` : `row:${index}`;
    if (!receipts.has(key)) receipts.set(key, {number, rows:[], when: row.On_Date});
    receipts.get(key).rows.push(row);
  }
  for (const receipt of receipts.values()) {
    const rows = receipt.rows;
    const amounts = rows.map(r => r.Amount_Paid == null || r.Amount_Paid === '' ? NaN : Number(r.Amount_Paid));
    const total = amounts.every(Number.isFinite) ? money(amounts.reduce((sum, n) => sum+n, 0)) : 'Amount not recorded';
    const types = rows.map((r,i) => [r.Type || r.Details || 'Fee', Number.isFinite(amounts[i]) ? money(amounts[i]) : ''].filter(Boolean).join(' '));
    const modes = [...new Set(rows.map(r => r.Payment_Mode || '').filter(Boolean))];
    records.push({title:'Fee payment recorded', detail:[receipt.number != null ? `Receipt ${receipt.number}` : 'Receipt not recorded', total, types.join(' + '), ...modes].filter(Boolean).join(' · '), when:receipt.when, icon:'receipt', kind:'fee'});
  }
  for (const note of profile.parent_engagement?.support_records || []) {
    records.push({title:note.title || 'Parent meeting', detail:note.parent_summary || note.status || 'Meeting notes saved', when:note.updated_at || note.meeting_date, icon:'calendar-blank', kind:'message'});
  }
  if (reports.length) {
    const last = reports.at(-1);
    records.push({title:`${last.exam} result`, detail:`Overall: ${last.student_percentage}%`, when:null, icon:'chart-bar', kind:'exam'});
  }
  return records.sort((a,b) => timestamp(b.when)-timestamp(a.when)).slice(0,6);
}
