// All currency is integer paise from the server's Decimal ledger adapter.
export const amountFields = ['gross', 'concession', 'net', 'received', 'refunds', 'paid', 'balance', 'outstanding', 'advance'];
export const exactRupees = value => {
  value ??= 0;
  if (!Number.isSafeInteger(value)) throw new Error('Currency requires an exact integer-paise amount.');
  const amount = BigInt(Math.abs(value));
  return `${value < 0 ? '-' : ''}${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
};
export const money = value => {
  const [whole, fraction] = exactRupees(value).split('.');
  return `${value < 0 ? '-' : ''}₹${new Intl.NumberFormat('en-IN').format(BigInt(whole.replace('-', '')))}.${fraction}`;
};
export const compactMoney = value => {
  value = Math.round(value || 0);
  const rupees = (value || 0) / 100;
  return Math.abs(rupees) >= 1e7 ? `₹${(rupees / 1e7).toFixed(2)} Cr` : Math.abs(rupees) >= 1e5 ? `₹${(rupees / 1e5).toFixed(2)} L` : money(value);
};
export const percent = (numerator, denominator) => denominator > 0 ? numerator / denominator * 100 : null;
export const pctText = value => value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(1)}%`;
export const statusOf = account => account.advance > 0 ? 'Advance' : account.outstanding === 0 ? 'Settled' : account.paid > 0 ? 'Partial' : 'Unpaid';
export const isRisk = account => account.outstanding > 0 && (account.net > 0 && account.paid / account.net < .25 || account.flags.length > 0);

export function exactSum(values) {
  let total = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value)) throw new Error('Currency totals require exact integer-paise values.');
    total += BigInt(value);
  }
  const number = Number(total);
  if (!Number.isSafeInteger(number)) throw new Error('Amount exceeds exact currency precision. Narrow the report scope.');
  return number;
}
const cashTotal = rows => exactSum(rows.map(row => row.kind === 'Refund' ? -row.amount : row.amount));
const localDay = value => new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const offsetDay = (day, offset) => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + offset); return date.toISOString().slice(0, 10); };

export function studentBalances(accounts) {
  const map = new Map();
  for (const account of accounts) {
    if (!map.has(account.id)) map.set(account.id, []);
    map.get(account.id).push(account);
  }
  return [...map].map(([id, rows]) => {
    const totals = Object.fromEntries(['net', 'paid', 'outstanding', 'advance'].map(field => [field, exactSum(rows.map(row => row[field] ?? 0))]));
    const flags = [...new Set(rows.flatMap(row => row.flags))];
    return { id, name: rows[0].name, course: rows[0].course, section: rows[0].section, mobile: rows[0].mobile,
      ...totals, flags, rows, collectionPct: percent(totals.paid, totals.net), priority: isRisk({ ...totals, flags }) };
  }).sort((a, b) => Number(b.priority) - Number(a.priority) || b.outstanding - a.outstanding || a.id.localeCompare(b.id));
}

export function collectionMomentum(transactions, asOf) {
  const recentFrom = offsetDay(asOf, -7), recentTo = offsetDay(asOf, -1);
  const previousFrom = offsetDay(asOf, -14), previousTo = offsetDay(asOf, -8);
  const recent = transactions.filter(row => row.date >= recentFrom && row.date <= recentTo);
  const previous = transactions.filter(row => row.date >= previousFrom && row.date <= previousTo);
  const paymentDays = rows => new Set(rows.filter(row => row.kind === 'Payment' && row.amount > 0).map(row => row.date)).size;
  const basis = `Completed seven-day windows: ${previousFrom}–${previousTo} and ${recentFrom}–${recentTo}. All modes for matched fee accounts; current day excluded.`;
  if (paymentDays(recent) < 2 || paymentDays(previous) < 2) return { available: false, basis, reason: 'At least two collection days in each completed seven-day window are required.' };
  const current = cashTotal(recent), prior = cashTotal(previous);
  return { available: true, current, prior, difference: exactSum([current, -prior]), changePct: prior > 0 ? (current - prior) / prior * 100 : null, basis };
}

