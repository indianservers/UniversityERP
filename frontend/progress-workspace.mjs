import {cohortRows, reportCsv, pdfZip} from './progress-workspace-domain.mjs';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const download = (blob, name) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
};
const flag = name => $(`pr-content-${name}`)?.checked !== false;

export function applyReportContent(root) {
    const hide = (selector, name) => root.querySelectorAll(selector).forEach(node => { node.hidden = !flag(name); });
    hide('.rank-strip', 'rank');
    hide('.attendance-pill', 'attendance-percent');
    root.querySelectorAll('.prp-attendance-section .prp-section-head>span').forEach(node=>node.hidden=!flag('attendance-percent'));
    root.querySelectorAll('.prp-signatures,.signature-row').forEach(row=>[...row.children].forEach((node,index)=>{node.hidden=!flag(['teacher-signature','principal-signature','parent-signature'][index]||'signatures');}));
    root.querySelectorAll('[data-principal-remarks]').forEach(node=>node.remove());
    const principal=$('pr-principal-remarks')?.value.trim();
    if(principal)root.querySelectorAll('.report-sheet').forEach(sheet=>{const section=document.createElement('section');section.dataset.principalRemarks='true';section.className='prp-section';section.innerHTML='<h2>Principal Remarks</h2><p>'+escape(principal)+'</p>';const signatures=sheet.querySelector('.prp-signatures');if(signatures)signatures.before(section);else sheet.append(section);});
    hide('.prp-logo,.school-header-logo', 'logo');
    for (const [id, name] of [['pr-admn-no','admission'],['pr-stud-id','id'],['pr-dob','dob'],['pr-father-name','parents'],['pr-mother-name','parents'],['pr-mobile','contact']]) {
        root.querySelectorAll(`#${id}`).forEach(node => { node.parentElement.hidden = !flag(name); });
    }
    root.querySelectorAll('.prp-profile-grid>div,.student-info-grid>div').forEach(node => {
        const label = node.querySelector('span,small')?.textContent.trim().toLowerCase() || '';
        const name = /admission/.test(label) ? 'admission' : /student id/.test(label) ? 'id' : /dob|birth|age/.test(label) ? 'dob' : /father|mother|parent|guardian/.test(label) ? 'parents' : /mobile|email|contact/.test(label) ? 'contact' : null;
        if (name) node.hidden = !flag(name);
    });
    root.querySelectorAll('table').forEach(table => {
        const headers = [...(table.tHead?.rows[0]?.cells || [])];
        for (let i = 0; i < headers.length; i++) {
            const text = headers[i].textContent.trim().toLowerCase();
            const name = /^rank$/.test(text) ? 'rank' : /^(?:max|maximum)(?:\s|$)/.test(text) ? 'maximum' : /^pass(?:\s|$)/.test(text) ? 'passmark' : null;
            if (name) [...table.rows].forEach(row => { if (row.cells[i]) row.cells[i].hidden = !flag(name); });
        }
    });
    root.querySelectorAll('.exam-kpi,.prp-kpis>div,.with-charts-kpis>div,.intelligence-card,.prp-summary-grid>div').forEach(node => {
        const label=node.querySelector('span')?.textContent || '';
        if (/rank/i.test(label)) node.hidden = !flag('rank');
        if (/^total$/i.test(label)) node.hidden = !flag('total');
        if (/average|overall|student.*%/i.test(label)&&!/class/i.test(label)) node.hidden=!flag('percentage');
        if (/^attendance$/i.test(label)) node.hidden=!flag('attendance-percent');
    });
    root.querySelectorAll('.prp-attendance-table,.attendance-table').forEach(table => {
        [...(table.tBodies[0]?.rows || [])].forEach(row => {
            const label = row.cells[0]?.textContent.trim().toLowerCase();
            if (label?.includes('working')) row.hidden = !flag('working');
            if (label?.includes('present')) row.hidden = !flag('present');
        });
        table.querySelectorAll('[data-derived-absent]').forEach(row => row.remove());
        if (flag('absent') && table.tBodies[0]?.rows.length >= 2) {
            const rows = [...table.tBodies[0].rows];
            const working = rows.find(row => /working/i.test(row.cells[0]?.textContent));
            const present = rows.find(row => /present/i.test(row.cells[0]?.textContent));
            if (working && present) {
                const row = document.createElement('tr'); row.dataset.derivedAbsent = 'true';
                row.innerHTML = '<td>Absent</td>' + [...working.cells].slice(1).map((cell,index) => `<td>${Math.max(0, Number(cell.textContent || 0)-Number(present.cells[index+1]?.textContent || 0))}</td>`).join('');
                table.tBodies[0].append(row);
            }
        }
        if (!flag('monthly')) [...table.rows].forEach(row => [...row.cells].forEach((cell,index) => { if (index>0 && index<row.cells.length-1) cell.hidden=true; }));
        else [...table.rows].forEach(row => [...row.cells].forEach(cell => { cell.hidden=false; }));
    });
}

