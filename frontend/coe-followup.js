import {queueClock} from './coe-live.js';

const timestamp = value => value?.replace('T',' ').slice(0,16) || '—';

export function createFollowupViews(ui) {
    const {node, button, section, field, select, table, request, showNotice, statusBadge} = ui;

    function assignmentSettings(parent, paperPath, changed) {
        const details = node('details',null,{class:'card coe-assignment-settings'});
        const content = node('div');
        details.append(node('summary','Faculty workload and settings'),content);
        parent.append(details);
        async function load() {
            const [staff, settings] = await Promise.all([
                request(paperPath+'/evaluators'), request(paperPath+'/assignment-settings'),
            ]);
            if (!content.isConnected) return;
            content.replaceChildren();
            const due = node('input',null,{type:'date',value:settings.default_due_date || ''});
            content.append(field('Paper default due date',due),
                button('Save default due date',()=> change(paperPath+'/assignment-settings','PUT',
                    {due_date:due.value || null}, 'Default due date saved.')));
            if (!staff.length) {
                content.append(node('p','Assign faculty to this paper in Exam Duties.'));
                return;
            }
            table(content,['Faculty','Remaining','Completed','Untouched','Availability'],staff.map(person=>[
                person.display_name,person.remaining,person.completed,person.untouched,
                button(person.unavailable ? `Make ${person.username} available` : `Mark ${person.username} unavailable`,()=>
                    change(paperPath+`/evaluators/${person.id}/availability`,'PUT',
                        {unavailable:!person.unavailable},'Faculty availability updated.')),
            ]));
            const account = select(staff.map(person=>[person.id,person.username]));
            const displayName = node('input',null,{type:'text',maxlength:'100'});
            const names = node('div',null,{class:'fields'});
            function setName() {
                const person = staff.find(item=>String(item.id)===account.value);
                displayName.value = person?.display_name === person?.username ? '' : person?.display_name || '';
            }
            account.addEventListener('change',setName);
            setName();
            names.append(field('Faculty account',account),field('Faculty display name',displayName),
                button('Save name',()=>change(paperPath+`/evaluators/${account.value}/name`,'PUT',
                    {display_name:displayName.value},'Faculty name saved.')));
            content.append(names);
            const sources = staff.filter(person=>person.untouched>0);
            const targets = staff.filter(person=>!person.unavailable);
            if (sources.length && targets.length) {
                const from = select(sources.map(person=>[person.id,`${person.username} · ${person.untouched} untouched`]));
                const to = select([]);
                const update = () => {
                    to.replaceChildren(...targets.filter(person=>String(person.id)!==from.value)
                        .map(person=>node('option',person.username,{value:person.id})));
                    move.disabled = !to.value;
                };
                const move = button('Move untouched scripts',() => {
                    if (!window.confirm('Move up to 200 unopened scripts and keep their due dates?')) return;
                    return change(paperPath+'/move-untouched','POST',
                        {from_evaluator:Number(from.value),to_evaluator:Number(to.value)},
                        result=>`${result.assigned} untouched ${result.assigned === 1 ? 'script' : 'scripts'} moved.`);
                });
                from.addEventListener('change',update);
                update();
                const tools = node('div',null,{class:'fields'});
                tools.append(field('Move from',from),field('Move to',to),move);
                content.append(tools);
            }
        }
        async function change(url, method, body, message) {
            try {
                const result = await request(url,method,body);
                await Promise.all([load(),changed()]);
                showNotice(typeof message === 'function' ? message(result) : message);
            } catch (error) { showNotice(error.message,true); }
        }
        details.addEventListener('toggle',()=> {
            if (details.open) load().catch(error=>showNotice(error.message,true));
        });
    }

    function scannerIssues(parent, paperPath, open) {
        const card = section(parent,'Faculty scan reports');
        const rows = node('div');
        const kinds = {unreadable:'Unreadable page',missing:'Missing page',wrong_booklet:'Wrong booklet',
            identifier_visible:'Student identifier visible',other:'Other scan issue'};
        const path = paperPath+'/reported-issues';
        function draw(data) {
            rows.replaceChildren();
            if (!data.length) rows.append(node('p','No open scan reports.'));
            else table(rows,['Script','Page','Issue','Status'],data.map(issue=>[
                button(`Open script ${issue.script_id}`,()=>open(issue.batch_id,issue.status,issue.script_id)),
                issue.page,`${kinds[issue.kind] || issue.kind} · ${issue.note}`,
                issue.acknowledged_at ? statusBadge(`Acknowledged by ${issue.username}`,'success')
                    : button('Acknowledge',async event=>{
                        const control=event.currentTarget;
                        control.disabled=true;
                        try {
                            await request(path+`/${issue.id}/acknowledge`,'POST');
                            draw(await request(path));
                        } catch (error) { showNotice(error.message,true); }
                        finally { control.disabled=false; }
                    }),
            ]));
        }
        queueClock(card,()=>request(path),draw,{...ui,refreshLabel:'Refresh scan reports'});
        card.append(rows);
    }

    function facultyInbox(parent, open) {
        const card = section(parent,'Assignment updates');
        const rows = node('div');
        queueClock(card,()=>request('/coe/evaluation/inbox'), data=>{
            rows.replaceChildren();
            if (!data.length) rows.append(node('p','No assignment updates.'));
            else table(rows,['Update','Paper','Received','Status','Action'],data.map(item=>[
                `${item.event} · Script ${item.script_id}`, `${item.name} · ${item.code}`,timestamp(item.created_at),
                item.read_at ? 'Read' : statusBadge('New','progress'),
                button(`Open script ${item.script_id}`,()=>open(item.script_id)),
            ]));
        },{...ui,refreshLabel:'Refresh assignment updates'});
        card.append(rows);
    }

    function daily(parent, year, open) {
        const path = '/coe/follow-up/'+encodeURIComponent(year);
        const attention = section(parent,'Needs attention');
        const list = node('div');
        const handover = section(parent,'Shift handover');
        const activity = node('div');
        const summary = section(parent,'End-of-day summary');
        const totals = node('div');
        function draw(data) {
            if (!attention.isConnected) return;
            list.replaceChildren();
            const waiting = data.papers.filter(paper=>paper.returned || paper.missing || paper.overdue || paper.issues);
            if (waiting.length) table(list,['Paper','Returned batches','Missing scripts','Overdue','Scan reports'],
                waiting.map(paper=>[button(`${paper.name} · ${paper.code}`,()=>open(paper.id,'scans')),
                    paper.returned,paper.missing,paper.overdue
                        ? button(String(paper.overdue),()=>open(paper.id,'evaluation')) : 0,paper.issues]));
            else list.append(node('p','No papers need follow-up.'));
            activity.replaceChildren(node('p',data.shift ? `Changes since shift started · ${timestamp(data.shift)}` : 'Changes today'));
            if (data.activity.length) table(activity,['Time','Paper','Action','Staff'], data.activity.map(row=>[
                timestamp(row.created_at),`${row.name} · ${row.code}`,row.action,row.actor,
            ]));
            else activity.append(node('p','No changes since this checkpoint.'));
            totals.replaceChildren(node('p',`Current paper totals · ${data.date}`));
            if (data.papers.length) table(totals,['Exam','Paper','Scanned','Assigned','Evaluated','Overdue'],
                data.papers.map(paper=>[paper.name,`${paper.code} · ${paper.title}`,paper.scanned,paper.assigned,paper.evaluated,paper.overdue]));
        }
        const start = button('Start my shift',async()=>{
            if (!window.confirm('Start a new handover checkpoint?')) return;
            start.disabled=true;
            try { await request(path+'/start-shift','POST');draw(await request(path)); }
            catch (error) { showNotice(error.message,true); }
            finally { start.disabled=false; }
        });
        queueClock(attention,()=>request(path),draw,{...ui,refreshLabel:'Refresh follow-up'});
        attention.append(list);
        handover.append(start,activity);
        summary.append(totals);
    }

    return {assignmentSettings,scannerIssues,facultyInbox,daily};
}
