import { API_BASE, COE_AI_PROVIDER } from './common/runtime-config.js';
import { createEvaluationOperations } from './coe-evaluation-ops.js';
import { compareDrafts, describeDraftValue } from './coe-draft.js';
import { deadline, queueClock } from './coe-live.js';

const stateLabels = {
    draft:'Draft', returned:'Returned', submitted:'Submitted', approved:'Reviewer approved',
    escalated:'Moderation required', assigned:'Assigned', unassigned:'Unassigned',
    second_pending:'Second evaluation assigned',
};
const scanIssues = {
    unreadable:'Unreadable page', missing:'Missing page', wrong_booklet:'Wrong answer booklet',
    identifier_visible:'Student identifier visible', other:'Other scan issue',
};

function workPosition(script) {
    const key = `coe-evaluation-position:${document.getElementById('account')?.textContent || ''}`;
    function entries() {
        try {
            const value = JSON.parse(localStorage.getItem(key) || '[]');
            return Array.isArray(value) ? value : [];
        } catch {
            return [];
        }
    }
    const saved = entries().find(row => row?.script === script);
    const position = {
        script, page:Number.isInteger(saved?.page) && saved.page > 0 ? saved.page : 1,
        question:Number.isInteger(saved?.question) && saved.question >= 0 ? saved.question : null,
    };
    return {
        position,
        save(change) {
            Object.assign(position,change);
            try {
                const recent = entries().filter(row => row?.script !== script);
                localStorage.setItem(key,JSON.stringify([position,...recent].slice(0,100)));
            } catch {
                // Scoring still works when browser storage is unavailable.
            }
        },
    };
}

