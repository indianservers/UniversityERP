function valueFor(response, label) {
    if ((response.not_attempted || []).includes(label)) return {kind:'omitted'};
    if (Object.hasOwn(response.scores || {},label)) return {kind:'mark',value:Number(response.scores[label])};
    return {kind:'empty'};
}

export function describeDraftValue(value) {
    if (Array.isArray(value)) return value.length ? value.map(note => `Page ${note.page} · Question ${note.question} · ${note.text}`).join('\n') : 'No annotations';
    if (typeof value === 'string') return value || 'No comments';
    if (value.kind === 'omitted') return '0 · Not attempted';
    return value.kind === 'mark' ? String(value.value) : 'Unscored';
}

export function compareDrafts(base, local, saved, questions) {
    const changes = [];
    const conflicts = [];
    const uncontested = [];
    function compare(label, before, yours, server, apply) {
        const key = JSON.stringify;
        const yoursChanged = key(before) !== key(yours);
        const serverChanged = key(before) !== key(server);
        const entry = {label,yours,server,apply};
        if (yoursChanged || serverChanged) changes.push(entry);
        if (yoursChanged && serverChanged && key(yours) !== key(server)) conflicts.push(entry);
        else uncontested.push([apply,yoursChanged ? yours : server]);
    }
    for (const {label} of questions) {
        compare(`Question ${label}`,valueFor(base,label),valueFor(local,label),valueFor(saved,label), (merged,result) => {
            if (result.kind === 'omitted') {
                merged.scores.push([label,'0']);
                merged.not_attempted.push(label);
            } else if (result.kind === 'mark') {
                merged.scores.push([label,String(result.value)]);
            }
        });
    }
    const comment = response => (response.comments || '').trim();
    const notes = response => response.annotations || [];
    compare('Evaluator comments',comment(base),comment(local),comment(saved), (merged,value) => { merged.comments = value; });
    compare('Page annotations',notes(base),notes(local),notes(saved), (merged,value) => { merged.annotations = value; });
    return {
        changes, conflicts,
        resolve(choices) {
            const merged = {scores:[],not_attempted:[],comments:'',annotations:[]};
            for (const [apply,value] of uncontested) apply(merged,value);
            for (const entry of conflicts) entry.apply(merged,choices.get(entry) === 'local' ? entry.yours : entry.server);
            merged.scores = Object.fromEntries(merged.scores);
            return merged;
        },
    };
}
