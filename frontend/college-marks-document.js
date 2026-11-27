const safe = value => String(value ?? '—').replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const termName = term => `${term.term_type === 'annual' ? 'Year' : 'Semester'} ${term.semester}`;
const types = { regular: 'Regular', supplementary: 'Supplementary', improvement: 'Improvement' };
const date = value => value ? String(value).slice(0, 10) : '—';

function totals(rows) {
    const sum = rows.reduce((acc, { attempt, subject }) => {
        const grade = attempt?.result_data;
        acc.credits += Number(grade?.subject_credits ?? subject.credits ?? 0);
        if (grade) {
            acc.earned += Number(grade.earned_credits);
            acc.points += Number(grade.subject_credits) * Number(grade.points);
        }
        return acc;
    }, { credits: 0, earned: 0, points: 0 });
    return { ...sum, gpa: sum.credits && rows.every(row => row.attempt?.result_data.passed)
        ? (sum.points / sum.credits).toFixed(2) : 'Pending clearance' };
}

export function marksDocument({ statement, term, attemptId, kind, institution, issue, completion, showMarks = false, specimen = false }) {
    const selected = kind === 'attempt' ? term?.subjects.flatMap(subject => (subject.attempts || [])
        .filter(attempt => String(attempt.attempt_id) === String(attemptId)))?.[0] : undefined;
    if (kind === 'attempt' && !selected) throw new Error('Publish the attempt before printing its memo.');
    const title = kind === 'provisional' ? 'Provisional Certificate'
        : kind === 'consolidated' ? 'Consolidated Marks Memorandum'
        : kind === 'attempt' ? `${types[selected.attempt_type]} Examination Memorandum`
            : `${term.term_type === 'annual' ? 'Annual' : 'Semester'} Grade Memorandum`;
    const terms = kind === 'provisional' ? [] : kind === 'consolidated' ? statement.terms : [term];
    const facts = values => values.map(([label, value]) => `<div><dt>${safe(label)}</dt><dd>${safe(value)}</dd></div>`).join('');
    const table = (headers, rows) => `<table><thead><tr>${headers.map(label => `<th scope="col">${safe(label)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${safe(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const sections = terms.map(entry => {
        const rows = entry.subjects.map(subject => {
            let attempt = subject.result;
            if (kind === 'regular') attempt = (subject.attempts || (attempt ? [attempt] : [])).find(row => row.attempt_type === 'regular');
            if (kind === 'attempt') attempt = subject.attempts?.find(row => row === selected);
            return { subject, attempt };
        }).filter(row => kind !== 'attempt' || row.attempt);
        const summaryRows = kind === 'attempt' ? entry.subjects.map(subject => ({
            subject,
            attempt: subject.attempts?.filter(row => row.published_at <= selected.published_at && row.result_data.passed)
                .sort((a, b) => Number(b.result_data.points) - Number(a.result_data.points))[0],
        })) : rows;
        const summary = totals(summaryRows);
        const gpa = selected && !selected.result_data.passed ? 'Pending clearance' : summary.gpa;
        return `<section><h2>${safe(termName(entry))} <small>${safe(entry.academic_year)}</small></h2>
            ${table(['Code', 'Course', ...(showMarks ? ['Marks %'] : []), 'Grade', 'Credits', 'Earned', 'Result', 'Exam date'],
                rows.map(({ subject, attempt }) => {
                    const grade = attempt?.result_data;
                    const absent = grade?.result_status === 'absent';
                    const result = !grade ? 'Pending' : absent ? 'Absent' : grade.passed ? 'Pass' : 'Fail';
                    return [subject.code, subject.title, ...(showMarks ? [grade?.percent] : []), grade?.grade,
                        grade?.subject_credits ?? subject.credits, grade?.earned_credits, result, date(attempt?.exam_date)];
                }))}
            <div class="term-summary">${kind === 'attempt' ? 'Semester status' : 'Credits earned'} <strong>${safe(kind === 'attempt'
                ? gpa === 'Pending clearance' ? 'Pending clearance' : 'Cleared'
                : `${summary.earned} of ${summary.credits}`)}</strong>
                <span>${entry.term_type === 'annual' ? 'Year GPA' : 'SGPA'} <strong>${safe(gpa)}</strong></span></div></section>`;
    }).join('');
    const context = term || statement.terms.at(-1) || {};
    const certificate = completion ? `<section class="completion"><p>This certifies that <strong>${safe(statement.student.Stud_Name)}</strong>
        has fulfilled the approved academic requirements for <strong>${safe(completion.programme)}</strong>.</p>
        <dl>${facts([['Completion date', date(completion.completed_on)], ['Credits earned', completion.earned_credits],
            ['CGPA', completion.gpa]])}</dl></section>` : '';
    const cumulative = kind === 'consolidated' ? `<aside>Credits earned <strong>${safe(statement.cumulative.earned_credits)}</strong>
        <span>CGPA <strong>${safe(terms.every(entry => entry.subjects.length && entry.subjects.every(subject => subject.result?.result_data.passed))
            ? statement.cumulative.gpa : 'Pending clearance')}</strong></span></aside>` : '';
    const history = kind === 'consolidated' ? terms.flatMap(entry => entry.subjects.flatMap(subject =>
        (subject.attempts || []).filter(attempt => !attempt.result_data.passed && subject.result?.result_data.passed).map(attempt =>
            [termName(entry), subject.code, types[attempt.attempt_type], attempt.result_data.grade, date(attempt.exam_date),
                types[subject.result.attempt_type], date(subject.result.exam_date)]))) : [];
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safe(title)}</title><style>
        @page{size:A4;margin:13mm 14mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:9px Arial;color:#526775}
        ${specimen ? '@bottom-left{content:"SPECIMEN";font:9px Arial;color:#96392f}' : ''}}*{box-sizing:border-box}
        body{margin:0;background:#eef2f5;color:#182a3b;font:12px/1.42 Arial,sans-serif}
        main{max-width:800px;margin:14px auto;padding:26px;background:#fff}
        header{border-top:5px solid #163f55;border-bottom:1px solid #9eafbd;padding:13px 0 11px}
        header p{margin:0;text-transform:uppercase;letter-spacing:.12em;font-size:10px;color:#385e6d}
        h1{font:700 29px/1.14 Georgia,serif;margin:5px 0;color:#173c50}
        .institution{font-size:16px;font-weight:bold;color:#183849}
        .sample{float:right;border:1px solid #96392f;color:#96392f;padding:3px 7px;font-size:10px;font-weight:bold}
        dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 15px}
        dl>div{padding:7px 8px;border:1px solid #cbd6dd;overflow-wrap:anywhere}
        dt{color:#526775;font-size:10px}dd{margin:1px 0 0;font-weight:bold}
        h2{margin:9px 0 3px;font-size:13px;color:#173c50;break-after:avoid}
        h2 small{font-size:10px;font-weight:normal;color:#526775;margin-left:8px}
        table{border-collapse:collapse;width:100%;text-align:left;font-size:10.5px}
        th,td{padding:4px 5px;border-bottom:1px solid #d5dee3}th{background:#e9f1f4;color:#173c50}
        td:nth-child(2){width:36%}td:first-child,td:last-child{white-space:nowrap}tr{break-inside:avoid}
        .term-summary,aside{display:flex;gap:6px;padding:5px;background:#f2f6f8;font-size:10.5px}
        .term-summary span,aside span{margin-left:auto}aside{margin:10px 0;font-size:12px;padding:8px}
        footer{margin-top:15px;font-size:10px;color:#465a69;break-inside:avoid}
        footer div{margin-top:24px;text-align:right;font-weight:bold;color:#173c50}
        .completion{margin:22px 0 32px;font-size:15px}
        .actions{max-width:800px;margin:12px auto;text-align:right}.actions button{cursor:pointer;padding:7px 12px}
        section{break-inside:avoid;margin-bottom:8px}
        @media print{body,main{margin:0;padding:0;background:#fff}.actions{display:none}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
    </style></head><body><div class="actions"><button type="button" onclick="window.print()">Print or save PDF</button></div><main>
    <header>${specimen ? '<span class="sample">SPECIMEN</span>' : ''}<p>Office of Examinations</p>
    <div class="institution">${safe(institution)}</div><h1>${safe(title)}</h1></header>
    <dl>${facts([['Student', statement.student.Stud_Name], ['Register / Hall Ticket No.', context.university_number || statement.student.Stud_ID],
        ['Programme', context.programme], ['Regulation', context.regulation], ['Admission batch', context.batch],
        ['Coverage', kind === 'provisional' ? 'Programme completion' : kind === 'consolidated' ? 'All recorded terms' : termName(context)],
        ...(issue ? [['Document number', issueNumber(issue.id)], ['Issued on', date(issue.issued_at)]] : []),
        ...(selected ? [['Examination', selected.exam_name], ['Published on', date(selected.published_at)],
            ['Attempt reference', selected.attempt_id]] : [])])}</dl>
    ${certificate}${cumulative}${sections}
    ${history.length ? `<section><h2>Previous attempts cleared</h2>${table(
        ['Term', 'Code', 'Previous sitting', 'Grade', 'Exam date', 'Cleared in', 'Clearance date'], history)}</section>` : ''}
    <footer>${kind === 'provisional' ? '' : 'AB = Absent. An absent attempt carries zero earned credits. Exam dates identify the sitting.'}
    <div>Controller of Examinations</div></footer></main></body></html>`;
}

export const issueNumber = id => `EX-${String(id).padStart(7, '0')}`;