export function initPremiumWorkspace(api) {
    document.body.classList.add('pr-premium');
    const layout = document.querySelector('.progress-layout'), controls = document.querySelector('.controls-panel'), preview = document.querySelector('.report-host');
    const previousSections = [...controls.querySelectorAll(':scope>details')];
    const rail = document.createElement('aside'); rail.className = 'pr-app-rail';
    rail.innerHTML = `<a class="pr-rail-brand" href="index.html"><i class="ph ph-graduation-cap"></i><b id="pr-rail-school">School ERP</b><small>Academic Workspace</small></a><nav>${[['House','house','index.html','Dashboard'],['Students','users','SearchStudent.html','Students'],['Exams','exam','MasteringExams.html','Exams'],['Analysis','chart-bar','MarksAnalysis.html','Marks Analysis'],['Class','chart-line','ClasswiseAnalysis.html','Classwise Analysis'],['Progress','file-text','ProgressReport.html','Progress Report'],['Transfer','database','DataTransfer.html','Data Transfer'],['Reports','files','Statistics.html','Reports'],['Settings','gear','Administration.html','Settings']].map(([,icon,href,label])=>`<a href="${href}" ${href==='ProgressReport.html'?'aria-current="page"':''}><i class="ph ph-${icon}"></i><span>${label}</span></a>`).join('')}</nav><div class="pr-rail-note"><i class="ph ph-trophy"></i><b>Academic<br>Excellence<br>Together</b></div>`;
    document.body.prepend(rail);
    const pageHeader = document.querySelector('.erp-page-purpose');
    pageHeader.querySelector('h1').textContent = 'Progress Report Generator';
    pageHeader.querySelector('p').textContent = 'Create professional student progress reports, individually or across classes and sections.';
    const yearControl = $('pr-academic-year').closest('.form-group');yearControl.classList.add('pr-year-control');
    const schoolActions = document.querySelector('.cw-school-actions');
    const relatedActions = pageHeader.querySelector('.erp-page-purpose__actions');
    schoolActions.prepend(yearControl);pageHeader.append(schoolActions);
    const brandingObserver = new MutationObserver(()=>{$('pr-rail-school').textContent=$('cw-school-name').textContent;});
    brandingObserver.observe($('cw-school-name'),{childList:true,subtree:true});
    const shell = document.createElement('div'); shell.className='pr-workspace-tabs';
    shell.innerHTML = `<div class="pr-main-tabs" role="group" aria-label="Report workspace"><button type="button" data-workspace="generate" aria-pressed="true"><i class="ph ph-users-three"></i><span><b>Generate Report</b><small>Create a new progress report</small></span></button><button type="button" data-workspace="manage" aria-pressed="false"><i class="ph ph-folder"></i><span><b>Manage Reports</b><small>View, download and reprint saved files</small></span></button></div><div class="pr-capabilities"><span><i class="ph ph-users"></i><b>Class-wise</b><small>All sections</small></span><span><i class="ph ph-squares-four"></i><b>Section-wise</b><small>One or more sections</small></span><span><i class="ph ph-user"></i><b>Student-wise</b><small>Individual reports</small></span><span><i class="ph ph-files"></i><b>Multiple formats</b><small>PDF · Excel · CSV · Print</small></span></div>`;
    layout.before(shell);
    const steps = document.createElement('nav'); steps.className='pr-workflow'; steps.setAttribute('aria-label','Report steps');
    steps.innerHTML = ['Select & Configure','Review & Preview','Generate & Download'].map((name,index)=>`<button type="button" data-step="${index}" ${!index?'aria-current="step"':''}><b>${index+1}</b>${name}</button>`).join('');
    controls.prepend(steps);
    controls.querySelector('.controls-hero').hidden=true;
    const setup=document.createElement('section');setup.className='pr-compact-setup';
    const scope=document.createElement('div');scope.className='pr-scope-line';scope.innerHTML='<strong>Report Scope <em>*</em></strong>';
    scope.append(controls.querySelector('.scope-selector'));setup.append(scope);
    const filters=document.createElement('div');filters.className='pr-filter-grid';
    for(const id of ['pr-course','pr-section','pr-student'])filters.append($(id).closest('.form-group'));
    setup.append(filters);
    const multi=document.createElement('div');multi.className='pr-multi-pickers';multi.innerHTML=`<details id="pr-section-picker"><summary>Select sections <span id="pr-sections-count"></span></summary><div class="pr-pick-actions"><button type="button" data-section-all>Select all</button><button type="button" data-section-clear>Clear</button></div><div id="pr-multi-sections" class="pr-pick-list"></div></details><details id="pr-student-picker"><summary>Choose multiple students <span id="pr-students-count"></span></summary><input type="search" id="pr-student-search" placeholder="Search students by name or ID" aria-label="Search selectable students"><div class="pr-pick-actions"><button type="button" data-student-all>Select all</button><button type="button" data-student-clear>Clear</button></div><div id="pr-multi-students" class="pr-pick-list"></div></details>`;
    setup.append(multi);
    const exams=$('pr-exam-list').closest('.form-group');exams.classList.add('pr-exams-compact');setup.append(exams);
    steps.after(setup);
    const content=document.createElement('section');content.className='pr-content-panel';content.innerHTML='<h2><i class="ph ph-stack"></i>Report Content <small>Choose what to include</small></h2><div class="pr-content-grid"></div>';
    const grid=content.querySelector('.pr-content-grid');
    const group=(title,icon)=>{const node=document.createElement('section');node.innerHTML=`<h3><i class="ph ph-${icon}"></i>${title}</h3>`;grid.append(node);return node;};
    const checkbox=(host,name,label,checked=true)=>{const row=document.createElement('label');row.className='pr-content-check';row.innerHTML=`<input type="checkbox" id="pr-content-${name}" ${checked?'checked':''}><span>${label}</span>`;host.append(row);return row.querySelector('input');};
    const proxy=(host,id,label)=>{const input=checkbox(host,id,label,$(id).value!=='no');input.id=`${id}-compact`;input.addEventListener('change',()=>{$(id).value=input.checked?'yes':'no';$(id).dispatchEvent(new Event('change',{bubbles:true}));});$(id).addEventListener('change',()=>input.checked=$(id).value!=='no');};
    const moveOption=(host,id)=>{const row=$(id).closest('label');host.append(row);};
    const studentGroup=group('Student Details','user');proxy(studentGroup,'pr-include-photo','Student photograph');
    for(const [name,label]of [['admission','Admission number'],['id','Student ID'],['dob','DOB / age'],['parents','Parent / guardian'],['contact','Contact details'],['logo','School logo']])checkbox(studentGroup,name,label);
    const academic=group('Academic Performance','chart-bar');academic.append($('pr-display-mode').closest('.form-group'));moveOption(academic,'pr-print-class-avg');
    checkbox(academic,'rank','Rank');checkbox(academic,'total','Total marks');checkbox(academic,'percentage','Overall percentage');checkbox(academic,'maximum','Maximum marks');checkbox(academic,'passmark','Pass marks');moveOption(academic,'pr-print-charts');
    const attendance=group('Attendance','calendar-check');proxy(attendance,'pr-include-attendance','Include attendance');
    for(const [name,label]of [['working','Working days'],['present','Present days'],['absent','Absent days'],['monthly','Monthly attendance'],['attendance-percent','Attendance percentage']])checkbox(attendance,name,label);
    moveOption(attendance,'pr-print-attendance');
    const remarks=group('Remarks & Other','chat-text');for(const id of ['pr-print-remarks','pr-print-summary','pr-print-signatures','pr-print-result-status'])moveOption(remarks,id);
    for(const [name,label]of [['teacher-signature','Teacher signature'],['principal-signature','Principal signature'],['parent-signature','Parent signature']])checkbox(remarks,name,label);
    setup.after(content);
    const settings=document.createElement('section');settings.className='pr-settings-bar';settings.innerHTML='<h2><i class="ph ph-gear"></i>Report Settings</h2>';
    for(const id of ['pr-print-length','pr-print-layout'])settings.append($(id).closest('.form-group'));
    const paper=document.createElement('div');paper.className='form-group';paper.innerHTML='<label for="pr-paper">Paper</label><select id="pr-paper"><option value="portrait">A4 Portrait</option><option value="landscape">A4 Landscape</option></select>';settings.append(paper);
    const theme=document.createElement('div');theme.className='form-group';theme.innerHTML='<label for="pr-color">Accent</label><input type="color" id="pr-color" value="#2563eb" aria-label="Report accent color">';settings.append(theme);
    const bw=$('pr-print-bw').closest('label');settings.append(bw);content.after(settings);
    const extended=document.createElement('option');extended.value='extended';extended.textContent='Extended / all details';$('pr-print-length').append(extended);

    const advanced=document.createElement('details');advanced.className='pr-more-options';advanced.innerHTML='<summary>More Options <small>All templates, chart types, remarks, signatures and optional sections</small></summary>';
    previousSections.forEach(section=>{section.open=false;advanced.append(section);});if(relatedActions)advanced.append(relatedActions);settings.after(advanced);
    const observations=document.createElement('details');observations.className='ctrl-section';observations.innerHTML='<summary class="ctrl-section-head">Teacher observations &amp; principal remarks</summary><div class="ctrl-section-body pr-observation-fields">'+[['discipline','Discipline'],['homework','Homework'],['participation','Participation'],['punctuality','Punctuality'],['classwork','Classwork'],['behaviour','Behaviour']].map(([key,label])=>`<label>${label}<input type="text" id="pr-skill-${key}" placeholder="Not recorded"></label>`).join('')+'<label>Principal remarks<textarea id="pr-principal-remarks" placeholder="Optional principal remarks"></textarea></label><p>These are teacher-entered observations, not ratings inferred from examination scores.</p></div>';advanced.append(observations);
    const legacyTheme=document.createElement('label');legacyTheme.className='pr-legacy-theme';legacyTheme.textContent='Workspace theme';legacyTheme.append($('globalThemeSelect'));advanced.append(legacyTheme);
    const actions=controls.querySelector('.generate-zone');actions.classList.add('pr-primary-actions');
    const extra=document.createElement('div');extra.className='pr-extra-actions';extra.innerHTML='<button type="button" id="pr-save-preset"><i class="ph ph-bookmark-simple"></i>Save Preset</button><button type="button" id="pr-load-preset">Load Preset</button><button type="button" id="pr-reset">Reset</button><button type="button" id="pr-quick-mode" aria-pressed="false">Quick mode</button>';
    actions.prepend(extra);
    $('pr-generate').innerHTML='Preview Report <i class="ph ph-arrow-right"></i>';
    const feedback=document.createElement('div');feedback.className='pr-batch-status';feedback.innerHTML='<p id="pr-batch-feedback" role="status"></p><pre id="pr-batch-failures"></pre><button type="button" id="pr-retry-failed" hidden>Retry failed reports</button>';
    actions.append(feedback);
    const toolbar=document.createElement('div');toolbar.className='pr-preview-toolbar';toolbar.innerHTML='<h2><i class="ph ph-file-text"></i>Report Preview</h2><button type="button" id="pr-fit" title="Fit width">Fit</button><button type="button" id="pr-zoom-out" aria-label="Zoom out">−</button><span id="pr-zoom-label">100%</span><button type="button" id="pr-zoom-in" aria-label="Zoom in">+</button><button type="button" id="pr-preview-full" aria-label="Fullscreen preview"><i class="ph ph-corners-out"></i></button><button type="button" id="pr-preview-refresh" aria-label="Refresh preview"><i class="ph ph-arrows-clockwise"></i></button>';
    preview.prepend(toolbar);
    const navigation=document.createElement('div');navigation.className='pr-preview-navigation';navigation.innerHTML='<button type="button" id="pr-preview-prev" aria-label="Previous student">←</button><select id="pr-preview-student" aria-label="Preview student"></select><button type="button" id="pr-preview-next" aria-label="Next student">→</button><button type="button" id="pr-preview-summary">Cohort summary</button>';
    toolbar.after(navigation);
    const frame=document.createElement('iframe');frame.id='pr-live-preview';frame.title='Print-ready progress report preview';frame.setAttribute('sandbox','allow-same-origin');frame.hidden=true;preview.append(frame);
    const pages=document.createElement('div');pages.className='pr-page-controls';pages.innerHTML='<button type="button" id="pr-page-prev" aria-label="Previous preview page">←</button><span id="pr-page-counter">Page 1</span><button type="button" id="pr-page-next" aria-label="Next preview page">→</button><button type="button" id="pr-fit-page">Fit page</button>';preview.append(pages);
    const summary=document.createElement('section');summary.id='pr-cohort-summary';summary.hidden=true;preview.append(summary);
    const empty=$('pr-empty');empty.querySelector('h2').textContent='No report generated yet';empty.querySelector('p').textContent='Select the report scope, students and exams, then click Preview Report.';
    const bottom=document.createElement('section');bottom.className='pr-workspace-bottom';bottom.innerHTML='<section><header><h2><i class="ph ph-lightning"></i>Quick Templates</h2><button type="button" id="pr-all-templates">View all templates</button></header><div id="pr-quick-templates"></div></section><section><header><h2>Recent Reports</h2><span>Current session</span></header><div id="pr-recent-reports">Generate a report to see it here.</div></section>';
    layout.after(bottom);
    const management=document.createElement('section');management.id='pr-manage-workspace';management.hidden=true;management.innerHTML='<header><h2>Manage Reports</h2><p>Saved report cards use the existing private Drive document controls. Generate or select the student context first. Disconnected storage does not prevent local reports.</p><input type="search" id="pr-file-search" aria-label="Search saved report files" placeholder="Search saved report files"></header>';
    document.querySelectorAll('.drive-doc-panel').forEach(panel=>management.append(panel));bottom.after(management);
    const manageFilters=document.createElement('div');manageFilters.className='pr-manage-filters';
    for(const [sourceId,label]of [['pr-course','Class'],['pr-section','Section'],['pr-student','Student'],['pr-academic-year','Academic year']]){
        const field=document.createElement('label');field.textContent=label;
        const select=document.createElement('select');select.dataset.source=sourceId;select.dataset.autoSection='false';select.setAttribute('aria-label','Manage reports '+label.toLowerCase());
        select.onchange=()=>{const source=$(sourceId);source.value=select.value;source.dispatchEvent(new Event('change',{bubbles:true}));};field.append(select);manageFilters.append(field);
    }
    management.querySelector('header').append(manageFilters);
    const syncManageFilters=()=>manageFilters.querySelectorAll('select').forEach(select=>{const source=$(select.dataset.source);select.innerHTML=source.innerHTML;select.value=source.value;select.disabled=source.disabled;});
    new MutationObserver(syncManageFilters).observe(filters,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    controls.addEventListener('change',()=>setTimeout(syncManageFilters,0));setTimeout(syncManageFilters,0);
    const gallerySearch=document.createElement('input');gallerySearch.type='search';gallerySearch.placeholder='Search all report templates';gallerySearch.setAttribute('aria-label','Search report templates');
    $('pr-template-cards').before(gallerySearch);gallerySearch.oninput=()=>{$('pr-template-cards').querySelectorAll('[data-template-id]').forEach(card=>card.hidden=!card.textContent.toLowerCase().includes(gallerySearch.value.toLowerCase()));};

    const exportActions=document.createElement('div');exportActions.className='pr-bulk-export';exportActions.innerHTML='<button type="button" id="pr-export-zip" disabled>Separate PDFs (ZIP)</button><button type="button" id="pr-export-csv" disabled>CSV</button><button type="button" id="pr-export-excel" disabled>Excel</button>';
    actions.querySelector('.output-actions').after(exportActions);

    let zoom=1, previewIndex=0, lastReportKey='', exportBusy=false;
    const pickers=()=>{
        const selectedSections=new Set([...$('pr-multi-sections').querySelectorAll('input:checked')].map(input=>input.value));
        const sections=api.getSections();
        $('pr-multi-sections').innerHTML=sections.map(section=>`<label><input type="checkbox" value="${escape(section)}" ${selectedSections.has(section)||section===$('pr-section').value?'checked':''}>${escape(section)}</label>`).join('');
        const selectedStudents=new Set([...$('pr-multi-students').querySelectorAll('input:checked')].map(input=>input.value));
        $('pr-multi-students').innerHTML=[...$('pr-student').options].filter(option=>option.value).map(option=>`<label><input type="checkbox" value="${escape(option.value)}" ${selectedStudents.has(option.value)?'checked':''}><img loading="lazy" src="/api/studentDetailedView/photo/${encodeURIComponent(option.value)}" alt="" onerror="this.hidden=true"><span>${escape(option.textContent)}</span></label>`).join('');
        $('pr-sections-count').textContent=`${$('pr-multi-sections').querySelectorAll('input:checked').length} selected`;
        $('pr-students-count').textContent=`${$('pr-multi-students').querySelectorAll('input:checked').length} selected`;
        const scope=document.querySelector('[name="pr-scope"]:checked')?.value;
        $('pr-section-picker').hidden=scope==='class';$('pr-student-picker').hidden=scope!=='student';
    };
    let pickerTimer;
    new MutationObserver(()=>{clearTimeout(pickerTimer);pickerTimer=setTimeout(pickers,0);}).observe(filters,{subtree:true,childList:true});
    for(const input of [$('pr-course'),$('pr-section')])input.addEventListener('change',()=>setTimeout(pickers,0));
    document.querySelectorAll('[name="pr-scope"]').forEach(input=>input.addEventListener('change',pickers));
    multi.addEventListener('change',()=>{api.invalidate();$('pr-students-count').textContent=`${$('pr-multi-students').querySelectorAll('input:checked').length} selected`;$('pr-sections-count').textContent=`${$('pr-multi-sections').querySelectorAll('input:checked').length} selected`;if(document.querySelector('[name="pr-scope"]:checked')?.value==='section')$('pr-scope-note').textContent=$('pr-multi-sections').querySelectorAll('input:checked').length+' section(s) selected';});
    for(const [attribute,host,checked]of [['data-section-all','pr-multi-sections',true],['data-section-clear','pr-multi-sections',false],['data-student-all','pr-multi-students',true],['data-student-clear','pr-multi-students',false]])multi.querySelector(`[${attribute}]`).onclick=()=>{ $(host).querySelectorAll('input').forEach(input=>input.checked=checked);$(host).dispatchEvent(new Event('change',{bubbles:true})); };
    $('pr-student-search').oninput=()=>{const query=$('pr-student-search').value.toLowerCase();$('pr-multi-students').querySelectorAll('label').forEach(label=>label.hidden=!label.textContent.toLowerCase().includes(query));};
    const fit=()=>{const hostWidth=preview.clientWidth-36;zoom=Math.min(1,hostWidth/($('pr-paper')?.value==='landscape'?1123:794));preview.style.setProperty('--preview-zoom',zoom);$('pr-zoom-label').textContent=Math.round(zoom*100)+'%';};
    const setZoom=delta=>{zoom=Math.max(.3,Math.min(1.5,zoom+delta));preview.style.setProperty('--preview-zoom',zoom);$('pr-zoom-label').textContent=Math.round(zoom*100)+'%';};
    $('pr-fit').onclick=fit;$('pr-zoom-in').onclick=()=>setZoom(.1);$('pr-zoom-out').onclick=()=>setZoom(-.1);window.addEventListener('resize',fit);
    $('pr-preview-full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await preview.requestFullscreen();}catch{preview.classList.toggle('pr-preview-expanded');fit();}};
    $('pr-preview-refresh').onclick=api.generate;
    const applyPreview=()=>{
        const reports=api.getReports();
        const batches=[...$('pr-batch-stack').children];
        batches.forEach((node,index)=>node.classList.toggle('pr-preview-not-current',index!==previewIndex));
        $('pr-preview-student').value=String(previewIndex);
        $('pr-preview-prev').disabled=previewIndex<=0;$('pr-preview-next').disabled=previewIndex>=reports.length-1;
        summary.hidden=true;$('pr-batch-stack').classList.remove('pr-summary-active');$('pr-report').classList.remove('pr-summary-active');
        applyReportContent(preview);
        if (reports[previewIndex]) {
            const output=api.preview(reports[previewIndex]);
            frame.hidden=false;
            frame.srcdoc='<!doctype html><html><head><meta charset="utf-8"><style>'+output.css+' body{margin:0!important;padding:0!important;background:white!important} .pdf-export-root [hidden]{display:none!important}</style></head><body>'+output.html+'</body></html>';
        } else frame.hidden=true;
    };
    let previewPage=0;
    const pageCount=()=>Math.max(1,Math.ceil(parseFloat(frame.style.height||1123)/($('pr-paper')?.value==='landscape'?794:1123)));
    const movePage=delta=>{previewPage=Math.max(0,Math.min(pageCount()-1,previewPage+delta));preview.scrollTo({top:previewPage*($('pr-paper')?.value==='landscape'?794:1123)*zoom,behavior:'smooth'});$('pr-page-counter').textContent=`Page ${previewPage+1} / ${pageCount()}`;};
    $('pr-page-prev').onclick=()=>movePage(-1);$('pr-page-next').onclick=()=>movePage(1);
    $('pr-fit-page').onclick=()=>{fit();const height=$('pr-paper')?.value==='landscape'?794:1123;zoom=Math.min(zoom,(preview.clientHeight-110)/height);preview.style.setProperty('--preview-zoom',zoom);$('pr-zoom-label').textContent=Math.round(zoom*100)+'%';};
    frame.onload=()=>{try{frame.style.width=($('pr-paper')?.value==='landscape'?1123:794)+'px';frame.style.height=Math.max($('pr-paper')?.value==='landscape'?794:1123,frame.contentDocument.documentElement.scrollHeight)+'px';previewPage=0;$('pr-page-counter').textContent=`Page 1 / ${pageCount()}`;}catch{/* Browser retains its default A4 preview size. */}};
    let updateTimer;controls.addEventListener('change',()=>{clearTimeout(updateTimer);updateTimer=setTimeout(update,30);},true);
    let previewTimer;controls.addEventListener('input',event=>{if(event.target.matches('textarea,input[type=text]')){clearTimeout(previewTimer);previewTimer=setTimeout(update,300);}});
    $('pr-preview-student').onchange=()=>{previewIndex=Number($('pr-preview-student').value);applyPreview();};
    $('pr-preview-prev').onclick=()=>{previewIndex--;applyPreview();};$('pr-preview-next').onclick=()=>{previewIndex++;applyPreview();};
    const update=()=>{
        const reports=api.getReports();
        navigation.hidden=!reports.length;pages.hidden=!reports.length;
        $('pr-preview-student').innerHTML=reports.map((report,index)=>`<option value="${index}">${escape(report.student?.name||report.student?.stud_id)} · ${index+1}/${reports.length}</option>`).join('');
        previewIndex=Math.min(previewIndex,Math.max(0,reports.length-1));
        for(const id of ['pr-export-zip','pr-export-csv','pr-export-excel'])$(id).disabled=!reports.length||exportBusy;
        steps.querySelectorAll('button').forEach((button,index)=>button.setAttribute('aria-current',index===(reports.length?1:0)?'step':'false'));
        const key=reports.map(report=>report.student?.stud_id).join('|')+reports[0]?.exam_reports?.map(exam=>exam.exam).join('|');
        if(reports.length&&key!==lastReportKey){lastReportKey=key;$('pr-recent-reports').innerHTML=`<b>${escape($('pr-course').value)} · ${reports.length} student report${reports.length===1?'':'s'}</b><small>Generated ${new Date().toLocaleString('en-IN')}</small><button type="button" id="pr-reopen-preview">Open preview →</button>`;$('pr-reopen-preview').onclick=()=>{setWorkspace('generate');preview.scrollIntoView({behavior:'smooth'});};}
        applyPreview();fit();
        $('pr-rail-school').textContent=$('cw-school-name').textContent;
    };
    document.addEventListener('progress-reports-updated',update);
    content.addEventListener('change',()=>{api.refresh();applyReportContent(preview);});
    const setWorkspace=mode=>{const manage=mode==='manage';layout.hidden=manage;bottom.hidden=manage;management.hidden=!manage;shell.querySelectorAll('[data-workspace]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.workspace===mode)));};
    shell.querySelectorAll('[data-workspace]').forEach(button=>button.onclick=()=>setWorkspace(button.dataset.workspace));
    $('pr-file-search').oninput=()=>{const query=$('pr-file-search').value.toLowerCase();management.querySelectorAll('.drive-doc-list>article,.drive-doc-list>div').forEach(node=>node.hidden=!node.textContent.toLowerCase().includes(query));};
    steps.querySelectorAll('button').forEach((button,index)=>button.onclick=()=>{if(index===0)setup.scrollIntoView({behavior:'smooth'});else if(!api.getReports().length)api.generate();else if(index===1)preview.scrollIntoView({behavior:'smooth'});else actions.scrollIntoView({behavior:'smooth'});});
    $('pr-preview-summary').onclick=()=>{
        const rows=cohortRows(api.getReports());
        const maximum=rows.reduce((sum,row)=>sum+row.maximum,0),total=rows.reduce((sum,row)=>sum+row.total,0);
        const grouped=[...new Set(rows.map(row=>row.section))].map(section=>{const group=rows.filter(row=>row.section===section);const max=group.reduce((sum,row)=>sum+row.maximum,0);const total=group.reduce((sum,row)=>sum+row.total,0);return `<tr><td>${escape(section||'Unassigned')}</td><td>${group.length}</td><td>${max?(total/max*100).toFixed(1)+'%':'Not recorded'}</td></tr>`;}).join('');
        const scope=document.querySelector('[name="pr-scope"]:checked')?.value;
        summary.innerHTML=`<h2>${scope==='class'?'Class':scope==='section'?'Section':'Selected students'} summary</h2><table><thead><tr><th>Section</th><th>Students</th><th>Weighted score</th></tr></thead><tbody>${grouped}</tbody></table><p>${rows.length} students · Weighted score ${maximum?(total/maximum*100).toFixed(1)+'%':'Not available'}. Each student’s individual report is preserved.</p><div class="pr-summary-table"><table><thead><tr><th>Student</th><th>Section</th><th>Marks</th><th>%</th><th>Result</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${escape(row.name)}<small>${escape(row.id)}</small></td><td>${escape(row.section)}</td><td>${row.total}/${row.maximum}</td><td>${row.percentage.toFixed(1)}</td><td>${escape(row.status)}</td></tr>`).join('')}</tbody></table></div><button type="button" id="pr-summary-print">Print / Save summary PDF</button>`;
        summary.hidden=false;frame.hidden=true;$('pr-batch-stack').classList.add('pr-summary-active');$('pr-report').classList.add('pr-summary-active');
        $('pr-summary-print').onclick=()=>{const win=window.open('','_blank');if(!win)return;win.document.write('<!doctype html><title>Cohort Summary</title><style>body{font:13px Arial;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:8px;text-align:left}small{display:block}button{display:none}</style>'+summary.innerHTML);win.document.close();win.focus();win.print();};
    };
    const snapshot=()=>Object.fromEntries([...controls.querySelectorAll('input[id],select[id],textarea[id]')].filter(input=>!['pr-course','pr-section','pr-student','pr-academic-year'].includes(input.id)&&!input.id.startsWith('pr-student-search')).map(input=>[input.id,input.type==='checkbox'?input.checked:input.value]));
    $('pr-save-preset').onclick=()=>{try{localStorage.setItem('progress-report-personal-preset-v1',JSON.stringify(snapshot()));$('pr-batch-feedback').textContent='Personal preset saved on this device.';}catch{$('pr-batch-feedback').textContent='Unable to save the preset in this browser.';}};
    $('pr-load-preset').onclick=()=>{try{const data=JSON.parse(localStorage.getItem('progress-report-personal-preset-v1')||'null');if(!data){$('pr-batch-feedback').textContent='No personal preset saved yet.';return;}for(const[id,value]of Object.entries(data)){const input=$(id);if(!input)continue;if(input.type==='checkbox')input.checked=Boolean(value);else input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}api.refresh();$('pr-batch-feedback').textContent='Personal preset loaded.';}catch{$('pr-batch-feedback').textContent='Unable to load this preset.';}};
    const defaults=snapshot();$('pr-reset').onclick=()=>{for(const[id,value]of Object.entries(defaults)){const input=$(id);if(!input)continue;if(input.type==='checkbox')input.checked=value;else input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}api.invalidate();};
    $('pr-all-templates').onclick=()=>{advanced.open=true;const group=$('pr-template').closest('details');if(group)group.open=true;$('pr-template-cards').scrollIntoView({behavior:'smooth'});};
    const templates=()=>{
        const cards=[...$('pr-template-cards').querySelectorAll('[data-template-id]')];
        if(!cards.length)return;
        $('pr-quick-templates').innerHTML=cards.filter(card=>['academic-classic','executive-brief','parent-journal','scholar-certificate','insight-grid'].includes(card.dataset.templateId)).map(card=>`<button type="button" data-quick-template="${card.dataset.templateId}"><i class="ph ph-file-text"></i>${escape(card.querySelector('strong').textContent)}</button>`).join('');
        $('pr-quick-templates').querySelectorAll('button').forEach(button=>button.onclick=()=>{cards.find(card=>card.dataset.templateId===button.dataset.quickTemplate)?.click();applyReportContent(preview);});
    };
    new MutationObserver(templates).observe($('pr-template-cards'),{childList:true});
    $('pr-quick-mode').onclick=()=>{const quick=controls.classList.toggle('pr-quick-mode');$('pr-quick-mode').setAttribute('aria-pressed',String(quick));$('pr-quick-mode').textContent=quick?'Show options':'Quick mode';};
    $('pr-retry-failed').onclick=api.retry;
    $('pr-export-csv').onclick=()=>download(new Blob(['\ufeff'+reportCsv(api.getReports())],{type:'text/csv;charset=utf-8'}),'Progress_Reports.csv');
    $('pr-export-excel').onclick=()=>{const rows=cohortRows(api.getReports());if(!window.XLSX){$('pr-batch-feedback').textContent='Excel library unavailable. Use CSV or refresh the page.';return;}const book=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(book,window.XLSX.utils.json_to_sheet(rows),'Student Summary');window.XLSX.writeFile(book,'Progress_Reports.xlsx');};
    $('pr-export-zip').onclick=async()=>{
        if(exportBusy)return;exportBusy=true;controls.inert=true;update();
        try{const files=[];const reports=[...api.getReports()];for(let index=0;index<reports.length;index++){const id=String(reports[index].student.stud_id);$('pr-batch-feedback').textContent=`Preparing PDF ${index+1}/${reports.length}…`;const generated=await api.pdf({download:false,studentId:id});const blob=generated?.get(id);if(!blob)throw new Error('PDF preparation failed for '+id);files.push({name:`Progress_Report_${id.replace(/[^\w-]/g,'_')}.pdf`,blob});await new Promise(resolve=>setTimeout(resolve,0));}download(await pdfZip(files),'Progress_Reports.zip');$('pr-batch-feedback').textContent=`${files.length} individual PDFs downloaded in ZIP.`;}catch(error){$('pr-batch-feedback').textContent=error.message;}finally{exportBusy=false;controls.inert=false;update();}
    };
    new MutationObserver(()=>applyReportContent(preview)).observe($('pr-report'),{attributes:true,attributeFilter:['data-exam-reports']});
    setTimeout(()=>{pickers();templates();update();},0);
    return {update};
}