export function createEvaluationViews(ui) {
    const {node, button, section, field, select, table, request, showNotice, statusBadge, openPaper, openScans} = ui;
    const operations = createEvaluationOperations(ui);
    function evaluationBadge(state) {
        const tones = {approved:'success', submitted:'progress', returned:'warning', escalated:'danger', second_pending:'progress'};
        return statusBadge(stateLabels[state] || 'Ready to evaluate', tones[state] || 'neutral');
    }
    function fileUrl(path) {
        return API_BASE.replace(/\/$/, '') + path;
    }

    function scriptPanel(parent, path, options = {}) {
        const panel = section(parent, 'Answer booklet');
        panel.classList.add('evaluation-booklet');
        const href = fileUrl(path);
        const viewer = node('div',null,{class:'booklet-viewer'});
        panel.append(node('a', 'Open PDF in a new tab', {href,target:'_blank',rel:'noopener noreferrer'}),
            viewer);
        import('./coe-pdf.js').then(({renderBooklet}) => renderBooklet(viewer,path,{node,button,field,...options}))
            .catch(() => { viewer.textContent = 'The booklet could not be displayed. Open the PDF in a new tab.'; });
        return panel;
    }

    function reviewBooklet(layout, path, annotations = []) {
        let viewer;
        const panel = scriptPanel(layout,path,{ready:instance => { viewer = instance; }});
        if (!annotations.length) return;
        const notes = section(panel,'Page-linked annotations');
        const list = node('ul',null,{class:'script-note-list'});
        for (const annotation of annotations) {
            const item = node('li');
            item.append(button(`Page ${annotation.page} · Question ${annotation.question}`,() => viewer?.goTo(annotation.page)),
                node('p',annotation.text));
            list.append(item);
        }
        notes.append(list);
    }

    function markValue(value) {
        return value == null ? '—' : Number(value).toLocaleString(undefined, {maximumFractionDigits:2});
    }

    function scorePanel(parent, data, editable, canReturn = false) {
        const panel = section(parent, 'Question-wise marks');
        panel.classList.add('evaluation-marks');
        const {questions, optional_groups, marking_scheme, maximum} = data.paper_setup;
        const scheme = node('details', null, {open:''});
        scheme.append(node('summary','Marking scheme'), node('p',marking_scheme));
        panel.append(scheme);
        if (data.note) panel.append(node('p',data.note,{class:'evaluation-note'}));
        if (optional_groups.length) panel.append(node('p', optional_groups.map(
            group => `${group.label} · Score exactly ${group.answer_count}`,
        ).join(' / ')));
        const marks = new Map();
        const omissions = new Map();
        const completionCells = new Map();
        const feedbackInputs = new Map();
        const existing = data.response.scores || {};
        const flags = data.question_feedback || {};
        const previous = data.previous_scores || {};
        const previousOmissions = new Set(data.previous_not_attempted || []);
        const initialOmissions = new Set(data.response.not_attempted || []);
        const corrections = node('ul',null,{class:'correction-list'});
        if (Object.keys(flags).length) {
            const checklist = node('details',null,{open:''});
            checklist.append(node('summary',data.state === 'returned' ? 'Questions to recheck' : 'Return feedback'),corrections);
            panel.append(checklist);
        }
        const headers = ['Question','Type','Maximum','Marks'];
        if (editable) headers.push('Completion');
        if (canReturn) headers.push('Return feedback');
        table(panel, headers, questions.map(question => {
            const input = node('input',null,{type:'number', step:'.01', min:'0', max:question.maximum,
                'aria-label':`Marks for question ${question.label}`});
            input.value = Object.hasOwn(existing,question.label) ? existing[question.label] : '';
            marks.set(question.label,input);
            const omitted = node('input',null,{type:'checkbox','aria-label':`Not attempted for question ${question.label}`});
            omissions.set(question.label,omitted);
            function applyOmission(checked, preserve = false) {
                if (checked) {
                    if (!input.disabled && preserve) input.dataset.lastMark = input.value;
                    input.value = '0';
                } else if (input.disabled && preserve) {
                    input.value = input.dataset.lastMark ?? '';
                }
                omitted.checked = checked;
                input.disabled = checked;
            }
            applyOmission(initialOmissions.has(question.label));
            omitted.addEventListener('input',() => applyOmission(omitted.checked,true));
            if (Object.hasOwn(flags,question.label)) {
                const item = node('li');
                const text = `Question ${question.label} · ${flags[question.label]}`;
                item.append(editable ? button(text,() => (input.disabled ? omitted : input).focus()) : node('span',text));
                corrections.append(item);
            }
            const prior = Object.hasOwn(previous,question.label) ? previous[question.label] : null;
            const value = node('div',null,{class:'score-cell'});
            if (editable) value.append(input,field('Not attempted',omitted));
            else value.append(node('span',omitted.checked ? '0 · Not attempted' : markValue(input.value === '' ? null : input.value)));
            if (!editable && Object.keys(previous).length &&
                (((prior != null || input.value !== '') && Number(prior ?? NaN) !== Number(input.value || NaN))
                || previousOmissions.has(question.label) !== omitted.checked)) {
                value.append(node('small',`Previously ${previousOmissions.has(question.label) ? '0 · Not attempted' : markValue(prior)}`));
            }
            const label = node('div',question.label,{class:'score-question'});
            if (question.rubric || question.partial_credit) {
                const rubric = node('details',null,{class:'score-rubric'});
                rubric.append(node('summary','Rubric'));
                if (question.rubric) rubric.append(node('p',question.rubric));
                if (question.partial_credit) rubric.append(node('strong','Partial credit'),node('p',question.partial_credit));
                label.append(rubric);
            }
            const row = [label,question.group || 'Compulsory',markValue(question.maximum),value];
            if (editable) {
                const completion = node('span',null,{class:'question-completion'});
                completionCells.set(question.label,completion);
                row.push(completion);
            }
            if (canReturn) {
                const feedback = node('textarea',null,{rows:'2',maxlength:'500','aria-label':`Return reason for question ${question.label}`});
                feedbackInputs.set(question.label,feedback);
                row.push(feedback);
            }
            return row;
        }));
        if (canReturn) {
            for (const row of panel.querySelectorAll('tr')) row.lastElementChild.classList.add('question-feedback-field');
        }
        const markInputs = [...marks.values()];
        const completionSummary = node('div',null,{class:'completion-summary','aria-live':'polite'});
        if (editable) panel.querySelector('.table-wrap').before(completionSummary);
        if (editable) {
            panel.append(node('p','Enter moves to the next question. Shift+Enter moves back. Ctrl/⌘+S saves the draft.',
                {class:'scoring-hint'}));
            function move(event,index,input) {
                if (event.key !== 'Enter' || event.isComposing) return;
                event.preventDefault();
                const nextIndex = index + (event.shiftKey ? -1 : 1);
                const next = markInputs[nextIndex];
                if (input.reportValidity() && next) {
                    if (next.disabled) omissions.get(questions[nextIndex].label).focus();
                    else { next.focus(); next.select(); }
                }
            }
            markInputs.forEach((input,index) => {
                input.addEventListener('keydown',event => move(event,index,input));
                omissions.get(questions[index].label).addEventListener('keydown',event => move(event,index,input));
            });
        }
        const total = node('p',null,{class:'evaluation-total','aria-live':'polite'});
        function updateTotal() {
            const value = [...marks.values()].reduce((sum,input) =>
                sum + (Number.isFinite(input.valueAsNumber) ? Math.round(input.valueAsNumber * 100) : 0),0) / 100;
            total.textContent = `Total ${markValue(value)} / ${markValue(maximum)}`;
            if (!editable) return;
            const completed = question => {
                const control = marks.get(question.label);
                return control.value !== '' && control.checkValidity();
            };
            const compulsory = questions.filter(question => !question.group);
            const valid = compulsory.filter(completed).length;
            completionSummary.replaceChildren(statusBadge(`Compulsory ${valid}/${compulsory.length}`,
                valid === compulsory.length ? 'success' : 'warning'));
            for (const group of optional_groups) {
                const count = questions.filter(question => question.group === group.label && completed(question)).length;
                completionSummary.append(statusBadge(`${group.label} ${count}/${group.answer_count}`,
                    count === group.answer_count ? 'success' : count > group.answer_count ? 'danger' : 'warning'));
            }
            for (const question of questions) {
                const control = marks.get(question.label);
                const [text,tone] = omissions.get(question.label).checked ? ['Not attempted','neutral'] :
                    !control.checkValidity() ? ['Check marks','danger'] :
                    completed(question) ? ['Scored','success'] : question.group ? ['Optional','neutral'] : ['Missing','warning'];
                completionCells.get(question.label).replaceChildren(statusBadge(text,tone));
            }
        }
        panel.append(total);
        updateTotal();
        const comments = node('textarea',null,{maxlength:'4000',rows:'3'});
        comments.value = data.response.comments || '';
        if (editable) panel.append(field('Evaluator comments',comments));
        else if (comments.value) panel.append(node('p',comments.value));
        return {
            panel,
            controls:[...marks.values(),...omissions.values(),comments],
            questions,
            markInputs,
            omissionInputs:[...omissions.values()],
            focusQuestion:label => {
                const mark = marks.get(label);
                (mark?.disabled ? omissions.get(label) : mark)?.focus();
            },
            write(response) {
                for (const [label,input] of marks) {
                    const omitted = omissions.get(label);
                    omitted.checked = (response.not_attempted || []).includes(label);
                    input.disabled = omitted.checked;
                    input.value = omitted.checked ? '0' : Object.hasOwn(response.scores,label) ? response.scores[label] : '';
                    delete input.dataset.lastMark;
                }
                comments.value = response.comments || '';
                updateTotal();
            },
            showFeedback:visible => panel.classList.toggle('show-question-feedback',visible),
            readFeedback:() => Object.fromEntries([...feedbackInputs].filter(([,input]) => input.value.trim())
                .map(([label,input]) => [label,input.value.trim()])),
            review:() => {
                const issues = [];
                for (const question of questions) {
                    const input = marks.get(question.label);
                    if (!input.checkValidity()) issues.push([question.label,`Question ${question.label} must be between 0 and ${question.maximum}.`]);
                    else if (!question.group && input.value === '') issues.push([question.label,`Score compulsory question ${question.label}.`]);
                }
                const groups = optional_groups.map(group => {
                    const options = questions.filter(question => question.group === group.label);
                    const selected = options.filter(question => marks.get(question.label).value !== '');
                    if (selected.length !== group.answer_count) {
                        issues.push([(selected[0] || options[0]).label,`Score exactly ${group.answer_count} answers in ${group.label}.`]);
                    }
                    return `${group.label} · ${selected.length ? selected.map(question => omissions.get(question.label).checked
                        ? `${question.label} (not attempted)` : question.label).join(', ') : 'None selected'}`;
                });
                const unattempted = [...omissions].filter(([,input]) => input.checked).map(([label]) => label);
                return {issues,groups,total:total.textContent,unattempted};
            },
            updateTotal,
            read:() => ({
                revision:data.revision,
                scores:Object.fromEntries([...marks.entries()].filter(([, input]) => input.value !== '')
                    .map(([label,input]) => [label,input.value])),
                comments:comments.value,
                not_attempted:[...omissions].filter(([,input]) => input.checked).map(([label]) => label),
            }),
        };
    }

    function reviewDialog(score, submit, hasQueue) {
        const read = score.review();
        const dialog = node('dialog',null,{class:'submission-dialog','aria-labelledby':'submission-review-title'});
        const heading = node('h2','Review submission',{id:'submission-review-title'});
        const footer = node('div',null,{class:'fields'});
        dialog.append(heading,node('p',read.total,{class:'evaluation-total'}));
        if (read.groups.length) {
            const groups = node('ul',null,{class:'submission-list'});
            groups.append(...read.groups.map(group => node('li',group)));
            dialog.append(groups);
        }
        if (read.unattempted.length) dialog.append(node('p',`Not attempted · ${read.unattempted.join(', ')}`));
        if (read.issues.length) {
            const issues = node('ul',null,{class:'correction-list'});
            for (const [label,message] of read.issues) {
                const item = node('li');
                item.append(button(message,() => { dialog.close(); score.focusQuestion(label); }));
                issues.append(item);
            }
            dialog.append(issues);
        } else {
            dialog.append(node('p','Submitting locks your scores and sends this script for review.'));
        }
        footer.append(button('Back to marks',() => dialog.close()));
        const feedback = node('p','',{role:'alert',hidden:''});
        const submitButtons = [];
        async function confirm(openNext) {
            for (const control of submitButtons) control.disabled = true;
            try {
                await submit(openNext);
                dialog.close();
            } catch (error) {
                feedback.hidden = false;
                feedback.textContent = error.message;
                for (const control of submitButtons) control.disabled = false;
            }
        }
        submitButtons.push(button('Submit for review',() => confirm(false),true));
        if (hasQueue) submitButtons.push(button('Submit and open next',() => confirm(true),true));
        for (const control of submitButtons) control.disabled = read.issues.length > 0;
        footer.append(...submitButtons);
        dialog.append(feedback,footer);
        dialog.addEventListener('close',() => dialog.remove(),{once:true});
        document.body.append(dialog);
        dialog.showModal();
    }

    function detailShell(parent, title, back) {
        parent.replaceChildren();
        window.scrollTo(0,0);
        const heading = section(parent,title);
        heading.classList.add('evaluation-toolbar');
        heading.append(button('Back to list',back));
        const columns = node('div',null,{class:'evaluation-columns'});
        const mobile = node('div',null,{class:'evaluation-panel-switch',role:'group','aria-label':'Choose scoring panel'});
        for (const [id,label] of [['booklet','Booklet'],['marks','Marks']]) {
            const control = button(label,() => columns.dispatchEvent(new CustomEvent('choose-panel',{detail:id})));
            control.dataset.panel = id;
            mobile.append(control);
        }
        columns.addEventListener('choose-panel',event => {
            columns.dataset.mobilePanel = event.detail;
            for (const control of mobile.children) control.setAttribute('aria-pressed',String(control.dataset.panel === event.detail));
        });
        columns.dispatchEvent(new CustomEvent('choose-panel',{detail:'booklet'}));
        const splitter = node('div',null,{class:'evaluation-splitter',role:'separator',tabindex:'0',
            'aria-label':'Resize evaluation panels','aria-orientation':'vertical','aria-valuemin':'30','aria-valuemax':'70'});
        let fraction = 54;
        function resize(value) {
            fraction = Math.min(70,Math.max(30,Math.round(value)));
            columns.style.setProperty('--booklet-share',`${fraction}%`);
            splitter.setAttribute('aria-valuenow',String(fraction));
            splitter.setAttribute('aria-valuetext',`${fraction}% booklet width`);
        }
        resize(fraction);
        function positionFromPointer(event) {
            const bounds = columns.getBoundingClientRect();
            resize((event.clientX - bounds.left) / bounds.width * 100);
        }
        splitter.addEventListener('pointerdown',event => {
            splitter.setPointerCapture(event.pointerId);
            positionFromPointer(event);
        });
        splitter.addEventListener('pointermove',event => {
            if (splitter.hasPointerCapture(event.pointerId)) positionFromPointer(event);
        });
        splitter.addEventListener('keydown',event => {
            const changes = {ArrowLeft:fraction - 3,ArrowRight:fraction + 3,Home:30,End:70};
            if (!Object.hasOwn(changes,event.key)) return;
            event.preventDefault();
            resize(changes[event.key]);
        });
        columns.append(splitter);
        parent.append(mobile,columns);
        return columns;
    }

    function fail(error) {
        showNotice(error.message,true);
    }

    function conflictDialog(latest, comparison, sameRubric, apply) {
        const dialog = node('dialog',null,{class:'submission-dialog conflict-dialog','aria-label':'Compare draft changes'});
        dialog.append(node('h2','Compare draft changes'));
        const choices = new Map();
        const controls = [];
        const editing = sameRubric && ['draft','returned'].includes(latest.state);
        if (!editing) dialog.append(node('p',sameRubric ? 'This score sheet has moved forward. You can open the saved version.'
            : 'The paper setup changed. Open the saved version to work with its current rubric.'));
        else dialog.append(node('p',comparison.conflicts.length
            ? 'Choose which value to keep for questions or notes edited in both versions.'
            : 'Your edits and the saved edits can be combined.'));
        if (comparison.changes.length) table(dialog,['Field','Your draft','Saved version','Keep'],comparison.changes.map(entry => {
            const overlapping = comparison.conflicts.includes(entry);
            if (!editing || !overlapping) return [entry.label,describeDraftValue(entry.yours),describeDraftValue(entry.server),
                editing ? 'Combined automatically' : 'Saved version'];
            const choice = select([['','Choose version'],['local','Your draft'],['server','Saved version']]);
            choice.setAttribute('aria-label',`Version for ${entry.label}`);
            controls.push(choice);
            choice.addEventListener('change',() => {
                choices.set(entry,choice.value);
                accept.disabled = controls.some(input => !input.value);
            });
            return [entry.label,describeDraftValue(entry.yours),describeDraftValue(entry.server),choice];
        }));
        const actions = node('div',null,{class:'fields'});
        const accept = button(editing ? 'Save combined draft' : 'Open saved version',() => {
            dialog.close();
            apply(editing ? comparison.resolve(choices) : null);
        },true);
        accept.disabled = controls.length > 0;
        actions.append(button('Keep editing locally',() => dialog.close()),accept);
        dialog.append(actions);
        dialog.addEventListener('close',() => dialog.remove(),{once:true});
        document.body.append(dialog);
        dialog.showModal();
    }

    async function facultyWork(parent, script, back, queue) {
        const path = `/coe/evaluation/scripts/${script}`;
        const data = await request(path + '/work');
        await request(path + '/opened','POST');
        let goBack = back;
        const layout = detailShell(parent,`Script ${script} · ${stateLabels[data.state]}`,() => goBack());
        const editable = ['draft','returned'].includes(data.state);
        const resume = workPosition(script);
        let viewer;
        const booklet = scriptPanel(layout,path + '/file',{
            initialPage:resume.position.page,
            pageChanged:page => resume.save({page}),
            ready:instance => {
                viewer = instance;
                if (editable) {
                    annotationSubmit.disabled = false;
                }
            },
        });
        const score = scorePanel(layout,data,editable);
        const aiPanel = section(score.panel,'AI-assisted suggestion (human approval required)');
        const aiStatus = node('p','No AI suggestion requested.',{role:'status'});
        let aiRequestId = null;
        const aiButton = button('Request AI assistance',async () => {
            aiButton.disabled = true;
            aiStatus.textContent = 'Queueing AI assistance…';
            try {
                const queued = await request(`/coe/ai/scripts/${script}/request`,'POST',{
                    provider:COE_AI_PROVIDER, model:'', prompt_version:'v1', rubric_version:'v1', extracted_text:''
                });
                aiRequestId = queued.request_id;
                aiStatus.textContent = 'Running provider…';
                const result = await request(`/coe/ai/requests/${queued.request_id}/run`,'POST',{});
                aiStatus.textContent = ['awaiting_human','manual_review'].includes(result.status)
                    ? (result.review_required
                        ? `Manual review required: low confidence (${result.confidence ?? 'not provided'}; threshold ${result.confidence_threshold ?? 'configured'}). Review and enter final marks manually.`
                        : `Suggestion ready. Confidence: ${result.confidence ?? 'not provided'}. Review and enter final marks manually.`)
                    : (result.message || 'AI assistance is unavailable.');
                if (result.suggested_scores) {
                    aiPanel.append(table(node('div'),['Question','Suggested marks'],Object.entries(result.suggested_scores).map(([label,value]) => [label,markValue(value)])));
                    const explanations = result.explanations || result.question_explanations;
                    if (explanations && typeof explanations === 'object') {
                        aiPanel.append(table(node('div'),['Question','AI explanation'],Object.entries(explanations).map(([label,value]) => [label,String(value)])));
                    } else if (typeof explanations === 'string' && explanations.trim()) {
                        aiPanel.append(node('p',explanations.trim(),{class:'evaluation-note'}));
                    }
                    if (Array.isArray(result.flags) && result.flags.length) {
                        const flags = node('ul',null,{class:'correction-list'});
                        flags.append(...result.flags.slice(0,50).map(flag => node('li',typeof flag === 'string' ? flag : JSON.stringify(flag))));
                        aiPanel.append(node('h3','AI review flags'),flags);
                    }
                    const decisions = node('div',null,{class:'toolbar-row'});
                    for (const [decision,label] of [['accepted','Accept suggestion'],['overridden','I entered different marks'],['rejected','Reject suggestion']]) {
                        const control = button(label,async () => {
                            control.disabled = true;
                            try {
                                await request(`/coe/ai/requests/${aiRequestId}/decision`,'POST',{decision,note:'Human decision recorded from evaluator workspace'});
                                aiStatus.textContent = `AI suggestion ${decision}. Final marks remain in the manual score sheet.`;
                                decisions.remove();
                            } catch (error) { aiStatus.textContent = error.message || 'Unable to record AI decision.'; control.disabled = false; }
                        });
                        decisions.append(control);
                    }
                    aiPanel.append(decisions);
                }
            } catch (error) {
                aiStatus.textContent = error.message || 'AI assistance failed; no marks were changed.';
                aiButton.disabled = false;
            }
        });
        aiPanel.append(aiStatus,aiButton);
        if (['submitted','escalated'].includes(data.state)) {
            const correction = section(score.panel,'Request a marks correction');
            const form = node('form',null,{class:'fields'});
            const reason = node('textarea',null,{required:'',maxlength:500,rows:2});
            const send = node('button','Send correction request',{type:'submit'});
            form.append(field('Correction reason',reason),send);
            correction.append(form);
            form.addEventListener('submit',async event => {
                event.preventDefault();
                send.disabled = true;
                try {
                    await request(path + '/issues','POST',{page:1,kind:'marks_correction',note:reason.value});
                    correction.append(node('p','Correction requested.',{role:'status'}));
                    form.remove();
                } catch (error) {
                    fail(error);
                    send.disabled = false;
                }
            });
        }
        const annotations = [...(data.response.annotations || [])];
        const notes = section(booklet,'Page-linked annotations');
        const noteList = node('ul',null,{class:'script-note-list'});
        notes.append(noteList);
        function renderNotes() {
            if (!annotations.length) {
                noteList.replaceChildren(node('li','No page annotations yet.'));
                return;
            }
            noteList.replaceChildren(...annotations.map((annotation,index) => {
                const item = node('li');
                const jump = button(`Page ${annotation.page} · Question ${annotation.question}`,() => {
                    viewer?.goTo(annotation.page);
                    layout.dispatchEvent(new CustomEvent('choose-panel',{detail:'booklet'}));
                });
                item.append(jump,node('p',annotation.text));
                if (editable) item.append(button('Remove annotation',() => {
                    annotations.splice(index,1);
                    renderNotes();
                    queueSave();
                }));
                return item;
            }));
        }
        renderNotes();
        if (!editable) return;
        const annotationForm = node('form',null,{class:'fields'});
        const annotationQuestion = select(score.questions.map(question => [question.label,question.label]));
        const annotationText = node('textarea',null,{required:'',maxlength:'500',rows:'2'});
        const annotationSubmit = node('button','Pin to current page',{type:'submit',disabled:''});
        annotationForm.append(field('Question for annotation',annotationQuestion),field('Annotation',annotationText),annotationSubmit);
        notes.append(annotationForm);
        annotationForm.addEventListener('submit',event => {
            event.preventDefault();
            const text = annotationText.value.trim();
            if (!viewer || !text) return;
            if (annotations.length >= 100) {
                showNotice('Remove an annotation before adding another. The limit is 100 per script.',true);
                return;
            }
            annotations.push({page:viewer.getPage(),question:annotationQuestion.value,text});
            annotationText.value = '';
            renderNotes();
            queueSave();
        });
        score.markInputs.forEach((input,index) => {
            const remember = () => {
                resume.save({question:index});
                annotationQuestion.value = score.questions[index].label;
            };
            input.addEventListener('focus',remember);
            score.omissionInputs[index].addEventListener('focus',remember);
        });
        const savedIndex = resume.position.question;
        const target = score.markInputs[savedIndex];
        const remembered = target?.disabled ? score.omissionInputs[savedIndex] : target;
        if (remembered) {
            annotationQuestion.value = score.questions[resume.position.question].label;
            booklet.append(button(`Resume question ${score.questions[resume.position.question].label}`,() => {
                layout.dispatchEvent(new CustomEvent('choose-panel',{detail:'marks'}));
                remembered.focus();
            }));
            if (!matchMedia('(max-width: 980px)').matches) remembered.focus({preventScroll:true});
        }
        const issues = section(booklet,'Scan issues');
        const issueList = node('div');
        const issueToggle = button('Report scan issue',() => { issueForm.hidden = !issueForm.hidden; });
        const issueForm = node('form',null,{class:'fields',hidden:''});
        const issueKind = select(Object.entries(scanIssues));
        const issueText = node('textarea',null,{required:'',maxlength:'500',rows:'2'});
        const issueSubmit = node('button','Send scan report',{type:'submit',class:'primary'});
        issueForm.append(field('Issue type',issueKind),field('Details',issueText),issueSubmit);
        issues.append(issueToggle,issueForm,issueList);
        async function refreshIssues() {
            const records = await request(path + '/issues');
            if (!issues.isConnected) return;
            issueList.replaceChildren(...records.map(row => node('p',
                `${row.kind === 'marks_correction' ? 'Marks correction' : `Page ${row.page} · ${scanIssues[row.kind]}`} · ${row.resolution ? 'Resolved: ' + row.resolution : 'Awaiting COE'}`)));
        }
        refreshIssues().catch(error => {
            if (issues.isConnected) issueList.textContent = error.message;
        });
        issueForm.addEventListener('submit',async event => {
            event.preventDefault();
            issueSubmit.disabled = true;
            try {
                await request(path + '/issues','POST',{
                    page:viewer?.getPage() ?? resume.position.page,kind:issueKind.value,note:issueText.value,
                });
                issueText.value = '';
                issueForm.hidden = true;
                await refreshIssues();
                showNotice('Scan issue sent to the Controller.');
            } catch (error) {
                fail(error);
            } finally {
                issueSubmit.disabled = false;
            }
        });
        const status = node('p','Draft edits are saved automatically.',{role:'status'});
        const actions = node('div',null,{class:'fields'});
        score.panel.append(actions);
        let timer;
        let pending;
        let changed = false;
        let savingConflict = false;
        let baseline = data.response;
        function warnBeforeLeaving(event) {
            if (!score.panel.isConnected || (!changed && !pending)) return;
            event.preventDefault();
            event.returnValue = '';
        }
        function protectDraft() {
            window.addEventListener('beforeunload',warnBeforeLeaving);
        }
        function releaseDraft() {
            window.removeEventListener('beforeunload',warnBeforeLeaving);
        }
        const detach = new MutationObserver(() => {
            if (score.panel.isConnected) return;
            releaseDraft();
            detach.disconnect();
        });
        detach.observe(parent,{childList:true});
        const retry = button('Retry save',() => save().catch(fail));
        retry.hidden = true;
        const compare = button('Compare draft changes',async () => {
            compare.disabled = true;
            try {
                const latest = await request(path + '/work');
                if (!score.panel.isConnected) return;
                const comparison = compareDrafts(baseline,{...score.read(),annotations},latest.response,score.questions);
                const sameRubric = JSON.stringify(data.paper_setup) === JSON.stringify(latest.paper_setup);
                conflictDialog(latest,comparison,sameRubric,resolution => {
                    if (!resolution) {
                        facultyWork(parent,script,back,queue).catch(fail);
                        return;
                    }
                    baseline = latest.response;
                    data.revision = latest.revision;
                    score.write(resolution);
                    annotations.splice(0,annotations.length,...resolution.annotations);
                    renderNotes();
                    compare.hidden = true;
                    savingConflict = false;
                    changed = true;
                    protectDraft();
                    save().catch(fail);
                });
            } catch (error) {
                fail(error);
            } finally {
                compare.disabled = false;
            }
        });
        compare.hidden = true;
        const draftTools = node('div',null,{class:'draft-tools'});
        draftTools.append(status,retry,compare);
        score.panel.append(draftTools);
        async function save(submit = false, openNext = false) {
            clearTimeout(timer);
            while (pending) await pending;
            if (!score.panel.isConnected || (!submit && !changed)) return;
            if (savingConflict) {
                if (submit) throw new Error('Close the submission review and compare the draft changes first.');
                return;
            }
            if (!score.controls.every(control => control.checkValidity())) {
                if (submit) score.controls.find(control => !control.checkValidity()).reportValidity();
                else status.textContent = 'Check the marks before saving.';
                return;
            }
            changed = false;
            const payload = {...score.read(),annotations};
            protectDraft();
            retry.hidden = true;
            status.textContent = submit ? 'Submitting…' : 'Saving draft…';
            pending = request(path + (submit ? '/submit' : '/work'),submit ? 'POST' : 'PUT',payload)
                .then(saved => {
                    data.revision = saved.revision;
                    baseline = saved.response;
                    status.textContent = submit ? 'Submitted for review.' : changed ? 'Unsaved changes' : `Draft saved at ${new Date().toLocaleTimeString([],{
                        hour:'numeric',minute:'2-digit',second:'2-digit',
                    })}`;
                })
                .catch(error => {
                    changed = true;
                    if (error.status === 409 && /evaluation (changed|is locked)/i.test(error.message)) {
                        savingConflict = true;
                        compare.hidden = false;
                        status.textContent = 'A newer version is saved. Compare changes to continue.';
                        if (submit) throw new Error('Close the submission review and compare the draft changes first.');
                    } else {
                        retry.hidden = submit;
                        status.textContent = `Save failed · ${error.message}`;
                        if (submit) throw error;
                    }
                });
            try {
                await pending;
            } finally {
                pending = null;
                if (!changed) releaseDraft();
            }
            if (!submit || !score.panel.isConnected) return;
            try {
                if (openNext && queue) {
                    const {next} = await request(`${path}/next?${new URLSearchParams(queue)}`);
                    if (next) {
                        await facultyWork(parent,next,back,queue);
                        showNotice('Script submitted. Opened the next script.');
                        return;
                    }
                }
                await facultyWork(parent,script,back,queue);
                if (openNext) showNotice('Script submitted. No other editable scripts match this paper and filter.');
            } catch {
                await facultyWork(parent,script,back,queue).catch(() => {});
                showNotice('Script submitted. Return to the list to continue.',true);
            }
        }
        actions.append(button('Save draft',() => {
            changed = true;
            protectDraft();
            save().catch(fail);
        }),button('Review and submit',() => {
            if (document.querySelector('.submission-dialog[open]')) return;
            if (savingConflict) { compare.focus(); return; }
            reviewDialog(score,openNext => save(true,openNext),Boolean(queue));
        },true));
        score.panel.addEventListener('keydown',event => {
            if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey)) return;
            event.preventDefault();
            save().catch(fail);
        });
        goBack = async () => {
            try {
                await save();
                if (!changed || window.confirm('This draft could not be saved. Leave this script?')) {
                    releaseDraft();
                    back();
                }
            } catch (error) {
                fail(error);
            }
        };
        function queueSave() {
            score.updateTotal();
            changed = true;
            protectDraft();
            if (savingConflict) return;
            status.textContent = 'Unsaved changes';
            clearTimeout(timer);
            timer = setTimeout(() => save().catch(fail),800);
        }
        for (const control of score.controls) control.addEventListener('input',queueSave);
    }

    function paging(card, before, next, load) {
        if (before) card.append(button('Latest',() => load().catch(fail)));
        if (next) card.append(button('Older',() => load(next).catch(fail)));
    }

    async function facultyHome(parent) {
        const filters = {all:'All scripts',ready:'Ready',draft:'Draft',returned:'Returned',submitted:'Submitted',overdue:'Overdue'};
        const key = `coe-faculty-queue:${document.getElementById('account')?.textContent || ''}`;
        let initial = {};
        try { initial = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch { /* Storage can be disabled. */ }
        let queue = Object.hasOwn(filters,initial.queue) ? initial.queue : 'all';
        let sort = initial.sort === 'due' ? 'due' : 'recent';
        function savePosition(before, script = null, y = 0) {
            try { sessionStorage.setItem(key,JSON.stringify({queue,sort,before,script,y})); } catch { /* Storage can be disabled. */ }
        }
        async function load(before = 0, restore = null) {
            parent.replaceChildren();
            ui.facultyInbox(parent,script=>facultyWork(parent,script,()=>load(before).catch(fail),{queue,sort}).catch(fail));
            const card = section(parent,'Approved scripts');
            const filterBar = node('div',null,{class:'evaluation-filters',role:'group','aria-label':'Filter approved scripts'});
            const picker = select([['recent','Newest script first'],['due','Earliest due date first']],sort);
            picker.setAttribute('aria-label','Sort evaluations');
            picker.addEventListener('change',() => {
                sort = picker.value;
                load().then(() => parent.querySelector('[aria-label="Sort evaluations"]')?.focus()).catch(fail);
            });
            card.append(filterBar);
            card.append(field('Sort evaluations',picker));
            const output = node('div');
            const query = new URLSearchParams({before,queue,sort});
            savePosition(before,restore?.script,restore?.y);
            const refreshed = queueClock(card, () => request(`/coe/evaluation/scripts?${query}`), data => {
                filterBar.replaceChildren();
                for (const [key,label] of Object.entries(filters)) {
                    const count = data.counts?.[key === 'all' ? 'total' : key];
                    const control = button(count == null ? label : `${label} · ${count}`,() => {
                        if (queue === key) return;
                        queue = key;
                        load().then(() => parent.querySelector('.evaluation-filters [aria-pressed="true"]')?.focus()).catch(fail);
                    });
                    control.setAttribute('aria-pressed',String(queue === key));
                    filterBar.append(control);
                }
                output.replaceChildren();
                if (!data.rows.length) output.append(node('p',queue === 'all' ? 'No approved scripts are available for evaluation.'
                    : `No ${filters[queue].toLowerCase()} scripts.`));
                else table(output,['Script','Paper','Due','Status','Action'],data.rows.map(row => {
                    const open = button(['submitted','approved','escalated'].includes(row.evaluation_state) ? 'View evaluation' : 'Evaluate',() => {
                        const position = {script:row.id,y:window.scrollY};
                        savePosition(before,position.script,position.y);
                        facultyWork(parent,row.id,() => load(before,position).catch(fail),{queue,sort}).catch(fail);
                    });
                    open.dataset.script = row.id;
                    return [
                    `Script ${row.id}`, `${row.paper.name} · ${row.paper.code} · ${row.paper.title}`,
                    row.overdue ? statusBadge(`${row.due_date} · Overdue`,'danger')
                        : [row.due_date, deadline(row.due_date, row.evaluation_state)].filter(Boolean).join(' · '),
                    evaluationBadge(row.evaluation_state),
                    open,
                    ];
                }));
                paging(output,before,data.next,load);
                if (restore) {
                    const previous = restore;
                    restore = null;
                    requestAnimationFrame(() => {
                        if (!output.isConnected) return;
                        window.scrollTo(0,Number.isFinite(previous.y) ? Math.max(0,previous.y) : 0);
                        const control = [...output.querySelectorAll('[data-script]')].find(item => Number(item.dataset.script) === previous.script);
                        (control || picker).focus({preventScroll:true});
                    });
                }
            }, {node, button});
            card.append(output);
            await refreshed;
        }
        await load(Number.isSafeInteger(initial.before) && initial.before >= 0 ? initial.before : 0,
            initial.script != null || initial.y > 0 ? initial : null);
    }

    function decisionForm(parent, data, choices, action, score) {
        const form = node('form',null,{class:'fields'});
        const choice = select(choices);
        choice.setAttribute('aria-label','Decision');
        const note = node('textarea',null,{maxlength:'1000',rows:'2'});
        const submit = node('button','Save decision',{type:'submit',class:'primary'});
        form.append(field('Decision',choice),field('Reason',note),submit);
        if (score) {
            const guidance = node('p','Enter an overall reason or add feedback beside the questions to return.',{class:'scoring-hint'});
            function updateMode() {
                score.showFeedback(choice.value === 'return');
                guidance.hidden = choice.value !== 'return';
            }
            form.prepend(guidance);
            choice.addEventListener('change',updateMode);
            updateMode();
        }
        form.addEventListener('submit',async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                const flags = choice.value === 'return' && score ? score.readFeedback() : {};
                if (choice.value === 'return' && !note.value.trim() && !Object.keys(flags).length) {
                    throw new Error('Enter an overall reason or feedback for a question.');
                }
                await action(choice.value,note.value,data.revision,flags);
            } catch (error) {
                fail(error);
            } finally {
                submit.disabled = false;
            }
        });
        parent.append(form);
    }

    function revisionDiff(parent,data) {
        const previous = data.previous_response || (Object.keys(data.previous_scores || {}).length
            ? {scores:data.previous_scores,not_attempted:data.previous_not_attempted} : null);
        if (!previous || data.state === 'returned') return;
        const differences = section(parent,'Revision differences');
        const only = node('input',null,{type:'checkbox'});
        const output = node('div');
        differences.append(field('Changed questions only',only),output);
        function answer(response,label) {
            if ((response.not_attempted || []).includes(label)) return '0 · Not attempted';
            return markValue(Object.hasOwn(response.scores || {},label) ? response.scores[label] : null);
        }
        function draw() {
            const rows = data.paper_setup.questions.map(({label}) => {
                const before = answer(previous,label);
                const current = answer(data.response,label);
                return {label,before,current,changed:before !== current};
            }).filter(row => !only.checked || row.changed);
            output.replaceChildren();
            if (rows.length) table(output,['Question','Previous submission','Current submission','Change'],rows.map(row => [
                row.label,row.before,row.current,row.changed ? statusBadge('Changed','progress') : 'Unchanged',
            ]));
            else output.append(node('p','No question marks changed.'));
            if ((previous.comments || '') !== (data.response.comments || '') && data.previous_response) {
                output.append(node('h3','Evaluator comments'),
                    node('p',`Previous · ${previous.comments || '—'}`),node('p',`Current · ${data.response.comments || '—'}`));
            }
        }
        only.addEventListener('change',draw);
        draw();
    }

    async function reviewerHome(parent) {
        async function load(before = 0) {
            const data = await request(`/coe/review/scripts?before=${before}`);
            parent.replaceChildren();
            const card = section(parent,'Paper reviews');
            if (!data.rows.length) card.append(node('p','No evaluations available for review.'));
            else table(card,['Script','Status','Marks','Action'],data.rows.map(row => [
                row.script_id,evaluationBadge(row.state),markValue(row.total),
                button(row.state === 'submitted' ? row.reviewer_id ? 'Review script' : 'Claim and review' : 'View evaluation',
                    async event => {
                        const control = event.currentTarget;
                        control.disabled = true;
                        try {
                            if (row.state === 'submitted' && row.reviewer_id == null) {
                                await request(`/coe/review/scripts/${row.script_id}/claim`, 'POST', {revision:row.revision});
                            }
                            await examine(row.script_id,() => load(before).catch(fail));
                        } catch (error) {
                            fail(error);
                            await load(before).catch(fail);
                        } finally {
                            control.disabled = false;
                        }
                    }),
            ]));
            paging(card,before,data.next,load);
        }
        async function examine(script, back) {
            const path = `/coe/review/scripts/${script}`;
            const data = await request(path);
            const layout = detailShell(parent,`Script ${script} · ${stateLabels[data.state]}`,back);
            reviewBooklet(layout,path + '/file',data.response.annotations);
            const score = scorePanel(layout,data,false,data.state === 'submitted');
            revisionDiff(score.panel,data);
            if (data.state === 'submitted') decisionForm(score.panel,data,[
                ['approve','Approve'],['return','Return to evaluator'],['escalate','Escalate for moderation'],
            ],async (action,note,revision,question_feedback) => {
                await request(path + '/decision','POST',{action,note,revision,question_feedback});
                await load();
            },score);
        }
        await load();
    }

    function showModerationOutcome(parent,result) {
        if (!result) return;
        const outcome = section(parent,'Final moderated marks');
        const methods = {first:'First evaluation',second:'Second evaluation',adjusted:'Question-wise adjustment',current:'Current evaluation'};
        outcome.append(node('p',`${methods[result.method]} · Total ${markValue(result.total)}`,{class:'evaluation-total'}),
            node('p',result.reason));
        table(outcome,['Question','Final marks'],Object.entries(result.scores).map(([label,value]) => [
            label,result.not_attempted.includes(label) ? '0 · Not attempted' : markValue(value),
        ]));
    }

    function moderationForm(parent,data,send) {
        const area = section(parent,'Record moderated marks');
        const form = node('form',null,{class:'stack'});
        const controls = node('div',null,{class:'fields'});
        const method = select([['second','Use second evaluation'],['first','Use first evaluation'],
            ['adjusted','Adjust marks by question'],['return','Return to evaluator']]);
        method.setAttribute('aria-label','Moderation method');
        const note = node('textarea',null,{required:'',maxlength:'1000',rows:'2'});
        const adjusted = node('div',null,{hidden:''});
        const edits = data.paper_setup.questions.map(question => {
            const mark = node('input',null,{type:'number',min:'0',max:question.maximum,step:'.01','aria-label':`Final mark for question ${question.label}`});
            mark.value = Object.hasOwn(data.response.scores,question.label) ? data.response.scores[question.label] : '';
            const omitted = node('input',null,{type:'checkbox','aria-label':`Final question ${question.label} not attempted`});
            omitted.checked = (data.response.not_attempted || []).includes(question.label);
            mark.disabled = omitted.checked;
            omitted.addEventListener('input',() => {
                mark.disabled = omitted.checked;
                if (omitted.checked) mark.value = '0';
            });
            return {question,mark,omitted};
        });
        table(adjusted,['Question','Maximum','Final marks','Not attempted'],edits.map(({question,mark,omitted}) =>
            [question.label,markValue(question.maximum),mark,omitted]));
        function setAdjustmentMode() {
            const active = method.value === 'adjusted';
            adjusted.hidden = !active;
            for (const {mark,omitted} of edits) {
                omitted.disabled = !active;
                mark.disabled = !active || omitted.checked;
            }
        }
        method.addEventListener('change',setAdjustmentMode);
        setAdjustmentMode();
        controls.append(field('Moderation method',method),field('Moderation reason',note));
        const submit = node('button','Save moderated decision',{type:'submit',class:'primary'});
        form.append(controls,adjusted,submit);
        form.addEventListener('submit',async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                const choice = method.value;
                const payload = {revision:data.revision,action:choice === 'return' ? 'return' : 'approve',note:note.value};
                if (choice !== 'return') payload.method = choice;
                if (choice === 'adjusted') {
                    payload.scores = Object.fromEntries(edits.filter(edit => edit.mark.value !== '').map(edit => [edit.question.label,edit.mark.value]));
                    payload.not_attempted = edits.filter(edit => edit.omitted.checked).map(edit => edit.question.label);
                }
                await send(payload);
            } catch (error) {
                fail(error);
            } finally {
                submit.disabled = false;
            }
        });
        area.append(form);
    }

    async function monitor(parent,paper) {
        const output = node('div');
        parent.append(output);
        const path = `/coe/papers/${paper.id}/evaluations`;
        const issuePath = `/coe/papers/${paper.id}/scan-issues`;
        let operationsView;
        let operationsExpanded = false;
        let filter = {};
        async function showIssues(card,before = 0,script = null) {
            const query = new URLSearchParams({before,...(script ? {script_id:script} : {})});
            const result = await request(`${issuePath}?${query}`);
            if (!card.isConnected) return;
            card.replaceChildren(node('h2','Reported scan issues and marks corrections'));
            if (!result.rows.length) card.append(node('p','No scan issues reported for this paper.'));
            else table(card,['Script','Issue','Details','Resolution'],result.rows.map(issue => {
                const resolution = node('div');
                if (issue.resolved_at) resolution.append(statusBadge('Resolved','success'),node('p',issue.resolution));
                else {
                    const form = node('form',null,{class:'fields'});
                    const note = node('textarea',null,{required:'',maxlength:'500',rows:'2'});
                    const submit = node('button','Resolve issue',{type:'submit'});
                    const canReturn = issue.kind === 'marks_correction';
                    const returnWork = node('input',null,{type:'checkbox'});
                    form.append(field(`Resolution for issue ${issue.id}`,note));
                    if (canReturn) form.append(field('Return marks to evaluator',returnWork));
                    form.append(submit);
                    form.addEventListener('submit',async event => {
                        event.preventDefault();
                        submit.disabled = true;
                        try {
                            await request(`${issuePath}/${issue.id}/resolve`,'POST',{
                                note:note.value, return_to_evaluator:returnWork.checked,
                            });
                            await showIssues(card,before,script);
                            await operationsView?.reload();
                        } catch (error) {
                            fail(error);
                        } finally {
                            submit.disabled = false;
                        }
                    });
                    resolution.append(form);
                }
                return [node('a',`Script ${issue.script_id}`,{
                    href:fileUrl(`${path}/${issue.script_id}/file#page=${issue.page}`),target:'_blank',rel:'noopener noreferrer',
                }),issue.kind === 'marks_correction' ? 'Marks correction' : `Page ${issue.page} · ${scanIssues[issue.kind]}`,issue.note,resolution];
            }));
            paging(card,before,result.next,next => showIssues(card,next,script));
        }
        async function load(before = 0) {
            operationsExpanded = operationsView?.expanded() || operationsExpanded;
            output.replaceChildren();
            const card = section(output,'Live evaluation progress');
            card.id = 'evaluation-progress';
            const reassignArea = node('section',null,{class:'card',hidden:''});
            async function showReassign(id) {
                reassignArea.hidden = false;
                await operations.reassign(reassignArea,paper,id,() => load(before));
                reassignArea.scrollIntoView({block:'nearest'});
            }
            if (Object.keys(filter).length) card.append(button('Clear queue filter',() => { filter = {}; load().catch(fail); }));
            const rows = node('div');
            const query = new URLSearchParams({before,...filter});
            const initial = queueClock(card, () => request(`${path}?${query}`), data => {
                rows.replaceChildren();
                if (!data.rows.length) rows.append(node('p','No approved scripts for this paper.'));
                else table(rows,['Script','Evaluator','Reviewer','Due','Status','Total','Action'],data.rows.map(row => {
                    const actions = node('div',null,{class:'coe-row-actions'});
                    actions.append(row.revision ? button('Open evaluation',() => examine(row.script_id,() => load(before).catch(fail)).catch(fail))
                        : node('a','Open PDF',{href:fileUrl(`${path}/${row.script_id}/file`),target:'_blank',rel:'noopener noreferrer'}));
                    if (row.evaluator_id && ['assigned','draft','returned','second_pending'].includes(row.state)) {
                        actions.append(button('Preview reassignment',() => showReassign(row.script_id).catch(fail)));
                    }
                    return [
                    row.script_id,row.evaluator,row.reviewer,
                    [row.due_date, deadline(row.due_date, row.state)].filter(Boolean).join(' · '),
                    evaluationBadge(row.state),markValue(row.total),actions,
                    ];
                }));
                paging(rows,before,data.next,load);
            }, {node, button});
            card.append(rows);
            output.append(reassignArea);
            async function filterQueue(next) {
                filter = next;
                await load();
                output.querySelector('#evaluation-progress')?.scrollIntoView({block:'start'});
            }
            operationsView = await operations.mount(output,paper,{
                expanded:operationsExpanded,
                paper:id => openPaper?.(id),
                evaluator:value => filterQueue({evaluator:value}).catch(fail),
                script:id => filterQueue({script_id:id}).catch(fail),
                review:id => examine(id,async () => {
                    await load();
                    output.querySelector('.evaluation-quality')?.scrollIntoView({block:'start'});
                }).catch(fail),
                scan:id => openScans?.(id),
                issues:id => showIssues(reported,0,id).then(() => reported.scrollIntoView({block:'start'})).catch(fail),
            });
            const reported = section(output,'Reported scan issues');
            await Promise.all([initial,showIssues(reported).catch(error => {
                if (reported.isConnected) reported.append(node('p',error.message,{role:'alert'}));
            })]);
        }
        async function examine(script,back) {
            operationsExpanded = operationsView?.expanded() || operationsExpanded;
            const endpoint = `${path}/${script}`;
            const data = await request(endpoint);
            const layout = detailShell(output,`Script ${script} · ${stateLabels[data.state]}`,back);
            reviewBooklet(layout,endpoint + '/file',data.response.annotations);
            const score = scorePanel(layout,data,false);
            revisionDiff(score.panel,data);
            showModerationOutcome(score.panel,data.moderation);
            if (data.first_evaluation) {
                const first = data.first_evaluation;
                const original = section(score.panel, 'First evaluation');
                original.append(node('p', `Total ${markValue(first.total)} · ${first.note}`));
                const differences = data.discrepancies;
                if (differences) original.append(statusBadge(`Total difference ${markValue(differences.total)} · threshold ${markValue(differences.total_threshold)}`,
                    differences.total_flagged ? 'danger' : 'neutral'));
                table(original, ['Question', 'First marks', 'Second marks', 'Difference'], data.paper_setup.questions.map(question => {
                    const flag = differences?.questions[question.label];
                    return [question.label,markValue(first.scores[question.label]),markValue(data.response.scores?.[question.label]),
                        flag ? statusBadge(flag === 'choice' ? 'Different optional choice' : `Difference ${markValue(flag)}`,'warning') : '—'];
                }));
                if (first.comments) original.append(node('p', first.comments));
            }
            if (data.state === 'escalated' && data.first_evaluation) {
                moderationForm(score.panel,data,async payload => {
                    await request(endpoint + '/moderate','POST',payload);
                    await examine(script,back);
                });
            }
            const choices = [];
            if (data.state === 'escalated' && !data.first_evaluation) choices.push(['approve','Approve in moderation'],['return','Return to evaluator']);
            if (['draft','returned','escalated'].includes(data.state) && !data.first_evaluation) {
                choices.push(['reset','Reset for reassignment or a fresh evaluation']);
            }
            if (choices.length) decisionForm(score.panel,data,choices,async (action,note,revision) => {
                if (action === 'reset' && !window.confirm('Reset the active score sheet and retain it in the audit history?')) return;
                const change = action === 'reset' ? {note,revision} : {action,note,revision};
                await request(endpoint + (action === 'reset' ? '/reset' : '/moderate'),'POST',change);
                await load();
            });
            if (data.state === 'submitted') {
                const eligible = await request(`/coe/papers/${paper.id}/evaluations/reviewers`);
                if (!score.panel.isConnected) return;
                const area = section(score.panel,'Reviewer assignment');
                const form = node('form',null,{class:'fields'});
                const reviewers = eligible.filter(person => person.id !== data.evaluator_id);
                const reviewer = select([['','Available to claim'],...reviewers.map(person => [person.id,person.username])],data.reviewer_id);
                reviewer.setAttribute('aria-label','Assigned reviewer');
                const submit = node('button','Save reviewer assignment',{type:'submit'});
                form.append(field('Assigned reviewer',reviewer),submit);
                form.addEventListener('submit',async event => {
                    event.preventDefault();
                    submit.disabled = true;
                    try {
                        await request(endpoint + '/reviewer','PUT',{
                            revision:data.revision,reviewer_id:reviewer.value ? Number(reviewer.value) : null,
                        });
                        await examine(script,back);
                        showNotice('Reviewer assignment saved.');
                    } catch (error) {
                        fail(error);
                    } finally {
                        submit.disabled = false;
                    }
                });
                area.append(form);
            }
            if (data.state === 'escalated' && !data.first_evaluation) {
                const eligible = await request(`/coe/scans/papers/${paper.id}/evaluators`);
                if (!score.panel.isConnected) return;
                const area = section(score.panel, 'Second evaluation');
                const others = eligible.filter(person => !person.unavailable
                    && person.id !== data.evaluator_id && person.id !== data.reviewer_id);
                if (!others.length) {
                    area.append(node('p','No other available evaluator is assigned to this paper.'));
                    return;
                }
                const form = node('form',null,{class:'fields'});
                const evaluator = select(others.map(person => [person.id,person.username]));
                const reason = node('textarea',null,{required:'',maxlength:'1000',rows:'2'});
                const submit = node('button','Send for second evaluation',{type:'submit',class:'primary'});
                form.append(field('Second evaluator',evaluator),field('Reason for second evaluation',reason),submit);
                form.addEventListener('submit',async event => {
                    event.preventDefault();
                    submit.disabled = true;
                    try {
                        await request(endpoint + '/second','POST',{
                            revision:data.revision,evaluator_id:Number(evaluator.value),note:reason.value,
                        });
                        await load();
                    } catch (error) {
                        fail(error);
                    } finally {
                        submit.disabled = false;
                    }
                });
                area.append(form);
            }
        }
        await load();
    }
    return {facultyHome,reviewerHome,monitor};
}


