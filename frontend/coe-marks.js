import { API_BASE } from './common/runtime-config.js';
import { mountCollegeAssessment } from './college-assessment-editor.js';

export function createMarksViews({node, button, section, field, select, table, request, showNotice, statusBadge}) {
    const base = '/coe/marks/papers';
    const states = {
        not_started:'Setup required', draft:'Draft', submitted:'Submitted', reviewed:'Reviewed',
        approved:'COE approved', transferred:'Transferred to college marks',
        published:'Published',
    };

    function submitForm(parent, label, fields, action) {
        const form = node('form',null,{class:'fields'});
        const submit = node('button',label,{type:'submit',class:'primary'});
        form.append(...fields,submit);
        form.addEventListener('submit',async event => {
            event.preventDefault();
            submit.disabled = true;
            try {
                await action();
            } catch (error) {
                if (parent.isConnected) showNotice(error.message,true);
            } finally {
                submit.disabled = false;
            }
        });
        parent.append(form);
    }

    function marksTemplate(rows, components) {
        const headers = ['attempt_id', 'status', 'source', ...components.map(item => `mark_${item.code}`)];
        const quote = value => '"' + String(value ?? '').replaceAll('"','""') + '"';
        const lines = [headers, ...rows.map(row => [row.attempt_id,row.absent ? 'absent' : '',
            row.resolution, ...components.map(item => row.marks?.[item.code])])];
        const url = URL.createObjectURL(new Blob([lines.map(line => line.map(quote).join(',')).join('\r\n')],
            {type:'text/csv;charset=utf-8'}));
        const link = node('a',null,{href:url,download:'paper-marks.csv'});
        link.click();
        setTimeout(() => URL.revokeObjectURL(url),1000);
    }

    async function readImport(file, components) {
        if (file.size > 256 * 1024) throw new Error('Choose a CSV file of 256 KiB or smaller.');
        const {read,utils} = await import('xlsx');
        const book = read(await file.text(),{type:'string',raw:true});
        const [headers, ...records] = utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,
            blankrows:false,defval:''});
        const names = (headers || []).map(value => String(value).trim());
        const expected = ['attempt_id','status','source',...components.map(item => `mark_${item.code}`)];
        if (names.length !== expected.length || expected.some(name => !names.includes(name))) {
            throw new Error('Use the CSV template for this paper.');
        }
        if (!records.length || records.length > 100) throw new Error('Import between 1 and 100 rows.');
        return records.map((record,index) => {
            const data = Object.fromEntries(names.map((name,column) => [name,String(record[column] ?? '').trim()]));
            const attempt = Number(data.attempt_id);
            if (!Number.isSafeInteger(attempt) || attempt <= 0 || !['','absent','graded'].includes(data.status)
                || !['','direct','evaluation'].includes(data.source)) {
                throw new Error(`Check the attempt ID, status, and source on CSV line ${index + 2}.`);
            }
            return {attempt_id:attempt,absent:data.status === 'absent',resolution:data.source || null,
                marks:Object.fromEntries(components.filter(item => data[`mark_${item.code}`] !== '')
                    .map(item => [item.code,data[`mark_${item.code}`]]))};
        });
    }

    function distributionActions(release, sequence, files) {
        const actions = node('div');
        const preview = button('View private access codes', async () => {
            preview.disabled = true;
            try {
                const rows = await request(`${release}/${sequence}/distribution`);
                if (!actions.isConnected) return;
                const dialog = node('dialog',null,{'aria-label':`Private access codes for release ${sequence}`});
                dialog.append(node('h3',`Private access codes for release ${sequence}`),
                    node('p','Share each code only with its candidate.'),
                    button('Close', () => dialog.close()));
                table(dialog,['Student ID','Access code'],rows.map(row => [row.student_id,row.code]));
                dialog.addEventListener('close', () => dialog.remove(), {once:true});
                actions.append(dialog);
                dialog.showModal();
            } catch (error) {
                if (actions.isConnected) showNotice(error.message,true);
            } finally {
                preview.disabled = false;
            }
        });
        actions.append(preview, ' ', node('a','Download private access codes',{href:files + '/codes'}));
        return actions;
    }

    async function paperMarks(parent,paper,role) {
        const endpoint = `${base}/${paper.id}`;
        const release = `/coe/releases/papers/${paper.id}`;
        const container = node('div');
        parent.append(container);
        let student = '';
        let loadNumber = 0;
        const controller = role === 'coe';
        const reviewer = role === 'coe_reviewer';

        async function load(page = 1) {
            const pending = ++loadNumber;
            const query = new URLSearchParams({page,student});
            const data = await request(`${endpoint}?${query}`);
            if (!container.isConnected || pending !== loadNumber) return;
            container.replaceChildren();
            const status = section(container,states[data.state]);
            if (data.note) status.append(node('p',data.note));
            if (controller && data.evaluation_component) {
                status.append(node('a','View evaluation closeout',{href:'#evaluation'}));
            }
            if (controller && ['not_started','draft'].includes(data.state)) {
                const component = select([['','Direct entry only'], ...data.components.map(item =>
                    [item.code,`${item.label} · ${item.maximum} marks`],
                )], data.evaluation_component);
                if (data.components.length) submitForm(status, 'Save marks setup', [field('Component for evaluation totals',component)], async () => {
                    await request(endpoint + '/setup','PUT',{revision:data.revision,evaluation_component:component.value || null});
                    await load(page);
                });
                const details = node('details');
                details.append(node('summary','Assessment components and grade bands'));
                const form = node('form');
                const save = node('button','Save assessment rules',{type:'submit',class:'primary'});
                form.append(save);
                details.append(form);
                status.append(details);
                const editor = mountCollegeAssessment(form);
                editor.load({...paper,assessment_rules:data.assessment_rules?.components ? data.assessment_rules : null});
                form.addEventListener('submit',async event => {
                    event.preventDefault();
                    const payload = editor.payload();
                    if (!payload) return;
                    save.disabled = true;
                    try {
                        await request(`/college-academics/exam-offerings/${paper.id}/assessment`,'PUT',payload);
                        await load(page);
                        showNotice('Assessment rules saved.');
                    } catch (error) {
                        showNotice(error.message,true);
                    } finally {
                        save.disabled = false;
                    }
                });
            }
            if (controller && ['transferred','published'].includes(data.state)) {
                const area = section(container,'Results release');
                if (data.state === 'transferred') {
                    area.append(node('p','Publish approved marks on the exam network and prepare a signed ZIP for the public results service.'));
                    const dialog = node('dialog',null,{'aria-label':'Confirm result publication'});
                    dialog.append(node('h3','Publish approved results?'),
                        node('p','Students will be able to see their grades in the college portal.'));
                    dialog.append(button('Cancel', () => dialog.close()));
                    submitForm(dialog,'Confirm publication',[],async () => {
                        await request(release,'POST',{revision:data.revision});
                        dialog.close();
                        await load(page);
                    });
                    area.append(button('Publish and create ZIP', () => dialog.showModal(), true),dialog);
                }
                const history = await request(release);
                if (!container.isConnected || pending !== loadNumber) return;
                if (data.state === 'published' && history.length) {
                    submitForm(area,'Reissue for exam-wide lookup',[],async () => {
                        const result = await request(release + '/reissue','POST',{sequence:history[0].sequence});
                        await load(page);
                        showNotice(result.status === 'current' ? 'The latest package already supports exam-wide lookup.'
                            : `Release ${result.sequence} reissued with the original access codes.`);
                    });
                }
                if (history.length) table(area,['Release','Published by','Published at','Public package','Private distribution','ERP transfer'],
                    history.map(row => {
                        const files = API_BASE.replace(/\/$/,'') + `${release}/${row.sequence}`;
                        return [row.sequence,row.published_by,row.published_at.replace('T',' '),
                            node('a','Download signed ZIP',{href:files + '/zip'}),
                            distributionActions(release, row.sequence, files),
                            node('a','Download ERP results',{href:files + '/erp'})];
                    }));
            }
            if (data.state === 'not_started' || (reviewer && data.state === 'draft')) return;
            const editable = data.state === 'draft' && !reviewer;
            const entries = section(container,'Paper marks');
            const changed = new Map();
            const search = node('input',null,{type:'search',maxlength:'100'});
            search.value = student;
            submitForm(entries,'Search students',[field('Name or student ID',search)],async () => {
                if (changed.size && !window.confirm('Leave this page with unsaved marks?')) return;
                student = search.value.trim();
                await load();
            });
            if (!data.rows.length) entries.append(node('p','No students match this view.'));
            if (data.rows.length) table(entries,
                ['Student ID','Name','Section','Evaluation',...data.components.map(item => item.label),'Status','Source'],data.rows.map(row => {
                    const marks = data.components.map(item => {
                        const input = node('input',null,{type:'number',min:'0',max:item.maximum,step:'.01',
                            'aria-label':`${item.label} marks for ${row.student_id}`});
                        input.value = row.marks?.[item.code] ?? '';
                        return [item.code,input];
                    });
                    const absent = node('input',null,{type:'checkbox','aria-label':`Absent ${row.student_id}`});
                    absent.checked = Boolean(row.absent);
                    const source = select([['','Automatic'],['direct','Direct marks'],['evaluation','Evaluation marks']],row.resolution);
                    source.setAttribute('aria-label',`Marks source for ${row.student_id}`);
                    const statusText = row.final?.status || row.exception || (row.absent ? 'absent' : '—');
                    const note = node('div');
                    if (editable) {
                        note.append(absent,node('span',row.exception || 'Absent'));
                        const track = () => changed.set(row.attempt_id,() => {
                            if (marks.some(([,input]) => !input.reportValidity())) throw new Error(`Check marks for ${row.student_id}.`);
                            return {
                                attempt_id:row.attempt_id,absent:absent.checked,resolution:source.value || null,
                                marks:Object.fromEntries(marks.filter(([,input]) => input.value !== '').map(([code,input]) => [code,input.value])),
                            };
                        });
                        for (const [,input] of marks) input.addEventListener('input',track);
                        absent.addEventListener('change',track);
                        source.addEventListener('change',track);
                    }
                    return [row.student_id,row.student_name,row.section,row.evaluation_total,
                        ...marks.map(([code,input]) => editable ? input : row.final?.marks[code] ?? row.marks?.[code]),
                        editable ? note : statusBadge(statusText,statusText === 'graded' ? 'success' :
                            ['absent','missing'].includes(statusText) ? 'warning' : 'neutral'),editable ? source : row.final?.source,
                    ];
                }));
            if (editable && data.rows.length) submitForm(entries,'Save changed marks',[],async () => {
                const rows = [...changed.values()].map(read => read());
                if (!rows.length) {
                    showNotice('No changes to save.');
                    return;
                }
                await request(endpoint + '/entries','PUT',{rows,revision:data.revision});
                await load(page);
                showNotice('Marks saved.');
            });
            if (editable && role === 'coe_operator') {
                const importing = section(container,'CSV import');
                const file = node('input',null,{type:'file',accept:'.csv,text/csv',required:''});
                if (data.rows.length) importing.append(button('Download template for this page',() =>
                    marksTemplate(data.rows,data.components)));
                submitForm(importing,'Import marks',[field('CSV file',file)],async () => {
                    if (changed.size) throw new Error('Save the on-screen changes before importing.');
                    const rows = await readImport(file.files[0],data.components);
                    if (!window.confirm(`Save ${rows.length} imported rows to this marks batch?`)) return;
                    await request(endpoint + '/entries','PUT',{rows,revision:data.revision});
                    await load(page);
                    showNotice(`${rows.length} rows imported.`);
                });
            }
            const report = error => showNotice(error.message,true);
            const move = next => {
                if (changed.size && !window.confirm('Leave this page with unsaved marks?')) return;
                load(next).catch(report);
            };
            if (page > 1) entries.append(button('Previous',() => move(page - 1)));
            if (data.next) entries.append(button('Next',() => move(page + 1)));
            const actions = [];
            if (editable) actions.push(['submit','Submit for review']);
            if (reviewer && data.state === 'submitted') actions.push(['review','Verify batch']);
            if (controller && data.state === 'reviewed') actions.push(['approve','Give final approval']);
            if (controller && data.state === 'approved') actions.push(['transfer','Transfer approved marks']);
            if ((controller && ['submitted','reviewed','approved','transferred','published'].includes(data.state))
                || (reviewer && data.state === 'submitted')) {
                actions.push(['reopen','Return to draft']);
            }
            if (actions.length) {
                const area = section(container,'Batch actions');
                const action = select(actions);
                const note = node('input',null,{maxlength:'255'});
                submitForm(area,'Apply action',[field('Action',action),field('Reason for returning to draft',note)],async () => {
                    if (changed.size) throw new Error('Save the changed marks before moving this batch forward.');
                    await request(endpoint + '/transition','POST',{revision:data.revision,action:action.value,note:note.value});
                    await load(page);
                });
            }
        }
        await load();
    }

    async function staffMarks(parent,role) {
        const papers = await request(base);
        if (!papers.length) {
            section(parent).append(node('p','No papers assigned for marks.'));
            return;
        }
        const picker = select(papers.map(paper => [paper.id,`${paper.academic_year} · ${paper.name} · ${paper.code} · ${paper.title}`]));
        const output = node('div');
        parent.append(field('Assigned paper',picker),output);
        async function display() {
            const paper = papers.find(item => String(item.id) === picker.value);
            const target = node('div');
            output.replaceChildren(target);
            try {
                await paperMarks(target,paper,role);
            } catch (error) {
                if (target.isConnected) showNotice(error.message,true);
            }
        }
        picker.addEventListener('change',display);
        await display();
    }

    return {paperMarks,staffMarks};
}
