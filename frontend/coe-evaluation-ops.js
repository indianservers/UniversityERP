export function createEvaluationOperations({node,button,section,field,select,table,request,showNotice,statusBadge}) {
    const endpoint = paper => `/coe/papers/${paper.id}/evaluation-operations`;
    const progressFields = {
        scripts:'Approved scans', assigned:'Assigned', started:'Started', submitted:'In review',
        returned:'Returned', approved:'Evaluation approved', moderation:'Moderation', overdue:'Overdue',
    };
    const strategies = {random:'Random per evaluator',high:'Highest totals',low:'Lowest totals',disputed:'Disputed evaluations'};

    function form(parent,label,fields,submit) {
        const element = node('form',null,{class:'fields'});
        const control = node('button',label,{type:'submit'});
        element.append(...fields,control);
        element.addEventListener('submit',async event => {
            event.preventDefault();
            control.disabled = true;
            try {
                await submit();
            } catch (error) {
                showNotice(error.message,true);
            } finally {
                control.disabled = false;
            }
        });
        parent.append(element);
    }

    function progressTable(parent,label,rows,display) {
        table(parent,[label,...Object.values(progressFields)],rows.map(row => [
            display(row),...Object.keys(progressFields).map(key => row[key]),
        ]));
    }

    async function mount(parent,paper,links) {
        const shell = node('details',null,{class:'card evaluation-operations'});
        const body = node('div');
        const refreshButton = button('Refresh evaluation operations',() => refresh());
        shell.append(node('summary','Evaluation operations'),refreshButton,body);
        parent.append(shell);
        let requestVersion = 0;
        async function load() {
            const version = ++requestVersion;
            const ops = endpoint(paper);
            const [data,year,quality] = await Promise.all([
                request(ops),
                request(`/coe/evaluation-operations?${new URLSearchParams({academic_year:paper.academic_year})}`),
                request(ops + '/quality'),
            ]);
            if (!body.isConnected || version !== requestVersion) return;
            body.replaceChildren();
            const progress = section(body,'Progress by paper');
            if (year.length) progressTable(progress,'Paper',year,row =>
                button(`${row.code} · ${row.name}`,() => links.paper(row.id)));
            const perEvaluator = section(body,'Progress by evaluator');
            if (data.evaluators.length) progressTable(perEvaluator,'Evaluator',data.evaluators,row =>
                button(row.evaluator,() => links.evaluator(row.evaluator)));
            else perEvaluator.append(node('p','No approved scripts are available.'));
            renderBalance(body,ops,load);
            renderQuality(body,ops,quality,links,load);
            renderCloseout(body,data.closeout,links);
        }
        function refresh() {
            const version = requestVersion + 1;
            return load().catch(error => {
                if (body.isConnected && version === requestVersion) body.replaceChildren(node('p',error.message,{role:'alert'}));
            });
        }
        shell.addEventListener('toggle',() => {
            if (shell.open) refresh();
        });
        if (links.expanded) {
            shell.open = true;
        }
        return {reload:() => shell.open ? refresh() : Promise.resolve(), expanded:() => shell.open};
    }

    function renderBalance(parent,ops,refresh) {
        const area = section(parent,'Balanced assignments');
        const preview = node('div');
        const count = node('input',null,{type:'number',min:'1',max:'100',value:'50',required:''});
        const due = node('input',null,{type:'date'});
        form(area,'Preview assignments',[field('Maximum scripts',count),field('New due date',due)],async () => {
            const options = {count:count.valueAsNumber,due_date:due.value || null};
            const proposed = await request(ops + '/balance','POST',options);
            preview.replaceChildren();
            if (!proposed.length) {
                preview.append(node('p','No unassigned scripts can be matched to an active evaluator.'));
                return;
            }
            table(preview,['Script','Suggested evaluator','Pending workload after assignment','Due date'],proposed.map(row =>
                [row.script_id,row.evaluator,row.workload_after,row.due_date]));
            form(preview,'Apply preview',[],async () => {
                await request(ops + '/balance/apply','POST',{...options,assignments:proposed.map(row =>
                    ({script_id:row.script_id,evaluator_id:row.evaluator_id,workload_after:row.workload_after,
                        due_date:row.due_date,previous_due_date:row.previous_due_date}))});
                showNotice(`Assigned ${proposed.length} scripts.`);
                await refresh();
            });
        });
        area.append(preview);
    }

    function renderQuality(parent,ops,data,links,refresh) {
        const area = section(parent,'Sample-based quality review');
        area.classList.add('evaluation-quality');
        const strategy = select(Object.entries(strategies));
        strategy.setAttribute('aria-label','Sampling method');
        const count = node('input',null,{type:'number',min:'1',max:'25',value:'3',required:''});
        const evaluator = select([['','All evaluators'],...data.evaluators.map(person => [person.id,person.username])]);
        form(area,'Create quality sample',[field('Sampling method',strategy),field('Sample size',count),field('Evaluator',evaluator)],async () => {
            const result = await request(ops + '/quality','POST',{strategy:strategy.value,count:count.valueAsNumber,
                evaluator_id:evaluator.value ? Number(evaluator.value) : null});
            showNotice(`Created ${result.sampled} quality checks.`);
            await refresh();
        });
        if (!data.rows.length) {
            area.append(node('p','No quality checks have been created.'));
            return;
        }
        const labels = {open:'Open',flagged:'Follow-up required',cleared:'Cleared',returned:'Returned for correction'};
        table(area,['Sample','Evaluator','Method','Status','Decision'],data.rows.map(row => {
            const controls = node('div');
            if (row.note) controls.append(node('p',row.note));
            if (['open','flagged'].includes(row.state)) {
                const action = select([['clear','Clear check'],['flag','Flag for follow-up'],['return','Return for correction']]);
                action.setAttribute('aria-label',`Decision for quality check ${row.id}`);
                const reason = node('input',null,{maxlength:'500',required:''});
                form(controls,'Save quality decision',[field('Decision',action),field(`Quality note for check ${row.id}`,reason)],async () => {
                    await request(`${ops}/quality/${row.id}`,'POST',{action:action.value,note:reason.value});
                    await refresh();
                });
            }
            const current = row.evaluation_revision === row.current_revision;
            const label = current ? `Review script ${row.script_id}` : `View current script ${row.script_id}`;
            return [button(label,() => links.review(row.script_id)),row.evaluator,
                strategies[row.strategy],statusBadge(labels[row.state],row.state === 'flagged' ? 'danger' :
                    row.state === 'cleared' ? 'success' : 'warning'),controls];
        }));
    }

    function renderCloseout(parent,checks,links) {
        const area = section(parent,'Paper closeout checklist');
        const blocked = checks.some(check => check.count > 0);
        area.append(statusBadge(blocked ? 'Handoff blocked' : 'Evaluation checks complete',blocked ? 'warning' : 'success'));
        table(area,['Check','Open','Items'],checks.map(check => {
            const entries = node('div',null,{class:'closeout-links'});
            for (const id of check.items) {
                const scan = ['scan_approval','scan_drafts'].includes(check.key);
                const registration = ['missing','no_scan'].includes(check.key);
                const student = check.students?.[id];
                const linkName = scan ? `Batch ${id}` : registration ? `Student ${student || id}` : `Script ${id}`;
                entries.append(button(linkName,() => {
                    if (scan || registration) links.scan(scan ? {batch:id} : {student});
                    else if (check.key === 'scan_issues') links.issues(id);
                    else links.script(id);
                }));
            }
            if (check.count > check.items.length) entries.append(node('span',`${check.count - check.items.length} more`));
            return [check.label,check.count,entries];
        }));
        if (!blocked) area.append(node('a','Open Marks Management',{href:'#marks'}));
    }

    async function reassign(parent,paper,script,refresh) {
        const path = `${endpoint(paper)}/scripts/${script}/reassign`;
        const data = await request(path);
        if (!parent.isConnected) return;
        parent.replaceChildren(node('h2',`Reassign script ${script}`),node('p',
            `Current evaluator ${data.evaluator || 'Unavailable'} · Due ${data.due_date || '—'} · ${data.scored} scored questions · ${data.annotations} annotations`));
        if (data.opened_at) parent.append(node('p','The current evaluator has opened this booklet.'));
        if (!data.candidates.length) {
            parent.append(node('p','Assign another active evaluator to this paper in Exam Duties.'));
            return;
        }
        if (data.scored || data.annotations) parent.append(node('p','The existing draft will be kept in Audit History. The new evaluator starts with a fresh score sheet.'));
        const assignee = select(data.candidates.map(person => [person.id,`${person.username} · ${person.workload} pending`]));
        assignee.setAttribute('aria-label','New evaluator');
        const due = node('input',null,{type:'date'});
        due.value = data.due_date || '';
        const reason = node('input',null,{required:'',maxlength:'500'});
        form(parent,'Confirm reassignment',[field('New evaluator',assignee),field('Due date',due),field('Reassignment reason',reason)],async () => {
            await request(path,'POST',{revision:data.revision,old_evaluator_id:data.evaluator_id,
                old_due_date:data.due_date, opened_at:data.opened_at,evaluator_id:Number(assignee.value),
                due_date:due.value || null,reason:reason.value.trim()});
            showNotice('Script reassigned. The previous evaluator’s access was revoked.');
            await refresh();
        });
    }

    return {mount,reassign};
}
