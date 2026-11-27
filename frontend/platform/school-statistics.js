const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
const number=value=>value==null?'Unavailable':new Intl.NumberFormat().format(value);
const bytes=value=>{if(value==null)return 'Unavailable';if(value<1024)return number(value)+' B';const i=Math.min(3,Math.floor(Math.log(value)/Math.log(1024)));return (value/1024**i).toFixed(1)+' '+['B','KB','MB','GB'][i];};
const duration=value=>value==null?'Unavailable':value.toFixed(1)+' ms';
const human=value=>String(value||'Unconfigured').replaceAll('_',' ');
const date=value=>value?value.slice(0,16).replace('T',' ')+' UTC':'No API traffic recorded';
const ns='http://www.w3.org/2000/svg';
function svgNode(tag,attributes={},text=''){const n=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attributes))n.setAttribute(k,v);n.textContent=text;return n;}
function action(text,task,cls='ss-button'){const b=node('button',text,cls);b.type='button';b.onclick=task;return b;}
function input(label,type,value){const wrap=node('label',label),field=node('input');field.type=type;field.value=value;wrap.append(field);return {wrap,field};}
function choose(label,options,value){const wrap=node('label',label),field=node('select');for(const[id,title]of options){const option=node('option',title);option.value=id;field.append(option);}field.value=value;wrap.append(field);return {wrap,field};}
function status(school){return node('span',human(school.status),'ss-status '+(school.access_enabled?'ss-enabled':'ss-blocked'));}
function delta(comparison,format=number){
    if(!comparison||comparison.previous==null)return 'Previous period unavailable';
    if(comparison.percent==null)return 'Previous period: '+format(comparison.previous);
    return `${comparison.percent>0?'+':''}${comparison.percent.toFixed(1)}% vs previous period`;
}
function metric(title,value,detail,parent,kind=''){const card=node('article','','ss-metric '+kind);card.append(node('span',title),node('strong',value),node('small',detail));parent.append(card);}
function section(title,parent,subtitle=''){const box=node('section','','ss-panel');const heading=node('div','','ss-section-heading');heading.append(node('h2',title));if(subtitle)heading.append(node('p',subtitle,'ss-muted'));box.append(heading);parent.append(box);return box;}
function sparkline(values){const svg=svgNode('svg',{viewBox:'0 0 240 44',role:'img','aria-label':'Recorded API requests over selected days',preserveAspectRatio:'none'});const max=Math.max(1,...values),points=values.map((v,i)=>`${i/Math.max(1,values.length-1)*240},${40-v/max*35}`).join(' ');svg.append(svgNode('polyline',{points,fill:'none',stroke:'currentColor','stroke-width':2,'vector-effect':'non-scaling-stroke'}));return svg;}
function chart(series,key,format,label){
    const wrap=node('div','','ss-chart'),svg=svgNode('svg',{viewBox:'0 0 960 260',role:'img','aria-label':label});svg.append(svgNode('title',{},label));
    const values=series.map(p=>p[key]),valid=values.filter(v=>v!=null),max=Math.max(1,...valid),left=72,right=936,top=18,bottom=218;
    for(let i=0;i<=4;i++){const y=top+(bottom-top)*i/4;svg.append(svgNode('line',{x1:left,y1:y,x2:right,y2:y,stroke:'#e9e9ec'}),svgNode('text',{x:left-12,y:y+4,'text-anchor':'end',class:'ss-axis'},format(max*(1-i/4))));}
    let segments=[],points=[];
    for(let i=0;i<series.length;i++){
        const x=left+i/Math.max(1,series.length-1)*(right-left),value=values[i];
        if(value==null){if(points.length)segments.push(points);points=[];continue;}
        const y=bottom-value/max*(bottom-top);points.push([x,y]);
        const dot=svgNode('circle',{cx:x,cy:y,r:series.length>45?2:3,fill:'#2563eb',tabindex:0});dot.append(svgNode('title',{},`${series[i].at}: ${format(value)}`));svg.append(dot);
    }
    if(points.length)segments.push(points);
    for(const segment of segments){const line=svgNode('polyline',{points:segment.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#2563eb','stroke-width':2,'stroke-linejoin':'round'});svg.append(line);}
    const ticks=[...new Set([0,Math.floor(series.length/2),series.length-1])];
    for(const i of ticks){if(!series[i])continue;const raw=series[i].at,label=raw.includes('T')?raw.slice(5,10)+' '+raw.slice(11,16):raw.slice(5);svg.append(svgNode('text',{x:left+i/Math.max(1,series.length-1)*(right-left),y:247,'text-anchor':i===0?'start':i===series.length-1?'end':'middle',class:'ss-axis'},label));}
    wrap.append(svg);if(!valid.length)wrap.append(node('p','No measured values in this period.','ss-chart-empty'));return wrap;
}

export async function renderSchoolStatistics({root,api,initialSchool=''}){
    const saved=new URLSearchParams(location.hash.split('?')[1]||'');
    let selected=initialSchool||saved.get('school')||'',start=saved.get('start')||'',end=saved.get('end')||'',generation=0,roster=[],chartMetric='requests';
    const shell=node('div','','school-stats'),intro=node('div','','ss-intro');intro.append(node('p','SCHOOL OBSERVABILITY','ss-kicker'),node('h2','Every school. One clear view.'),node('p','API traffic, response times and resource limits across your school workspaces.','ss-muted'));shell.append(intro);
    const toolbar=node('form','','ss-toolbar'),picker=choose('School',[['','All schools']],'');picker.field.id='statisticsSchool';toolbar.append(picker.wrap);
    const from=input('From','date',''),to=input('Through','date','');from.field.required=true;to.field.required=true;toolbar.append(from.wrap,to.wrap);
    const apply=action('Apply dates',()=>{if(toolbar.reportValidity()){start=from.field.value;end=to.field.value;load();}});toolbar.append(apply,action('Refresh',load,'ss-chip'));
    const presets=node('div','','ss-presets');for(const[days,label]of [[1,'Today'],[7,'7 days'],[30,'30 days'],[90,'90 days']])presets.append(action(label,()=>{const last=new Date(),first=new Date(last);first.setUTCDate(first.getUTCDate()-days+1);start=first.toISOString().slice(0,10);end=last.toISOString().slice(0,10);load();},'ss-chip'));toolbar.append(presets);shell.append(toolbar);
    const message=node('p','','ss-live');message.setAttribute('role','status');message.setAttribute('aria-live','polite');shell.append(message);
    const content=node('div');shell.append(content);root.append(shell);
    picker.field.onchange=()=>{selected=picker.field.value;load();};toolbar.onsubmit=event=>{event.preventDefault();apply.click();};
    async function load(){
        const version=++generation;message.textContent='Loading school statistics…';content.setAttribute('aria-busy','true');apply.disabled=true;
        try{
            const query=new URLSearchParams({start,end});const fleet=await api('/statistics?'+query);
            if(version!==generation||!shell.isConnected)return;
            roster=fleet.items;picker.field.replaceChildren();for(const[id,title]of [['','All schools'],...roster.map(r=>[r.school.id,r.school.name])]){const o=node('option',title);o.value=id;picker.field.append(o);}picker.field.value=selected;
            if(selected&&!roster.some(r=>r.school.id===selected))throw new Error('School not found. Choose a school from the selector.');
            start=fleet.start;end=fleet.end;from.field.value=start;to.field.value=end;
            history.replaceState(null,'',location.pathname+location.search+'#statistics?'+new URLSearchParams({school:selected,start,end}));
            let data=fleet;
            if(selected)data=await api('/schools/'+encodeURIComponent(selected)+'/statistics?'+new URLSearchParams({start,end}));
            if(version!==generation||!shell.isConnected)return;
            content.replaceChildren();
            document.title=(selected?data.school.name+' statistics':'School statistics')+' · Indian Servers';
            if(selected)renderSchool(data);else renderFleet(fleet);
            message.textContent=`UTC · ${start} — ${end} · Compared with ${data.previous_start} — ${data.previous_end}. ${end===new Date().toISOString().slice(0,10)?'Today is still in progress. ':''}Updated ${date(data.updated_at)}.`;
        }catch(error){if(version!==generation)return;content.replaceChildren();message.textContent=error.message;content.append(action('Retry loading',load));}
        finally{if(version===generation){content.removeAttribute('aria-busy');apply.disabled=false;}}
    }
    function openSchool(id){selected=id;load();}
    function renderFleet(data){
        const metrics=node('div','','ss-metrics');content.append(metrics);
        metric('School workspaces',number(data.items.length),`${data.items.filter(x=>x.school.access_enabled).length} with access enabled`,metrics);
        metric('API requests',number(data.totals.requests),delta(data.comparison.requests),metrics);
        metric('Average API duration',duration(data.totals.average_ms),delta(data.comparison.average_ms,duration),metrics);
        metric('Server errors',number(data.totals.errors),data.totals.error_rate==null?'No recorded traffic':(data.totals.error_rate*100).toFixed(2)+'% of recorded requests',metrics);
        const bar=node('div','','ss-fleet-controls'),search=input('Find a school','search',''),filter=choose('Access',[['all','All access states'],['enabled','Access enabled'],['blocked','Access blocked']],'all');search.field.placeholder='School name, code or tenant ID';bar.append(search.wrap,filter.wrap);content.append(bar);
        const grid=node('div','','ss-school-grid');content.append(grid);
        function cards(){grid.replaceChildren();const items=data.items.filter(r=>(filter.field.value==='all'||r.school.access_enabled===(filter.field.value==='enabled'))&&[r.school.name,r.school.id,r.school.school_code].join(' ').toLowerCase().includes(search.field.value.toLowerCase()));
            for(const r of items){const card=node('article','','ss-school-card'),head=node('div','','ss-card-heading');const name=action(r.school.name,()=>openSchool(r.school.id),'ss-school-link');head.append(name,status(r.school));card.append(head,node('small',r.school.hostnames.join(', ')||r.school.id,'ss-muted'),node('p',human(r.school.subscription)+' · '+r.school.school_code,'ss-muted'));const totals=node('div','','ss-card-totals');totals.append(node('strong',number(r.totals.requests)),node('span','API requests'));card.append(totals,sparkline(r.series));const footer=node('div','','ss-card-footer');footer.append(node('span',duration(r.totals.average_ms)+' avg'),node('span',number(r.totals.errors)+' server errors'));card.append(footer,node('small','Last measured hour: '+date(r.last_observed_at),'ss-muted'),action('View school statistics ↗',()=>openSchool(r.school.id),'ss-button ss-open'));grid.append(card);}
            if(!items.length)grid.append(node('p',data.items.length?'No schools match these filters.':'No registered schools yet. Approved schools appear here after provisioning.','ss-empty'));
        }
        search.field.oninput=cards;filter.field.onchange=cards;cards();content.append(node('p','Traffic is measured by this backend only. School names come from the tenant registry; ledger entries without a registered tenant are excluded. No school operational records are shown.','ss-footnote'));
    }
    function renderSchool(data){
        const hero=node('div','','ss-school-hero'),title=node('div');title.append(action('← All schools',()=>openSchool(''),'ss-back'),node('h2',data.school.name),node('p',data.school.hostnames.join(', ')||data.school.id,'ss-muted'));hero.append(title,status(data.school));content.append(hero);
        const meta=node('div','','ss-metadata');for(const text of [data.school.id,human(data.school.subscription)+' subscription','Campus '+data.school.branch,'Last measured hour: '+date(data.last_observed_at)])meta.append(node('span',text));content.append(meta);
        if(!data.totals.requests)content.append(node('p','No API traffic recorded for this school in the selected period. Duration and rates are unavailable.','ss-empty'));
        const metrics=node('div','','ss-metrics');content.append(metrics);metric('API requests',number(data.totals.requests),delta(data.comparison.requests),metrics);metric('Average API duration',duration(data.totals.average_ms),delta(data.comparison.average_ms,duration),metrics);metric('Server errors · 5xx',number(data.totals.errors),data.totals.error_rate==null?'Rate unavailable':(data.totals.error_rate*100).toFixed(2)+'% error rate',metrics);metric('Response data',bytes(data.totals.outbound),delta(data.comparison.outbound,bytes),metrics);
        const traffic=section('API activity',content,`${human(data.granularity)} buckets · server processing time and HTTP response bodies`),metricPicker=choose('Chart metric',[['requests','API requests'],['errors','Server errors (5xx)'],['average_ms','Average API duration'],['outbound','Response data']],chartMetric);traffic.querySelector('.ss-section-heading').append(metricPicker.wrap);const plot=node('div');traffic.append(plot);
        function draw(){const key=metricPicker.field.value,format=key==='average_ms'?duration:key==='outbound'?bytes:number;plot.replaceChildren(chart(data.series,key,format,metricPicker.field.selectedOptions[0].textContent));}metricPicker.field.onchange=()=>{chartMetric=metricPicker.field.value;draw();};draw();
        const split=node('div','','ss-split');content.append(split);const outcomes=section('Request outcomes',split);const outcomeItems=[['Successful · 2xx / 3xx',data.totals.billable,'#2563eb'],['Client rejections · 4xx',data.totals.rejected,'#eab308'],['Server errors · 5xx',data.totals.errors,'#ef4444']];
        const stack=node('div','','ss-outcome-bar');for(const[label,count,color]of outcomeItems){const part=node('span');part.style.width=`${data.totals.requests?count/data.totals.requests*100:0}%`;part.style.background=color;part.title=label+': '+number(count);stack.append(part);const row=node('div','','ss-data-row');row.append(node('span',label),node('strong',number(count)));outcomes.append(row);}outcomes.insertBefore(stack,outcomes.children[1]);const slow=node('div','','ss-data-row');slow.append(node('span','Slow requests · over 1,000 ms'),node('strong',number(data.totals.slow)));outcomes.append(slow);
        const resources=section('Resources & limits',split,'Current tenant snapshot');for(const key of ['students','staff','campuses']){const row=node('div','','ss-resource-row');row.append(node('span',human(key)),node('strong',number(data.resources[key])+(data.school.limits[key]!=null?' / '+number(data.school.limits[key]):'')));if(data.school.limits[key]!=null&&data.resources[key]!=null){const meter=node('progress');meter.max=data.school.limits[key];meter.value=data.resources[key];meter.setAttribute('aria-label',human(key)+' usage');row.append(meter);}resources.append(row);}const storage=node('div','','ss-data-row');storage.append(node('span','Storage'),node('strong','Unavailable'));resources.append(storage);
        const modules=section('API usage by module',content);if(!data.modules.length)modules.append(node('p','No module traffic in this period.','ss-muted'));else{const scroll=node('div','','ss-table-scroll'),table=node('table'),thead=node('thead'),tr=node('tr');for(const label of ['API module','Requests','Average duration','5xx errors','Request data','Response data'])tr.append(node('th',label));thead.append(tr);table.append(thead);const tbody=node('tbody');for(const item of data.modules){const row=node('tr');for(const value of [item.module,number(item.requests),duration(item.average_ms),number(item.errors),bytes(item.inbound),bytes(item.outbound)])row.append(node('td',value));tbody.append(row);}table.append(tbody);scroll.append(table);modules.append(scroll);}
        const quota=section('Monthly request allowance',content,'Current UTC month · all school API requests');const plan=data.usage_plan;quota.append(node('p',number(data.monthly.requests)+' requests since '+data.monthly.start));if(plan?.quota!=null){const meter=node('progress');meter.max=Math.max(1,plan.quota);meter.value=data.monthly.requests;meter.setAttribute('aria-label','Monthly API request allowance');quota.append(meter,node('p',`${human(plan.pack)} · ${number(plan.quota)} configured allowance · ${number(Math.max(0,data.monthly.requests-plan.quota))} above allowance`,'ss-muted'));}else quota.append(node('p','No measured request allowance configured. No cost is estimated.','ss-muted'));
        const definition=node('details','','ss-definitions');definition.append(node('summary','Metric definitions & measurement coverage'),node('p',data.definitions),node('p','Metering ledger started: '+date(data.metering_started_at)),node('p','Not measured: '+data.unavailable.join(', ')+'.'));content.append(definition);
    }
    await load();
}
