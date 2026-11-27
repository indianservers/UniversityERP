export function statusBadge(value) {
    const badge = document.createElement('span');
    badge.className = 'ca-pill';
    badge.textContent = String(value || '—').replaceAll('_', ' ');
    if (['passed', 'eligible', 'published', 'condoned'].includes(value)) badge.dataset.tone = 'positive';
    if (['backlog', 'detained', 'shortage', 'not_eligible'].includes(value)) badge.dataset.tone = 'negative';
    if (['pending', 'draft', 'reviewed'].includes(value)) badge.dataset.tone = 'warning';
    return badge;
}

export function renderCollegeTable(container, headers, rows, empty = 'No records match the current selection.') {
    container.replaceChildren();
    if (!rows.length) {
        const message = document.createElement('p');
        message.className = 'ca-empty';
        message.textContent = empty;
        container.append(message);
        return;
    }
    const table = document.createElement('table');
    table.className = 'data-table ca-table';
    const heading = table.createTHead().insertRow();
    headers.forEach(label => {
        const header = document.createElement('th');
        header.scope = 'col';
        header.textContent = label;
        heading.append(header);
    });
    const body = table.createTBody();
    for (const values of rows) {
        const row = body.insertRow();
        for (const value of values) {
            const cell = row.insertCell();
            if (value instanceof Node) cell.append(value);
            else cell.textContent = value ?? '—';
        }
    }
    container.append(table);
}

export function renderCollegeKpis(container, values) {
    container.replaceChildren(...values.map(([label, value]) => {
        const card = document.createElement('div');
        card.className = 'kpi-card';
        const name = document.createElement('span');
        name.className = 'label';
        name.textContent = label;
        const amount = document.createElement('strong');
        amount.className = 'value';
        amount.textContent = value ?? '—';
        card.append(name, amount);
        return card;
    }));
}
