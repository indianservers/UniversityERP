import {apiClient, getTodayIsoDate} from './common.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createHealthNotes(host){
    let selected='',generation=0,offset=0;
    host.innerHTML=`<section class="glass-panel padded student-health-notes"><h3 class="section-title">Health Record Notes</h3><p>Dated observations and follow-up notes for any student. Previous notes remain in the record with the staff member and date.</p><p data-health-context>Select a student to view health notes.</p><form data-health-note-form><div class="health-form-grid"><label>Observation date<input name="recorded_on" type="date" required></label><label>Category<select name="category">${['Observation','Consultation','Medication','Allergy','Follow-up','Emergency'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>Follow-up date<input name="follow_up_on" type="date"></label><label class="health-span-4">Health note<textarea name="notes" rows="3" maxlength="10000" required placeholder="Record observations, care provided, guardian communication and follow-up instructions."></textarea></label></div><button class="btn btn-primary" type="submit">Add health note</button></form><p role="status" data-health-status></p><div data-health-notes-list></div><div class="health-note-pager"><button type="button" class="btn btn-secondary" data-health-prev>Previous</button><span data-health-count></span><button type="button" class="btn btn-secondary" data-health-next>Next</button></div><details data-hostel-health hidden><summary>Notes recorded in Hostel</summary><p data-hostel-medical></p><p data-hostel-emergency></p><small>These notes are read from the Hostel profile. Detailed health records and dated observations belong to the student record above.</small></details></section>`;
    const form=host.querySelector('form'),status=host.querySelector('[data-health-status]');
    const controls=()=>[...form.elements].forEach(e=>e.disabled=!selected);
    controls();
    async function loadPage(pageOffset=0){
        if(!selected)return;
        const current=++generation,student=selected;
        status.textContent='Loading health notes…';
        try{
            const result=await apiClient.get(`/wellbeing/health/${encodeURIComponent(student)}/notes?limit=25&offset=${pageOffset}`);
            if(current!==generation||student!==selected)return;
            offset=pageOffset;
            host.querySelector('[data-health-notes-list]').innerHTML=result.items.map(row=>`<article class="health-record-note"><header><strong>${escape(row.category)}</strong><span>${escape(String(row.recorded_on).slice(0,10))}</span></header><p>${escape(row.notes)}</p><small>Recorded by ${escape(row.recorded_by)}${row.follow_up_on?' · Follow-up '+escape(String(row.follow_up_on).slice(0,10)):''}</small></article>`).join('')||'<p>No dated health notes yet.</p>';
            host.querySelector('[data-health-count]').textContent=`${result.total?offset+1:0}–${Math.min(offset+result.items.length,result.total)} of ${result.total}`;
            host.querySelector('[data-health-prev]').disabled=offset===0;
            host.querySelector('[data-health-next]').disabled=offset+result.items.length>=result.total;
            status.textContent='';
        }catch(error){if(current===generation)status.textContent=error.message||'Health notes could not be loaded';}
    }
    form.addEventListener('submit',async event=>{
        event.preventDefault();const student=selected;if(!student)return;
        const note=form.elements.notes.value.trim();
        const recorded=form.elements.recorded_on.value,followUp=form.elements.follow_up_on.value;
        if(!note){status.textContent='Enter a health note before saving.';form.elements.notes.focus();return;}
        if(recorded>getTodayIsoDate()){status.textContent='Observation date cannot be in the future.';return;}
        if(followUp&&followUp<recorded){status.textContent='Follow-up date cannot precede the observation date.';return;}
        const button=event.submitter;if(button.disabled)return;button.disabled=true;
        try{
            await apiClient.post(`/wellbeing/health/${encodeURIComponent(student)}/notes`,Object.fromEntries(new FormData(form)));
            if(selected!==student)return;
            form.elements.notes.value='';await loadPage(0);status.textContent='Health note saved';
        }catch(error){if(selected===student)status.textContent=error.message||'Unable to save health note';}
        finally{button.disabled=!selected;}
    });
    host.querySelector('[data-health-prev]').addEventListener('click',()=>loadPage(Math.max(0,offset-25)));
    host.querySelector('[data-health-next]').addEventListener('click',()=>loadPage(offset+25));
    return {clear(){selected='';generation++;controls();host.querySelector('[data-health-context]').textContent='Loading selected student health record…';host.querySelector('[data-health-notes-list]').textContent='';host.querySelector('[data-hostel-health]').hidden=true;},async load(studId,data={}){
        selected=studId||'';generation++;offset=0;form.reset();controls();
        form.elements.recorded_on.value=getTodayIsoDate();form.elements.recorded_on.max=getTodayIsoDate();
        host.querySelector('[data-health-context]').textContent=selected?`Student: ${data.student?.Stud_Name||selected} · ${selected}`:'Select a student to view health notes.';
        const legacy=data.hostel_notes||{};host.querySelector('[data-hostel-health]').hidden=!(legacy.medical_notes||legacy.emergency_notes);
        host.querySelector('[data-hostel-medical]').textContent=legacy.medical_notes?'Medical: '+legacy.medical_notes:'';
        host.querySelector('[data-hostel-emergency]').textContent=legacy.emergency_notes?'Emergency: '+legacy.emergency_notes:'';
        host.querySelector('[data-health-notes-list]').textContent='';await loadPage();
    }};
}
