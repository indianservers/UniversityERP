import {exportPerformanceReport} from './student-performance-report.mjs';
import {createFollowup,performanceScope} from './student-performance-followup.mjs';
import {journey, forecast, scenario, validPaper, cohortSummary} from './student-performance-domain.mjs';

export function installWorkspace(engine, api, toast) {
    const $=id=>document.getElementById(id), esc=x=>engine.escapeHtml(String(x??''));
    const fmt=x=>x===null||x===undefined?'—':Number(x).toFixed(1), pct=x=>x===null||x===undefined?'—':`${fmt(x)}%`;
    const tabs=['Academic Overview','Marks & Exam Analysis','Subject Intelligence','Trends & Progress','Learning Gaps','Predictive Insights','Intervention Plan'];
    const icons=['squares-four','chart-bar','books','trend-up','target','sparkle','clipboard-text'];
    let active=0, data=null, chart=null, subject='', version=0, tasks=[], taskError='', threshold=75, sourceResults=[],cohorts=[],cohortError='',taskScope='';
    const year=()=>$('sp-year').value, source=()=>taskScope;
    const card=(title,body,wide='')=>`<section class="sp-card ${wide}"><h3>${title}</h3>${body}</section>`;
    const table=(heads,rows)=>`<div class="sp-table-wrap"><table class="sp-table"><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const bars=items=>`<div class="sp-bars">${items.map(s=>`<div><span>${esc(s.name)}</span><meter min="0" max="100" value="${s.latest}">${pct(s.latest)}</meter><strong>${pct(s.latest)}</strong></div>`).join('')}</div>`;
    const notes=()=>`<p class="sp-note">Each result = obtained ÷ valid maximum marks. Selected-exam average is an unweighted descriptive mean, not an official weighted aggregate. Missing results are excluded. Cohort rankings use only eligible comparable records; rank policy is shown with the benchmarks.</p>${!data.compatible?'<p class="sp-warning">Subject structures or maximum marks differ. Percentages are normalized per exam; forecasts are disabled. Confirm comparability before interpreting growth.</p>':''}`;
    const followup=createFollowup({api,toast,esc,pct,fmt,table,card,render,getContext:()=>({data,scope:source(),student:engine.selectedStudent,year:year(),course:$('sp-course').value,section:$('sp-section').value,exams:[...document.querySelectorAll('#sp-exam input')].map(i=>i.value)})});
    function cohortCards() {
        if(!cohorts.length)return card('Cohort comparison',`<p>${esc(cohortError||'No comparable cohort results are available.')}</p>`,'sp-full');
        const latest=cohorts.at(-1),c=latest.class,s=latest.section;
        return card('Class / section benchmarks',`<div class="sp-followup-counts"><span>Class rank<strong>${c?`${c.rank} / ${c.count}`:'Unavailable'}</strong></span><span>Section rank<strong>${s?`${s.rank} / ${s.count}`:'Unavailable'}</strong></span><span>Class percentile<strong>${c?fmt(c.percentile):'—'}</strong></span><span>Class mean<strong>${pct(c?.average)}</strong></span></div><p>Top 10% mean: ${pct(c?.topAverage)} · ${esc(latest.exam)}</p><p class="sp-note">Competition ranking: equal results share a rank (1, 1, 3). Percentile = 100 × (number below + half of ties) ÷ eligible cohort size. Only complete, present results with identical subject/max-mark structures are eligible; historical cohorts use the current active roster. No rank is inferred for partial results.</p>`,'sp-full');
    }
    function rankHistory() {return card('Rank progression · selected assessments',table(['Exam','Class rank','Section rank','Percentile','Class mean'],cohorts.map(c=>[esc(c.exam),c.class?`${c.class.rank} / ${c.class.count}`:'Not eligible',c.section?`${c.section.rank} / ${c.section.count}`:'Not eligible',c.class?fmt(c.class.percentile):'—',pct(c.class?.average)])),'sp-full');}
    function profile() {
        const s=engine.selectedStudent;
        $('sp-profile-name').textContent=s?.Stud_Name||'Select a student to begin';
        $('sp-profile-meta').textContent=s?`Admission / ID: ${s.Stud_ID} · Class: ${$('sp-course').value} · Section: ${$('sp-section').value} · ${year()}`:'Choose class, section and student below.';
    }
    function invalidate() { version++;data=null;cohorts=[];taskScope='';followup.reset();chart?.destroy();chart=null;engine.resetAnalytics(true);profile(); }
    const init=engine.init.bind(engine);
    engine.init=async function(){await init();};
    // Initialize session references using the same courses response as the legacy engine.
    engine.configureYears=function(ref) {
        const years=[...new Set([ref.current_academic_year,...(ref.academic_years||[])].filter(Boolean))];
        $('sp-year').innerHTML=years.map(y=>`<option value="${esc(y)}">${esc(y)}</option>`).join('');
    };
    const normalize=engine.normalizeDetail.bind(engine);
    engine.normalizeDetail=function(raw){const papers=raw?.papers||[],incomplete=papers.some(p=>Number(p.max)>0&&!validPaper(p));return {...normalize({...raw,grade:incomplete?'':raw?.grade,papers:papers.filter(validPaper)}),incomplete};};
    const updateSections=engine.updateSections.bind(engine);
    engine.updateSections=async function(){engine.selectedStudent=null;engine.studentRows=[];engine.studentGridApi?.setGridOption('rowData',[]);invalidate();await updateSections();};
    const updateStudents=engine.updateStudents.bind(engine);
    engine.updateStudents=async function(){invalidate();await updateStudents();};
    $('sp-year').addEventListener('change',async()=>{invalidate();await engine.updateSections();});
    $('sp-student-grid').addEventListener('click',()=>{if(engine.selectedStudent?.Stud_ID!==engine.profileStudent){engine.profileStudent=engine.selectedStudent?.Stud_ID;invalidate();}});
    for(const [id,step] of [['sp-prev',-1],['sp-next',1]]) $(id).onclick=()=>{
        const rows=engine.studentRows,index=rows.findIndex(s=>s.Stud_ID===engine.selectedStudent?.Stud_ID),next=rows[index+step];
        if(next){engine.selectedStudent=next;engine.profileStudent=next.Stud_ID;invalidate();}
    };
    const sync=engine.syncExamSelectionState.bind(engine);
    engine.syncExamSelectionState=function(){sync();const n=engine.getSelectedExams().length;$('sp-selection-count').textContent=`${n} exam${n===1?'':'s'} selected · Apply analysis to update`;};
    $('sp-exam-search').oninput=e=>document.querySelectorAll('[data-exam-card]').forEach(c=>c.hidden=!c.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
    engine.analyzeSelection=async function(){
        const selected=this.getSelectedExams(),student=this.selectedStudent;
        const previous=this.analysisStack.filter(e=>e.studId===student?.Stud_ID).map(e=>e.exam);
        const exams=[...previous.filter(e=>selected.includes(e)),...selected.filter(e=>!previous.includes(e))];
        if(!student||!exams.length){invalidate();toast('Select a student and at least one exam.',true);return;}
        this.analysisStack=exams.map(exam=>({key:`${student.Stud_ID}_${exam}`,studId:student.Stud_ID,studName:student.Stud_Name,course:$('sp-course').value,section:$('sp-section').value,exam}));
        this.renderStack();await this.analyzeStack();
    };
    engine.removeStudentFromStack=async function(key){
        const entry=this.analysisStack.find(e=>e.key===key);
        document.querySelectorAll('#sp-exam input[type=checkbox]').forEach(c=>{if(c.value===entry?.exam)c.checked=false;});
        this.syncExamSelectionState();await this.analyzeSelection();
    };
    engine.analyzeStack=async function(){
        if(!this.analysisStack.length)return;
        const request=++version, entries=[...this.analysisStack],session=year();
        $('loader').classList.remove('hidden');
        try{
            const raw=await Promise.all(entries.map(async entry=>({entry,detail:this.normalizeDetail(await api(`/marks/student-analysis?course=${encodeURIComponent(entry.course)}&section=${encodeURIComponent(entry.section)}&stud_id=${encodeURIComponent(entry.studId)}&exam=${encodeURIComponent(entry.exam)}&academic_year=${encodeURIComponent(session)}`))})));
            if(request!==version)return;
            taskScope=await performanceScope(entries[0].studId,session);
            if(request!==version)return;
            sourceResults=raw;data=journey(raw,threshold);
            cohortError='';
            const cohortResults=await Promise.allSettled(entries.map(entry=>api('/marks/class-browser?'+new URLSearchParams({course:entry.course,exam:entry.exam,academic_year:session}))));
            if(request!==version)return;
            cohorts=cohortResults.map((response,i)=>{
                if(response.status==='rejected'){cohortError=response.reason.message;return {exam:entries[i].exam,class:null,section:null};}
                const rows=response.value.students||[];
                return {exam:entries[i].exam,class:cohortSummary(rows,entries[i].studId),section:cohortSummary(rows,entries[i].studId,entries[i].section)};
            });
            const trend=data.exams.filter(e=>e.score!==null).map(e=>({exam:e.name,percentage:e.score}));
            const valid=raw.filter(r=>r.detail.totalMax>0).map(r=>({...r,trend}));
            if(!valid.length){invalidate();toast('No eligible marks found for these assessments.',true);return;}
            const projection=forecast(data);this.projectionText=projection?pct(projection.score):'Insufficient history';
            this.renderAnalysis(this.buildAnalysisModel(valid));
            $('analytics-content').style.display='block';$('sp-selection').open=false;
            profile();$('sp-context').textContent=`${entries.length===1?'Single exam':entries.length===2?'Direct comparison':'Multi-exam journey'} · ${entries.length} selected · sequence follows the selection list (use ↑ / ↓ to adjust)`;
            // Explicit ordering controls avoid inferring dates from assessment names.
            $('stack-list').replaceChildren(...entries.map((entry,i)=>{
                const chip=document.createElement('span');chip.className='student-chip';
                const text=document.createElement('span');text.textContent=entry.exam;chip.append(text);
                for(const [label,offset] of [['↑',-1],['↓',1]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.ariaLabel=`Move ${entry.exam} ${offset<0?'earlier':'later'}`;b.disabled=i+offset<0||i+offset>=entries.length;b.onclick=()=>{const a=this.analysisStack;[a[i],a[i+offset]]=[a[i+offset],a[i]];this.analyzeStack();};chip.append(b);}
                const remove=document.createElement('button');remove.textContent='×';remove.ariaLabel=`Remove ${entry.exam}`;remove.onclick=()=>this.removeStudentFromStack(entry.key);chip.append(remove);return chip;
            }));
            const f=forecast(data);$('kpi-pred').textContent=f?pct(f.score):'Needs history';
            $('kpi-delta').textContent=data.delta===null?'—':`${fmt(data.delta)} pp`;
            $('kpi-volatility').textContent=`${fmt(data.volatility)} pp`;
            const cohort=cohorts.at(-1)?.class;
            $('kpi-win-leader').textContent=cohort?`${cohort.rank} / ${cohort.count}`:'Not eligible';
            $('kpi-risk').textContent=cohort?fmt(cohort.percentile):'Not eligible';
            render();
        }catch(error){if(request===version){invalidate();toast(error.message,true);}}
        finally{if(request===version)$('loader').classList.add('hidden');else if(!data)$('loader').classList.add('hidden');}
    };
    const gridHeader=()=>['Subject',...data.exams.map(e=>e.name),'First → latest'];
    engine.renderDeepInsights=function(){
        if(!data)return;
        $('ai-summary-list').innerHTML=`<div class="insight-box">Selected assessments: ${data.exams.length}. Latest available result: ${pct(data.latest)}. Selected-exam mean: ${pct(data.average)}.</div>`;
        $('ai-stats-list').innerHTML=`<div class="insight-box">First-to-last change: ${fmt(data.delta)} pp. Exam percentage standard deviation: ${fmt(data.volatility)} pp. These describe selected marks only.</div>`;
        $('ai-recommendations').innerHTML=data.subjects.filter(s=>s.severity!=='Low').map(s=>`<div class="insight-box"><strong>${esc(s.name)}</strong>: ${pct(s.latest)} latest available, ${pct(s.average)} mean; ${s.severity.toLowerCase()} review priority. Review recorded work with the teacher and plan revision.</div>`).join('')||'<div class="insight-box">Maintain regular subject practice and review after the next assessment.</div>';
    };
    const growthRows=()=>data.subjects.map(s=>[esc(s.name),...s.points.map(p=>pct(p)),s.delta===null?'—':`${fmt(s.delta)} pp`]);
    function draw(labels,datasets,type='line') {
        const canvas=$('sp-main-chart');if(!canvas)return;
        chart=new Chart(canvas,{type,data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:'#607898'}}},scales:{y:{min:0,max:100,ticks:{color:'#607898',callback:v=>`${v}%`},grid:{color:'#8097be22'}},x:{ticks:{color:'#607898'},grid:{display:false}}}}});
    }
    function render() {
        if(!data)return;chart?.destroy();chart=null;
        document.querySelector('.sp-tabs').innerHTML=tabs.map((t,i)=>`<button type="button" aria-current="${i===active?'page':'false'}" data-tab="${i}"><i class="ph ph-${icons[i]}"></i>${t}</button>`).join('');
        document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{active=Number(b.dataset.tab);render();});
        const host=$('sp-workspace'),strong=[...data.subjects].sort((a,b)=>b.latest-a.latest), latest=data.exams.at(-1),f=forecast(data);
        const chartBox='<div class="sp-chart"><canvas id="sp-main-chart"></canvas></div>';
        let content='';
        if(active===0){
            content=card('Performance over selected assessments',chartBox,'sp-span-two')+card('Evidence & next steps',`<div class="sp-insight"><i class="ph ph-trend-up"></i><div><strong>${data.delta===null?'One assessment selected':data.delta>0?'Improving performance':data.delta<0?'Performance declined':'Stable overall result'}</strong><p>${data.delta===null?'Select another exam to compare progress.':`${fmt(data.delta)} pp from first to last selected exam.`}</p></div></div><div class="sp-insight"><i class="ph ph-star"></i><div><strong>${esc(strong[0]?.name)}</strong><p>Highest latest available subject result: ${pct(strong[0]?.latest)}</p></div></div><div class="sp-insight"><i class="ph ph-target"></i><div><strong>Focus: ${esc(strong.at(-1)?.name)}</strong><p>Review recorded marks and plan focused revision.</p><button id="sp-open-gaps">View supporting records →</button></div></div>`)+card('Subject performance profile',bars(strong),'sp-span-two')+card('Assessment summary',`<div class="sp-score">${pct(data.latest)}</div><p>Latest available selected result</p><p>Selected-exam mean: <strong>${pct(data.average)}</strong></p><p>Standard deviation: ${fmt(data.volatility)} pp</p><p>Grade: ${esc(latest?.grade||'Not supplied')}</p>`);
        }else if(active===1){
            content=card('Exam-wise comparison',chartBox,'sp-span-two')+card('Marks & maximum marks',table(['Exam','Obtained','Maximum','Result','Grade'],data.exams.map(e=>[esc(e.name),fmt(e.total),fmt(e.max),pct(e.score),esc(e.grade||'—')])),'')+card('Subject comparison · normalized percentages',table(gridHeader(),growthRows()),'sp-full');
        }else if(active===2){
            subject=data.subjects.some(s=>s.name===subject)?subject:data.subjects[0]?.name;
            const s=data.subjects.find(s=>s.name===subject);
            content=card('Subject deep dive',`<label for="sp-subject">Select subject</label><select id="sp-subject">${data.subjects.map(x=>`<option ${x.name===subject?'selected':''}>${esc(x.name)}</option>`).join('')}</select>${chartBox}`,'sp-span-two')+card('Subject evidence',`<div class="sp-score">${pct(s.latest)}</div><p>Latest available result</p><p>Selected-exam mean: ${pct(s.average)}</p><p>Highest / lowest: ${pct(s.high)} / ${pct(s.low)}</p><p>Change: ${fmt(s.delta)} pp · Volatility: ${fmt(s.volatility)} pp</p><p class="sp-note">Topic, question and competency mappings are not supplied by this API. Subject marks alone cannot establish chapter mastery.</p>`)+card('Marks & grade progression',table(['Exam','Obtained / maximum','Grade'],data.exams.map(e=>{const p=e.papers.find(p=>p.name===subject);return [esc(e.name),p?`${p.mark} / ${p.max}`:'No eligible result',esc(p?.grade||'—')];})),'sp-full');
        }else if(active===3){
            content=card('Growth engine · subject trajectories',chartBox,'sp-full')+card('Subject growth matrix',table(gridHeader(),growthRows()),'sp-span-two')+card('Stability & progression',`<div class="sp-score">${fmt(data.delta)} <small>pp</small></div><p>First → latest selected result</p><p>Exam result standard deviation: ${fmt(data.volatility)} pp</p><p>Highest: ${pct(Math.max(...data.scores))}</p><p>Lowest: ${pct(Math.min(...data.scores))}</p><p class="sp-note">Use the sequence controls to select the intended baseline. Exam dates are not provided by the current service.</p>`);
        }else if(active===4){
            content=card('Learning gap matrix',`<label>Review threshold (%) <input id="sp-threshold" type="number" min="0" max="100" value="${threshold}"></label><p class="sp-note">Critical: latest &lt; threshold − 20. High: decline ≥ 10 pp. Medium: mean below threshold. Low: otherwise. These are review rules, not diagnoses.</p>`+table(['Subject','Latest available','Mean','Change','Volatility','Priority','Suggested action'],data.subjects.map(s=>[esc(s.name),pct(s.latest),pct(s.average),`${fmt(s.delta)} pp`,`${fmt(s.volatility)} pp`,`<span class="sp-severity ${s.severity.toLowerCase()}">${s.severity}</span>`,s.severity==='Low'?'Maintain regular practice':'Review marks with teacher; assign focused revision'])),'sp-full');
        }else if(active===5){
            content=card('Next-assessment trend projection',`<div class="sp-score">${f?pct(f.score):'More evidence needed'}</div><p>${f?`Exploratory ordinary least squares projection over ${f.n} equally spaced, selected assessments. Not a validated prediction. No probability or confidence score is claimed.`:'Insufficient comparable assessment history for a reliable forecast.'}</p><p class="sp-note">Requires at least three results with identical subject sets and maximum marks. Policy changes are not exposed; verify grading compatibility.</p>`,'sp-span-two')+card('Hypothetical subject scenario',`<label>Subject<select id="sp-scenario-subject">${latest.papers.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></label><label>Target subject percentage<input id="sp-scenario-target" type="number" min="0" max="100" value="90"></label><div class="sp-score" id="sp-scenario-output"></div><p>Hypothetical latest-exam overall using actual subject maximum marks. No inferred assessment weightage.</p>`);
        }else{
            content=followup.html();
        }
        if(active===0||active===1)content+=cohortCards();
        if(active===3)content+=rankHistory();
        if(active===2){const benchmark=cohorts.at(-1)?.class?.subjects.find(s=>s.name===subject);content+=card('Subject cohort benchmark',benchmark?`<p>Class average: <strong>${pct(benchmark.average)}</strong></p><p>Subject rank: ${benchmark.rank} / ${benchmark.count}</p><p>Top 10% mean: ${pct(benchmark.topAverage)}</p>`:'<p>No eligible subject cohort is available.</p>','sp-full');}
        host.innerHTML=`<div class="sp-dashboard">${content}</div>${data.exams.some(e=>e.incomplete)?'<p class="sp-warning">Incomplete marks: at least one assessment has missing, absent or exempt results. Displayed percentages use eligible recorded subjects only and are partial results. Overall grades and forecasts are withheld.</p>':''}${notes()}`;
        if(active===0||active===1)draw(data.exams.map(e=>e.name),[{label:'Overall result',data:data.exams.map(e=>e.score),borderColor:'#1665ff',backgroundColor:'#1665ff20',fill:true,tension:.25,spanGaps:false}],active===1?'bar':'line');
        if(active===2){draw(data.exams.map(e=>e.name),[{label:subject,data:data.subjects.find(s=>s.name===subject).points,borderColor:'#7160ff',spanGaps:false}]);$('sp-subject').onchange=e=>{subject=e.target.value;render();};}
        if(active===3)draw(data.exams.map(e=>e.name),data.subjects.map((s,i)=>({label:s.name,data:s.points,borderColor:['#1665ff','#00b88b','#8d51f5','#e8a019','#f25479','#08a5c7'][i%6],spanGaps:false})));
        if($('sp-open-gaps'))$('sp-open-gaps').onclick=()=>{active=4;render();};
        if(active===4)$('sp-threshold').onchange=e=>{const v=Number(e.target.value);if(v>=0&&v<=100){threshold=v;data=journey(sourceResults,threshold);render();}};
        if(active===5){const update=()=>{$('sp-scenario-output').textContent=pct(scenario(latest,$('sp-scenario-subject').value,Number($('sp-scenario-target').value)));};$('sp-scenario-subject').onchange=update;$('sp-scenario-target').oninput=update;update();}
        if(active===6)followup.bind();
    }
    engine.exportDetailedPdf=async function(){
        if(!data){toast('Apply an analysis first.',true);return;}
        const reportContext={engine,data,cohorts,student:{...engine.selectedStudent},year:year(),course:$('sp-course').value,section:$('sp-section').value},exportScope=source();
        await followup.load({redraw:false});
        if(exportScope!==source()||!data){toast('The analysis changed. Export the current selection again.',true);return;}
        const details=document.querySelector('.sp-legacy'),wasOpen=details.open,visible=[...document.querySelectorAll('.tab-content')].map(el=>[el,el.style.display]);
        const originalColors=[];
        const visited=new WeakSet();
        const printColors=value=>{if(!value||typeof value!=='object'||visited.has(value))return;visited.add(value);for(const [key,item] of Object.entries(value)){if(key==='color'&&typeof item==='string'){originalColors.push([value,key,item]);value[key]='#334155';}else if(item&&typeof item==='object')printColors(item);}};
        try{
            details.open=true;
            document.querySelectorAll('.tab-content').forEach(el=>el.style.display='grid');
            await new Promise(resolve=>requestAnimationFrame(resolve));
            Object.values(engine.charts).forEach(chart=>{if(chart){printColors(chart.config.options);chart.resize(480,300);chart.update('none');}});
            await new Promise(resolve=>requestAnimationFrame(resolve));
            await exportPerformanceReport({...reportContext,tasks:followup.snapshot()});
            toast('Detailed PDF exported.');
        }catch(error){toast(error.message,true);}finally{originalColors.forEach(([object,key,value])=>object[key]=value);Object.values(engine.charts).forEach(chart=>{chart?.resize();chart?.update('none');});visible.forEach(([el,display])=>el.style.display=display);details.open=wasOpen;}
    };
    $('sp-csv').onclick=()=>{if(!data){toast('Apply an analysis first.',true);return;}const cell=x=>'"'+String(x??'').replace(/^[=+@\-]/,"'").replaceAll('"','""')+'"';const rows=[['Subject',...data.exams.map(e=>e.name),'Change (pp)'],...data.subjects.map(s=>[s.name,...s.points,s.delta])];const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='student-performance.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
}
