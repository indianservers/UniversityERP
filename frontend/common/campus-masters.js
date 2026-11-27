import {apiClient,showToast} from './common.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let nextId=0;
export async function allMasterRows(resource){
    const items=[];let offset=0;
    do {
        const page=await apiClient.get(`${resource}${resource.includes('?')?'&':'?'}limit=200&offset=${offset}`);
        items.push(...page.items);offset+=page.items.length;
        if(offset>=page.total || !page.items.length)break;
    } while(true);
    return items;
}

export function moduleSetupTasks(module,data){
    if(module==='library')return [
        {title:'Add at least one rack',complete:data.racks>0,mandatory:true,kind:'rack',count:data.racks},
        {title:'Add at least one book title',complete:data.titles>0,mandatory:true,kind:'title',count:data.titles},
        {title:'Register at least one physical book copy',complete:data.copies>0,mandatory:true,kind:'copy',count:data.copies},
        {title:'Keep a copy available for lending',complete:data.available>0,mandatory:false,kind:'copy',count:data.available},
    ];
    const configured=(data.rooms || []).filter(room=>room.configured);
    const beds=configured.reduce((n,room)=>n+room.bed_labels.length,0);
    const usable=configured.reduce((n,room)=>n+room.bed_labels.filter(bed=>!room.blocked_beds.includes(bed)).length,0);
    return [
        {title:'Add at least one room',complete:configured.length>0,mandatory:true,kind:'room',count:configured.length},
        {title:'Add at least one bed',complete:beds>0,mandatory:true,kind:'bed',count:beds},
        {title:'Keep a bed open for allocation',complete:usable>0,mandatory:false,kind:'bed',count:usable},
    ];
}

export function renderModuleSetupGuide(host,module,data,onAdd){
    if(!host)return;
    const tasks=moduleSetupTasks(module,data),required=tasks.filter(task=>task.mandatory);
    const ready=required.every(task=>task.complete),previous=host.querySelector('details');
    const open=previous?previous.open:!ready;
    host.innerHTML=`<details class="campus-guide" ${open?'open':''}><summary><strong>${module==='library'?'Library':'Hostel'} setup guide</strong><span>${required.filter(task=>task.complete).length} of ${required.length} required steps complete</span></summary><p>Required for this module. You can manage the same records here or in <a href="Administration.html?tab=${module==='library'?'library-tab':'hostel-tab'}">Administration settings</a>.</p><div class="campus-guide-tasks">${tasks.map(task=>`<div class="campus-guide-task"><span class="campus-completion">${task.complete?'✓':'○'}</span><div><strong>${esc(task.title)}</strong><small>${task.mandatory?'Required':'Important'} · ${task.count} saved</small></div><button class="btn btn-secondary" type="button" data-setup-add="${task.kind}">${task.complete?'Add more':'Set up'}</button></div>`).join('')}</div><p>${module==='library'?'A title describes a book; every physical copy needs a unique accession and rack. Borrowers come from your existing student register.':'Beds belong to rooms. Blocked beds cannot be allocated. Student details come from your existing student register.'}</p></details>`;
    host.querySelectorAll('[data-setup-add]').forEach(button=>button.addEventListener('click',()=>onAdd(button.dataset.setupAdd)));
    host.dataset.ready=String(ready);
}

const option=(value,label,selected='')=>`<option value="${esc(value)}" ${String(value)===String(selected)?'selected':''}>${esc(label)}</option>`;

