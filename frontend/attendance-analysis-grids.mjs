import {percentage, studentTotals} from './attendance-analysis-domain.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=value=>value==null?'—':Number(value).toLocaleString(undefined,{maximumFractionDigits:2});
const label=value=>String(value??'').trim();
const option=(value,text,selected)=>`<option value="${esc(value)}" ${selected?'selected':''}>${esc(text)}</option>`;
const defaults=()=>({classes:[],sections:[],threshold:'',minimum:'',from:'',to:'',pageSize:25,page:0,columns:[],selected:new Set(),presets:{},contrast:false,hideEmpty:false,density:'compact',search:''});

/** Shared, read-only grid tools. Persist preferences only, never attendance rows. */
export function installAttendanceGrids(legacy, context) {
    const sessions=new Map();
    const adapters={};
    const legacyKeys=kind=>({classes:['summary'],register:['daily'],students:['student','studentClass','studentSection','studentBand','detail']}[kind]);
    const legacyFields={summary:'summary-grid-filter',daily:'daily-grid-filter',student:'student-grid-filter',studentClass:'student-class-filter',studentSection:'student-section-filter',studentBand:'student-band-filter',detail:'detail-grid-filter'};
    function setLegacyFilters(kind,filters={}){for(const key of legacyKeys(kind)){legacy.state.filters[key]=filters[key]||'';const input=document.getElementById(legacyFields[key]);if(input)input.value=filters[key]||'';}}
    const titles={classes:'Class summary',register:'Daily register',students:'Student records'};
    let activeCell=null;
    function scope(kind){return [location.host,document.querySelector('.erp-school-frame__name')?.textContent,document.querySelector('.erp-school-frame__session')?.textContent,document.getElementById('analysis-academic-year')?.value,legacy.state.attendanceMode,kind].map(label).join('|');}
    function prefs(kind){
        const key=scope(kind);
        if(!sessions.has(key)){
            const p=defaults();try{const saved=JSON.parse(localStorage.getItem(`attendance-grid-v2:${key}`)||'{}');Object.assign(p,saved,{selected:new Set(),page:0});}catch{}
            if(!Array.isArray(p.classes))p.classes=[];if(!Array.isArray(p.sections))p.sections=[];
            if(!Array.isArray(p.columns))p.columns=[];if(![10,25,50,100].includes(p.pageSize))p.pageSize=25;
            if(p.sort)legacy.state.sorts[{classes:'summary',register:'daily',students:'student'}[kind]]=p.sort;
            setLegacyFilters(kind,p.legacyFilters);
            sessions.set(key,p);
        }return sessions.get(key);
    }
    function persist(kind){const p=prefs(kind);const {selected,page,...saved}=p;try{localStorage.setItem(`attendance-grid-v2:${scope(kind)}`,JSON.stringify(saved));}catch{}}
    function describe(kind,row){
        if(kind==='classes')return {key:JSON.stringify([row.course,row.section]),name:`${row.course} · ${row.section}`,id:row.course,course:row.course,section:row.section,present:row.present,absent:row.absent,working:row.present+row.absent,percent:row.percent,days:row.working,series:context.monthsFor(row.students).map(m=>({label:m.label,percent:m.percent,present:m.present,working:m.eligible})),raw:row};
        if(kind==='register'){
            const eligible=Number(row.students||0)*Number(row.Hours||0),absent=Number(row.absent_period_marks||0);
            return {key:JSON.stringify([row.Course,row.Section,row.On_Date]),name:`${row.Course} · ${row.Section} · ${row.On_Date}`,id:row.On_Date,course:row.Course,section:row.Section,date:row.On_Date,present:Math.max(0,eligible-absent),absent,working:eligible,percent:percentage(eligible-absent,eligible),days:1,raw:row};
        }
        const stats=legacy.calculateStudentStats(row);
        return {key:JSON.stringify([row.Stud_Id,row.Course,row.Section]),name:row.Stud_Name,id:row.Stud_Id,course:row.Course,section:row.Section,...stats,days:stats.daysWorking,percent:stats.working?stats.percent:null,series:context.monthsFor([row]).map(m=>({label:m.label,percent:m.percent,present:m.present,working:m.eligible})),raw:row};
    }
    function accepts(kind,row){
        const p=prefs(kind),r=describe(kind,row);
        return (!p.classes.length||p.classes.includes(r.course))&&(!p.sections.length||p.sections.includes(r.section))&&(!p.search||[r.name,r.id,r.course,r.section].some(v=>String(v??'').toLowerCase().includes(p.search.toLowerCase())))&&(!p.threshold||r.percent!=null&&r.percent<Number(p.threshold))&&(!p.minimum||r.absent>=Number(p.minimum))&&(!p.from||!r.date||r.date>=p.from)&&(!p.to||!r.date||r.date<=p.to);
    }
    legacy.gridDailyPage=rows=>{const p=prefs('register');p.page=Math.min(p.page,Math.max(0,Math.ceil(rows.length/p.pageSize)-1));return rows.slice(p.page*p.pageSize,(p.page+1)*p.pageSize);};
    const baseDaily=legacy.renderDaily.bind(legacy),baseStudents=legacy.renderStudents.bind(legacy);
    legacy.gridPredicate=(kind,row)=>accepts(kind,row);
    legacy.renderDaily=function(rows){
        const filtered=(rows||[]).filter(row=>accepts('register',row));
        baseDaily(filtered);mount('register',document.getElementById('daily-table'),this.state.currentDailyRows||filtered,rows);
    };
    legacy.renderStudents=function(rows){
        const p=prefs('students');this.gridPageSize=p.pageSize;this.studentPage=p.page;
        baseStudents((rows||[]).filter(row=>accepts('students',row)));
        p.page=this.studentPage||0;
        mount('students',document.getElementById('student-table'),this.state.currentStudentRows,rows);
    };
    legacy.onSummaryRendered=rows=>mount('classes',document.querySelector('#summary-grid table'),rows,context.allClasses());
    function rerender(kind){
        if(kind==='classes')legacy.renderSummary(legacy.state.rawSummaryRows);
        else if(kind==='register')legacy.renderDaily(legacy.state.rawDailyRows);
        else legacy.renderStudents(legacy.state.rawStudentRows);
    }
    function spark(series){
        const valid=(series||[]).map((v,i)=>({...v,i})).filter(v=>v.percent!=null);
        if(!valid.length)return '<span class="ag-muted">No marked data</span>';
        const points=valid.map(v=>`${8+v.i/Math.max(1,series.length-1)*80},${30-v.percent*.24}`).join(' ');
        return `<svg class="ag-spark" viewBox="0 0 96 36" role="img" aria-label="Attendance trend: ${esc(valid.map(v=>`${v.label}: ${num(v.percent)}%`).join(', '))}"><polyline fill="none" stroke="currentColor" stroke-width="2" points="${points}"/>${valid.map(v=>`<circle cx="${8+v.i/Math.max(1,series.length-1)*80}" cy="${30-v.percent*.24}" r="2.5" fill="currentColor"/>`).join('')}</svg>`;
    }
    function mount(kind,table,rawRows,allRows){
        if(!table?.tHead)return;
        const p=prefs(kind),rows=rawRows.map(row=>describe(kind,row));
        p.legacyFilters=Object.fromEntries(legacyKeys(kind).map(key=>[key,legacy.state.filters[key]]));
        persist(kind);
        const all=(allRows||rawRows).map(row=>describe(kind,row));
        const wrap=table.closest('.table-wrap'),section=table.closest('section.panel');
        if(!section)return;
        adapters[kind]={table,rows,all,wrap,section,kind};
        // Only row keys within the current filtered result remain selected.
        const keys=new Set(rows.map(r=>r.key));p.selected=new Set([...p.selected].filter(key=>keys.has(key)));
        section.querySelectorAll(`.ag-tools[data-kind="${kind}"],.ag-footer[data-kind="${kind}"]`).forEach(el=>el.remove());
        wrap.querySelector('.aa-columns')?.remove();
        if(kind==='students')document.getElementById('student-year-pager')?.setAttribute('hidden','');
        table.classList.add('aa-shared-grid');table.classList.toggle('ag-contrast',p.contrast);table.classList.toggle('ag-comfortable',p.density==='comfortable');
        const maxPage=Math.max(0,Math.ceil(rows.length/p.pageSize)-1);p.page=Math.min(p.page,maxPage);
        const pageRows=rows.slice(p.page*p.pageSize,(p.page+1)*p.pageSize);
        if(kind!=='students' && kind!=='register'){
            const trs=[...table.tBodies[0].rows];
            trs.forEach((tr,i)=>{if(i<p.page*p.pageSize||i>=(p.page+1)*p.pageSize)tr.remove();});
        }
        const sourceHeaders=[...table.tHead.rows[0].cells];
        sourceHeaders.forEach((h,i)=>{
            h.dataset.agKey=h.querySelector('button')?.textContent.trim()||h.textContent.replace(/[↕↑↓]/g,'').trim()||'History';h.dataset.agIndex=i;
            if(kind==='classes'&&h.dataset.agKey!=='Details'){
                const keys={Class:'Course',Section:'Section',Students:'students','Working days':'working_days','Working sessions':'periods',Attendance:'percent'};
                const key=keys[h.dataset.agKey]||(h.dataset.agKey.startsWith('Present')?'present':'total_absent_marks');
                const button=document.createElement('button');button.className='sort-btn';button.dataset.sortKey=key;button.textContent=h.dataset.agKey;h.replaceChildren(button);
            }
            const sort=legacy.state.sorts[{classes:'summary',register:'daily',students:'student'}[kind]];
            if(h.querySelector('.sort-btn')?.dataset.sortKey===sort?.key)h.setAttribute('aria-sort',sort.dir==='desc'?'descending':'ascending');
            const month=context.months().find(m=>m.label===h.dataset.agKey);
            if(month){h.classList.toggle('ag-month-now',month.key===new Date().toLocaleDateString('en-CA').slice(0,7));h.title=`${month.label} · present / working days`;}
            if(h.dataset.agKey==='%'||h.dataset.agKey==='Attendance')h.title=kind==='students'?'Student-grid percentage: saved present day equivalents / eligible working days. Monthly trends use the selected attendance model.':`Weighted attendance across eligible ${context.units()}.`;
        });
        const mainRows=[...table.tBodies[0].rows].filter(tr=>!tr.classList.contains('detail-row'));
        mainRows.forEach((tr,i)=>{
            const record=pageRows[i];if(!record)return;
            tr.dataset.agRow=record.key;
            [...tr.cells].forEach((cell,index)=>{
                cell.dataset.agKey=sourceHeaders[index]?.dataset.agKey||`Column ${index}`;
                cell.tabIndex=index===0?0:-1;
                cell.title=cell.title||cell.textContent.trim();
                cell.addEventListener('focus',()=>activeCell={cell,record,kind});
                cell.addEventListener('keydown',event=>navigateCell(event,cell));cell.dataset.agKeyboard='true';
                cell.addEventListener('contextmenu',event=>{event.preventDefault();showCopyMenu(kind,record,cell);});
                if(kind==='students'&&cell.classList.contains('month-cell')){
                    const month=context.months()[index-9];
                    if(month){cell.dataset.monthKey=month.key;const saved=record.raw.months?.[month.key];
                        cell.classList.toggle('ag-month-now',month.key===new Date().toLocaleDateString('en-CA').slice(0,7));
                        if((index-9)%3===0)cell.classList.add('ag-term-start');
                        const monthlyStats=studentTotals({months:{cell:saved||{}}},legacy.state.attendanceMode);
                        const percent=monthlyStats.percent;
                        cell.title=`${month.label}: ${saved?.recorded===false&&legacy.state.attendanceMode==='month_wise'?'Not marked':monthlyStats.working?`Present ${num(monthlyStats.present)} / Eligible ${num(monthlyStats.working)} · Absent ${num(monthlyStats.absent)} · ${num(percent)}%`:'No eligible working record'}`;
                        if(percent!=null)cell.style.setProperty('--ag-attendance',percent>=90?'#f1faf3':percent>=75?'#fffaf0':'#fff0f3');
                        cell.classList.toggle('ag-unmarked',legacy.state.attendanceMode==='month_wise'&&saved?.recorded===false);
                        cell.classList.toggle('ag-invalid',!!saved&&(saved.present>saved.working||saved.present<0||saved.working<0));
                    }
                }
                if(cell.dataset.agKey===(kind==='students'?'Name':kind==='classes'?'Class':'Date')){
                    cell.classList.add('ag-record-link');cell.setAttribute('role','button');cell.tabIndex=0;
                    cell.addEventListener('click',()=>showRecord(kind,record.key));
                    cell.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();showRecord(kind,record.key);}});
                }
            });
            const select=document.createElement('td');select.dataset.agKey='Select';select.className='ag-select';
            select.innerHTML=`<input type="checkbox" aria-label="Select ${esc(record.name)}" ${p.selected.has(record.key)?'checked':''}>`;
            select.querySelector('input').onchange=event=>{event.target.checked?p.selected.add(record.key):p.selected.delete(record.key);tr.classList.toggle('ag-selected',event.target.checked);updateSelection(kind);};
            tr.prepend(select);tr.classList.toggle('ag-selected',p.selected.has(record.key));
            const trend=document.createElement('td');trend.dataset.agKey='Trend';
            let series=record.series;
            if(kind==='register')series=all.filter(r=>r.course===record.course&&r.section===record.section).sort((a,b)=>a.date.localeCompare(b.date)).map(r=>({label:r.date,percent:r.percent}));
            trend.innerHTML=spark(series);tr.append(trend);
            if(kind==='classes')for(const month of context.months()){
                const metric=record.series?.find(m=>m.label===month.label);
                const cell=document.createElement('td');cell.dataset.agKey=month.label;cell.dataset.monthKey=month.key;cell.className='month-cell';cell.tabIndex=0;cell.setAttribute('role','button');
                cell.textContent=metric?.percent==null?'—':`${num(metric.percent)}%`;
                cell.title=`${month.label}: ${metric?.working?`${num(metric.present)} present / ${num(metric.working)} eligible ${context.units()}`:'No marked data'}`;
                cell.onclick=()=>context.selectClassMonth(record.raw,month.key);
                cell.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();cell.click();}};
                tr.append(cell);
            }
            const detail=document.createElement('td');detail.dataset.agKey='Record details';detail.innerHTML='<button type="button" class="ag-row-detail">View</button>';detail.firstChild.onclick=()=>showRecord(kind,record.key);tr.append(detail);
            tr.querySelectorAll('td').forEach(cell=>{
                if(!cell.dataset.agKeyboard){cell.tabIndex=-1;cell.addEventListener('keydown',event=>navigateCell(event,cell));cell.dataset.agKeyboard='true';}
                cell.addEventListener('click',()=>{section.querySelectorAll('.ag-focused').forEach(e=>e.classList.remove('ag-focused'));tr.classList.add('ag-focused');});
            });
        });
        table.querySelectorAll('.detail-row > td').forEach(cell=>cell.colSpan=sourceHeaders.length+3);
        const selectHead=document.createElement('th');selectHead.dataset.agKey='Select';selectHead.className='ag-select';selectHead.innerHTML='<input type="checkbox" aria-label="Select all rows on this page">';
        selectHead.firstChild.checked=!!pageRows.length&&pageRows.every(r=>p.selected.has(r.key));
        selectHead.firstChild.indeterminate=pageRows.some(r=>p.selected.has(r.key))&&!selectHead.firstChild.checked;
        selectHead.firstChild.onchange=event=>{pageRows.forEach(r=>event.target.checked?p.selected.add(r.key):p.selected.delete(r.key));rerender(kind);};table.tHead.rows[0].prepend(selectHead);
        for(const name of ['Trend',...(kind==='classes'?context.months().map(m=>m.label):[]),'Record details']){
            const h=document.createElement('th');h.dataset.agKey=name;h.textContent=name;
            const month=kind==='classes'&&context.months().find(m=>m.label===name);
            if(month){h.innerHTML=`<button class="sort-btn" data-sort-key="month:${month.key}">${esc(name)}</button>`;h.title='Weighted monthly attendance percentage';}
            table.tHead.rows[0].append(h);
        }
        const oldControls=section.querySelector(kind==='students'?'.aa-student-toolbar':'.grid-tools');
        if(oldControls && !oldControls.closest('.ag-legacy-controls')){
            const details=document.createElement('details');details.className='ag-legacy-controls';details.innerHTML='<summary>Additional filters</summary>';oldControls.before(details);details.append(oldControls);
            if(kind==='students')for(const selector of ['#student-grid-feedback','.aa-detail-filter']){const element=section.querySelector(selector);if(element)details.append(element);}
        }
        const toolbar=document.createElement('div');toolbar.className='ag-tools';toolbar.dataset.kind=kind;
        const classes=[...new Set(all.map(r=>r.course).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
        const sections=[...new Set(all.filter(r=>!p.classes.length||p.classes.includes(r.course)).map(r=>r.section).filter(Boolean))].sort();
        const picker=(key,title,options)=>`<details class="ag-picker"><summary>${title}${p[key].length?` (${p[key].length})`:''}</summary><div><input type="search" data-picker-search="${key}" aria-label="Search ${title}" placeholder="Search ${title.toLowerCase()}"><button type="button" data-clear-picker="${key}">Clear</button>${options.map(value=>`<label><input type="checkbox" data-multi="${key}" value="${esc(value)}" ${p[key].includes(value)?'checked':''}>${esc(value)}</label>`).join('')}</div></details>`;
        toolbar.innerHTML=`<div class="ag-heading"><div><b>${titles[kind]}</b><span>${rows.length.toLocaleString()} matching records · ${esc(document.getElementById('analysis-academic-year')?.value)} · ${esc(context.range())}</span></div><span class="ag-updated">Updated ${esc(context.updated())}</span></div><div class="ag-bar"><label class="ag-search"><span class="sr-only">Search ${titles[kind]}</span><input type="search" data-grid-search placeholder="Search this grid…" value="${esc(p.search)}"></label>${picker('classes','Classes',classes)}${picker('sections','Sections',sections)}<details class="ag-advanced"><summary>More filters</summary><div><label>Below attendance %<input type="number" data-pref="threshold" min="0" max="100" step="0.1" value="${esc(p.threshold)}"></label><label>Minimum absent ${context.units()}<input type="number" data-pref="minimum" min="0" step="0.01" value="${esc(p.minimum)}"></label>${kind==='register'?`<label>From date<input type="date" data-pref="from" value="${esc(p.from)}"></label><label>To date<input type="date" data-pref="to" value="${esc(p.to)}"></label>`:''}<button type="button" data-action="current-month">Current month</button></div></details><button data-action="reset-filters">Reset filters</button><button data-action="columns">Columns & layout</button><button data-action="export">Export / print</button><button data-action="help" aria-label="Grid keyboard shortcuts">?</button></div><div class="ag-viewbar"><label>Saved view<select data-preset><option value="">Choose a view</option>${Object.keys(p.presets).map(name=>option(name,name)).join('')}</select></label><input data-preset-name placeholder="Name this view" aria-label="Saved view name" maxlength="60"><button data-action="save-preset">Save view</button><button data-action="delete-preset">Delete view</button><label>Spacing<select data-spacing>${option('compact','Compact',p.density==='compact')}${option('comfortable','Comfortable',p.density==='comfortable')}</select></label><label><input type="checkbox" data-contrast ${p.contrast?'checked':''}> High contrast</label>${kind!=='register'?`<label><input type="checkbox" data-hide-empty ${p.hideEmpty?'checked':''}> Hide inactive months</label>`:''}<button data-action="expand">Expand page</button><button data-action="collapse">Collapse page</button></div><div class="ag-chips"></div><div class="ag-quality">${kind==='students'?`${rows.reduce((n,r)=>n+Object.values(r.raw.months||{}).filter(m=>m.recorded===false).length,0)} explicitly unmarked monthly entries · ${rows.reduce((n,r)=>n+Object.values(r.raw.months||{}).filter(m=>m.working>0&&m.recorded!==false).length,0)} monthly entries with eligible days`:'Unknown records are excluded where the source distinguishes them.'}</div><div class="ag-selection" role="status" aria-live="polite"></div><div class="ag-scroll-hint" aria-live="off"></div>`;
        wrap.before(toolbar);
        toolbar.querySelector('[data-grid-search]').addEventListener('input',event=>{p.search=event.target.value;p.page=0;clearTimeout(p.debounce);p.debounce=setTimeout(()=>{delete p.debounce;persist(kind);rerender(kind);const input=adapters[kind].section.querySelector('[data-grid-search]');input?.focus();input?.setSelectionRange(p.search.length,p.search.length);},180);});
        toolbar.querySelectorAll('[data-picker-search]').forEach(input=>input.oninput=()=>{input.parentElement.querySelectorAll('label').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(input.value.toLowerCase()));});
        toolbar.querySelectorAll('[data-multi]').forEach(input=>input.onchange=()=>{p[input.dataset.multi]=[...toolbar.querySelectorAll(`[data-multi="${input.dataset.multi}"]:checked`)].map(i=>i.value);if(input.dataset.multi==='classes')p.sections=p.sections.filter(s=>all.some(r=>p.classes.includes(r.course)&&r.section===s));p.page=0;persist(kind);rerender(kind);});
        toolbar.querySelectorAll('[data-clear-picker]').forEach(button=>button.onclick=()=>{p[button.dataset.clearPicker]=[];p.page=0;persist(kind);rerender(kind);});
        toolbar.querySelectorAll('[data-pref]').forEach(input=>input.onchange=()=>{if(!input.checkValidity()){input.reportValidity();return;}const key=input.dataset.pref;p[key]=input.value;if(p.from&&p.to&&p.from>p.to){p[key]='';input.value='';context.toast('From date must be before To date.');return;}p.page=0;persist(kind);rerender(kind);});
        toolbar.querySelector('[data-spacing]').onchange=event=>{p.density=event.target.value;persist(kind);rerender(kind);};
        toolbar.querySelector('[data-contrast]').onchange=event=>{p.contrast=event.target.checked;persist(kind);rerender(kind);};
        toolbar.querySelector('[data-hide-empty]')?.addEventListener('change',event=>{p.hideEmpty=event.target.checked;persist(kind);rerender(kind);});
        toolbar.querySelector('[data-preset]').onchange=event=>{const preset=p.presets[event.target.value];if(preset){Object.assign(p,structuredClone(preset),{page:0,selected:new Set()});setLegacyFilters(kind,p.legacyFilters);if(p.sort)legacy.state.sorts[{classes:'summary',register:'daily',students:'student'}[kind]]=p.sort;persist(kind);rerender(kind);}};
        toolbar.querySelectorAll('[data-action]').forEach(button=>button.onclick=()=>action(kind,button.dataset.action,toolbar));
        const chips=toolbar.querySelector('.ag-chips');
        const chipItems=[...p.classes.map(v=>['classes',v,`Class: ${v}`]),...p.sections.map(v=>['sections',v,`Section: ${v}`]),...['search','threshold','minimum','from','to'].filter(key=>p[key]!==''&&p[key]!=null).map(key=>[key,p[key],`${{search:'Search',threshold:'Below %',minimum:'Minimum absent',from:'From',to:'To'}[key]}: ${p[key]}`])];
        chipItems.forEach(([key,value,text])=>{const button=document.createElement('button');button.textContent=`${text} ×`;button.setAttribute('aria-label',`Remove ${text} filter`);button.onclick=()=>{p[key]=Array.isArray(p[key])?p[key].filter(v=>v!==value):'';p.page=0;persist(kind);rerender(kind);};chips.append(button);});
        for(const key of legacyKeys(kind).filter(key=>legacy.state.filters[key])){
            const button=document.createElement('button');button.textContent=`${{studentClass:'Class',studentSection:'Section',studentBand:'Attendance range',detail:'Absence search'}[key]||'Additional search'}: ${legacy.state.filters[key]} ×`;
            button.onclick=()=>{legacy.state.filters[key]='';const input=document.getElementById(legacyFields[key]);if(input)input.value='';p.page=0;rerender(kind);};chips.append(button);
        }
        const footer=document.createElement('div');footer.className='ag-footer';footer.dataset.kind=kind;
        footer.innerHTML=`<label>Rows<select data-page-size>${[10,25,50,100].map(n=>option(n,n,p.pageSize===n)).join('')}</select></label><span>${rows.length?p.page*p.pageSize+1:0}–${Math.min(rows.length,(p.page+1)*p.pageSize)} of ${rows.length}</span><div><button data-page="0" ${p.page===0?'disabled':''} aria-label="First page">«</button><button data-page="${p.page-1}" ${p.page===0?'disabled':''} aria-label="Previous page">‹</button><label>Page <input data-page-jump type="number" min="1" max="${maxPage+1}" value="${p.page+1}"> / ${maxPage+1}</label><button data-page="${p.page+1}" ${p.page===maxPage?'disabled':''} aria-label="Next page">›</button><button data-page="${maxPage}" ${p.page===maxPage?'disabled':''} aria-label="Last page">»</button></div>`;
        wrap.after(footer);footer.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{p.page=Number(button.dataset.page);rerender(kind);});
        footer.querySelector('[data-page-size]').onchange=event=>{p.pageSize=Number(event.target.value);p.page=0;persist(kind);rerender(kind);};
        footer.querySelector('[data-page-jump]').onchange=event=>{p.page=Math.max(0,Math.min(maxPage,Number(event.target.value)-1));rerender(kind);};
        applyColumns(kind);
        updateSelection(kind);
        addTotals(kind);
        wrap.onscroll=()=>{const max=wrap.scrollWidth-wrap.clientWidth;toolbar.querySelector('.ag-scroll-hint').textContent=max>4?`${Math.round(wrap.scrollLeft/max*100)}% across columns · ${wrap.scrollLeft<max-4?'More columns to the right':'End of columns'}`:'All columns visible';};wrap.onscroll();
        table.onkeyup=event=>{if(event.target.classList.contains('erp-column-resizer'))table.onpointerup?.();};
        table.onpointerup=()=>{setTimeout(()=>{for(const h of table.tHead.rows[0].cells){if(h.style.width){let c=p.columns.find(c=>c.key===h.dataset.agKey);if(c)c.width=parseFloat(h.style.width);}}persist(kind);},0);};
        // Announce sorting through the same live region as result counts.
        table.tHead.querySelectorAll('.sort-btn').forEach(button=>{
            button.addEventListener('click',event=>{
                event.preventDefault();event.stopImmediatePropagation();
                const grid={classes:'summary',register:'daily',students:'student'}[kind];legacy.toggleSort(grid,button.dataset.sortKey);p.sort={...legacy.state.sorts[grid]};p.page=0;persist(kind);rerender(kind);
                const message=`Sorted ${button.textContent.trim()} ${p.sort.dir==='desc'?'descending':'ascending'}.`;
                let live=adapters[kind].section.querySelector('.ag-announcement');if(!live){live=document.createElement('div');live.className='sr-only ag-announcement';live.setAttribute('role','status');live.setAttribute('aria-live','polite');adapters[kind].section.append(live);}live.textContent=message;context.toast(message);
            },{capture:true});
        });
    }
    function applyColumns(kind){
        const {table,rows}=adapters[kind],p=prefs(kind),heads=[...table.tHead.rows[0].cells];
        const valid=new Set(heads.map(h=>h.dataset.agKey));
        p.columns=p.columns.filter(c=>valid.has(c.key));
        for(const h of heads)if(!p.columns.some(c=>c.key===h.dataset.agKey))p.columns.push({key:h.dataset.agKey,hidden:kind==='classes'&&context.months().some(m=>m.label===h.dataset.agKey)});
        for(const tr of [table.tHead.rows[0],...[...table.tBodies[0].rows].filter(r=>!r.classList.contains('detail-row'))]){
            for(const c of p.columns){const cell=[...tr.cells].find(cell=>cell.dataset.agKey===c.key);if(!cell)continue;tr.append(cell);cell.hidden=c.hidden;
                cell.style.setProperty('position',tr.parentElement===table.tHead?'sticky':'static','important');cell.style.removeProperty('left');
                if(c.width){cell.style.width=`${c.width}px`;cell.style.minWidth=`${c.width}px`;cell.style.maxWidth=`${c.width}px`;}
                if(p.hideEmpty&&cell.dataset.monthKey){cell.hidden=cell.hidden||!rows.some(r=>kind==='students'?r.raw.months?.[cell.dataset.monthKey]?.working>0:r.series?.some(m=>m.label===cell.dataset.agKey&&m.working>0));}
            }
        }
        requestAnimationFrame(()=>{
            if(!table.getClientRects().length)return;
            let left=0;
            const frozen=kind==='students'?['Select','History','Student ID','Name']:kind==='register'?['Select','Date']:['Select','Class','Section'];
            for(const key of frozen){const header=[...table.tHead.rows[0].cells].find(h=>h.dataset.agKey===key);if(!header||header.hidden)continue;
                // Freeze only a small identity set on narrow screens.
                if(innerWidth<640&&(key==='Name'||key==='Section'))continue;
                table.querySelectorAll('tr').forEach(tr=>{const cell=[...tr.cells].find(c=>c.dataset.agKey===key);if(cell){cell.style.setProperty('position','sticky','important');cell.style.setProperty('left',`${left}px`,'important');cell.style.zIndex=tr.parentElement===table.tHead?'8':'4';cell.classList.add('ag-frozen');}});left+=header.getBoundingClientRect().width;
            }
        });
    }
    function addTotals(kind){
        const {table,rows}=adapters[kind];table.tFoot?.remove();const foot=table.createTFoot(),tr=foot.insertRow();
        const present=rows.reduce((n,r)=>n+Number(r.present||0),0),absent=rows.reduce((n,r)=>n+Number(r.absent||0),0),working=rows.reduce((n,r)=>n+Number(r.working||0),0);
        for(const h of table.tHead.rows[0].cells){const cell=tr.insertCell();cell.dataset.agKey=h.dataset.agKey;cell.hidden=h.hidden;
            const key=h.dataset.agKey;
            cell.textContent=key==='Select'?'Σ':key==='Class'||key==='Student ID'||key==='Date'?`${rows.length} records`:key==='Present'||key.startsWith('Present ')?num(present):key==='Absent'||key.startsWith('Absent ')?num(absent):key==='Working'?num(working):key==='%'||key==='Attendance'?`${num(percentage(present,working))}${working?'%':''}`:'';
            if(key==='Students'){cell.textContent=num(rows.reduce((n,r)=>n+Number(kind==='register'?r.raw.students:r.raw.students?.length||0),0));if(kind==='register')cell.title='Student-date opportunities, not unique students across dates.';}
            if(key==='Eligible Periods')cell.textContent=num(working);
            if(key==='Attendance %')cell.textContent=working?`${num(percentage(present,working))}%`:'—';
            if(key==='Working days'){cell.textContent=num(rows.reduce((n,r)=>n+Number(r.days||0),0));cell.title='Sum of class working days; not unique institute dates.';}
            if(key==='Working Sessions'||key==='Working sessions')cell.textContent=num(rows.reduce((n,r)=>n+Number(r.raw.Hours||r.raw.periods||0),0));
            if(key==='Absent Students'){cell.textContent=num(rows.reduce((n,r)=>n+Number(r.raw.absent_students||0),0));cell.title='Student-date absence counts; not unique students across dates.';}
            if(key==='Total Absent')cell.textContent=num(rows.reduce((n,r)=>n+Number(r.absent),0));
            if(kind==='students'){
                const month=context.months().find(m=>m.label===key);
                if(month){let present=0,working=0;for(const r of rows){const m=r.raw.months?.[month.key];const totals=studentTotals({months:{cell:m||{}}},legacy.state.attendanceMode);present+=totals.present;working+=totals.working;}cell.textContent=working?`${num(present)} / ${num(working)}`:'—';}
            }
            if(kind==='classes'){
                const month=context.months().find(m=>m.label===key);
                if(month){const metrics=rows.flatMap(r=>r.series?.filter(m=>m.label===key)||[]);const eligible=metrics.reduce((n,m)=>n+Number(m.working||0),0),present=metrics.reduce((n,m)=>n+Number(m.present||0),0);cell.textContent=eligible?`${num(percentage(present,eligible))}%`:'—';cell.title='Weighted monthly attendance across the filtered classes.';}
            }
        }
    }
    function updateSelection(kind){const a=adapters[kind];if(!a)return;const p=prefs(kind),bar=a.section.querySelector('.ag-selection');if(!bar)return;
        bar.innerHTML=`<span>${p.selected.size} selected</span><button data-compare ${p.selected.size<2?'disabled':''}>Compare selected</button><button data-selected-export ${!p.selected.size?'disabled':''}>Export selected</button><button data-clear-selected ${!p.selected.size?'disabled':''}>Clear selection</button>`;
        bar.querySelector('[data-compare]').onclick=()=>compare(kind);
        bar.querySelector('[data-selected-export]').onclick=()=>showExport(kind,true);
        bar.querySelector('[data-clear-selected]').onclick=()=>{p.selected.clear();rerender(kind);};
    }
    function navigateCell(event,cell){
        if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='c'){event.preventDefault();copy(cell.textContent.trim());return;}
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
        if(event.target.matches('input,select,button'))return;event.preventDefault();
        let target;
        if(event.key==='ArrowLeft'||event.key==='ArrowRight'){const cells=[...cell.parentElement.cells].filter(c=>!c.hidden);target=cells[cells.indexOf(cell)+(event.key==='ArrowRight'?1:-1)];}
        else{const rows=[...cell.closest('tbody').rows].filter(r=>!r.classList.contains('detail-row'));const row=rows[rows.indexOf(cell.parentElement)+(event.key==='ArrowDown'?1:-1)];target=[...(row?.cells||[])].find(c=>c.dataset.agKey===cell.dataset.agKey);}
        if(target){cell.tabIndex=-1;target.tabIndex=0;target.focus();target.scrollIntoView({block:'nearest',inline:'nearest'});}
    }
    async function copy(text){try{await navigator.clipboard.writeText(text);context.toast('Copied to clipboard.');}catch{context.toast('Clipboard unavailable. Select the text and use Copy.');}}
    function dialog(title,body){let d=document.getElementById('ag-dialog');if(!d){d=document.createElement('dialog');d.id='ag-dialog';d.className='ag-dialog';document.body.append(d);}
        d.classList.remove('ag-print-report','ag-record-drawer');
        d.innerHTML=`<header><h2>${esc(title)}</h2><button data-close aria-label="Close dialog">×</button></header><div class="ag-dialog-body">${body}</div>`;
        d.querySelector('[data-close]').onclick=()=>d.close();if(!d.open){const trigger=document.activeElement;d.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();},{once:true});d.showModal();}return d;
    }
    function showCopyMenu(kind,record,cell){const d=dialog('Copy record information','<div class="ag-bar"><button data-copy-cell>Copy cell</button><button data-copy-id>Copy identifier</button></div>');d.querySelector('[data-copy-cell]').onclick=()=>{copy(cell.textContent.trim());d.close();};d.querySelector('[data-copy-id]').onclick=()=>{copy(record.id);d.close();};}
    function showRecord(kind,key){
        const a=adapters[kind],index=a.rows.findIndex(r=>r.key===key),r=a.rows[index];if(!r)return;
        const history=kind==='students'?r.raw.absence_details||[]:[];
        const d=dialog(r.name,`<div class="ag-record-meta">${esc(r.id)} · ${esc(r.course)} · ${esc(r.section)}${r.date?` · ${esc(r.date)}`:''}</div><div class="ag-record-stats"><div>Present<strong>${num(r.present)}</strong></div><div>Absent<strong>${num(r.absent)}</strong></div><div>Eligible opportunities<strong>${num(r.working)}</strong></div><div>Attendance<strong>${num(r.percent)}${r.percent==null?'':'%'}</strong></div></div><p class="ag-muted">${kind==='students'?`Counts and monthly trends use ${context.units()}. Existing day equivalents remain available in monthly details and exports.`:`Present and absent counts use ${context.units()}. Missing working records do not imply attendance.`}</p>${spark(r.series)}${r.series?.length?`<div class="ag-mini-table"><table><thead><tr><th>Academic month</th><th>Attendance</th><th>Change from previous month</th></tr></thead><tbody>${r.series.map((m,i)=>`<tr><td>${esc(m.label)}</td><td>${num(m.percent)}${m.percent==null?'':'%'}</td><td>${i&&m.percent!=null&&r.series[i-1].percent!=null?`${num(m.percent-r.series[i-1].percent)} pp`:'—'}</td></tr>`).join('')}</tbody></table></div>`:''}${history.length?`<details open><summary>Saved absence history</summary>${legacy.renderAbsenceDetails(history)}</details>`:''}<div class="ag-bar"><button data-prev ${index===0?'disabled':''}>← Previous record</button><button data-next ${index===a.rows.length-1?'disabled':''}>Next record →</button><button data-copy>Copy identifier</button></div>`);
        d.classList.add('ag-record-drawer');
        d.querySelector('[data-prev]').onclick=()=>showRecord(kind,a.rows[index-1].key);d.querySelector('[data-next]').onclick=()=>showRecord(kind,a.rows[index+1].key);d.querySelector('[data-copy]').onclick=()=>copy(r.id);
        d.querySelectorAll('.detail-sort-btn').forEach(button=>button.onclick=()=>{legacy.toggleSort('detail',button.dataset.sortKey);showRecord(kind,key);});
    }
    function compare(kind){const a=adapters[kind],records=a.rows.filter(r=>prefs(kind).selected.has(r.key));
        if(records.length>10){context.toast('Choose up to 10 records for side-by-side comparison.');return;}
        const base=records[0];dialog('Compare selected records',`<p class="ag-muted">Attendance differences are percentage points relative to the first selected record.</p><div class="ag-mini-table"><table><thead><tr><th>Metric</th>${records.map(r=>`<th>${esc(r.name)}</th>`).join('')}</tr></thead><tbody>${[['Present',r=>num(r.present)],['Absent',r=>num(r.absent)],['Attendance',r=>`${num(r.percent)}${r.percent==null?'':'%'}`],['Difference',r=>r.percent!=null&&base.percent!=null?`${num(r.percent-base.percent)} pp`:'—'],['Trend',r=>spark(r.series)]].map(([name,get])=>`<tr><th>${name}</th>${records.map(r=>`<td>${get(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    function action(kind,name,toolbar){const p=prefs(kind),a=adapters[kind];
        if(name==='reset-filters'){Object.assign(p,{classes:[],sections:[],threshold:'',minimum:'',from:'',to:'',search:'',page:0,legacyFilters:{}});setLegacyFilters(kind);if(kind==='students')legacy.studentMetricFilter=null;persist(kind);rerender(kind);}
        if(name==='columns')showColumns(kind);
        if(name==='export')showExport(kind);
        if(name==='help')dialog('Grid keyboard shortcuts','<dl class="ag-shortcuts"><dt>/</dt><dd>Focus search in the visible grid</dd><dt>Arrow keys</dt><dd>Move between cells</dd><dt>Ctrl/Cmd + C</dt><dd>Copy the focused cell</dd><dt>Enter / Space</dt><dd>Open an actionable cell</dd><dt>?</dt><dd>Show this guide</dd><dt>Escape</dt><dd>Close a dialog</dd></dl>');
        if(name==='save-preset'){const title=toolbar.querySelector('[data-preset-name]').value.trim();if(!title||['__proto__','constructor','prototype'].includes(title)){context.toast('Enter a different name for this view.');return;}const {presets,selected,page,debounce,...saved}=p;p.presets[title]=structuredClone(saved);persist(kind);rerender(kind);}
        if(name==='delete-preset'){const title=toolbar.querySelector('[data-preset]').value;if(title){delete p.presets[title];persist(kind);rerender(kind);}}
        if(name==='current-month'){
            const month=new Date().toLocaleDateString('en-CA').slice(0,7);
            if(kind==='register'){const date=new Date();p.from=`${month}-01`;p.to=`${month}-${new Date(date.getFullYear(),date.getMonth()+1,0).getDate()}`;p.page=0;persist(kind);rerender(kind);return;}
            const cell=a.table.querySelector(`[data-month-key="${month}"]`);
            if(cell){const key=cell.dataset.agKey;const c=p.columns.find(c=>c.key===key);if(c)c.hidden=false;p.hideEmpty=false;persist(kind);applyColumns(kind);requestAnimationFrame(()=>{cell.scrollIntoView({block:'nearest',inline:'center'});cell.focus();});}else context.toast('The current month is outside the selected academic range.');
        }
        if(name==='expand'||name==='collapse'){
            if(kind==='students'){for(const r of a.rows.slice(p.page*p.pageSize,(p.page+1)*p.pageSize)){legacy.state.expandedRows[`${r.raw.Stud_Id||''}-${r.course||''}-${r.section||''}`]=name==='expand';}rerender(kind);}
            else{a.table.querySelectorAll('.ag-expanded').forEach(r=>r.remove());if(name==='expand')for(const tr of a.table.tBodies[0].rows){if(!tr.dataset.agRow)continue;const r=a.rows.find(r=>r.key===tr.dataset.agRow);const detail=document.createElement('tr');detail.className='detail-row ag-expanded';detail.innerHTML=`<td colspan="${a.table.tHead.rows[0].cells.length}"><div class="ag-expanded-body"><b>${esc(r.name)}</b><span>Present ${num(r.present)} · Absent ${num(r.absent)} · Attendance ${num(r.percent)}${r.percent==null?'':'%'}</span>${spark(r.series)}</div></td>`;tr.after(detail);}}
        }
    }
    function showColumns(kind){const p=prefs(kind);const d=dialog('Columns & layout',`<div class="ag-bar"><button data-layout="identity">Identity only</button>${kind==='register'?'':'<button data-layout="monthly">Monthly view</button>'}<button data-layout="all">Show all</button><button data-layout="reset">Reset layout</button></div><p class="ag-muted">Move columns with the arrows. Widths are in pixels; drag existing column edges to resize in the grid.</p><div class="ag-column-list">${p.columns.map((c,i)=>`<div><label><input type="checkbox" data-visible="${i}" ${c.hidden?'':'checked'}> ${esc(c.key)}</label><label>Width <input type="number" min="48" max="600" data-width="${i}" value="${c.width||120}"></label><button data-move="${i}:-1" ${i===0?'disabled':''} aria-label="Move ${esc(c.key)} left">←</button><button data-move="${i}:1" ${i===p.columns.length-1?'disabled':''} aria-label="Move ${esc(c.key)} right">→</button></div>`).join('')}</div>`);
        const repaint=()=>{persist(kind);rerender(kind);};
        d.querySelectorAll('[data-visible]').forEach(input=>input.onchange=()=>{const index=Number(input.dataset.visible);if(!input.checked&&p.columns.filter(c=>!c.hidden).length<=1){input.checked=true;return;}p.columns[index].hidden=!input.checked;repaint();});
        d.querySelectorAll('[data-width]').forEach(input=>input.onchange=()=>{if(!input.checkValidity()){input.reportValidity();return;}p.columns[Number(input.dataset.width)].width=Number(input.value);repaint();});
        d.querySelectorAll('[data-move]').forEach(button=>button.onclick=()=>{const [i,delta]=button.dataset.move.split(':').map(Number);[p.columns[i],p.columns[i+delta]]=[p.columns[i+delta],p.columns[i]];repaint();showColumns(kind);});
        d.querySelectorAll('[data-layout]').forEach(button=>button.onclick=()=>{const type=button.dataset.layout;if(type==='reset'){p.columns=[];for(const property of ['width','min-width','table-layout'])adapters[kind].table.style.removeProperty(property);}else for(const c of p.columns)c.hidden=type==='all'?false:type==='identity'?!['Select','History','Class','Section','Date','Name','Student ID','Record details'].includes(c.key):!['Select','Name','Student ID','Class','Section','Trend','Record details'].includes(c.key)&&!context.months().some(m=>m.label===c.key);repaint();showColumns(kind);});
    }
    function exportRecords(kind,selectedOnly=false,columns){
        const a=adapters[kind],p=prefs(kind);const records=a.rows.filter(r=>!selectedOnly||p.selected.has(r.key));
        const visible=columns||p.columns.filter(c=>!c.hidden&&!['Select','History','Details','Record details','Trend'].includes(c.key)).map(c=>c.key);
        return records.map(r=>{
            const values={'Student ID':r.id,Name:r.name,Class:r.course,Section:r.section,Date:r.date,Present:r.present,Absent:r.absent,Working:r.working,'%':r.percent,Attendance:r.percent,'Working days':r.days,'Working sessions':r.raw.periods,'Absent Students':r.raw.absent_students,'Absent Period Marks':r.raw.absent_period_marks,'Working Sessions':r.raw.Hours,'Eligible Periods':r.working,'Attendance %':r.percent,Students:kind==='register'?r.raw.students:r.raw.students?.length};
            for(const key of visible){if(key.startsWith('Present '))values[key]=r.present;if(key.startsWith('Absent '))values[key]=r.absent;}
            if(kind==='students'){values['Total Absent']=r.absent;for(const month of context.months()){const saved=r.raw.months?.[month.key];const totals=studentTotals({months:{cell:saved||{}}},legacy.state.attendanceMode);values[month.label]=saved?.recorded===false&&legacy.state.attendanceMode==='month_wise'?'Not marked':totals.working?`${totals.present} / ${totals.working}`:'No eligible record';}}
            if(kind==='classes')for(const metric of r.series||[])values[metric.label]=metric.percent;
            return Object.fromEntries(visible.map(key=>[key,values[key]??'']));
        });
    }
    function showExport(kind,selectedOnly=false){const p=prefs(kind);const columns=p.columns.filter(c=>!['Select','History','Details','Record details','Trend'].includes(c.key));
        const d=dialog(`${titles[kind]} · export preview`,`<div class="ag-bar"><label>Records<select data-export-scope>${option('filtered','All matching records',!selectedOnly)}${option('selected',`Selected records (${p.selected.size})`,selectedOnly)}</select></label><button data-format="csv">CSV</button><button data-format="xlsx">Excel</button><button data-format="pdf">PDF</button><button data-format="print">Print</button></div><details><summary>Choose report columns</summary><div class="ag-export-columns">${columns.map(c=>`<label><input type="checkbox" data-export-column value="${esc(c.key)}" ${c.hidden?'':'checked'}>${esc(c.key)}</label>`).join('')}</div></details><div data-preview></div>`);
        const data=()=>exportRecords(kind,d.querySelector('[data-export-scope]').value==='selected',[...d.querySelectorAll('[data-export-column]:checked')].map(i=>i.value));
        const preview=()=>{const rows=data();d.querySelector('[data-preview]').innerHTML=`<p>${rows.length} matching records · preview shows first 8 · ${esc(context.range())}</p>${reportTable(rows.slice(0,8))}`;};preview();d.querySelectorAll('input,select').forEach(el=>el.onchange=preview);
        d.querySelectorAll('[data-format]').forEach(button=>button.onclick=async()=>{const rows=data();if(!rows.length||!Object.keys(rows[0]).length){context.toast('Choose records and at least one report column.');return;}
            if(rows.length>1000&&!confirm(`Export ${rows.length} matching records?`))return;
            const type=button.dataset.format,header=`${document.querySelector('.erp-school-frame__name')?.textContent||'Institute'} · ${titles[kind]} · ${document.getElementById('analysis-academic-year')?.value} · ${legacy.state.attendanceMode} · ${context.range()}`;
            if(type==='csv'||type==='xlsx'){
                const safe=rows.map(r=>Object.fromEntries(Object.entries(r).map(([key,value])=>[key,typeof value==='string'&&/^[=+@\-]/.test(value)?`'${value}`:value])));
                const sheet=window.XLSX.utils.json_to_sheet(safe),book=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(book,sheet,'Attendance');window.XLSX.utils.book_append_sheet(book,window.XLSX.utils.json_to_sheet([{Report:header,Filters:filterDescription(kind),Exported:new Date().toLocaleString()}]),'Report context');
                if(type==='xlsx')window.XLSX.writeFile(book,`${kind}-attendance.xlsx`);else{const url=URL.createObjectURL(new Blob(['\ufeff',window.XLSX.utils.sheet_to_csv(sheet)],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=`${kind}-attendance.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
            }else if(type==='pdf'){
                try{const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);const pdf=new jsPDF({orientation:'landscape'});pdf.setFontSize(13);pdf.text(titles[kind],14,15);pdf.setFontSize(8);pdf.text(pdf.splitTextToSize(`${header}\n${filterDescription(kind)}`,265),14,23);autoTable(pdf,{startY:40,head:[Object.keys(rows[0])],body:rows.map(r=>Object.values(r).map(String)),styles:{fontSize:7},headStyles:{fillColor:[111,66,199]},showHead:'everyPage'});pdf.save(`${kind}-attendance.pdf`);}catch(error){context.toast(`PDF could not be exported: ${error.message}`);}
            }else{
                const report=dialog('Print attendance report',`<p>${esc(header)}</p><p>${esc(filterDescription(kind))}</p>${reportTable(rows)}<button data-print-report>Print report</button>`);report.classList.add('ag-print-report');report.querySelector('[data-print-report]').onclick=()=>{document.body.classList.add('ag-printing');window.print();document.body.classList.remove('ag-printing');};
            }
        });
    }
    function filterDescription(kind){const p=prefs(kind),local=legacy.state.filters;return [
        `Analysis class: ${document.getElementById('analysis-course')?.value||'All classes'}`,
        `Analysis section: ${document.getElementById('analysis-section')?.value||'All sections'}`,
        p.classes.length?`Grid classes: ${p.classes.join(', ')}`:'All grid classes',p.sections.length?`Grid sections: ${p.sections.join(', ')}`:'All grid sections',
        p.search&&`Search: ${p.search}`,p.threshold&&`Below ${p.threshold}%`,p.minimum&&`At least ${p.minimum} absent`,p.from&&`From ${p.from}`,p.to&&`To ${p.to}`,
        kind==='students'&&local.studentClass&&`Additional class: ${local.studentClass}`,kind==='students'&&local.studentSection&&`Additional section: ${local.studentSection}`,
        kind==='students'&&local.studentBand&&`Attendance range: ${local.studentBand}`,
        local[{classes:'summary',register:'daily',students:'student'}[kind]]&&`Additional search: ${local[{classes:'summary',register:'daily',students:'student'}[kind]]}`,
    ].filter(Boolean).join(' · ');}
    function reportTable(rows){if(!rows.length)return '<p>No matching records.</p>';return `<div class="ag-mini-table"><table><thead><tr>${Object.keys(rows[0]).map(key=>`<th>${esc(key)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${Object.values(row).map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
    document.addEventListener('keydown',event=>{
        if(event.target.closest('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]')||document.querySelector('dialog[open]'))return;
        const a=Object.values(adapters).find(a=>!a.section.hidden);if(!a)return;
        if(event.key==='/'){event.preventDefault();a.section.querySelector('[data-grid-search]')?.focus();}
        if(event.key==='?'){event.preventDefault();action(a.kind,'help');}
    });
    window.addEventListener('resize',()=>Object.keys(adapters).forEach(kind=>{if(adapters[kind].table.isConnected)applyColumns(kind);}));
    return {prefs,accepts,exportRecords,showExport,rerender,resizeVisible:()=>Object.keys(adapters).forEach(kind=>{if(adapters[kind].table.isConnected&&!adapters[kind].section.hidden)applyColumns(kind);})};
}
