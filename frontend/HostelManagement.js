import { apiClient, showToast, getTodayIsoDate } from './common/common.js';
import { renderModuleSetupGuide, openCampusQuickAdd } from './common/campus-masters.js';
import { mountHostelPresentation, renderHostelPresentation } from './hostel-presentation.js?v=reference-v8';



const state = {
    students: [],
    directoryLoading: false,
    bulkDrafts: {},
    rooms: [],
    reportTotals: {},
    filteredReportTotals: null,
    overdueOutpasses: 0,
    historyGeneration: 0,
    registerHistory: {},
    filterStudents: [],
    visibleStudents: [],
    operations: {
        attendance: [],
        outpasses: [],
        mess: [],
        inspections: [],
        visitors: [],
        incidents: [],
        maintenance: [],
        inventory: [],
        announcements: [],
    },
};

document.addEventListener('DOMContentLoaded', () => hostelManagement.init());

const hostelManagement = {
    async init() {
        mountHostelPresentation(this);
        this.setDefaultDates();
        this.bindEvents();
        document.addEventListener('click', async (event) => {
            const button=event.target.closest('[data-room-edit],[data-room-delete]');
            if (!button) return;
            const room=state.rooms[Number(button.dataset.roomEdit ?? button.dataset.roomDelete)];
            if (button.hasAttribute('data-room-edit')) {
                ['hostel_name','block_name','room_number'].forEach(k=>setValue('room-master-'+k,room[k]));
                setValue('room-master-beds',room.bed_labels.join(', '));
                setValue('room-master-blocked',room.blocked_beds.join(', '));
                document.getElementById('room-master-hostel_name').focus();
            } else if (confirm('Delete this empty room?')) {
                try { await apiClient.delete(`/hostel-management/rooms/${room.id}`); await this.refreshAll(); } catch {}
            }
        });
        ['hostel-name','hostel-block','hostel-room'].forEach(id=>document.getElementById(id).addEventListener('change',()=>{this.updateAllocationOptions();renderHostelPresentation(state);}));
        document.querySelectorAll('[data-allocation-add]').forEach(button=>button.addEventListener('click',()=>this.addSetupMaster(button.dataset.allocationAdd).catch(error=>setText('hostel-operation-status',error.message))));
        document.getElementById('hostel-add-individual-bed').addEventListener('click',()=>this.addSetupMaster('bed').catch(error=>setText('hostel-operation-status',error.message)));
        document.getElementById('hostel-bulk-save').addEventListener('click',async(event)=>{
            const button=event.currentTarget;if(button.disabled)return;button.disabled=true;
            try {
                const marks=[...document.querySelectorAll('[data-attendance-student]')].filter(el=>el.value).map(el=>({stud_id:el.dataset.attendanceStudent,status:el.value}));
                if(!marks.length)return showToast('Select at least one attendance status','error');
                await apiClient.post('/hostel-management/attendance/bulk',{attendance_date:getValue('hostel-attendance-date'),session_name:getValue('hostel-attendance-session'),marks});
                delete state.bulkDrafts[this.attendanceDraftKey()];
                await this.reloadOps('Roll call saved');
            } catch {} finally {button.disabled=false;}
        });
        document.getElementById('hostel-report-apply').addEventListener('click',async()=>{
            try {
                const report=await apiClient.get('/hostel-management/report-totals?'+this.reportParams());
                state.filteredReportTotals=report.totals;this.renderReports();if(typeof renderHostelPresentation==='function')renderHostelPresentation(state);showToast('Report dates applied');
            } catch {}
        });
        document.getElementById('hostel-report-export').addEventListener('click',async(event)=>{
            const button=event.currentTarget;if(button.disabled)return;button.disabled=true;setText('hostel-export-status','Preparing export…');
            try {
                const register=getValue('hostel-report-register');const params=this.reportParams();let rows=[],offset=0;
                do {
                    params.set('limit','500');params.set('offset',String(offset));
                    const result=await apiClient.get(`/hostel-management/registers/${register}?${params}`);
                    rows.push(...result.items);offset+=result.items.length;if(offset>=result.total||!result.items.length)break;
                } while(true);
                if(!rows.length){setText('hostel-export-status','No records in this date range');return showToast('No records in this date range');}
                const keys=Object.keys(rows[0]);const cell=value=>{let text=String(value??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
                downloadText(`hostel-${register}-${getTodayIsoDate()}.csv`,'\uFEFF'+[keys,...rows.map(row=>keys.map(k=>row[k]))].map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');setText('hostel-export-status',`Exported ${rows.length} records`);showToast(`Exported ${rows.length} records`);
            } catch(error) {setText('hostel-export-status',error.message || 'Export failed');console.error('Hostel export failed',error);} finally {button.disabled=false;}
        });
        document.getElementById('hostel-room-save').addEventListener('click',async()=>{
            const split=id=>getValue(id).split(',').map(x=>x.trim()).filter(Boolean);
            try {
                await apiClient.post('/hostel-management/rooms',{
                    hostel_name:getValue('room-master-hostel_name'),block_name:getValue('room-master-block_name'),room_number:getValue('room-master-room_number'),
                    bed_labels:split('room-master-beds'),blocked_beds:split('room-master-blocked')
                });
                await this.refreshAll(); showToast('Room configuration saved');
            } catch {}
        });
        const requested=location.hash.slice(1);
        const allowed=[...document.querySelectorAll('[data-hostel-tab]')].map(tab=>tab.dataset.hostelTab);
        this.activateTab(allowed.includes(requested)?requested:'dashboard');
        await this.refreshAll();
    },

    bindEvents() {
        document.querySelectorAll('[data-hostel-tab]').forEach((tab) => tab.addEventListener('click', () => this.activateTab(tab.dataset.hostelTab)));
        document.getElementById('hostel-open-allocation')?.addEventListener('click', () => this.activateTab('allocation'));
        document.getElementById('hostel-open-attendance')?.addEventListener('click', () => this.activateTab('attendance'));
        document.getElementById('hostel-open-outpass')?.addEventListener('click', () => this.activateTab('outpass'));
        document.getElementById('hostel-open-visitor')?.addEventListener('click', () => this.activateTab('visitors'));
        document.getElementById('hostel-export-csv')?.addEventListener('click', () => this.exportCSV());
        document.getElementById('hostel-refresh-btn')?.addEventListener('click', () => this.refreshAll().catch(error=>setText('hostel-operation-status',error.message)));
        document.getElementById('hostel-save-btn')?.addEventListener('click', () => this.saveProfile());
        document.getElementById('hostel-reset-btn')?.addEventListener('click', () => this.resetForm());
        document.getElementById('hostel-view-selected')?.addEventListener('click', () => this.viewStudent(getValue('hostel-stud-id')));
        document.getElementById('hostel-clear-filters')?.addEventListener('click', () => this.clearFilters());
        document.getElementById('hostel-course')?.addEventListener('change', () => this.reloadDirectory().catch(error=>setText('hostel-operation-status',error.message)));
        document.getElementById('hostel-section')?.addEventListener('change', () => this.reloadDirectory().catch(error=>setText('hostel-operation-status',error.message)));
        document.getElementById('hostel-status-filter')?.addEventListener('change', () => this.loadStudents());
        document.getElementById('hostel-student-filter')?.addEventListener('change', () => this.applyStudentSelectionFilter(true));
        document.getElementById('hostel-search')?.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.loadStudents();
        });
        document.getElementById('hostel-attendance-save')?.addEventListener('click', () => this.saveAttendance());
        document.getElementById('hostel-outpass-save')?.addEventListener('click', () => this.saveOutpass());
        document.getElementById('hostel-mess-save')?.addEventListener('click', () => this.saveMess());
        document.getElementById('hostel-inspection-save')?.addEventListener('click', () => this.saveInspection());
        document.getElementById('hostel-visitor-save')?.addEventListener('click', () => this.saveVisitor());
        document.getElementById('hostel-incident-save')?.addEventListener('click', () => this.saveIncident());
        document.getElementById('hostel-maintenance-save')?.addEventListener('click', () => this.saveMaintenance());
        document.getElementById('hostel-inventory-save')?.addEventListener('click', () => this.saveInventory());
        document.getElementById('hostel-announcement-save')?.addEventListener('click', () => this.saveAnnouncement());
        document.getElementById('hostel-room-print')?.addEventListener('click', () => this.printReport('Room Chart', document.getElementById('hostel-room-grid')?.innerHTML || ''));
        document.getElementById('hostel-print-report')?.addEventListener('click', () => this.printReport('Hostel Report', document.getElementById('hostel-report-grid')?.innerHTML || ''));
        document.getElementById('hostel-drawer-close')?.addEventListener('click', () => this.closeDrawer());
        document.getElementById('hostel-view-drawer')?.addEventListener('click',event=>{
            if(event.target.id==='hostel-view-drawer') this.closeDrawer();
        });
        document.addEventListener('keydown',event=>{
            if(event.key==='Escape' && document.getElementById('hostel-view-drawer')?.classList.contains('is-open')) this.closeDrawer();
        });
        document.addEventListener('change',event=>{
            if(event.target.matches('[data-attendance-student]')) {
                const key=this.attendanceDraftKey();state.bulkDrafts[key] ||= {};
                state.bulkDrafts[key][event.target.dataset.attendanceStudent]=event.target.value;
            }
        });
        ['hostel-attendance-date','hostel-attendance-session'].forEach(id=>document.getElementById(id)?.addEventListener('change',()=>this.renderAttendance()));
    },

    setDefaultDates() {
        const today = getTodayIsoDate();
        [
            'hostel-attendance-date', 'hostel-mess-date', 'hostel-inspection-date', 'hostel-visitor-date',
            'hostel-incident-date', 'hostel-maintenance-date', 'hostel-inventory-issued', 'hostel-announcement-publish',
        ].forEach((id) => setValue(id, today));
    },

    activateTab(tabName = 'dashboard') {
        if(location.hash!=='#'+tabName) window.history.replaceState(null,'','#'+tabName);
        document.querySelectorAll('[data-hostel-tab]').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.hostelTab === tabName));
        document.querySelectorAll('.hostel-tab-panel').forEach((panel) => panel.classList.toggle('is-active', panel.id === `hostel-tab-${tabName}`));
        this.renderAllViews();
        this.loadActiveRegisterHistory().catch(error=>setText('hostel-operation-status',error.message));
    },

    async loadActiveRegisterHistory() {
        const tab=document.querySelector('[data-hostel-tab].is-active')?.dataset.hostelTab;
        const register={attendance:'attendance',outpass:'outpasses',mess:'mess',health:'inspections',visitors:'visitors',incidents:'incidents',maintenance:'maintenance',inventory:'inventory',announcements:'announcements'}[tab];
        if(!register || state.registerHistory[register])return;
        const generation=state.historyGeneration;
        state.registerHistory[register]='loading';
        try {
            const rows=[];
            do {
                const result=await apiClient.get(`/hostel-management/registers/${register}?limit=500&offset=${rows.length}`);
                if(generation!==state.historyGeneration)return;
                rows.push(...result.items);
                if(rows.length>=result.total || !result.items.length)break;
            } while(true);
            const students=new Map([...state.filterStudents,...state.students,...getActiveHostellers()].map(student=>[student.Stud_ID||student.stud_id,student.Stud_Name]));
            state.operations[register]=rows.map(row=>({...row,student_name:row.student_name||students.get(row.stud_id)||row.stud_id}));
            state.registerHistory[register]='complete';
            this.renderAllViews();
        } catch(error) {
            if(generation===state.historyGeneration)delete state.registerHistory[register];
            throw error;
        }
    },

    setDirectoryLoading(loading) {
        state.directoryLoading=loading;
        ['hostel-course','hostel-section','hostel-student-filter'].forEach(id=>{
            const node=document.getElementById(id);
            if(node)node.disabled=loading || (id!=='hostel-course' && node.options.length<=1);
        });
    },
    async reloadDirectory() {
        this.setDirectoryLoading(true);
        try { await this.loadFilters();await this.loadStudents(); }
        finally { this.setDirectoryLoading(false); }
    },
    async refreshAll() {
        this.setDirectoryLoading(true);
        try {
            await Promise.all([this.loadMeta(), this.loadFilters(), this.loadStudents(), this.loadOperations(), this.loadRoomData()]);
            this.renderAllViews();
            await this.loadActiveRegisterHistory();
        } finally { this.setDirectoryLoading(false); }
    },

    reportParams() {
        return new URLSearchParams(Object.fromEntries([['from_date',getValue('hostel-report-from')],['to_date',getValue('hostel-report-to')]].filter(([,value])=>value)));
    },
    async loadRoomData() {
        const [rooms, reports] = await Promise.all([apiClient.get('/hostel-management/rooms'),apiClient.get('/hostel-management/report-totals')]);
        state.rooms=rooms.rooms || [];
        for(const [id,field] of [['room-master-hostels','hostel_name'],['room-master-blocks','block_name']]){
            setHtml(id,[...new Set(state.rooms.map(room=>room[field]).filter(Boolean))].map(value=>`<option value="${escapeHtml(value)}"></option>`).join(''));
        }
        this.updateAllocationOptions();
        renderModuleSetupGuide(document.getElementById('hostel-module-setup'),'hostel',{rooms:state.rooms},kind=>this.addSetupMaster(kind).catch(error=>setText('hostel-operation-status',error.message)));

        state.reportTotals=reports.totals || {};
        state.overdueOutpasses=reports.overdue_outpasses || 0;
        if(state.filteredReportTotals) state.filteredReportTotals=(await apiClient.get('/hostel-management/report-totals?'+this.reportParams())).totals;
        const history=await apiClient.get('/hostel-management/audit');
        setHtml('hostel-audit-list',history.items.map(row=>`<div class="hostel-list-item"><span>${escapeHtml(row.action.replaceAll('_',' '))} · ${escapeHtml(row.record_key)}<br><small>${escapeHtml(row.actor)} · ${escapeHtml(row.created_at)}</small></span></div>`).join('') || '<p>No operation history.</p>');
    },

    async addSetupMaster(kind) {
        const selected=state.rooms.find(room=>room.hostel_name===getValue('hostel-name') && room.block_name===getValue('hostel-block') && room.room_number===getValue('hostel-room'));
        const seed=kind==='bed'?{room_id:selected?.id}:{hostel_name:getValue('hostel-name'),block_name:getValue('hostel-block')};
        await openCampusQuickAdd(kind,{seed,onSaved:async(result,payload)=>{
            await this.refreshAll();
            const room=kind==='bed'?state.rooms.find(room=>room.id===result.room_id):state.rooms.find(room=>room.hostel_name===payload.hostel_name&&room.block_name===payload.block_name&&room.room_number===payload.room_number);
            if(room)this.updateAllocationOptions({...room,bed_number:kind==='bed'?result.label:room.vacant_beds[0] || ''});
        }});
    },
    updateAllocationOptions(selection=null) {
        const desired=selection || {hostel_name:getValue('hostel-name'),block_name:getValue('hostel-block'),room_number:getValue('hostel-room'),bed_number:getValue('hostel-bed')};
        const fill=(id,values,value,placeholder,{auto=false,labels={},disabled=new Set()}={})=>{
            const node=document.getElementById(id);if(!node)return '';
            const items=[...new Set(values)];
            node.innerHTML=(items.includes('')?'':`<option value="">${placeholder}</option>`)+items.map(item=>`<option value="${escapeHtml(item)}" ${disabled.has(item)?'disabled':''}>${escapeHtml(labels[item] ?? (item || 'No block'))}</option>`).join('');
            node.value=items.includes(value)?value:(auto && items.length===1?items[0]:'');
            node.disabled=!items.length;return node.value;
        };
        const hostel=fill('hostel-name',state.rooms.map(room=>room.hostel_name).filter(Boolean),desired.hostel_name,'Select hostel');
        const hostelRooms=state.rooms.filter(room=>room.hostel_name===hostel);
        const block=fill('hostel-block',hostelRooms.map(room=>room.block_name),desired.block_name,'Select block',{auto:true});
        const roomNumber=fill('hostel-room',hostelRooms.filter(room=>room.block_name===block).map(room=>room.room_number),desired.room_number,'Select room');
        const room=hostelRooms.find(room=>room.block_name===block&&room.room_number===roomNumber);
        const labels={},disabled=new Set();let beds=room?.bed_labels.slice() || [];
        for(const bed of beds){
            const occupied=room.students.some(student=>String(student.bed_number).toLowerCase()===bed.toLowerCase()&&student.stud_id!==getValue('hostel-stud-id'));
            const blocked=room.blocked_beds.includes(bed);
            labels[bed]=bed+(blocked?' — blocked':occupied?' — occupied':' — available');
            if(occupied||blocked)disabled.add(bed);
        }
        if(selection && desired.bed_number && !beds.includes(desired.bed_number)){
            beds.push(desired.bed_number);labels[desired.bed_number]=desired.bed_number+' — setup required';disabled.add(desired.bed_number);
        }
        fill('hostel-bed',beds,desired.bed_number,'Select bed',{labels,disabled});
    },

    async loadMeta() {
        const res = await apiClient.get('/hostel-management/meta');
        const counts = res.data?.counts || {};
        setText('hostel-students-count', counts.students ?? 0);
        setText('hostel-hostlers-count', counts.hostlers ?? 0);
        setText('hostel-hostels-count', counts.hostels ?? 0);
        setText('hostel-rooms-count', counts.occupied_rooms ?? 0);
    },

    async loadFilters() {
        const course = getValue('hostel-course');
        const section = getValue('hostel-section');
        const res = await apiClient.get(`/hostel-management/filters?${new URLSearchParams({ course, section })}`);
        const data = res.data || {};
        state.filterStudents = data.students || [];
        fillSelect('hostel-course', data.courses || [], 'All Classes', course);
        fillSelect('hostel-section', data.sections || [], 'All Sections', section);
        document.getElementById('hostel-section').disabled = state.directoryLoading || (!course && !(data.sections || []).length);
        this.populateStudentFilter(getValue('hostel-student-filter'));
    },

    async loadStudents() {
        const params = new URLSearchParams({
            q: getValue('hostel-search'),
            course: getValue('hostel-course'),
            section: getValue('hostel-section'),
            hostel_status: getValue('hostel-status-filter'),
        });
        const res = await apiClient.get(`/hostel-management/students?${params}`);
        state.students = res.students || [];
        this.directoryPage=0;
        this.applyStudentSelectionFilter();
        this.populateHostellerSelects();
    },

    async loadOperations() {
        const res = await apiClient.get('/hostel-management/operations');
        state.historyGeneration++;
        state.registerHistory={};
        state.operations = { ...state.operations, ...(res.data || {}) };
    },

    populateStudentFilter(selectedValue = '') {
        const select = document.getElementById('hostel-student-filter');
        if (!select) return;
        const options = state.filterStudents.map((student) => ({
            value: student.Stud_ID,
            label: `${student.Stud_ID} - ${student.Stud_Name || 'Student'}${student.Course ? ` (${student.Course}${student.Section ? ` / ${student.Section}` : ''})` : ''}`,
        }));
        select.innerHTML = `<option value="">All Student IDs</option>${options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('')}`;
        select.value = options.some((option) => option.value === selectedValue) ? selectedValue : '';
        select.disabled = state.directoryLoading || options.length === 0;
    },

    populateHostellerSelects() {
        const hostellers = getActiveHostellers();
        const markup = '<option value="">Select Student</option>' + hostellers.map((student) => `<option value="${escapeHtml(student.Stud_ID)}">${escapeHtml(student.Stud_Name || student.Stud_ID)} (${escapeHtml(student.Stud_ID)})</option>`).join('');
        ['hostel-attendance-student', 'hostel-outpass-student', 'hostel-visitor-student', 'hostel-incident-student', 'hostel-inventory-student'].forEach((id) => {
            const node = document.getElementById(id);
            if (node) {
                const selected = node.value;
                node.innerHTML = (id === 'hostel-visitor-student' || id === 'hostel-inventory-student') ? markup.replace('Select Student', 'General hostel entry') : markup;
                node.value = [...node.options].some(option=>option.value===selected) ? selected : '';
            }
        });
    },

    applyStudentSelectionFilter(selectForAllocation = false) {
        const selectedId = getValue('hostel-student-filter');
        state.visibleStudents = selectedId ? state.students.filter((student) => student.Stud_ID === selectedId) : state.students.slice();
        this.renderStudents(state.visibleStudents);
        if(typeof renderHostelPresentation==='function')renderHostelPresentation(state);
        if (selectedId && selectForAllocation) {
            const picked = state.students.find((student) => student.Stud_ID === selectedId);
            if (picked) this.previewStudent(selectedId);
        }
    },

    renderStudents(students = state.visibleStudents) {
        const body = document.getElementById('hostel-students-body');
        if (!body) return;
        if (!students.length) {
            body.innerHTML = '<tr><td colspan="10" class="ops-empty">No students found.</td></tr>';
            const pager=document.getElementById('hx-directory-pager');if(pager)pager.textContent='0 students';
            return;
        }
        const pageSize=10;const pageCount=Math.max(1,Math.ceil(students.length/pageSize));
        this.directoryPage=Math.min(this.directoryPage||0,pageCount-1);
        const start=this.directoryPage*pageSize;
        const pageRows=document.getElementById('hx-directory-pager')?students.slice(start,start+pageSize):students;
        body.innerHTML = pageRows.map((student) => {
            const derivedStatus = getHostelStatus(student);
            const room = [student.room_number, student.bed_number && 'Bed '+student.bed_number].filter(Boolean).join(' / ') || '--';
            return `
                <tr data-student-id="${escapeHtml(student.Stud_ID)}" tabindex="0" aria-selected="${state.previewStudentId === student.Stud_ID}" class="hx-selectable-student ${state.previewStudentId === student.Stud_ID ? 'is-selected' : ''}">
                    <td><div class="hx-student-cell"><span class="hx-avatar">${escapeHtml((student.Stud_Name||'S').split(' ').slice(-2).map(part=>part[0]).join(''))}</span><div><strong>${escapeHtml(student.Stud_Name || '')}</strong><br><span class="ops-subtle">${escapeHtml(student.Stud_ID || '')}</span></div></div></td>
                    <td>${escapeHtml(student.Course || '')} ${escapeHtml(student.Section || '')}</td>
                    <td>${escapeHtml(student.MobileNumber || '--')}<br><span class="ops-subtle">${escapeHtml(student.FatherName || '')}</span></td>
                    <td><span class="ops-stage-pill ${derivedStatus === 'active' ? 'low' : derivedStatus === 'inactive' ? 'high' : ''}">${escapeHtml({active:'Active Resident',day_scholar:'Day Scholar',inactive:'Inactive'}[derivedStatus]||derivedStatus)}</span></td>
                    <td>${escapeHtml(room)}</td><td>${escapeHtml(student.block_name||'—')}</td><td>${dateOnly(student.admission_date)}</td><td><span class="hx-badge">${escapeHtml(student.mess_plan||'No plan')}</span></td><td>${escapeHtml(student.local_guardian||student.FatherName||'—')}</td>
                    <td class="ops-actions">
                        <button class="btn btn-secondary" type="button" onclick="hostelManagement.viewStudent('${escapeJs(student.Stud_ID)}')"><i class="ph ph-eye"></i> View</button>
                        <button class="btn btn-secondary" type="button" onclick="hostelManagement.selectStudent('${escapeJs(student.Stud_ID)}')"><i class="ph ph-pencil-simple"></i> Manage</button>
                    </td>
                </tr>
            `;
        }).join('');
        body.querySelectorAll('[data-student-id]').forEach(row=>{
            const select=()=>this.previewStudent(row.dataset.studentId);
            row.addEventListener('click',event=>{if(!event.target.closest('button,a,input,select'))select();});
            row.addEventListener('keydown',event=>{if(event.target===row && ['Enter',' '].includes(event.key)){event.preventDefault();select();}});
        });
        const pager=document.getElementById('hx-directory-pager');
        if(pager){
            pager.innerHTML=`<span>Showing ${start+1}–${Math.min(start+pageSize,students.length)} of ${students.length} students</span><div><button type="button" data-directory-prev ${!start?'disabled':''}>Previous</button><span>${this.directoryPage+1} of ${pageCount}</span><button type="button" data-directory-next ${this.directoryPage>=pageCount-1?'disabled':''}>Next</button></div>`;
            pager.querySelector('[data-directory-prev]').addEventListener('click',()=>{this.directoryPage--;this.renderStudents();});
            pager.querySelector('[data-directory-next]').addEventListener('click',()=>{this.directoryPage++;this.renderStudents();});
        }
    },

    previewStudent(studId) {
        if (!state.students.some(student=>student.Stud_ID===studId)) return;
        state.previewStudentId=studId;
        document.querySelectorAll('#hostel-students-body [data-student-id]').forEach(row=>{
            const selected=row.dataset.studentId===studId;
            row.classList.toggle('is-selected',selected);
            row.setAttribute('aria-selected',String(selected));
        });
        renderHostelPresentation(state);
        const details=document.querySelector('#hx-aside-students details');
        if(details)details.open=true;
    },

    selectStudent(studId) {
        const student = state.students.find((item) => item.Stud_ID === studId);
        if (!student) return;
        setValue('hostel-stud-id', student.Stud_ID);
        setValue('hostel-status', getHostelStatus(student));
        setValue('hostel-name', student.hostel_name);
        setValue('hostel-block', student.block_name);
        setValue('hostel-room', student.room_number);
        setValue('hostel-bed', student.bed_number);
        setValue('hostel-admission-date', normalizeDate(student.admission_date));
        setValue('hostel-checkout-date', normalizeDate(student.checkout_date));
        setValue('hostel-guardian-contact', student.guardian_contact);
        setValue('hostel-local-guardian', student.local_guardian);
        setValue('hostel-warden', student.warden_name);
        setValue('hostel-mess-plan', student.mess_plan);
        setValue('hostel-fee-plan', student.fee_plan_status);
        setValue('hostel-medical', student.medical_notes);
        setValue('hostel-emergency', student.emergency_notes);
        this.updateAllocationOptions(student);
        setText('hostel-form-status', `${student.Stud_Name || studId} selected`);
        this.activateTab('allocation');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    viewStudent(studId) {
        const student = [...state.students,...getActiveHostellers()].find((item) => item.Stud_ID === studId);
        if (!student) {
            showToast('Select a student first', 'error');
            return;
        }
        setText('hostel-drawer-title', student.Stud_Name || student.Stud_ID);
        setText('hostel-drawer-subtitle', `${student.Course || ''} ${student.Section || ''} | ${getHostelStatus(student)}`);
        const rows = [
            ['Student ID', student.Stud_ID],
            ['Parent / Guardian', student.FatherName],
            ['Mobile', student.MobileNumber],
            ['Hostel', student.hostel_name || '--'],
            ['Block', student.block_name || '--'],
            ['Room / Bed', [student.room_number, student.bed_number].filter(Boolean).join(' / ') || '--'],
            ['Warden', student.warden_name || '--'],
            ['Mess Plan', student.mess_plan || '--'],
            ['Admission Date', normalizeDate(student.admission_date) || '--'],
            ['Checkout Date', normalizeDate(student.checkout_date) || '--'],
            ['Medical Notes', student.medical_notes || '--'],
            ['Emergency Notes', student.emergency_notes || '--'],
        ];
        document.getElementById('hostel-detail-grid').innerHTML = rows.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><p>${escapeHtml(value)}</p></div>`).join('');
        this.drawerReturnFocus=document.activeElement;
        const drawer=document.getElementById('hostel-view-drawer');
        drawer?.setAttribute('aria-hidden','false');
        drawer?.classList.add('is-open');
        document.getElementById('hostel-drawer-close')?.focus();
    },

    closeDrawer() {
        document.getElementById('hostel-view-drawer')?.classList.remove('is-open');
        document.getElementById('hostel-view-drawer')?.setAttribute('aria-hidden','true');
        this.drawerReturnFocus?.focus();
    },

    async saveProfile() {
        const studId = getValue('hostel-stud-id');
        if (!studId) return showToast('Select a student first', 'error');
        const duplicate = getValue('hostel-status')==='active' && getActiveHostellers().find((student) => student.Stud_ID !== studId && getHostelStatus(student) === 'active' && sameRoomBed(student));
        if (duplicate) return showToast('This bed is already occupied. Choose another bed.', 'error');
        await apiClient.post('/hostel-management/students', {
            stud_id: studId,
            hostel_status: getValue('hostel-status'),
            hostel_name: getValue('hostel-name'),
            block_name: getValue('hostel-block'),
            room_number: getValue('hostel-room'),
            bed_number: getValue('hostel-bed'),
            admission_date: getValue('hostel-admission-date'),
            checkout_date: getValue('hostel-checkout-date'),
            guardian_contact: getValue('hostel-guardian-contact'),
            local_guardian: getValue('hostel-local-guardian'),
            warden_name: getValue('hostel-warden'),
            mess_plan: getValue('hostel-mess-plan'),
            fee_plan_status: getValue('hostel-fee-plan'),
            medical_notes: getValue('hostel-medical'),
            emergency_notes: getValue('hostel-emergency'),
        });
        await this.refreshAll();
        showToast('Hostel profile saved');
    },

    async saveAttendance() {
        const studId = getValue('hostel-attendance-student');
        if (!studId) return showToast('Select a hosteller', 'error');
        await apiClient.post('/hostel-management/attendance', {
            attendance_date: getValue('hostel-attendance-date'),
            session_name: getValue('hostel-attendance-session'),
            stud_id: studId,
            status: getValue('hostel-attendance-status'),
            note: getValue('hostel-attendance-note'),
        });
        setValue('hostel-attendance-note', '');
        await this.reloadOps('Hostel attendance saved');
    },

    async saveOutpass() {
        const studId = getValue('hostel-outpass-student');
        if (!studId) return showToast('Select a hosteller', 'error');
        await apiClient.post('/hostel-management/outpasses', {
            stud_id: studId,
            outpass_type: getValue('hostel-outpass-type'),
            from_time: getValue('hostel-outpass-from'),
            expected_return: getValue('hostel-outpass-to'),
            reason: getValue('hostel-outpass-reason'),
            status: 'Pending',
        });
        ['hostel-outpass-from', 'hostel-outpass-to', 'hostel-outpass-reason'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Outpass created');
    },

    async saveMess() {
        await apiClient.post('/hostel-management/mess', {
            menu_date: getValue('hostel-mess-date'),
            meal: getValue('hostel-mess-meal'),
            menu_items: getValue('hostel-mess-menu'),
            special_diet_count: Number(getValue('hostel-mess-special') || 0),
            kitchen_note: getValue('hostel-mess-note'),
        });
        ['hostel-mess-menu', 'hostel-mess-note'].forEach((id) => setValue(id, ''));
        setValue('hostel-mess-special', '0');
        await this.reloadOps('Mess menu saved');
    },

    async saveInspection() {
        await apiClient.post('/hostel-management/inspections', {
            inspection_date: getValue('hostel-inspection-date'),
            area: getValue('hostel-inspection-area'),
            status: getValue('hostel-inspection-status'),
            owner_name: getValue('hostel-inspection-owner'),
            observation: getValue('hostel-inspection-note'),
        });
        ['hostel-inspection-area', 'hostel-inspection-owner', 'hostel-inspection-note'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Inspection added');
    },

    async saveVisitor() {
        if (!getValue('hostel-visitor-name')) return showToast('Enter visitor name', 'error');
        await apiClient.post('/hostel-management/visitors', {
            stud_id: getValue('hostel-visitor-student'),
            visitor_name: getValue('hostel-visitor-name'),
            relation_name: getValue('hostel-visitor-relation'),
            mobile_number: getValue('hostel-visitor-mobile'),
            visit_date: getValue('hostel-visitor-date'),
            in_time: getValue('hostel-visitor-in'),
            out_time: getValue('hostel-visitor-out'),
            purpose: getValue('hostel-visitor-purpose'),
            status: getValue('hostel-visitor-status'),
            notes: getValue('hostel-visitor-notes'),
        });
        ['hostel-visitor-name', 'hostel-visitor-relation', 'hostel-visitor-mobile', 'hostel-visitor-in', 'hostel-visitor-out', 'hostel-visitor-purpose', 'hostel-visitor-notes'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Visitor entry saved');
    },

    async saveIncident() {
        await apiClient.post('/hostel-management/incidents', {
            incident_date: getValue('hostel-incident-date'),
            stud_id: getValue('hostel-incident-student'),
            incident_type: getValue('hostel-incident-type'),
            severity: getValue('hostel-incident-severity'),
            status: getValue('hostel-incident-status'),
            action_taken: getValue('hostel-incident-action'),
            reported_by: getValue('hostel-incident-reported'),
            notes: getValue('hostel-incident-notes'),
        });
        ['hostel-incident-action', 'hostel-incident-reported', 'hostel-incident-notes'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Incident added');
    },

    async saveMaintenance() {
        await apiClient.post('/hostel-management/maintenance', {
            complaint_date: getValue('hostel-maintenance-date'),
            area: getValue('hostel-maintenance-area'),
            category: getValue('hostel-maintenance-category'),
            priority: getValue('hostel-maintenance-priority'),
            status: getValue('hostel-maintenance-status'),
            assigned_to: getValue('hostel-maintenance-owner'),
            complaint: getValue('hostel-maintenance-complaint'),
        });
        ['hostel-maintenance-area', 'hostel-maintenance-owner', 'hostel-maintenance-complaint'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Maintenance complaint added');
    },

    async saveInventory() {
        if (!getValue('hostel-inventory-item')) return showToast('Enter item name', 'error');
        await apiClient.post('/hostel-management/inventory', {
            stud_id: getValue('hostel-inventory-student'),
            item_name: getValue('hostel-inventory-item'),
            quantity: Number(getValue('hostel-inventory-qty') || 1),
            condition_status: getValue('hostel-inventory-condition'),
            issue_date: getValue('hostel-inventory-issued'),
            return_date: getValue('hostel-inventory-returned'),
            notes: getValue('hostel-inventory-notes'),
        });
        ['hostel-inventory-item', 'hostel-inventory-returned', 'hostel-inventory-notes'].forEach((id) => setValue(id, ''));
        setValue('hostel-inventory-qty', '1');
        await this.reloadOps('Inventory item saved');
    },

    async saveAnnouncement() {
        if (!getValue('hostel-announcement-title')) return showToast('Enter announcement title', 'error');
        await apiClient.post('/hostel-management/announcements', {
            title: getValue('hostel-announcement-title'),
            audience: getValue('hostel-announcement-audience'),
            publish_date: getValue('hostel-announcement-publish'),
            expiry_date: getValue('hostel-announcement-expiry'),
            message: getValue('hostel-announcement-message'),
            status: getValue('hostel-announcement-status'),
        });
        ['hostel-announcement-title', 'hostel-announcement-expiry', 'hostel-announcement-message'].forEach((id) => setValue(id, ''));
        await this.reloadOps('Announcement saved');
    },

    async checkinVisitor(id) {
        await apiClient.post(`/hostel-management/visitors/${id}/checkin`,{});
        await this.reloadOps('Visitor checked in');
    },

    async checkoutVisitor(id) {
        await apiClient.post(`/hostel-management/visitors/${id}/checkout`,{});
        await this.reloadOps('Visitor checked out');
    },
    async closeEntry(type,id,action) {
        await apiClient.post(`/hostel-management/${type}/${id}/${action}`,{});
        await this.reloadOps('Record updated');
    },
    async updateOutpass(id, status) {
        await apiClient.put(`/hostel-management/outpasses/${id}/status`, { status });
        await this.reloadOps('Outpass updated');
    },

    async updateMaintenance(id, status) {
        await apiClient.put(`/hostel-management/maintenance/${id}/status`, { status });
        await this.reloadOps('Maintenance updated');
    },

    async removeOperation(type, id) {
        const endpoints = {
            attendance: 'attendance',
            outpasses: 'outpasses',
            mess: 'mess',
            inspections: 'inspections',
            visitors: 'visitors',
            incidents: 'incidents',
            maintenance: 'maintenance',
            inventory: 'inventory',
            announcements: 'announcements',
        };
        if (!endpoints[type] || !confirm('Delete this hostel record?')) return;
        await apiClient.delete(`/hostel-management/${endpoints[type]}/${id}`);
        await this.reloadOps('Record deleted');
    },

    async reloadOps(message) {
        await Promise.all([this.loadOperations(),this.loadRoomData()]);
        this.renderAllViews();
        await this.loadActiveRegisterHistory();
        showToast(message);
    },

    renderAllViews() {
        this.populateHostellerSelects();
        this.renderDashboard();
        this.renderRooms();
        this.renderAttendance();
        this.renderOutpass();
        this.renderMess();
        this.renderHealth();
        this.renderInspections();
        this.renderVisitors();
        this.renderIncidents();
        this.renderMaintenance();
        this.renderInventory();
        this.renderAnnouncements();
        this.renderReports();
        if(typeof renderHostelPresentation==='function')renderHostelPresentation(state);
        syncStatusButtons();
    },

    renderDashboard() {
        const hostellers = state.rooms.flatMap(r=>r.students);
        const rooms = buildRoomMap();
        const vacantBeds = state.rooms.reduce((sum, room) => sum + room.vacant_beds.length, 0);
        const pendingOutpass = Number(state.reportTotals.Outpass?.Pending || 0)+Number(state.reportTotals.Outpass?.Approved || 0);
        const healthAlerts = hostellers.filter((student) => student.medical_notes || student.emergency_notes).length;
        setText('hostel-active-kpi', hostellers.length);
        setText('hostel-vacant-kpi', vacantBeds);
        setText('hostel-outpass-kpi', pendingOutpass);
        setText('hostel-health-kpi', healthAlerts);
        const alerts = [];
        state.rooms.filter(r=>r.conflicts).forEach(r=>alerts.push(`Resolve legacy bed conflicts in ${r.hostel_name} / ${r.room_number}.`));
        if(state.overdueOutpasses) alerts.push(`${state.overdueOutpasses} student(s) overdue from an outpass.`);
        const unconfigured=state.rooms.filter(r=>!r.configured).length;
        if(unconfigured) alerts.push(`${unconfigured} occupied room(s) require bed configuration; vacancy excludes these rooms.`);
        if (pendingOutpass) alerts.push(`${pendingOutpass} outpass/leave request needs monitoring.`);
        if (healthAlerts) alerts.push(`${healthAlerts} hosteller profile has medical or emergency notes.`);
        const openMaintenance=Object.entries(state.reportTotals.Maintenance || {}).filter(([status])=>status!=='Resolved').reduce((sum,[,count])=>sum+Number(count),0);
        if(openMaintenance)alerts.push(`${openMaintenance} maintenance complaint(s) still open.`);
        Object.values(rooms).filter((room) => room.configured && room.students.length > room.capacity).forEach((room) => alerts.push(`${room.key} is over capacity.`));
        setList('hostel-alert-list', alerts.map((alert) => `<div class="hostel-list-item"><strong>${escapeHtml(alert)}</strong><span class="ops-stage-pill high">Alert</span></div>`).join(''), 'No hostel alerts from loaded data.');
    },

    renderRooms() {
        const rooms = Object.values(buildRoomMap());
        setHtml('hostel-room-grid', rooms.map((room) => `
            <article class="hostel-mini-card">
                <span>${escapeHtml(room.key)}</span>
                <strong><i class="ph ph-bed"></i> ${escapeHtml(room.room_number)}</strong>
                <p>${room.students.length} occupied / ${room.configured ? room.capacity + ' beds' : 'Setup required'}</p>
                <div class="hx-beds">${room.bed_labels.map(bed=>{const occupied=room.students.some(s=>String(s.bed_number).toLowerCase()===String(bed).toLowerCase());const blocked=room.blocked_beds.includes(bed);return `<span class="hx-bed ${blocked?'blocked':occupied?'occupied':''}" title="${escapeHtml(bed)} — ${blocked?'Blocked':occupied?'Occupied':'Available'}"><i class="ph ph-${blocked?'prohibit':'bed'}"></i><small>${escapeHtml(bed)}</small></span>`;}).join('')}</div>
                <p>${room.configured ? room.vacant_beds.length + ' available · ' + room.blocked_beds.length + ' blocked' : 'Configure actual beds to calculate availability'}</p>
                <button class="btn btn-secondary" data-room-edit="${room.index}">Configure</button>
                ${room.id ? `<button class="btn btn-danger" data-room-delete="${room.index}">Delete room</button>` : ''}
                <details class="hx-room-occupants"><summary>View occupants (${room.students.length})</summary><div class="hostel-list">${room.students.map((student) => `<div class="hostel-list-item"><span>${escapeHtml(student.Stud_Name || student.Stud_ID)}</span><small>${escapeHtml(student.bed_number || 'Bed ?')}</small></div>`).join('') || '<div class="ops-empty">No occupants</div>'}</div></details>
            </article>
        `).join('') || '<div class="ops-empty">Add a room and its bed labels to begin allocation.</div>');
    },

    attendanceDraftKey() {
        return getValue('hostel-attendance-date')+'|'+getValue('hostel-attendance-session');
    },

    renderAttendance() {
        const draft=state.bulkDrafts[this.attendanceDraftKey()] || {};
        const roster=state.rooms.flatMap(room=>room.students);
        setHtml('hostel-bulk-attendance',roster.map(student=>`<tr><td>${escapeHtml(student.Stud_Name || student.stud_id)}</td><td>${escapeHtml([student.hostel_name,student.room_number,student.bed_number].filter(Boolean).join(' / '))}</td><td><select class="ops-select" aria-label="Attendance for ${escapeHtml(student.Stud_Name || student.stud_id)}" data-attendance-student="${escapeHtml(student.stud_id)}"><option value="">Unmarked</option><option>Present</option><option>Absent</option><option>Leave</option><option>Late</option></select></td></tr>`).join('') || '<tr><td colspan="3">No active hostellers.</td></tr>');
        document.querySelectorAll('[data-attendance-student]').forEach(node=>node.value=draft[node.dataset.attendanceStudent] || '');
        setTable('hostel-attendance-body', state.operations.attendance, (entry) => `
            <tr><td>${dateOnly(entry.attendance_date)}</td><td>${escapeHtml(entry.session_name)}</td><td>${escapeHtml(entry.student_name || entry.stud_id)}</td><td><span class="ops-stage-pill">${escapeHtml(entry.status)}</span></td><td>${escapeHtml(entry.note)}</td><td><button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('attendance',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No hostel attendance marked.');
    },

    renderOutpass() {
        setTable('hostel-outpass-body', state.operations.outpasses, (entry) => `
            <tr>
                <td>${escapeHtml(entry.student_name || entry.stud_id)}</td><td>${escapeHtml(entry.outpass_type)}</td><td>${formatDateTime(entry.from_time)}</td><td>${formatDateTime(entry.expected_return)}</td><td><span class="ops-stage-pill">${escapeHtml(entry.status)}</span></td>
                <td class="ops-actions">${({Pending:['Approved','Rejected','Cancelled'],Approved:['Departed','Cancelled'],Departed:['Returned']}[entry.status] || []).map(status=>`<button class="btn btn-secondary" type="button" onclick="hostelManagement.updateOutpass(${entry.id},'${status}')">${escapeHtml(status)}</button>`).join('')}
                ${entry.status === 'Departed' && new Date(entry.expected_return) < new Date() ? '<strong class="ops-stage-pill high">Overdue</strong>' : ''}<button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('outpasses',${entry.id})"><i class="ph ph-trash"></i></button></td>
            </tr>
        `, 6, 'No outpass records.');
    },

    renderMess() {
        setTable('hostel-mess-body', state.operations.mess, (entry) => `
            <tr><td>${dateOnly(entry.menu_date)}</td><td>${escapeHtml(entry.meal)}</td><td>${escapeHtml(entry.menu_items)}</td><td>${escapeHtml(entry.special_diet_count)}</td><td>${escapeHtml(entry.kitchen_note)}</td><td><button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('mess',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No mess menu records.');
    },

    renderHealth() {
        const rows = state.rooms.flatMap(r=>r.students).filter((student) => student.medical_notes || student.emergency_notes || student.guardian_contact);
        setList('hostel-health-list', rows.map((student) => `
            <div class="hostel-list-item"><div><strong>${escapeHtml(student.Stud_Name || student.Stud_ID)}</strong><br><span class="ops-subtle">${escapeHtml(student.medical_notes || student.emergency_notes || 'Guardian: ' + (student.guardian_contact || '--'))}</span></div><a class="btn btn-secondary" href="StudentDetailedView.html?stud_id=${encodeURIComponent(student.Stud_ID||student.stud_id)}&amp;tab=health">Health records</a><button class="btn btn-secondary" type="button" onclick="hostelManagement.viewStudent('${escapeJs(student.Stud_ID)}')">View</button></div>
        `).join(''), 'No health or emergency alerts found.');
    },

    renderInspections() {
        setList('hostel-inspection-list', state.operations.inspections.map((entry) => `
            <div class="hostel-list-item"><div><strong>${escapeHtml(entry.area)} - ${escapeHtml(entry.status)}</strong><br><span class="ops-subtle">${dateOnly(entry.inspection_date)} | ${escapeHtml(entry.owner_name)} | ${escapeHtml(entry.observation)}</span></div><button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('inspections',${entry.id})"><i class="ph ph-trash"></i></button></div>
        `).join(''), 'No inspection records.');
    },

    renderVisitors() {
        setTable('hostel-visitor-body', state.operations.visitors, (entry) => `
            <tr><td>${dateOnly(entry.visit_date)}</td><td><strong>${escapeHtml(entry.visitor_name)}</strong><br><span class="ops-subtle">${escapeHtml(entry.relation_name || entry.mobile_number || '')}</span></td><td>${escapeHtml(entry.student_name || entry.stud_id || 'General')}</td><td>${escapeHtml([entry.in_time, entry.out_time].filter(Boolean).join(' - ') || '--')}</td><td><span class="ops-stage-pill">${escapeHtml(entry.status)}</span></td><td>${String(entry.status).toLowerCase()==='expected' ? `<button class="btn btn-secondary" onclick="hostelManagement.checkinVisitor(${entry.id})">Check in</button>` : ''}${String(entry.status).toLowerCase()==='inside' ? `<button class="btn btn-secondary" onclick="hostelManagement.checkoutVisitor(${entry.id})">Check out</button>` : ''}<button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('visitors',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No visitor entries.');
    },

    renderIncidents() {
        setTable('hostel-incident-body', state.operations.incidents, (entry) => `
            <tr><td>${dateOnly(entry.incident_date)}</td><td>${escapeHtml(entry.student_name || entry.stud_id || '--')}</td><td>${escapeHtml(entry.incident_type)}</td><td><span class="ops-stage-pill high">${escapeHtml(entry.severity)}</span></td><td>${escapeHtml(entry.status)}</td><td>${entry.status!=='Closed' ? `<button class="btn btn-secondary" onclick="hostelManagement.closeEntry('incidents',${entry.id},'close')">Close incident</button>` : ''}<button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('incidents',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No incident records.');
    },

    renderMaintenance() {
        setTable('hostel-maintenance-body', state.operations.maintenance, (entry) => `
            <tr><td>${dateOnly(entry.complaint_date)}</td><td>${escapeHtml(entry.area)}</td><td>${escapeHtml(entry.category)}</td><td><span class="ops-stage-pill">${escapeHtml(entry.priority)}</span></td><td>${escapeHtml(entry.status)}</td><td class="ops-actions">${entry.status==='Open' ? `<button class="btn btn-secondary" type="button" onclick="hostelManagement.updateMaintenance(${entry.id},'In Progress')">Start</button>` : ''}${entry.status!=='Resolved' ? `<button class="btn btn-secondary" type="button" onclick="hostelManagement.updateMaintenance(${entry.id},'Resolved')">Resolve</button>` : `<button class="btn btn-secondary" type="button" onclick="hostelManagement.updateMaintenance(${entry.id},'Open')">Reopen</button>`}<button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('maintenance',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No maintenance complaints.');
    },

    renderInventory() {
        setTable('hostel-inventory-body', state.operations.inventory, (entry) => `
            <tr><td>${escapeHtml(entry.student_name || entry.stud_id || 'General')}</td><td>${escapeHtml(entry.item_name)}</td><td>${escapeHtml(entry.quantity)}</td><td>${escapeHtml(entry.condition_status)}</td><td>${dateOnly(entry.issue_date)}${entry.return_date ? ` - ${dateOnly(entry.return_date)}` : ''}</td><td>${!entry.return_date ? `<button class="btn btn-secondary" onclick="hostelManagement.closeEntry('inventory',${entry.id},'return')">Return item</button>` : ''}<button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('inventory',${entry.id})"><i class="ph ph-trash"></i></button></td></tr>
        `, 6, 'No inventory records.');
    },

    renderAnnouncements() {
        setList('hostel-announcement-list', state.operations.announcements.map((entry) => `
            <div class="hostel-list-item"><div><strong>${escapeHtml(entry.title)}</strong><br><span class="ops-subtle">${dateOnly(entry.publish_date)} | ${escapeHtml(entry.audience)} | ${escapeHtml(entry.message)}</span></div><div class="ops-actions"><span class="ops-stage-pill">${escapeHtml(entry.status==='Active' && entry.publish_date && dateOnly(entry.publish_date)>getTodayIsoDate() ? 'Scheduled' : entry.status==='Active' && entry.expiry_date && dateOnly(entry.expiry_date)<getTodayIsoDate() ? 'Expired' : entry.status)}</span><button class="btn btn-danger" type="button" onclick="hostelManagement.removeOperation('announcements',${entry.id})"><i class="ph ph-trash"></i></button></div></div>
        `).join(''), 'No announcements published.');
    },

    renderReports() {
        const hostellers = state.rooms.flatMap(r=>r.students);
        const reports = [
            ['Hostel Wise', countBy(hostellers, (s) => s.hostel_name || 'Unassigned')],
            ['Block Wise', countBy(hostellers, (s) => s.block_name || 'Unassigned')],
            ['Mess Plan', countBy(hostellers, (s) => s.mess_plan || 'Unspecified')],
            ['Warden Load', countBy(hostellers, (s) => s.warden_name || 'Unassigned')],
            ['Attendance', countBy(state.operations.attendance, (a) => a.status || 'Unmarked')],
            ['Outpass', countBy(state.operations.outpasses, (o) => o.status || 'Pending')],
            ['Visitors', countBy(state.operations.visitors, (v) => v.status || 'Logged')],
            ['Incidents', countBy(state.operations.incidents, (i) => i.severity || 'Unmarked')],
            ['Maintenance', countBy(state.operations.maintenance, (m) => m.status || 'Open')],
            ['Inventory', countBy(state.operations.inventory, (i) => i.condition_status || 'Good')],
            ['Safety', countBy(state.operations.inspections, (i) => i.status || 'Unmarked')],
        ];
        setHtml('hostel-report-grid', reports.map(([title, data]) => `<article class="hostel-mini-card"><span>${escapeHtml(title)}</span><div class="hostel-list">${Object.entries((state.filteredReportTotals || state.reportTotals)[title] || data).map(([label, count]) => `<div class="hostel-list-item"><strong>${escapeHtml(label)}</strong><span>${count}</span></div>`).join('') || '<div class="ops-empty">No data</div>'}</div></article>`).join(''));
    },

    printReport(title, html) {
        const target = document.getElementById('hostel-report-print');
        target.innerHTML = `<h1>${escapeHtml(title)}</h1>${html}`;
        window.print();
    },

    exportCSV() {
        const headers = ['Student ID', 'Student', 'Class', 'Section', 'Status', 'Hostel', 'Block', 'Room', 'Bed', 'Warden', 'Mess Plan', 'Guardian Contact'];
        const rows = state.visibleStudents.map((student) => [
            student.Stud_ID, student.Stud_Name, student.Course, student.Section, getHostelStatus(student), student.hostel_name, student.block_name, student.room_number, student.bed_number, student.warden_name, student.mess_plan, student.guardian_contact,
        ].map((value) => `"${String(/^[\s]*[=+@-]/.test(String(value ?? '')) ? "'"+String(value) : value ?? '').replace(/"/g, '""')}"`));
        downloadText(`hostel-students-${getTodayIsoDate()}.csv`, [headers.join(','), ...rows.map((row) => row.join(','))].join('\n'), 'text/csv');
        showToast('Hostel CSV exported');
    },

    clearFilters() {
        ['hostel-search', 'hostel-course', 'hostel-section', 'hostel-student-filter', 'hostel-status-filter'].forEach((id) => setValue(id, ''));
        this.reloadDirectory().catch(error=>setText('hostel-operation-status',error.message));
    },

    resetForm() {
        ['hostel-stud-id', 'hostel-name', 'hostel-block', 'hostel-room', 'hostel-bed', 'hostel-admission-date', 'hostel-checkout-date', 'hostel-guardian-contact', 'hostel-local-guardian', 'hostel-warden', 'hostel-mess-plan', 'hostel-fee-plan', 'hostel-medical', 'hostel-emergency'].forEach((id) => setValue(id, ''));
        setValue('hostel-status', 'active');
        this.updateAllocationOptions({});
        setText('hostel-form-status', 'No student selected');
    },
};

function getActiveHostellers() {
    return state.rooms.length ? state.rooms.flatMap(room=>room.students) : state.students.filter((student) => getHostelStatus(student) === 'active');
}

function getHostelStatus(student) {
    return student.hostel_status || (Number(student.Hostler || 0) === 1 ? 'active' : 'day_scholar');
}

function sameRoomBed(student) {
    return (student.hostel_name || '') === getValue('hostel-name')
        && (student.block_name || '') === getValue('hostel-block')
        && (student.room_number || '') === getValue('hostel-room')
        && (student.bed_number || '') === getValue('hostel-bed')
        && getValue('hostel-room')
        && getValue('hostel-bed');
}

function buildRoomMap() {
    return Object.fromEntries(state.rooms.map((room,index)=>[index,{
        ...room,index,key:[room.hostel_name,room.block_name,room.room_number].filter(Boolean).join(' / '),capacity:room.bed_labels.length
    }]));
}

function countBy(rows, getter) {
    return rows.reduce((acc, row) => {
        const label = getter(row) || 'Unspecified';
        acc[label] = (acc[label] || 0) + 1;
        return acc;
    }, {});
}

function setHtml(id, html) {
    const node = document.getElementById(id);
    if (node) node.innerHTML = html;
}

function setTable(id, rows, renderer, colspan, empty) {
    setHtml(id, rows.length ? rows.map(renderer).join('') : `<tr><td colspan="${colspan}" class="ops-empty">${escapeHtml(empty)}</td></tr>`);
}

function setList(id, html, empty) {
    setHtml(id, html || `<div class="ops-empty">${escapeHtml(empty)}</div>`);
}

function downloadText(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function setValue(id, value) {
    const node = document.getElementById(id);
    if (node) node.value = value || '';
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = String(value ?? '');
}

function normalizeDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : '';
}

function dateOnly(value) {
    return String(value || '').slice(0, 10) || '--';
}

function formatDateTime(value) {
    return String(value || '').replace('T', ' ').slice(0, 16) || '--';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJs(value) {
    return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function fillSelect(id, values, placeholder, selectedValue = '') {
    const node = document.getElementById(id);
    if (!node) return;
    const normalized = Array.from(new Set((values || []).filter(Boolean)));
    node.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>${normalized.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`;
    node.value = normalized.includes(selectedValue) ? selectedValue : '';
}

const pendingActions = new Map();
function syncStatusButtons() {
    document.querySelectorAll('button[onclick]').forEach(button=>{
        const match=(button.getAttribute('onclick') || '').match(/^hostelManagement\.(updateMaintenance|updateOutpass)\((\d+),/);
        if(match)button.disabled=pendingActions.has(match[1]+':'+match[2]);
    });
}

for (const [key, method] of Object.entries(hostelManagement)) {
    if (method.constructor.name === 'AsyncFunction' && (key==='init' || key.startsWith('save') || ['checkinVisitor','checkoutVisitor','closeEntry','updateOutpass','updateMaintenance','removeOperation'].includes(key))) {
        hostelManagement[key] = async function(...args) {
            const action=key+':'+String(args[0] ?? '');
            if (key==='updateMaintenance' || key==='updateOutpass') {
                while(pendingActions.has(action)) await pendingActions.get(action);
            } else if(pendingActions.has(action)) return;
            let release;
            pendingActions.set(action,new Promise(resolve=>{release=resolve;}));
            syncStatusButtons();
            const buttons={saveProfile:'hostel-save-btn',saveAttendance:'hostel-attendance-save',saveOutpass:'hostel-outpass-save',saveMess:'hostel-mess-save',saveInspection:'hostel-inspection-save',saveVisitor:'hostel-visitor-save',saveIncident:'hostel-incident-save',saveMaintenance:'hostel-maintenance-save',saveInventory:'hostel-inventory-save',saveAnnouncement:'hostel-announcement-save'};
            const button=document.getElementById(buttons[key]);if(button)button.disabled=true;
            setText('hostel-operation-status','');
            try { return await method.apply(this,args); }
            catch(error) { setText('hostel-operation-status',error.message || 'Operation failed. Please try again.'); }
            finally {
                pendingActions.delete(action); release(); syncStatusButtons(); if(button)button.disabled=false;
                if(key==='init'){
                    document.querySelector('main')?.removeAttribute('inert');
                    document.querySelector('main')?.setAttribute('aria-busy','false');
                    const loading=document.getElementById('hostel-loading');if(loading)loading.hidden=true;
                }
            }
        };
    }
}
window.hostelManagement = hostelManagement;