export async function openCampusQuickAdd(kind,{seed={},onSaved=async()=>{}}={}){
    const id='campus-edit-'+(++nextId);
    let titles=[],racks=[],rooms=[];
    if(kind==='copy')[titles,racks]=await Promise.all([allMasterRows('/library/titles'),allMasterRows('/library/racks')]);
    if(kind==='room'||kind==='bed')rooms=(await apiClient.get('/hostel-management/rooms')).rooms;
    const label={rack:'rack',title:'book title',copy:'physical book copy',room:'room',bed:'bed'}[kind];
    const dialog=document.createElement('dialog');dialog.className='campus-dialog';dialog.setAttribute('aria-label',`${seed.id?'Edit':'Add'} ${label}`);
    const field=(name,title,{type='text',required=false,value=seed[name]??'',max=255,extra=''}={})=>`<label for="${id}-${name}">${title}${required?' *':''}<input id="${id}-${name}" name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} maxlength="${max}" ${extra}></label>`;
    const select=(name,title,options,required=true)=>`<label for="${id}-${name}">${title}${required?' *':''}<select id="${id}-${name}" name="${name}" ${required?'required':''}>${options}</select></label>`;
    let fields='';
    if(kind==='rack')fields=field('code','Rack code',{required:true,max:50})+field('name','Rack name',{required:true,max:180})+field('location','Location',{max:180});
    if(kind==='title')fields=field('title','Book title',{required:true})+field('authors','Authors')+field('isbn','ISBN',{max:32})+field('publisher','Publisher',{max:180})+field('category','Category',{max:100})+field('edition','Edition',{max:80})+field('publication_year','Publication year',{type:'number',extra:'min="1" max="9999" step="1"'})+field('volume','Volume',{max:80})+field('language','Language',{max:80})+field('pages','Pages',{type:'number',extra:'min="1" max="100000" step="1"'})+field('description','Description',{max:10000});
    if(kind==='copy')fields=select('title_id','Book title',option('','Select a book')+titles.map(row=>option(row.id,row.title,seed.title_id)).join(''))+'<button class="campus-inline-add" type="button" data-nested="title">+ Add new book title</button>'+field('accession','Accession / barcode',{required:true,max:80})+select('rack_id','Rack',option('','Select a rack')+racks.map(row=>option(row.id,row.code+' · '+row.name,seed.rack_id)).join(''))+'<button class="campus-inline-add" type="button" data-nested="rack">+ Add new rack</button>'+field('price','Purchase price',{type:'number',value:seed.price??'0',extra:'min="0" max="9999999999.99" step="0.01"'})+select('condition_name','Condition',['Good','Worn','Damaged','Lost'].map(value=>option(value,value,seed.condition_name||'Good')).join(''))+select('status','Copy status',['Available','Damaged','Lost','Archived'].map(value=>option(value,value,seed.status||'Available')).join(''));
    if(kind==='room')fields=field('hostel_name','Hostel name',{required:true,max:120,extra:`list="${id}-hostels"`})+`<datalist id="${id}-hostels">${[...new Set(rooms.map(room=>room.hostel_name).filter(Boolean))].map(name=>option(name,name)).join('')}</datalist>`+field('block_name','Block',{max:120,extra:`list="${id}-blocks"`})+`<datalist id="${id}-blocks">${[...new Set(rooms.map(room=>room.block_name).filter(Boolean))].map(name=>option(name,name)).join('')}</datalist>`+field('room_number','Room number',{required:true,max:50})+field('beds','Bed labels (comma separated)',{required:true,value:seed.bed_labels?.join(', ')||'',extra:'placeholder="1, 2, 3"'})+field('blocked','Blocked bed labels',{value:seed.blocked_beds?.join(', ')||''});
    if(kind==='bed')fields=select('room_id','Room',option('','Select a room')+rooms.filter(room=>room.configured).map(room=>option(room.id,[room.hostel_name,room.block_name,room.room_number].filter(Boolean).join(' / '),seed.room_id)).join(''))+'<button class="campus-inline-add" type="button" data-nested="room">+ Add new room</button>'+field('label','Bed label',{required:true,max:50})+`<label class="campus-checkbox"><input name="blocked" type="checkbox"> Block this bed for maintenance</label>`;
    dialog.innerHTML=`<form><header><h2>${seed.id?'Edit':'Add'} ${label}</h2><button type="button" data-cancel aria-label="Close ${label} form">×</button></header><p class="campus-form-error" role="alert" hidden></p><div class="campus-fields">${fields}</div><div class="campus-actions"><button type="button" class="btn btn-secondary" data-cancel>Cancel</button><button class="btn btn-primary" type="submit">Save ${label}</button></div></form>`;
    document.body.append(dialog);
    const form=dialog.querySelector('form');
    dialog.querySelectorAll('[data-cancel]').forEach(button=>button.addEventListener('click',()=>dialog.close()));
    dialog.addEventListener('close',()=>dialog.remove());
    dialog.querySelectorAll('[data-nested]').forEach(button=>button.addEventListener('click',async()=>{
        button.disabled=true;
        try {
            await openCampusQuickAdd(button.dataset.nested,{onSaved:async(result,payload)=>{
                const name=button.dataset.nested;
                if(name==='room'){
                    rooms=(await apiClient.get('/hostel-management/rooms')).rooms.filter(room=>room.configured);
                    const created=rooms.find(room=>room.hostel_name===payload.hostel_name&&room.block_name===payload.block_name&&room.room_number===payload.room_number);
                    form.elements.room_id.innerHTML=option('','Select a room')+rooms.map(room=>option(room.id,[room.hostel_name,room.block_name,room.room_number].filter(Boolean).join(' / '),created?.id)).join('');
                }else{
                    const rows=await allMasterRows('/library/'+(name==='title'?'titles':'racks'));
                    form.elements[name+'_id'].innerHTML=option('','Select '+name)+rows.map(row=>option(row.id,name==='title'?row.title:row.code+' · '+row.name,result.id)).join('');
                }
            }});
        }catch(error){errorBox(error);}finally{button.disabled=false;}
    }));
    const errorBox=error=>{const box=dialog.querySelector('[role="alert"]');box.hidden=false;box.textContent=error.message||'Unable to save';};
    form.addEventListener('submit',async event=>{
        event.preventDefault();const button=event.submitter;if(button.disabled)return;button.disabled=true;
        try {
            let payload=Object.fromEntries(new FormData(form));let endpoint,method='post';
            if(['rack','title','copy'].includes(kind)){
                endpoint='/library/'+({rack:'racks',title:'titles',copy:'copies'}[kind])+(seed.id?'/'+seed.id:'');method=seed.id?'put':'post';
                if(kind==='copy'){payload.title_id=Number(payload.title_id);payload.rack_id=Number(payload.rack_id);}
            }else if(kind==='room'){
                const split=text=>text.split(',').map(value=>value.trim()).filter(Boolean);
                payload={hostel_name:payload.hostel_name.trim(),block_name:payload.block_name.trim(),room_number:payload.room_number.trim(),bed_labels:split(payload.beds),blocked_beds:split(payload.blocked)};
                endpoint='/hostel-management/rooms';
            }else{
                endpoint=`/hostel-management/rooms/${payload.room_id}/beds`;
                payload={room_id:Number(payload.room_id),label:payload.label.trim(),blocked:form.elements.blocked.checked};
            }
            const result=await apiClient[method](endpoint,payload);
            await onSaved(result,payload);dialog.close();showToast(`${label[0].toUpperCase()+label.slice(1)} saved`);
            window.dispatchEvent(new CustomEvent('erp-campus-setup-changed',{detail:{module:['rack','title','copy'].includes(kind)?'library':'hostel'}}));
        }catch(error){errorBox(error);}finally{button.disabled=false;}
    });
    dialog.showModal();return dialog;
}

