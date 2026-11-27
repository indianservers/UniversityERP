import './browser-insights.css';

const jobs = new Map();
const cache = new Map();
// One short-lived worker per panel. Replacing a scope cancels old work and releases student data.
export function showBrowserInsights(anchor, kind, students, mode, trainingStudents=students) {
    const key = `browser-insights-${kind}`;
    jobs.get(key)?.terminate();
    jobs.delete(key);
    document.getElementById(key)?.remove();
    if (!anchor) return;
    const panel = document.createElement('section');
    panel.id = key; panel.className = 'browser-insights';
    const title = document.createElement('h2');
    title.textContent = kind === 'academic' ? 'Academic early-warning assistant' : 'Attendance pattern insights';
    const note = document.createElement('p');
    note.textContent = 'TensorFlow.js • Training and analysis on this device • Uses already-loaded records • No additional API requests';
    const rules = document.createElement('details');
    const summary = document.createElement('summary'); summary.textContent = 'How these suggestions work';
    const explanation = document.createElement('p');
    explanation.textContent = kind === 'academic'
        ? 'The model learns from recorded overall exam and numeric subject histories in the loaded class/section. Additional history windows are observations, not additional students. All histories from each validation student stay out of training. Rules also highlight failed latest complete results, scores below 50%, falls of at least 10 percentage points, or three declining complete results. Exam order follows your selected first-to-latest sequence. Missing, absent and exempt subject scores are excluded from model training. These are support signals, not predictions or diagnoses.'
        : 'Rules: attendance below 75%, month-to-month fall of at least 10 percentage points, or multiple months below 75%. Period and monthly registers are analysed separately. Months without eligible records are excluded. Monthly totals cannot establish weekday patterns or consecutive absence dates.';
    rules.append(summary, explanation);
    const modelNote=document.createElement('p');modelNote.className='browser-model-status';
    modelNote.textContent='Training a small TensorFlow anomaly model locally when enough history is available…';
    const status = document.createElement('p'); status.setAttribute('role','status'); status.textContent = 'Analysing on this device…';
    const list = document.createElement('div'); list.className = 'browser-insights-list';
    panel.append(title, note, rules, modelNote, status, list); anchor.before(panel);
    let worker;
    const fail = () => { if (panel.isConnected) {status.textContent = 'Local analysis is unavailable on this device. Existing reports remain available.';modelNote.textContent='TensorFlow analysis could not finish on this device.';} worker?.terminate(); jobs.delete(key); };
    try {
        const signature=JSON.stringify({kind,students,mode,trainingStudents});
        const render = ({data}) => {
            if (data.error) { fail(); return; }
            worker?.terminate(); jobs.delete(key);
            if (!panel.isConnected) return;
            const rows = data.rows;
            modelNote.textContent=data.model.message;modelNote.dataset.modelState=data.model.state;
            if (!cache.has(signature)) { if(cache.size>=3)cache.delete(cache.keys().next().value);cache.set(signature,data); }
            status.textContent = `${students.length} selected students reviewed. ${rows.length} with support or data-review signals. ${rows.length > 20 ? 'Showing the first 20; narrow the selection to review others.' : rows.length ? 'Review the signals below with the responsible teacher.' : kind === 'attendance' ? 'No warning thresholds met. Missing attendance records cannot establish good attendance.' : 'No warning thresholds met in the selected complete results.'}`;
            for (const row of rows.slice(0,20)) {
                const card = document.createElement('article');
                const heading = document.createElement('h3'); heading.textContent = `${row.name || 'Student'} (${row.id}) · ${row.level}`;
                const ul = document.createElement('ul');
                row.reasons.forEach(reason => { const li = document.createElement('li'); li.textContent = reason; ul.append(li); });
                card.append(heading, ul); list.append(card);
            }
        };
        if(cache.has(signature)){render({data:cache.get(signature)});return;}
        worker = new Worker(new URL('./browser-insights.worker.mjs', import.meta.url), {type:'module'});
        jobs.set(key, worker);worker.onerror = fail;worker.onmessage=render;
        worker.postMessage({kind, students, mode,trainingStudents});
    } catch { fail(); }
}

export function clearBrowserInsights(kind) {
    const key = `browser-insights-${kind}`;
    jobs.get(key)?.terminate(); jobs.delete(key);
    document.getElementById(key)?.remove();
}
