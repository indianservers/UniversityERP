const refreshInterval = 15000;

export function queueClock(parent, fetchData, draw, {node, button, refreshLabel = 'Refresh now'}) {
    const controls = node('div', null, {class:'queue-clock'});
    const status = node('span', 'Waiting for queue data', {role:'status'});
    const refresh = button(refreshLabel, () => update());
    controls.append(status, refresh);
    parent.append(controls);
    let running = false;
    let expired = false;
    let lastUpdate = '';
    let timer;
    let previous;

    function schedule() {
        clearTimeout(timer);
        if (parent.isConnected) timer = setTimeout(() => {
            if (document.hidden) schedule();
            else update();
        }, refreshInterval);
    }

    async function update() {
        if (running || !parent.isConnected) return;
        running = refresh.disabled = true;
        clearTimeout(timer);
        try {
            const data = await fetchData();
            if (!parent.isConnected) return;
            const snapshot = JSON.stringify([new Date().toDateString(), data]);
            if (snapshot !== previous) {
                draw(data);
                previous = snapshot;
            }
            lastUpdate = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
            status.textContent = `Updated ${lastUpdate} · every 15s`;
            status.classList.remove('queue-stale');
        } catch (failure) {
            if (failure.status === 401) {
                status.textContent = 'Your session expired. Sign in again to continue.';
                expired = true;
                return;
            }
            status.textContent = lastUpdate
                ? `Refresh failed · showing data from ${lastUpdate}`
                : 'Queue unavailable · retrying';
            status.classList.add('queue-stale');
        } finally {
            running = false;
            if (!expired) {
                refresh.disabled = false;
                schedule();
            }
        }
    }

    return update();
}

export function deadline(due, state) {
    if (!due || ['approved','submitted','escalated'].includes(state)) return '';
    const date = new Date();
    const localDay = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map(value => String(value).padStart(2, '0')).join('-');
    if (due < localDay) return 'Overdue';
    if (due === localDay) return 'Due today';
    return '';
}

const scanStates = {draft:'Draft', submitted:'Awaiting approval', approved:'Approved', returned:'Returned'};
const evaluationStates = {
    unassigned:'Unassigned', assigned:'Assigned', draft:'In progress', returned:'Returned',
    submitted:'Awaiting review', approved:'Approved', escalated:'Moderation', second_pending:'Second evaluation',
};

export function createLiveViews(ui) {
    const {node, button, section, table, select, field, request, statusBadge} = ui;

    function liveQueue(parent, title, endpoint, filters, columns, getRows, matches, cells, empty) {
        const card = section(parent);
        card.classList.add('live-queue');
        const header = node('div', null, {class:'live-heading'});
        header.append(node('h2', title));
        card.append(header);
        const picker = select(filters);
        picker.addEventListener('change', () => draw());
        const output = node('div');
        let data;
        function draw() {
            if (!data) return;
            const rows = getRows(data).filter(row => picker.value === 'all' || matches(row, picker.value));
            output.replaceChildren();
            if (rows.length) table(output, columns, rows.map(cells));
            else output.append(node('p', picker.value === 'all' ? empty : 'No items match this filter.', {class:'empty-state'}));
            if (data.next) output.append(node('p', 'Latest 50 scripts. Use Evaluation Monitor to view older scripts.', {class:'queue-footnote'}));
            if (data.exceptions?.length) {
                const missing = data.exceptions.filter(row => row.status === 'missing').length;
                const absent = data.exceptions.filter(row => row.status === 'absent').length;
                output.append(node('p', `${missing} missing ${missing === 1 ? 'script' : 'scripts'} · ${absent} absence ${absent === 1 ? 'record' : 'records'}`,
                    {class:'queue-footnote'}));
            }
        }
        const ready = queueClock(header, () => request(endpoint), value => { data = value; draw(); }, ui);
        card.append(field('Queue filter', picker), output);
        return ready;
    }

    function scans(parent, paper, openBatch) {
        const columns = ['Batch','Scripts','Status'];
        if (openBatch) columns.push('Action');
        return liveQueue(parent, 'Live scan intake', `/coe/scans/papers/${paper.id}/batches`,
            [['all','All batches'], ...Object.entries(scanStates)], columns,
            data => data.batches, (row, filter) => row.status === filter,
            row => {
                const cells = [row.label, row.scripts, statusBadge(scanStates[row.status] || row.status,
                    {approved:'success', submitted:'progress', returned:'warning'}[row.status])];
                if (openBatch) {
                    const open = button('Open batch', () => openBatch(row.id, row.status));
                    open.setAttribute('aria-label', `Open batch ${row.label}`);
                    cells.push(open);
                }
                return cells;
            },
            'No scan batches for this paper.');
    }

    function evaluations(parent, paper) {
        return liveQueue(parent, 'Live evaluation queue', `/coe/papers/${paper.id}/evaluations`,
            [['all','All scripts'], ['overdue','Overdue'], ['today','Due today'], ...Object.entries(evaluationStates)],
            ['Script','Evaluator','Due','Status'], data => data.rows,
            (row, filter) => filter === 'overdue' ? deadline(row.due_date, row.state) === 'Overdue'
                : filter === 'today' ? deadline(row.due_date, row.state) === 'Due today' : row.state === filter,
            row => [`Script ${row.script_id}`, row.evaluator, row.due_date,
                statusBadge(deadline(row.due_date, row.state) || evaluationStates[row.state] || row.state,
                    deadline(row.due_date, row.state) ? 'warning' : row.state === 'approved' ? 'success' : 'neutral')],
            'No verified and approved scripts for this paper.');
    }
    return {scans, evaluations};
}
