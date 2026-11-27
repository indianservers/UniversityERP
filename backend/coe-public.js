const form = document.getElementById('lookup');
const status = document.getElementById('status');
const output = document.getElementById('result');
const submit = form.querySelector('button');

function add(tag, text, parent) {
    const item = document.createElement(tag);
    item.textContent = text;
    parent.append(item);
    return item;
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    output.hidden = true;
    output.replaceChildren();
    submit.disabled = true;
    delete status.dataset.error;
    status.textContent = 'Looking up result…';
    try {
        const response = await fetch('/api/results/lookup', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({code: form.elements.code.value.trim()}),
        });
        if (!response.ok) {
            status.dataset.error = '';
            status.textContent = response.status === 404 ? 'No result found for that access code.' : 'Result lookup is temporarily unavailable.';
            return;
        }
        const result = await response.json();
        add('h2', result.exam, output);
        add('p', result.academic_year, output);
        const cards = add('div', '', output);
        cards.className = 'result-cards';
        for (const subject of result.subjects || [result]) {
            const paper = add('article', '', cards);
            add('h3', [subject.subject_code, subject.subject].join(' \u00b7 '), paper);
            const details = add('dl', '', paper);
            const summary = [
                ['Result', subject.status === 'absent' ? 'Absent' : subject.passed ? 'Pass' : 'Fail'],
                ['Grade', subject.grade],
                ['Percentage', subject.percent == null ? '\u2014' : subject.percent + '%'],
                ...Object.entries(subject.marks),
            ];
            for (const [name,value] of summary) {
                add('dt', name, details);
                add('dd', value, details);
            }
        }
        status.textContent = 'Result found.';
        output.hidden = false;
    } catch {
        status.dataset.error = '';
        status.textContent = 'Result lookup is temporarily unavailable.';
    } finally {
        submit.disabled = false;
    }
});
