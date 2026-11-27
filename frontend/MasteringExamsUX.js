import { openModal, showToast, getAcademicYear } from './MasteringExams.js';
import { apiFetch } from './common/common.js';
async function configurationRequest(endpoint, method='GET', payload) {
    const response=await apiFetch(endpoint,{method,cache:'no-store',...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
    const data=await response.json();
    if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Unable to update exam configuration');
    return data;
}
const configApi={get:endpoint=>configurationRequest(endpoint),put:(endpoint,payload)=>configurationRequest(endpoint,'PUT',payload),post:(endpoint,payload)=>configurationRequest(endpoint,'POST',payload)};
import { paperErrors, parsePastedRows } from './examPaperTools.js';

const engine = window.examsEngine;
const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const namesEqual = (a,b) => a.trim().localeCompare(b.trim(), undefined, {sensitivity:'base'}) === 0;
const toView = papers => papers.map(p => ({index:p.index,name:p.name,max:p.max,pass:p.pass_mark ?? p.pass ?? 0}));
const readStore = (key, fallback) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const writeStore = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
let activeCourse = '', busy = false, versions = [], historySequence = 0, undoVersions = [];

const scope = () => ({course:activeCourse, academic_year:getAcademicYear(), exam:engine.selectedExam});
const draftKey = () => `exam-paper-draft:${getAcademicYear()}:${activeCourse}:${engine.selectedExam}`;
const templateKey = () => `exam-paper-templates:${location.host}:${$('cw-school-name')?.textContent}`;
const builtins = {
    'Primary School': ['Telugu','Hindi','English','Maths','EVS','Computer','GK','Drawing'],
    'Languages and Core Subjects': ['Telugu','Hindi','English','Maths','Science','Social Studies'],
};
function customTemplates() { try { return JSON.parse(localStorage.getItem(templateKey()) || '{}'); } catch { return {}; } }
function captureDraft() {
    if (!engine.selectedExam || !engine.dirty || !$('me-papers-tbody').children.length) return;
    const stored = writeStore(draftKey(), {papers:engine.collectPapers(), count:engine.totalPapers, at:Date.now()});
    $('me-draft-status').textContent = stored ? 'Unsaved draft kept in this tab. Save Configuration to publish it.' : 'Draft storage unavailable. Save your changes before leaving.';
}
function clearDraft(exam = engine.selectedExam) { try { sessionStorage.removeItem(`exam-paper-draft:${getAcademicYear()}:${activeCourse}:${exam}`); } catch {} }
async function canLeave() {
    if (!engine.dirty) return true;
    captureDraft();
    return Boolean(await openModal({title:'Unsaved changes',message:'You have unsaved paper changes. Continue and leave this draft for later? Choose Cancel to keep editing.',confirmText:'Keep Draft & Continue'}));
}
engine.examNameError = (value, ignore = '') => {
    if (!value) return 'Enter an exam name.';
    if (value.length > 45) return 'Use 45 characters or fewer.';
    if (engine.exams.some(x => namesEqual(x.Exam,value) && !namesEqual(x.Exam,ignore))) return 'This exam name already exists for this class and year.';
    return '';
};
function checkNewName() {
    const input = $('me-new-exam-name');
    const error = activeCourse && input.value.trim() ? engine.examNameError(input.value) : '';
    input.setCustomValidity(error);
    input.setAttribute('aria-invalid',String(Boolean(error)));
    $('me-exam-name-feedback').textContent = error;
    $('me-add-exam-btn').disabled = !activeCourse || Boolean(error) || busy;
}
const originalLoad = engine.loadExams.bind(engine);
engine.loadExams = async function(course) {
    if (activeCourse !== course) undoVersions = [];
    activeCourse = course;
    await originalLoad(course);
    if (activeCourse !== course) return;
    checkNewName();
    if (this.exams.length) await this.selectExam(this.exams[0].Exam, true);
};
engine.changeCourse = async function(course) {
    const previous = activeCourse;
    if (busy || !await canLeave()) { $('me-course').value = previous; return; }
    this.dirty = false;
    await this.loadExams(course);
};
const originalSelect = engine.selectExam.bind(engine);
engine.selectExam = async function(exam, skipGuard = false) {
    if (busy) return;
    if (exam === this.selectedExam && this.dirty) return;
    if (!skipGuard && !await canLeave()) return;
    this.dirty = false;
    await originalSelect(exam);
    const draft = readStore(draftKey(), null);
    if (draft && Array.isArray(draft.papers)) {
        this.renderPaperRows(toView(draft.papers)); this.syncTotalPapersControl(); this.updateSummary(); this.setDirty(true);
        $('me-draft-status').textContent = 'Recovered your unsaved draft. Review and save it when ready.';
    } else $('me-draft-status').textContent = '';
    populateTools();
    await loadHistory();
};
function populateTools() {
    $('me-copy-source').innerHTML = '<option value="">Choose exam</option>' + engine.exams.filter(x=>x.Exam!==engine.selectedExam).map(x=>`<option value="${escape(x.Exam)}">${escape(x.Exam)}</option>`).join('');
    const templates = [...Object.keys(builtins),...Object.keys(customTemplates())];
    $('me-template').innerHTML = '<option value="">Choose template</option>' + templates.map(x=>`<option>${escape(x)}</option>`).join('');
}
engine.isConfiguredPaperSet=function(papers=[]) {
    const count=this.totalPapers||this.inferTotalPapersFromExam(papers);
    return count>0 && papers.filter(p=>p.index<=count&&String(p.name||'').trim()&&p.max>0&&p.pass>=0&&p.pass<=p.max).length===count;
};
const originalRenderList = engine.renderExamList.bind(engine);
engine.renderExamList = function() {
    originalRenderList();
    document.querySelectorAll('#me-exam-list li[data-exam]').forEach(li=>{
        const papers = this.papersByExam.get(li.dataset.exam) || [];
        const count = this.totalPapers || this.inferTotalPapersFromExam(papers);
        const configured = count > 0 && papers.filter(p=>p.index<=count && String(p.name).trim() && p.max>0 && p.pass>=0 && p.pass<=p.max).length === count;
        const badge = document.createElement('small'); badge.className=`me-exam-status ${configured?'ready':'pending'}`; badge.textContent=configured?'Configured':'Needs setup';
        li.querySelector('span').append(badge);
    });
};
const originalDirty = engine.setDirty.bind(engine);
engine.setDirty = function(value) { originalDirty(value); $('me-discard-draft')?.classList.toggle('hidden',!value); if(value) captureDraft(); };
const originalRows = engine.renderPaperRows.bind(engine);
engine.renderPaperRows = function(papers=[]) {
    originalRows(papers);
    for(let i=1;i<=12;i++) {
        const row = document.querySelector(`#me-papers-tbody tr[data-paper-index="${i}"]`);
        ['pname','pmax','ppass'].forEach((field,k)=>{
            const input=$(`me-${field}-${i}`);input.setAttribute('aria-label',`${['Subject name','Maximum marks','Pass marks'][k]} for paper ${i}`);
            const feedback=document.createElement('small');feedback.id=`${input.id}-error`;feedback.className='me-input-error';input.after(feedback);input.setAttribute('aria-describedby',feedback.id);
        });
        const cell=document.createElement('td');cell.className='me-row-tools';
        cell.innerHTML=`<button type="button" data-action="insert" aria-label="Insert paper before ${i}" title="Insert before"><i class="ph ph-plus"></i></button><button type="button" data-action="up" aria-label="Move paper ${i} up" title="Move up"><i class="ph ph-arrow-up"></i></button><button type="button" data-action="down" aria-label="Move paper ${i} down" title="Move down"><i class="ph ph-arrow-down"></i></button><button type="button" data-action="remove" aria-label="Remove paper ${i}" title="Remove paper"><i class="ph ph-trash"></i></button>`;
        cell.addEventListener('click',event=>{const button=event.target.closest('button');if(button) editRow(button.dataset.action,i);});row.append(cell);
    }
    this.validatePapers();
};
const originalValidate=engine.validatePapers.bind(engine);
engine.validatePapers=function() {
    const valid=originalValidate();let errors=0;
    for(let i=1;i<=12;i++) {
        const visible=i<=(this.totalPapers||12);
        const name=$(`me-pname-${i}`),max=$(`me-pmax-${i}`),pass=$(`me-ppass-${i}`);if(!name)continue;
        const messages=paperErrors({name:name.value,max:max.value,pass:pass.value});
        [name,max,pass].forEach((input,k)=>{const error=visible?messages[k]:'';input.setAttribute('aria-invalid',String(Boolean(error)));const label=$(`${input.id}-error`);if(label)label.textContent=error;if(error)errors++;});
    }
    if($('me-validation-summary'))$('me-validation-summary').textContent=errors?`${errors} field${errors===1?'':'s'} need attention. Fix the messages below before saving.`:'All visible papers are ready to save.';
    return valid && errors === 0;
};
engine.checkSaveReady=function() {
    if(!this.selectedExam){showToast('Select an exam first',true);return false;}
    if(!this.totalPapers){showToast('Choose the number of papers first',true);$('me-default-papers').focus();return false;}
    if(!this.validatePapers()) { const first=document.querySelector('#me-papers-tbody input[aria-invalid="true"]');first?.focus();first?.scrollIntoView({block:'center',behavior:'smooth'});showToast('Please fix the highlighted fields before saving',true);return false; }
    return true;
};
const originalSetCount=engine.setTotalPapers.bind(engine);
engine.setTotalPapers=async function(value) {
    const next=this.normalizeTotalPapers(value??$('me-default-papers').value),previous=this.totalPapers;
    const data=this.selectedExam?this.collectPapers():[];
    const hidden=data.filter(p=>p.index>next&&p.index<=(previous||12)&&(p.name.trim()||p.max||p.pass_mark));
    if(next&&next<(previous||12)&&hidden.length) {
        if(!await openModal({title:'Reduce paper count?',message:`${hidden.length} filled paper rows will become hidden. Their values will be kept, but will not appear in the active paper list. Continue?`,confirmText:'Reduce Count'})){this.syncTotalPapersControl();return;}
    }
    await originalSetCount(next);
    if(this.selectedExam){captureDraft();this.renderExamList();}
};
function currentRows(){return engine.collectPapers().slice(0,engine.totalPapers||12);}
async function replaceRows(rows,description) {
    const count=engine.totalPapers;
    if(!count||rows.length>count){showToast(`Set and save the default paper count to at least ${rows.length} first`,true);$('me-default-papers').focus();return;}
    if(!rows.length||rows.length>12){showToast('Use between 1 and 12 paper rows',true);return;}
    if(!await openModal({title:description,message:`Use ${rows.length} subjects within the ${count} default paper rows? Remaining rows will be blank. Save Configuration to publish the changes.`,confirmText:'Use Subjects'}))return;
    engine.renderPaperRows(toView(rows.map((p,i)=>({...p,index:i+1}))));engine.updateSummary();engine.setDirty(true);
}
async function editRow(action,index) {
    const count=engine.totalPapers;
    if(!count){showToast('Save the default paper count first',true);$('me-default-papers').focus();return;}
    const rows=currentRows(),i=index-1;
    const blank=()=>({name:'',max:0,pass_mark:0});
    if(action==='remove') {
        if(!await openModal({title:'Remove paper from draft?',message:`Remove paper ${index} and move remaining subjects up? A blank row will remain so the default count stays ${count}.`,confirmText:'Remove Paper'}))return;
        rows.splice(i,1);rows.push(blank());
    } else if(action==='insert') {
        const last=rows[count-1];
        if((last.name.trim()||last.max||last.pass_mark)&&!await openModal({title:'Insert within default paper count?',message:`Inserting here will shift subjects down and replace the last paper row. To keep every subject, increase the default paper count first.`,confirmText:'Insert & Replace Last'}))return;
        rows.splice(i,0,blank());rows.length=count;
    } else {const j=action==='up'?i-1:i+1;if(j<0||j>=rows.length)return;[rows[i],rows[j]]=[rows[j],rows[i]];}
    engine.renderPaperRows(toView(rows.map((p,i)=>({...p,index:i+1}))));engine.updateSummary();engine.setDirty(true);
}
async function loadHistory() {
    const context=scope(),sequence=++historySequence;
    $('me-history-version').disabled=true;
    $('me-restore-version').disabled=true;
    try {
        const data=await configApi.get('/exams/configuration-history?'+new URLSearchParams(context));
        if(sequence!==historySequence||context.exam!==engine.selectedExam||context.course!==activeCourse)return;
        const selectedVersion=$('me-history-version').value;
        versions=data.versions||[];
        $('me-history-version').innerHTML=versions.map(v=>`<option value="${v.id}">${escape(String(v.saved_at).replace('T',' '))} · ${escape(v.saved_by)} · ${v.total_papers} papers${v.action==='baseline'?' · Before first save':''}</option>`).join('') || '<option value="">No saved versions yet</option>';
        if(versions.some(v=>String(v.id)===selectedVersion))$('me-history-version').value=selectedVersion;
        $('me-history-version').disabled=false;
        $('me-restore-version').disabled=!versions.length;
        const latest=versions[0];$('me-last-updated').textContent=latest?`Last updated: ${String(latest.saved_at).replace('T',' ')} by ${latest.saved_by}`:'No saved configuration history yet';
        $('me-undo-save').disabled=!undoVersions.length;
    }catch(error){$('me-last-updated').textContent='History unavailable: '+error.message;versions=[];$('me-history-version').disabled=false;$('me-restore-version').disabled=true;}
}
async function saveTargets(targets) {
    if(busy||!engine.checkSaveReady())return false;
    busy=true;$('loader').classList.remove('hidden');const context=scope(),papers=engine.collectPapers(),count=engine.totalPapers;
    try {
        const response=await configApi.put('/exams/save-papers',{...context,papers,total_papers:count,target_exams:targets});
        undoVersions=response.undo_versions||[];
        targets.forEach(exam=>{engine.papersByExam.set(exam,toView(papers));clearDraft(exam);});
        if(targets.includes(engine.selectedExam)){engine.setDirty(false);$('me-draft-status').textContent='Saved to the school database.';}
        engine.renderExamList();engine.updateSummary();await loadHistory();
        showToast(`${count} subjects saved for ${response.targets.join(', ')}`);return true;
    } catch(error){showToast(error.message,true);return false;}finally{busy=false;$('loader').classList.add('hidden');}
}
engine._doSave=async (all,exam)=>saveTargets(all?engine.exams.map(x=>x.Exam):[exam]);
engine.savePapers=()=>saveTargets([engine.selectedExam]);
engine.savePapersToAll=()=>openApply(true);
function updatePreview() {
    const targets=[...document.querySelectorAll('#me-apply-targets input:checked')].map(x=>x.value);
    const papers=engine.collectPapers();
    let changes=0;
    const rows=targets.map(exam=>{
        const current=engine.papersByExam.get(exam)||[];
        const details=papers.map(p=>{const old=current.find(x=>x.index===p.index)||{};if(old.name!==p.name||Number(old.max)!==p.max||Number(old.pass)!==p.pass_mark){changes++;return `Paper ${p.index}: ${old.name||'(empty)'} ${old.max||0}/${old.pass||0} → ${p.name} ${p.max}/${p.pass_mark}`;}return '';}).filter(Boolean);
        return `<tr><td>${escape(exam)}</td><td>${details.map(escape).join('<br>')||'No subject changes'}</td></tr>`;
    });
    $('me-apply-preview').innerHTML=`<table><thead><tr><th>Exam</th><th>Before → After (name, max/pass)</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    $('me-apply-feedback').textContent=`${targets.length} exams selected · ${changes} changed paper rows. Paper count for this class: ${engine.totalPapers}.`;
    $('me-apply-confirm').disabled=!targets.length;
}
function openApply(all) {
    if(!engine.checkSaveReady())return;
    $('me-apply-context').textContent=`${activeCourse} · ${getAcademicYear()} · Review the exams and changes before replacing configurations.`;
    $('me-apply-title').textContent=all?'Apply to All Exams — Preview':'Apply to Selected Exams — Preview';
    $('me-apply-targets').innerHTML=engine.exams.map(x=>`<label><input type="checkbox" value="${escape(x.Exam)}" ${all||x.Exam===engine.selectedExam?'checked':''} ${all?'disabled':''}> ${escape(x.Exam)}</label>`).join('');
    $('me-apply-backdrop').classList.remove('hidden');updatePreview();$('me-apply-cancel').focus();
}
async function restoreItems(items) {
    if(busy||!items.length)return;
    if(!await openModal({title:'Restore previous configuration?',message:`Restore ${items.length} exam configuration(s)? This also restores the class paper count. Your current configuration is kept in history.`,confirmText:'Restore'}))return;
    busy=true;$('loader').classList.remove('hidden');
    try {
        for(const item of items)await configApi.post('/exams/restore-configuration',{...scope(),exam:item.exam,version_id:Number(item.id)});
        items.forEach(item=>clearDraft(item.exam));engine.setDirty(false);undoVersions=[];
        const selected=engine.selectedExam;await engine.loadExams(activeCourse);busy=false;await engine.selectExam(selected,true);showToast('Previous configuration restored');
    }catch(error){showToast(error.message,true);}finally{busy=false;$('loader').classList.add('hidden');}
}
// Guard actions that reload the list, and preserve unsaved paper drafts before navigation.
for(const name of ['addExam','renameSelectedExam','duplicateSelectedExam','deleteExam']) {
    const original=engine[name].bind(engine);
    engine[name]=async function(...args){if(busy)return;if(!await canLeave())return;captureDraft();return original(...args);};
}
const originalAdd=engine.addExam.bind(engine);
engine.addExam=async function(){const error=this.examNameError($('me-new-exam-name').value.trim());if(error){showToast(error,true);$('me-new-exam-name').focus();return;}return originalAdd();};
window.addEventListener('beforeunload',event=>{if(engine.dirty){captureDraft();event.preventDefault();event.returnValue='';}});
document.addEventListener('click',async event=>{const link=event.target.closest('a[href]');if(!link||!engine.dirty||event.defaultPrevented||link.target==='_blank'||event.ctrlKey||event.metaKey||link.getAttribute('href').startsWith('#'))return;event.preventDefault();if(await canLeave()){engine.dirty=false;location.assign(link.href);}});

document.addEventListener('DOMContentLoaded',()=>{
    $('me-new-exam-name').addEventListener('input',checkNewName);
    $('me-papers-tbody').addEventListener('paste',event=>{
        const text=event.clipboardData?.getData('text')||'';
        if(!/[\t\r\n]/.test(text))return;
        event.preventDefault();
        const {rows,error}=parsePastedRows(text,Number($('me-bulk-max').value),Number($('me-bulk-pass').value));
        if(error)return showToast(error,true);
        replaceRows(rows,'Paste spreadsheet subjects');
    });
    $('me-discard-draft').onclick=async()=>{
        if(!await openModal({title:'Discard unsaved draft?',message:'Return to the saved subjects and marks for this exam?',confirmText:'Discard Draft'}))return;
        clearDraft();engine.setDirty(false);
        const countData=await configApi.get('/exams/total-papers?'+new URLSearchParams({course:activeCourse,academic_year:getAcademicYear()}));
        engine.totalPapers=engine.normalizeTotalPapers(countData.total_papers);
        await engine.selectExam(engine.selectedExam,true);
    };
    $('me-delete-template').onclick=async()=>{
        const name=$('me-template').value,templates=customTemplates();
        if(!templates[name])return showToast('Choose one of your custom templates to remove',true);
        if(!await openModal({title:'Remove custom template?',message:`Remove ${name} from this browser's template library?`,confirmText:'Remove Template'}))return;
        delete templates[name];try{localStorage.setItem(templateKey(),JSON.stringify(templates));populateTools();showToast('Custom template removed');}catch{showToast('Template storage is unavailable',true);}
    };
    $('me-copy-papers').onclick=()=>{const exam=$('me-copy-source').value;if(!exam)return showToast('Choose an exam to copy from',true);const papers=engine.papersByExam.get(exam)||[];replaceRows(papers.slice(0,engine.totalPapers||engine.inferTotalPapersFromExam(papers)).map(p=>({...p,pass_mark:p.pass})),`Copy subjects from ${exam}`);};
    $('me-use-template').onclick=()=>{const name=$('me-template').value;if(!name)return showToast('Choose a template',true);const template=customTemplates()[name]||builtins[name]?.map(name=>({name,max:100,pass_mark:35}));replaceRows(template,`Use ${name} template`);};
    $('me-save-template').onclick=async()=>{if(!engine.checkSaveReady())return;const name=await openModal({title:'Save subject template',message:'Name this template for reuse on this school’s pages in this browser.',input:true,inputPlaceholder:'Template name',confirmText:'Save Template',validateInput:value=>!value?'Enter a template name':value.length>60?'Use 60 characters or fewer':''});if(!name)return;const templates=customTemplates();if(templates[name]&&!await openModal({title:'Replace template?',message:`Replace the saved ${name} template?`,confirmText:'Replace'}))return;templates[name]=currentRows();try{localStorage.setItem(templateKey(),JSON.stringify(templates));populateTools();showToast('Subject template saved');}catch{showToast('Browser template storage is unavailable',true);}};
    $('me-bulk-marks').onclick=()=>{const max=Number($('me-bulk-max').value),pass=Number($('me-bulk-pass').value);if($('me-bulk-max').value===''||$('me-bulk-pass').value===''||!Number.isInteger(max)||max<=0||!Number.isInteger(pass)||pass<0||pass>max)return showToast('Enter whole-number marks with 0 ≤ pass ≤ max',true);for(let i=1;i<=(engine.totalPapers||12);i++){$(`me-pmax-${i}`).value=max;$(`me-ppass-${i}`).value=pass;}engine.setDirty(true);};
    $('me-paste-toggle').onclick=()=>$('me-paste-panel').classList.toggle('hidden');
    $('me-import-paste').onclick=()=>{
        const {rows,error}=parsePastedRows($('me-paste-data').value,Number($('me-bulk-max').value),Number($('me-bulk-pass').value));
        if(error){$('me-paste-feedback').textContent=error;return;}
        $('me-paste-feedback').textContent='';replaceRows(rows,'Import pasted subjects');
    };
    $('me-history-toggle').onclick=async()=>{$('me-history-panel').classList.toggle('hidden');await loadHistory();};
    $('me-restore-version').onclick=()=>{const id=$('me-history-version').value;if(id)restoreItems([{exam:engine.selectedExam,id}]);};
    $('me-undo-save').onclick=()=>restoreItems(undoVersions);
    $('me-apply-selected').onclick=()=>openApply(false);
    $('me-apply-targets').onchange=updatePreview;
    $('me-apply-cancel').onclick=()=>$('me-apply-backdrop').classList.add('hidden');
    $('me-apply-confirm').onclick=async()=>{const targets=[...document.querySelectorAll('#me-apply-targets input:checked')].map(x=>x.value);$('me-apply-confirm').disabled=true;if(await saveTargets(targets))$('me-apply-backdrop').classList.add('hidden');else updatePreview();};
    document.addEventListener('keydown',event=>{if(event.key==='Escape')$('me-apply-backdrop').classList.add('hidden');});
});