export function aggregate(accounts) {
  const result = Object.fromEntries(amountFields.map(field => [field, 0]));
  for (const account of accounts) for (const field of amountFields) {
    const value = account[field] ?? 0;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(result[field] + value)) throw new Error('Amount exceeds exact currency precision. Narrow the report scope.');
    result[field] += value;
  }
  result.students = new Set(accounts.map(account => account.id)).size;
  result.accounts = accounts.length;
  result.riskStudents = studentBalances(accounts).filter(student => student.priority).length;
  result.applied = exactSum(accounts.map(account => Math.max(0, Math.min(account.net, account.paid))));
  result.collectionPct = percent(result.paid, result.net);
  return result;
}

export function groupAccounts(accounts, field) {
  const groups = new Map();
  for (const account of accounts) {
    const name = field === 'section' ? `${account.course} · ${account.section || 'Unassigned'}` : account[field] || 'Not recorded';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(account);
  }
  return [...groups].map(([name, rows]) => ({ name, ...aggregate(rows), rows })).sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}

const values = value => Array.isArray(value) ? value : value && value !== 'ALL' ? [value] : [];
const match = (value, selection) => !values(selection).length || values(selection).includes(value);
export function filterLedger(snapshot, filters = {}) {
  const query = (filters.search || '').trim().toLowerCase();
  const accountSearch = account => [account.id, account.name, account.mobile, account.head, account.course, account.section, account.category, account.seat, statusOf(account)].join(' ').toLowerCase().includes(query);
  const receiptSearch = transaction => [transaction.id, transaction.receipt, transaction.reference, transaction.mode, transaction.details, transaction.payer, transaction.kind].join(' ').toLowerCase().includes(query);
  const searchKeys = new Set(query ? snapshot.transactions.filter(receiptSearch).map(transaction => transaction.account) : []);
  const transactionMatch = transaction => match(transaction.mode, filters.mode) &&
    (!filters.from || transaction.date && transaction.date >= filters.from) &&
    (!filters.to || transaction.date && transaction.date <= filters.to);
  const periodTransactions = snapshot.transactions.filter(transactionMatch);
  const transactionScoped = Boolean(filters.from || filters.to || values(filters.mode).length);
  const matchedKeys = new Set(periodTransactions.map(transaction => transaction.account));
  const flaggedKeys = new Set(snapshot.transactions.filter(transaction => transaction.flags.length).map(transaction => transaction.account));
  const accounts = snapshot.accounts.filter(account =>
    (filters.population === 'all' || (filters.population === 'inactive' ? !account.active : account.active)) &&
    match(account.course, filters.course) && match(account.section, filters.section) &&
    match(account.head, filters.head) && match(account.category, filters.category) && match(account.seat, filters.seat) &&
    match(statusOf(account), filters.status) &&
    (!query || accountSearch(account) || searchKeys.has(account.key)) &&
    (!transactionScoped || matchedKeys.has(account.key)) &&
    (!filters.exceptions || account.flags.length || flaggedKeys.has(account.key)));
  const keys = new Set(accounts.map(account => account.key));
  const accountMatches = new Set(accounts.filter(accountSearch).map(account => account.key));
  return { accounts, transactions: periodTransactions.filter(transaction => keys.has(transaction.account) && (!query || accountMatches.has(transaction.account) || receiptSearch(transaction))) };
}