export async function mountCampusMasters(host,module,{onSaved=async()=>{}}={}){
    if(!host)return;
    let data={},query='';
    const heading=module==='library'?'Library master setup':'Hostel master setup';
    host.classList.add('campus-masters');
    host.innerHTML=`<header class="campus-master-heading"><div><h2>${heading}</h2><p>${module==='library'?'Manage the racks, book titles and physical copies used by Library lending.':'Manage rooms and individual beds used by student allocation.'}</p></div><a href="${module==='library'?'LibraryManagement.html':'HostelManagement.html'}">Open ${module==='library'?'Library':'Hostel'} module →</a></header><div data-guide></div><div class="campus-actions" data-adds>${(module==='library'?['rack','title','copy']:['room','bed']).map(kind=>`<button type="button" class="btn btn-primary" data-add="${kind}">Add ${kind==='title'?'book title':kind==='copy'?'book copy':kind}</button>`).join('')}</div><label class="campus-search">Filter master records<input type="search" placeholder="Search names, codes or accession" data-search></label><p role="alert" class="campus-form-error"></p><div data-master-tables></div>`;
    const refresh=async()=>{
        if(module==='library'){
            const [racks,titles,copies,summary]=await Promise.all([allMasterRows('/library/racks'),allMasterRows('/library/titles'),allMasterRows('/library/copies?status='),apiClient.get('/library/summary')]);
            data={racks,titles,copies,summary};
        }else data={rooms:(await apiClient.get('/hostel-management/rooms')).rooms};
        renderModuleSetupGuide(host.querySelector('[data-guide]'),module,module==='library'?{...data.summary,racks:data.racks.length}:data,add);
        render();
    };
    const changed=async()=>{await refresh();await onSaved();};
    const add=kind=>openCampusQuickAdd(kind,{onSaved:changed}).catch(showError);
    const showError=error=>host.querySelector('[role="alert"]').textContent=error.message;
    const matching=row=>Object.values(row).filter(value=>typeof value==='string'||typeof value==='number').join(' ').toLowerCase().includes(query.toLowerCase());
    const removeButton=(kind,id,label='Delete')=>`<button class="btn btn-secondary" type="button" data-remove="${kind}" data-id="${id}">${label}</button>`;
    const button=(action,id,label)=>`<button class="btn btn-secondary" type="button" data-edit="${action}" data-id="${id}">${label}</button>`;
    function table(title,headers,rows){return `<section class="campus-master-section"><h3>${title}</h3><div class="campus-table-wrap"><table><thead><tr>${headers.map(label=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.slice(0,50).join(''):`<tr><td colspan="${headers.length}">No matching records. Add the required master data above.</td></tr>`}</tbody></table></div>${rows.length>50?`<p>Showing the first 50 of ${rows.length} matches. Use the filter to find a record.</p>`:''}</section>`;}
    function render(){
        let html='';
        if(module==='library'){
            html+=table('Racks',['Code','Name','Location','Actions'],data.racks.filter(matching).map(row=>`<tr><td>${esc(row.code)}</td><td>${esc(row.name)}</td><td>${esc(row.location)}</td><td>${button('rack',row.id,'Edit')} ${removeButton('rack',row.id)}</td></tr>`));
            html+=table('Book titles',['Title','Authors','Copies','Actions'],data.titles.filter(matching).map(row=>`<tr><td>${esc(row.title)}</td><td>${esc(row.authors)}</td><td>${row.copies}</td><td>${button('title',row.id,'Edit')} ${removeButton('title',row.id)}</td></tr>`));
            html+=table('Physical copies',['Accession','Book','Rack','Status','Actions'],data.copies.filter(matching).map(row=>`<tr><td>${esc(row.accession)}</td><td>${esc(row.title)}</td><td>${esc(row.rack_code||'Needs a rack')}</td><td>${esc(row.availability)}</td><td>${row.loan_id?'Return before editing':button('copy',row.id,'Edit')+' '+removeButton('copy',row.id,'Archive')}</td></tr>`));
        }else{
            html+=table('Rooms',['Hostel / block','Room','Beds','Occupants','Actions'],data.rooms.filter(matching).map((room,index)=>`<tr><td>${esc([room.hostel_name,room.block_name].filter(Boolean).join(' / '))}</td><td>${esc(room.room_number)}</td><td>${room.configured?room.bed_labels.length:'Setup required'}</td><td>${room.students.length}</td><td>${button('room',data.rooms.indexOf(room),'Configure')} ${room.id?removeButton('room',room.id):''}</td></tr>`));
            const beds=data.rooms.flatMap(room=>room.bed_labels.map(label=>{
                const occupant=room.students.find(student=>String(student.bed_number).toLowerCase()===label.toLowerCase());
                return {room,label,occupant,blocked:room.blocked_beds.includes(label),search:[room.hostel_name,room.block_name,room.room_number,label].join(' ')};
            })).filter(row=>matching({value:row.search}));
            html+=table('Beds',['Room','Bed','State','Actions'],beds.map(row=>`<tr><td>${esc(row.search.slice(0,-row.label.length).trim())}</td><td>${esc(row.label)}</td><td>${row.occupant?'Occupied':row.blocked?'Blocked':'Available'}</td><td>${row.occupant?'Transfer occupant before changes':`<button class="btn btn-secondary" type="button" data-bed-block="${row.blocked?'false':'true'}" data-room="${row.room.id}" data-bed="${esc(row.label)}">${row.blocked?'Unblock':'Block'}</button> <button class="btn btn-secondary" type="button" data-remove="bed" data-room="${row.room.id}" data-bed="${esc(row.label)}">Delete bed</button>`}</td></tr>`));
        }
        host.querySelector('[data-master-tables]').innerHTML=html;
    }
    host.querySelector('[data-search]').addEventListener('input',event=>{query=event.target.value;render();});
    host.addEventListener('click',async event=>{
        const target=event.target.closest('[data-add],[data-edit],[data-bed-block],[data-remove]');if(!target)return;
        if(target.dataset.add){add(target.dataset.add);return;}
        target.disabled=true;host.querySelector('[role="alert"]').textContent='';
        try{
            if(target.dataset.remove){
                const kind=target.dataset.remove;
                if(!confirm(kind==='copy'?'Archive this copy and retain its lending history?':`Delete this ${kind}? Occupied or referenced records cannot be deleted.`))return;
                const endpoint=kind==='bed'?`/hostel-management/rooms/${target.dataset.room}/beds/${encodeURIComponent(target.dataset.bed)}`:kind==='room'?`/hostel-management/rooms/${target.dataset.id}`:`/library/${{rack:'racks',title:'titles',copy:'copies'}[kind]}/${target.dataset.id}`;
                await apiClient.delete(endpoint);await changed();
            }else if(target.hasAttribute('data-bed-block')){
                await apiClient.put(`/hostel-management/rooms/${target.dataset.room}/beds/${encodeURIComponent(target.dataset.bed)}`,{blocked:target.dataset.bedBlock==='true'});await changed();
            }else{
                const kind=target.dataset.edit,id=Number(target.dataset.id);
                const seed=kind==='room'?data.rooms[id]:data[{rack:'racks',title:'titles',copy:'copies'}[kind]].find(row=>row.id===id);
                await openCampusQuickAdd(kind,{seed,onSaved:changed});
            }
        }catch(error){showError(error);}finally{target.disabled=false;}
    });
    await refresh();return {refresh};
}
