import { API_BASE } from './common/runtime-config.js';

export function createScanViews({node, button, section, field, select, table, request, showNotice, statusBadge, liveScans, followup}) {
    const base = '/coe/scans';
    const pendingUploads = new Map();

    function submitForm(parent, label, fields, action) {
        const form = node('form', null, {class:'fields'});
        const submit = node('button', label, {type:'submit', class:'primary'});
        form.append(...fields, submit);
        form.addEventListener('submit', async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                await action();
            } catch (error) {
                if (parent.isConnected) showNotice(error.message, true);
            } finally {
                submit.disabled = false;
            }
        });
        parent.append(form);
        return form;
    }

    function openFile(path) {
        const href = API_BASE.replace(/\/$/, '') + path;
        const links = node('span', null, {class:'pdf-links'});
        links.append(node('a', 'Open PDF', {href, target:'_blank', rel:'noopener noreferrer'}),
            node('a', 'Download PDF', {href:href + '?download=true'}));
        return links;
    }

    async function showScans(parent, paper, controller, focus) {
        const paperPath = `${base}/papers/${paper.id}`;
        const work = node('div');
        let selected = focus?.batch ? String(focus.batch) : '';
        let displayedBatch;
        let loadId = 0;
        let activeScript;
        let scriptFilter = 'all';
        async function openBatch(id, status, scriptId) {
            if (scriptId == null && String(id) === selected && displayedBatch?.id === selected && displayedBatch.status === status) {
                work.querySelector('select')?.focus();
                return;
            }
            if (selected !== String(id)) scriptFilter = 'all';
            selected = String(id);
            activeScript = scriptId;
            try {
                await reload();
                if (work.isConnected) {
                    if (scriptId == null) work.querySelector('select')?.focus();
                    else work.querySelector('.scan-matching, [data-script-id="'+scriptId+'"]')?.scrollIntoView({block:'start'});
                }
            } catch (error) {
                report(error);
            }
        }
        liveScans(parent, paper, openBatch);
        const candidateId = `scan-candidates-${paper.id}`;
        const candidates = node('datalist', null, {id:candidateId});
        const roster = section(parent, 'Registered student lookup');
        roster.append(candidates);
        const search = node('input', null, {type:'search', maxlength:'100'});
        const results = node('div', null, {'aria-live':'polite'});
        submitForm(roster, 'Find students', [field('Name or student ID', search)], async () => {
            const query = new URLSearchParams({student:search.value.trim()});
            const data = await request(`/college-exam-workspace/offerings/${paper.id}?${query}`);
            candidates.replaceChildren(...data.rows.map(row => node('option', row.student_name, {value:row.student_id})));
            results.replaceChildren(node('p', data.total ? `Showing ${data.rows.length} of ${data.total} matches.` : 'No matching students.'));
            if (data.rows.length) table(results, ['Student ID', 'Name', 'Section'], data.rows.map(
                row => [row.student_id, row.student_name, row.section],
            ));
        });
        const lookup = node('input', null, {required:'', maxlength:'45'});
        const located = node('div', null, {'aria-live':'polite'});
        submitForm(roster, 'Find script', [field('Student ID across batches', lookup)], async () => {
            const query = new URLSearchParams({student:lookup.value.trim()});
            const found = await request(paperPath + '/script?' + query);
            located.replaceChildren();
            if (!found) located.append(node('p','No active script found for this student on this paper.'));
            else located.append(button(`Open script ${found.id} · ${found.label}`,
                () => openBatch(found.batch_id, null, found.id)));
        });
        roster.append(results, located);
        if (controller) followup.assignmentSettings(parent,paperPath,()=>reload());
        else followup.scannerIssues(parent,paperPath,openBatch);
        parent.append(work);

        async function reload() {
            const activeLoad = ++loadId;
            const data = await request(paperPath + '/batches');
            if (activeLoad !== loadId) return;
            displayedBatch = undefined;
            work.replaceChildren();
            const batches = section(work, 'Scan batches');
            if (data.coverage) {
                const {registered, matched, scanned} = data.coverage;
                const absent = data.exceptions.filter(row => row.status === 'absent').length;
                const summary = `${registered} registered · ${matched} scanned and matched · ${absent} absent · ${Math.max(0,registered-matched-absent)} still to match`;
                batches.append(node('p', scanned == null ? summary : `${summary} · ${scanned} PDFs on paper`));
            }
            const title = node('input', null, {required:'', maxlength:'45'});
            submitForm(batches, 'Create batch', [field('Batch name', title)], async () => {
                const batch = await request(paperPath + '/batches', 'POST', {label:title.value});
                selected = String(batch.id);
                activeScript = undefined;
                scriptFilter = 'all';
                await reload();
            });
            const detail = node('div');
            if (data.batches.length) {
                const chooser = select(data.batches.map(batch => [batch.id, `${batch.label} · ${batch.status} · ${batch.scripts} scripts`]), selected);
                selected = chooser.value;
                chooser.addEventListener('change', () => openBatch(chooser.value));
                batches.append(field('Resume a batch', chooser));
            } else {
                batches.append(node('p', 'No scan batches for this paper.'));
            }
            work.append(detail);
            showExceptions(data.exceptions);
            if (data.batches.length) await showBatch(detail, selected);
        }

        function report(error) {
            if (parent.isConnected) showNotice(error.message, true);
        }

        function showExceptions(exceptions) {
            const area = section(work, 'Exam exceptions');
            area.dataset.scanExceptions = '';
            if (exceptions.length) table(area, ['Student ID', 'Status', 'Note'], exceptions.map(row =>
                [row.student_id, row.status, row.note]));
            const student = node('input', null, {required:'', maxlength:'45', list:candidateId});
            if (focus?.student) student.value = focus.student;
            const statuses = [['missing','Missing script'], ['absent','Absent'], ['clear','Clear record']];
            if (controller) statuses.splice(2, 0, ['withheld','Withhold result'], ['malpractice','Malpractice hold']);
            const status = select(statuses);
            const note = node('input', null, {required:'', maxlength:'500'});
            submitForm(area, 'Save exception', [field('Student ID', student), field('Status', status), field('Reason', note)], async () => {
                await request(paperPath + '/exceptions', 'PUT', {student_id:student.value,status:status.value,note:note.value});
                await reload();
            });
        }

        async function showBatch(target, id) {
            const endpoint = `${base}/batches/${id}`;
            const data = await request(endpoint);
            if (!target.isConnected) return;
            displayedBatch = {id, status:data.status};
            const editable = ['draft', 'returned'].includes(data.status);
            const approved = data.status === 'approved';
            const card = section(target, `${data.label} · ${data.status}`);
            if (controller && approved) card.append(button('Refresh batch details',()=>reload().catch(report)));
            if (data.note) card.append(node('p', data.note));
            async function change(path, method, value) {
                await request(endpoint + path, method, value);
                await reload();
            }
            async function clickChange(control, path, method) {
                control.disabled = true;
                try {
                    await change(path, method);
                } catch (error) {
                    report(error);
                } finally {
                    control.disabled = false;
                }
            }
            if (editable) {
                const files = node('input', null, {type:'file', accept:'application/pdf,.pdf', multiple:''});
                const progress = node('p', '', {role:'status', hidden:''});
                const pending = pendingUploads.get(id) || {files:[], running:false, paused:false};
                const retry = button('Resume or retry pending files', () => upload(), true);
                const pause = button('Pause after this file', () => { pending.paused = true; pause.disabled = true; });
                const discard = button('Clear pending files', () => {
                    pending.files = [];
                    pendingUploads.delete(id);
                    refreshUploadControls();
                });
                const form = submitForm(card, 'Upload scripts', [field('One PDF per answer booklet',files)], async () => {
                    if (!files.files.length) throw new Error('Choose PDFs to upload.');
                    pending.files.push(...files.files);
                    files.value = '';
                    await upload();
                });
                const submit = form.querySelector('button[type=submit]');
                card.append(progress,retry,pause,discard);
                refreshUploadControls();
                function refreshUploadControls() {
                    retry.hidden = discard.hidden = pending.running || !pending.files.length;
                    pause.hidden = !pending.running;
                    submit.disabled = files.disabled = pending.running;
                    progress.hidden = !pending.running && !pending.files.length;
                    if (!pending.running && pending.files.length) {
                        progress.textContent = `${pending.files.length} pending. Keep this tab open to resume or retry.`;
                    }
                }
                async function upload() {
                    if (pending.running || !pending.files.length) return;
                    pendingUploads.set(id, pending);
                    pending.running = true;
                    pending.paused = false;
                    pause.disabled = false;
                    refreshUploadControls();
                    const queue = pending.files.splice(0);
                    const failures = [];
                    let uploaded = 0;
                    try {
                        for (const [index,file] of queue.entries()) {
                            if (pending.paused || !card.isConnected) {
                                pending.files.push(...queue.slice(index));
                                break;
                            }
                            progress.textContent = `Uploading ${index+1} of ${queue.length} · ${file.name}`;
                            const body = new FormData();
                            body.append('upload',file);
                            try {
                                await request(endpoint + '/scripts','POST',body);
                                uploaded++;
                            } catch (error) {
                                if (![409,413,422].includes(error.status)) pending.files.push(file);
                                failures.push(`${file.name}: ${error.message}`);
                                if (!error.status || error.status === 503) {
                                    pending.files.push(...queue.slice(index+1));
                                    break;
                                }
                            }
                        }
                    } finally {
                        pending.running = false;
                        if (!pending.files.length) pendingUploads.delete(id);
                        refreshUploadControls();
                    }
                    if (card.isConnected) {
                        try {
                            await reload();
                            showNotice([`${uploaded} uploaded.`, ...failures].join(' '), failures.length>0);
                        } catch (error) { report(error); }
                    }
                }
            }

            const scriptChoices = new Map();
            const [staff, settings] = controller && approved ? await Promise.all([
                request(paperPath + '/evaluators'), request(paperPath + '/assignment-settings'),
            ]) : [[],{}];
            const available = staff.filter(person=>!person.unavailable);
            const staffById = new Map(staff.map(person => [person.id, person.display_name]));
            if (!target.isConnected) return;
            const matching = node('div',null,{class:'scan-matching'});
            const rows = node('div');
            const filter = select([['all','All scripts'],['unmatched','Unmatched'],['pending','Unverified']],scriptFilter);
            filter.setAttribute('aria-label','Filter batch scripts');
            card.append(field('Show scripts', filter), rows, matching);
            filter.addEventListener('change', () => { scriptFilter=filter.value; drawRows(); });
            drawRows();

            function showMatch(script) {
                activeScript = script.id;
                matching.replaceChildren();
                const preview = section(matching,'PDF preview');
                const host = node('div',null,{class:'booklet-viewer'});
                const fileRoute = endpoint + `/scripts/${script.id}/file`;
                preview.append(openFile(fileRoute),host);
                const panel = section(matching,`Match script ${script.id}`);
                panel.append(node('p',script.filename || 'Original filename unavailable'));
                const student = node('input',null,{required:'',maxlength:'45',list:candidateId,value:script.student_id || '',class:'scan-student-id'});
                const verified = node('input',null,{type:'checkbox'});
                verified.checked = Boolean(script.verified);
                const minimum = node('input',null,{type:'number',min:'1',max:'100',value:'2'});
                const feedback = node('div',null,{role:'status'});
                async function suggest(value) {
                    if (!value || value.length > 45 || !host.isConnected) return false;
                    const query = new URLSearchParams({student:value});
                    const rosterData = await request(`/college-exam-workspace/offerings/${paper.id}?${query}`);
                    const match = rosterData.rows.find(row => row.student_id.toLowerCase() === value.toLowerCase());
                    if (!match || !host.isConnected) return false;
                    student.value = match.student_id;
                    feedback.textContent = `Suggested ${match.student_name} · ${match.student_id}`;
                    return true;
                }
                const filename = button('Suggest from filename', async () => {
                    filename.disabled = true;
                    try {
                        const stem = script.filename?.replace(/\.pdf$/i,'') || '';
                        for (const candidate of new Set([stem,...stem.split(/[ _.()[\]]+/)].filter(Boolean))) {
                            if (await suggest(candidate)) return;
                        }
                        feedback.textContent = 'No registered student ID found in the filename.';
                    } catch (error) { feedback.textContent = error.message; }
                    finally { filename.disabled = false; }
                });
                const form = node('form',null,{class:'stack'});
                const saveMatch = node('button','Save match',{type:'submit'});
                const verifyNext = node('button','Verify and next',{type:'submit',class:'primary'});
                const actions = node('div',null,{class:'fields'});
                actions.append(saveMatch,verifyNext);
                form.append(field('Registered student ID',student),filename,
                    field('Pages complete, readable, in order, and student identifiers hidden',verified),actions,feedback);
                form.addEventListener('submit',async event => {
                    event.preventDefault();
                    const advance = event.submitter === verifyNext;
                    if (advance && !verified.checked) {
                        feedback.textContent = 'Confirm the pages are ready before verifying.';
                        verified.focus();
                        return;
                    }
                    feedback.replaceChildren();
                    saveMatch.disabled = verifyNext.disabled = true;
                    try {
                        await request(endpoint + `/scripts/${script.id}`,'PUT',{student_id:student.value.trim(),verified:verified.checked});
                        const pending = data.scripts.filter(row => !row.withdrawn && !row.verified && row.id !== script.id);
                        activeScript = advance ? (pending.find(row => row.id>script.id) || pending[0])?.id : script.id;
                        await reload();
                        if (advance && activeScript) work.querySelector('.scan-student-id')?.focus();
                        showNotice(advance && !activeScript ? 'Script verified. No unverified scripts remain.' : 'Script match saved.');
                    } catch (error) {
                        feedback.textContent = error.message;
                        if (error.detail?.batch_id && error.detail?.id) {
                            feedback.append(' ',button(`Open existing script ${error.detail.id}`,
                                () => openBatch(error.detail.batch_id,null,error.detail.id)));
                        }
                    } finally { saveMatch.disabled = verifyNext.disabled = false; }
                });
                panel.append(form, field('Expected minimum pages',minimum));
                import('./coe-scan-preview.js').then(({scanPreview}) => {
                    if (!host.isConnected) return;
                    scanPreview(host,fileRoute,script.filename,{node,button,field,suggest,minimumPages:()=>minimum.valueAsNumber || 1,
                        async save(file) {
                            const body=new FormData();
                            body.append('upload',file);
                            await request(fileRoute,'PUT',body);
                            await reload();
                            showNotice('Adjusted PDF saved. Verify the new page order.');
                        }});
                }).catch(() => { host.textContent = 'Preview unavailable. Open the PDF in a new tab.'; });
            }

            function drawRows() {
                rows.replaceChildren();
                const visible = data.scripts.filter(script => filter.value === 'all'
                    || (!script.withdrawn && (filter.value === 'pending' ? !script.verified : !script.student_id)));
                if (!visible.length) {
                    rows.append(node('p', data.scripts.length ? 'No scripts match this filter.' : 'No scripts in this batch.'));
                    return;
                }
                table(rows, ['Script', 'Student ID', 'Verification', 'Assigned evaluator', 'Faculty opened', 'Actions'], visible.map(script => {
                const scriptPath = `/scripts/${script.id}`;
                const actions = node('div', null, {class:'stack'});
                actions.append(openFile(endpoint + scriptPath + '/file'));
                const identity = node('div', null, {'data-script-id':script.id});
                identity.append(node('span',`Script ${script.id}`));
                if (script.filename) identity.append(node('small',script.filename,{class:'scan-filename'}));
                if (controller && approved && !script.withdrawn) {
                    const checked = node('input', null, {type:'checkbox', 'aria-label':`Select script ${script.id}`});
                    if (script.verified && script.student_id) {
                        if (!scriptChoices.has(script.id)) scriptChoices.set(script.id, {checked, unassigned:!script.evaluator_id});
                        identity.prepend(scriptChoices.get(script.id).checked);
                    }
                    const reason = node('input', null, {required:'', maxlength:'500'});
                    const withdrawal = node('details');
                    withdrawal.append(node('summary', 'Withdraw'));
                    submitForm(withdrawal, 'Withdraw script', [field('Reason', reason)], () =>
                        change(scriptPath + '/withdraw', 'POST', {note:reason.value}));
                    actions.append(withdrawal);
                }
                if (editable && !script.withdrawn) {
                    actions.append(button(`Match script ${script.id}`, () => {
                        showMatch(script);
                        matching.scrollIntoView({block:'start'});
                    }));
                    const replacement = node('input', null, {type:'file', accept:'application/pdf,.pdf', required:''});
                    const replace = node('details');
                    replace.append(node('summary', 'Replace PDF'));
                    submitForm(replace, 'Save replacement', [field('Replacement scan', replacement)], async () => {
                        const form = new FormData();
                        form.append('upload', replacement.files[0]);
                        await change(scriptPath + '/file', 'PUT', form);
                    });
                    actions.append(replace);
                    const remove = button('Remove scan', () => {
                        if (window.confirm(`Remove script ${script.id} from this batch?`)) {
                            clickChange(remove, scriptPath, 'DELETE');
                        }
                    });
                    actions.append(remove);
                }
                const owner = staffById.get(script.evaluator_id) ||
                    (script.evaluator_id ? (controller ? 'Duty inactive' : 'Assigned') : 'Unassigned');
                const verification = script.withdrawn ? statusBadge('Withdrawn','danger') :
                    script.verified ? statusBadge('Verified','success') : statusBadge('Pending','warning');
                return [identity, script.student_id, verification,
                    [owner, script.due_date].filter(Boolean).join(' · '),
                    script.evaluator_id ? (script.opened_at ? 'Opened' : 'Not opened') : '—', actions];
                }));
            }
            const current = editable && data.scripts.find(row => row.id === activeScript && !row.withdrawn);
            if (current) showMatch(current);
            if (editable) {
                const active = data.scripts.filter(script => !script.withdrawn);
                const ready = active.filter(script => script.verified && script.student_id).length;
                card.append(node('p', `${ready} of ${active.length} scripts matched and verified.`));
                const submit = button('Submit for approval', () => clickChange(submit, '/submit', 'POST'), true);
                submit.disabled = !active.length || ready !== active.length;
                card.append(submit);
            }
            if (controller && data.status === 'submitted') {
                const approve = button('Approve batch', () => clickChange(approve, '/approve', 'POST'), true);
                card.append(approve);
            }
            if (controller && ['approved', 'submitted'].includes(data.status)) {
                const note = node('input', null, {required:'', maxlength:'500'});
                submitForm(card, 'Return batch', [field('Return reason', note)], () => change('/return', 'POST', {note:note.value}));
            }
            if (scriptChoices.size) {
                const assignment = section(card, 'Assign scripts to faculty');
                if (!available.length) assignment.append(node('p', 'No faculty are available for this paper.'));
                const search = node('input',null,{type:'search',placeholder:'Faculty name'});
                const evaluator = select([]);
                evaluator.setAttribute('aria-label', 'Evaluator');
                evaluator.required = true;
                const due = node('input', null, {type:'date'});
                const keepDate = node('input',null,{type:'checkbox'});
                keepDate.checked = true;
                assignment.append(node('p',settings.default_due_date ? `Paper default due date · ${settings.default_due_date}` : 'No paper default due date.'));
                const count = node('span', '', {role:'status'});
                const controls = node('div', null, {class:'fields'});
                const clear = button('Clear selection', () => selectUnassigned(false));
                const assignmentLimit = 200;
                const unassignedCount = [...scriptChoices.values()].filter(choice => choice.unassigned).length;
                const selectAll = button(unassignedCount > assignmentLimit ? `Select ${assignmentLimit} unassigned` : 'Select unassigned',
                    () => selectUnassigned(true));
                const split = button('Preview even split', previewSplit);
                controls.append(selectAll, clear, split, count);
                assignment.append(controls);
                const form = submitForm(assignment, 'Update selected scripts', [
                    field('Find faculty', search),field('Evaluator', evaluator),field('Due date',due),field('Keep existing due dates when blank',keepDate),
                ], async () => {
                    const ids = [...scriptChoices].filter(([, choice]) => choice.checked.checked).map(([id]) => id);
                    if (!ids.length) throw new Error('Select at least one script.');
                    const removing = evaluator.value === 'unassign';
                    if (removing && !window.confirm(`Remove the assignment from ${ids.length} selected scripts?`)) return;
                    await change('/assignments', 'PUT', {script_ids:ids,evaluator_id:removing ? null : Number(evaluator.value),
                        due_date:due.value || null,keep_due_date:keepDate.checked});
                    if (parent.isConnected) showNotice(`${ids.length} ${ids.length === 1 ? 'script' : 'scripts'} ${removing ? 'unassigned' : 'updated'}.`);
                });
                const apply = form.querySelector('button[type=submit]');
                function previewSplit() {
                    const ids = [...scriptChoices].filter(([,choice]) => choice.checked.checked && choice.unassigned).map(([id])=>id);
                    const plan = available.map(person => ({...person, scripts:[]}));
                    for (const id of ids) {
                        const next = plan.reduce((best,person) => Number(person.remaining) + person.scripts.length
                            < Number(best.remaining) + best.scripts.length ? person : best);
                        next.scripts.push(id);
                    }
                    const dialog = node('dialog',null,{class:'submission-dialog','aria-label':'Even assignment preview'});
                    dialog.append(node('h2','Even assignment preview'), node('p',
                        `${ids.length} unassigned scripts · ${due.value || settings.default_due_date || 'No due date'}`));
                    table(dialog, ['Evaluator','Remaining','Completed','New scripts','Remaining after'],
                        plan.map(person => [person.display_name,person.remaining,person.completed,person.scripts.length,Number(person.remaining)+person.scripts.length]));
                    const message = node('p','',{role:'alert',hidden:''});
                    const cancel = button('Back',() => dialog.close());
                    const confirm = button('Apply assignments',async () => {
                        confirm.disabled = cancel.disabled = true;
                        try {
                            await request(endpoint+'/split-assignments','PUT',{groups:plan.filter(person=>person.scripts.length)
                                .map(person=>({evaluator_id:person.id,script_ids:person.scripts,due_date:due.value || null}))});
                            dialog.close();
                            await reload();
                            showNotice(`${ids.length} ${ids.length === 1 ? 'script' : 'scripts'} assigned.`);
                        } catch (error) {
                            if (!dialog.isConnected) report(error);
                            else { message.hidden = false; message.textContent = error.message; }
                        } finally { confirm.disabled = cancel.disabled = false; }
                    },true);
                    const buttons = node('div',null,{class:'fields'});
                    buttons.append(cancel,confirm);
                    dialog.append(message,buttons);
                    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
                    document.body.append(dialog);
                    dialog.showModal();
                }
                function updateSelection() {
                    const chosen = [...scriptChoices.values()].filter(choice => choice.checked.checked);
                    const selectedCount = chosen.length;
                    count.textContent = selectedCount > assignmentLimit
                        ? `${selectedCount} selected. Update up to ${assignmentLimit} at a time.` : `${selectedCount} selected`;
                    clear.disabled = selectedCount === 0;
                    apply.disabled = selectedCount === 0 || selectedCount > assignmentLimit || !evaluator.value;
                    split.disabled = available.length < 2 || !selectedCount || selectedCount > assignmentLimit
                        || chosen.some(choice => !choice.unassigned);
                    due.disabled = evaluator.value === 'unassign';
                    keepDate.disabled = due.disabled || Boolean(due.value);
                }
                function filterFaculty() {
                    const choice = evaluator.value;
                    const term = search.value.trim().toLowerCase();
                    evaluator.replaceChildren(node('option','Choose an evaluator',{value:'',disabled:''}),
                        ...available.filter(person=>`${person.display_name} ${person.username}`.toLowerCase().includes(term))
                            .map(person=>node('option',`${person.display_name} · ${person.remaining} remaining · ${person.completed} completed`,{value:person.id})),
                        node('option','Remove assignment',{value:'unassign'}));
                    evaluator.value = [...evaluator.options].some(option=>option.value===choice) ? choice : '';
                    updateSelection();
                }
                function selectUnassigned(enabled) {
                    let remaining = assignmentLimit;
                    for (const choice of scriptChoices.values()) {
                        choice.checked.checked = enabled && choice.unassigned && remaining > 0;
                        if (choice.checked.checked) remaining--;
                    }
                    updateSelection();
                }
                selectAll.disabled = unassignedCount === 0;
                for (const choice of scriptChoices.values()) choice.checked.addEventListener('change', updateSelection);
                evaluator.addEventListener('change', updateSelection);
                due.addEventListener('input',updateSelection);
                search.addEventListener('input',filterFaculty);
                filterFaculty();
            }
        }
        await reload();
        if (focus) {
            const destination = focus.batch ? work : parent.querySelector('[data-scan-exceptions]');
            destination?.scrollIntoView({block:'start'});
        }
    }

    async function scannerHome(parent) {
        const papers = await request(base + '/papers');
        if (!papers.length) {
            section(parent).append(node('p', 'No papers assigned for scanning.'));
            return;
        }
        const paper = select(papers.map(row => [row.id, `${row.academic_year} · ${row.name} · ${row.code} · ${row.title}`]));
        const output = node('div');
        async function show() {
            const target = node('div');
            output.replaceChildren(target);
            try {
                await showScans(target, {id:paper.value}, false);
            } catch (error) {
                if (target.isConnected) showNotice(error.message, true);
            }
        }
        parent.append(field('Assigned paper', paper), output);
        paper.addEventListener('change', show);
        await show();
    }

    return {showScans, scannerHome};
}