export function monthlyFlow(transactions) {
  const map = new Map();
  for (const transaction of transactions) {
    if (!transaction.date) continue;
    const month = transaction.date.slice(0, 7);
    if (!map.has(month)) map.set(month, { month, received: 0, refunds: 0, paid: 0, count: 0 });
    const row = map.get(month);
    row[transaction.kind === 'Refund' ? 'refunds' : 'received'] += transaction.amount;
    row.paid += transaction.kind === 'Refund' ? -transaction.amount : transaction.amount;
    row.count++;
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export function collectionForecast(transactions, metrics, today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) {
  const now = new Date(`${today}T00:00:00Z`);
  const first = new Date(now); first.setUTCDate(first.getUTCDate() - 29);
  const start = first.toISOString().slice(0, 10);
  const recent = transactions.filter(transaction => transaction.date >= start && transaction.date <= today);
  const days = new Set(recent.filter(transaction => transaction.kind === 'Payment' && transaction.amount > 0).map(transaction => transaction.date));
  if (days.size < 3) return { available: false, reason: 'At least three collection days in the last 30 days are required.' };
  const net = cashTotal(recent);
  const remainingDays = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate() - now.getUTCDate();
  const additional = Math.min(metrics.outstanding, Math.max(0, Math.round(net / 30 * remainingDays)));
  if (!Number.isSafeInteger(metrics.paid + additional)) return { available: false, reason: 'Projection exceeds exact reporting precision. Narrow the selected scope.' };
  return { available: true, additional, projected: metrics.paid + additional, remainingDays,
    reason: 'Last 30 calendar days’ net receipts ÷ 30 × remaining days; capped at outstanding. A run-rate estimate, not a guarantee.' };
}

export function analyze(snapshot, filters = {}, today) {
  const { accounts, transactions } = filterLedger(snapshot, filters);
  const metrics = aggregate(accounts);
  const accountMap = new Map(accounts.map(account => [account.key, account]));
  const rows = transactions.map(transaction => {
    const account = accountMap.get(transaction.account);
    return { ...transaction, ...Object.fromEntries(['name', 'course', 'section', 'mobile', 'seat', 'category', 'net', 'outstanding', 'advance'].map(field => [field, account[field]])),
      flags: [...new Set([...transaction.flags, ...account.flags])],
      status: statusOf(account), risk: transaction.flags.length || account.flags.length ? 'Review' : isRisk(account) ? 'Recovery priority' : 'No rule triggered' };
  });
  const groups = Object.fromEntries(['course', 'section', 'head', 'seat', 'category'].map(field => [field, groupAccounts(accounts, field)]));
  const monthly = monthlyFlow(transactions);
  const periodPaid = cashTotal(transactions);
  const prior = snapshot.comparison ? aggregate(filterLedger(snapshot.comparison, filters).accounts) : null;
  const growth = prior?.net > 0 ? (metrics.net - prior.net) / prior.net * 100 : null;
  const asOf = today || (snapshot.generated_at ? localDay(snapshot.generated_at) : localDay(new Date()));
  const historyKeys = new Set(accounts.map(account => account.key));
  const history = snapshot.transactions.filter(transaction => historyKeys.has(transaction.account));
  const forecast = collectionForecast(history, metrics, asOf);
  forecast.basis = 'All recorded payment modes for the matched fee accounts. Receipt-date/search filters select the cohort but do not truncate its historical baseline.';
  const momentum = collectionMomentum(history, asOf);
  const students = studentBalances(accounts);
  const priorities = [...accounts].filter(account => account.outstanding > 0).sort((a, b) => Number(isRisk(b)) - Number(isRisk(a)) || b.outstanding - a.outstanding);
  const insights = [];
  if (accounts.length) {
    insights.push({ kind: metrics.collectionPct >= 50 ? 'good' : 'warn', title: 'Session realization', text: `${pctText(metrics.collectionPct)} of net fee demand collected across ${metrics.students} students. Refunds of ${money(metrics.refunds)} are deducted.` });
    const owing = [...groups.course].sort((a, b) => b.outstanding - a.outstanding)[0];
    if (owing?.outstanding > 0) insights.push({ kind: 'warn', title: 'Recovery focus', text: `${owing.name} has ${money(owing.outstanding)} outstanding (${pctText(percent(owing.outstanding, metrics.outstanding))} of selected dues). Review individual balances before reminders.`, course: owing.name });
    const best = [...groups.course].filter(row => row.net > 0).sort((a, b) => b.collectionPct - a.collectionPct)[0];
    if (best) insights.push({ kind: 'good', title: 'Strongest realization', text: `${best.name}: ${pctText(best.collectionPct)} collected against ${money(best.net)} net demand.`, course: best.name });
    if (rows.some(row => row.flags.length)) insights.push({ kind: 'danger', title: 'Records requiring review', text: `${rows.filter(row => row.flags.length).length} transaction lines triggered explainable data-quality rules. Amounts remain included in totals.` });
    const additional = [];
    const owingStudents = students.filter(student => student.outstanding > 0);
    const topStudents = [...owingStudents].sort((a, b) => b.outstanding - a.outstanding).slice(0, 10);
    const topAmount = exactSum(topStudents.map(student => student.outstanding));
    if (topStudents.length) additional.push({ kind: 'warn', title: 'Focused balance review', text: `The ${topStudents.length} largest student balances total ${money(topAmount)} (${pctText(percent(topAmount, metrics.outstanding))} of selected outstanding). Review these student-level balances before contacting families.`, drill: 'top-balances', basis: 'Positive balances are summed per student across fee heads; credit balances remain separate. This is not an overdue assessment.' });
    if (momentum.available) additional.push({ kind: momentum.difference < 0 ? 'warn' : 'good', title: 'Completed-week collection momentum', text: `${money(momentum.current)} net collected versus ${money(momentum.prior)} in the preceding week${momentum.changePct === null ? '' : ` (${momentum.changePct >= 0 ? '+' : ''}${momentum.changePct.toFixed(1)}%)`}. ${momentum.difference < 0 ? 'Review recent collection activity; this is not a contractual target shortfall.' : 'Maintain the current collection workflow.'}`, basis: momentum.basis });
    const lowest = [...groups.head].filter(row => row.net > 0 && row.students >= 3).sort((a, b) => a.collectionPct - b.collectionPct || b.outstanding - a.outstanding)[0];
    if (lowest && lowest.outstanding > 0) additional.push({ kind: 'warn', title: 'Fee head requiring schedule review', text: `${lowest.name}: ${pctText(lowest.collectionPct)} realized; ${money(lowest.outstanding)} remains open across ${lowest.students} students. Confirm the payable schedule before starting recovery.`, field: 'head', value: lowest.name, basis: 'Lowest net realization among fee heads with at least three students and positive demand. Due dates are not recorded, so no late-payment claim is made.' });
    const missingMobile = owingStudents.filter(student => !String(student.mobile || '').replace(/\D/g, ''));
    if (missingMobile.length) additional.push({ kind: 'warn', title: 'Reminder readiness', text: `${missingMobile.length} ${missingMobile.length === 1 ? 'student with an open balance has' : 'students with open balances have'} no recorded mobile number; outstanding totals ${money(exactSum(missingMobile.map(student => student.outstanding)))}. Verify contact records before preparing reminders.`, drill: 'missing-mobile', basis: 'Unique students with positive balances and no phone digits. No message has been sent.' });
    const invalidDates = history.filter(row => !row.date || row.date > asOf);
    if (invalidDates.length) additional.push({ kind: 'danger', title: 'Time-series coverage gap', text: `${invalidDates.length} undated or future-dated records are retained in session totals but excluded from historical momentum and the collection run rate. Review their source dates.`, drill: 'date-exceptions', basis: `As of ${asOf}; no date is substituted for an invalid or missing source date.` });
    insights.splice(2, 0, ...additional);
  } else insights.push({ kind: 'warn', title: 'No matching accounts', text: 'Adjust the filters or confirm the selected session has fee structures and ledger records.' });
  for (const insight of insights) { insight.period = `${snapshot.academic_year || 'Selected session'} · as of ${asOf}`; insight.basis ||= 'Selected student / fee-head ledger, recorded receipts and refunds. Session balances use the complete session.'; }
  return { accounts, transactions: rows, metrics, groups, monthly, periodPaid, prior, growth, forecast, priorities, insights, students, momentum, asOf,
    audit: { count: rows.length, exceptions: rows.filter(row => row.flags.length).length, refunds: rows.filter(row => row.kind === 'Refund').length,
      adjustments: rows.filter(row => row.amount <= 0).length, missingReceipts: rows.filter(row => row.flags.includes('Missing receipt')).length } };
}

export function pivotAccounts(accounts) {
  const map = new Map();
  for (const account of accounts) {
    if (!map.has(account.id)) map.set(account.id, []);
    map.get(account.id).push(account);
  }
  return [...map].map(([id, rows]) => ({ id, name: rows[0].name, course: rows[0].course, section: rows[0].section,
    mobile: rows[0].mobile, ...aggregate(rows), status: statusOf(aggregate(rows)), flags: [...new Set(rows.flatMap(row => row.flags))], heads: Object.fromEntries(rows.map(row => [row.head, row.net])) }));
}
