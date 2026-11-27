import {installLeaveUsability} from './faculty-leaves-usability.mjs';
import { apiClient, showToast } from './common/common.js';

let leaveUsability;
let submissionKey=crypto.randomUUID();
const state = {
    user: null,
    leaveStatuses: [],
    faculty: [],
    leaveTypes: [],
    leaveTypeConfigs: [],
};

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[char]));
}

function pill(status) {
    const key = String(status || '').toLowerCase().replaceAll(' ', '-');
    return `<span class="faculty-pill ${key}">${escapeHtml(status || '-')}</span>`;
}

function facultyOptions(emptyLabel = 'Select Faculty') {
    return `<option value="">${emptyLabel}</option>${state.faculty.map((row) => `<option value="${escapeHtml(row.Facultyid)}">${escapeHtml(row.FullName || row.Facultyid)} (${escapeHtml(row.Facultyid)})</option>`).join('')}`;
}

function leaveTypeOptions(emptyLabel = '') {
    const prefix = emptyLabel ? `<option value="">${emptyLabel}</option>` : '';
    return `${prefix}${state.leaveTypes.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
}

async function loadMeta() {
    const prior=state.user?Object.fromEntries([...document.querySelectorAll('input[id],select[id],textarea[id]')].map(field=>[field.id,field.value])):null;
    const meta = await apiClient.get('/faculty-hrm/meta');
    state.user = meta.user || {};state.academicYear=meta.academic_year||'';
    state.leaveStatuses = meta.leave_statuses || [];
    state.faculty = meta.faculty || [];
    state.leaveTypes = meta.leave_types || [];
    state.leaveTypeConfigs = meta.leave_type_configs || [];

    document.getElementById('fl-faculty').innerHTML = facultyOptions();
    document.getElementById('lsa-faculty').innerHTML = facultyOptions();
    document.getElementById('fl-type').innerHTML = leaveTypeOptions();
    document.getElementById('lsa-type').innerHTML = leaveTypeOptions('Select Leave Type');
    document.getElementById('leave-type-options').innerHTML = state.leaveTypes.map((item) => `<option value="${escapeHtml(item)}"></option>`).join('');
    document.getElementById('fl-status-filter').innerHTML = `<option value="">All Statuses</option>${state.leaveStatuses.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
    document.getElementById('fl-from').value = meta.today || new Date().toISOString().slice(0, 10);
    document.getElementById('fl-to').value = meta.today || new Date().toISOString().slice(0, 10);
    document.getElementById('fh-date').value = meta.today || new Date().toISOString().slice(0, 10);
    document.getElementById('lsa-year').value = meta.academic_year || '';
    document.getElementById('lsa-from').value = meta.today || new Date().toISOString().slice(0, 10);
    if(prior)for(const [id,value]of Object.entries(prior)){const field=document.getElementById(id);if(field&&(field.tagName!=='SELECT'||[...field.options].some(option=>option.value===value)))field.value=value;}
    leaveUsability?.loaded('meta');
}

async function loadConfig() {
    const result = await apiClient.get('/faculty-hrm/leaves/config');
    state.leaveTypeConfigs = result.leave_types || [];
    state.leaveTypes = state.leaveTypeConfigs.filter((row) => Number(row.Active) === 1).map((row) => row.LeaveType);
    document.getElementById('fl-type').innerHTML = leaveTypeOptions();
    document.getElementById('lsa-type').innerHTML = leaveTypeOptions('Select Leave Type');
    document.getElementById('leave-type-options').innerHTML = state.leaveTypeConfigs.map((row) => `<option value="${escapeHtml(row.LeaveType)}"></option>`).join('');
    renderLeaveTypes(state.leaveTypeConfigs);
    renderSpecialAllotments(result.special_allotments || []);
}

function renderLeaveTypes(rows) {
    document.getElementById('lc-types-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.LeaveType)}</strong><br><small>${escapeHtml(row.Description || '-')}</small></td>
            <td>${Number(row.DefaultDays || 0)}</td>
            <td>
                ${Number(row.IsPaid) ? 'Paid' : 'Unpaid'}<br>
                <small>${Number(row.CarryForward) ? 'Carry forward' : 'No carry'} | ${Number(row.RequiresApproval) ? 'Approval' : 'Auto'}</small>
            </td>
            <td>${pill(Number(row.Active) ? 'Active' : 'Inactive')}</td>
            <td><button class="faculty-button secondary lc-edit-btn" type="button" data-leave-type="${escapeHtml(row.LeaveType)}"><i class="ph ph-pencil-simple"></i></button></td>
        </tr>
    `).join('') : `<tr><td colspan="5" class="faculty-empty">No leave types configured.</td></tr>`;
    document.querySelectorAll('.lc-edit-btn').forEach((button) => {
        button.addEventListener('click', () => fillLeaveTypeForm(button.dataset.leaveType));
    });
}

function renderSpecialAllotments(rows) {
    document.getElementById('lsa-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.FacultyName || row.FacultyID)}</strong><br><small>${escapeHtml(row.FacultyID || '')}</small></td>
            <td>${escapeHtml(row.LeaveType || '-')}<br><small>${escapeHtml(row.AcademicYear || '-')}</small></td>
            <td>${Number(row.AllottedDays || 0)}</td>
            <td>${escapeHtml(row.ValidFrom || 'No start restriction')}<br><small>${escapeHtml(row.ValidTo || 'No expiry')} ${row.ValidTo&&String(row.ValidTo).slice(0,10)<new Date().toLocaleDateString('en-CA')?'· Expired':''}</small></td>
            <td>${escapeHtml(row.Reason || '-')}<details><summary>Decision history</summary><small>Submitted: ${escapeHtml(row.AppliedOn||row.CreatedOn||'Not supplied')} · Decision: ${escapeHtml(row.DecisionOn||'Not yet recorded')} · Approver: ${escapeHtml(row.ApproverID||'Not recorded')}</small><p>${escapeHtml(row.ApproverNote||'No decision note')}</p></details></td>
        </tr>
    `).join('') : `<tr><td colspan="5" class="faculty-empty">No special faculty leave configured.</td></tr>`;
}

function fillLeaveTypeForm(leaveType) {
    const row = state.leaveTypeConfigs.find((item) => item.LeaveType === leaveType);
    if (!row) return;
    document.getElementById('lc-type-name').value = row.LeaveType || '';
    document.getElementById('lc-default-days').value = Number(row.DefaultDays || 0);
    document.getElementById('lc-description').value = row.Description || '';
    document.getElementById('lc-active').value = Number(row.Active) ? 'true' : 'false';
    document.getElementById('lc-paid').checked = Boolean(Number(row.IsPaid));
    document.getElementById('lc-carry').checked = Boolean(Number(row.CarryForward));
    document.getElementById('lc-approval').checked = Boolean(Number(row.RequiresApproval));
}

function decisionActions(row) {
    const status = String(row.Status || '').toLowerCase();
    if(row.CanRespond)return `<button class="faculty-button fl-decision" data-id="${row.id}" data-status="Respond">Respond to clarification</button>`;
    if(row.CanDecide===false&&!row.CanCancel)return '<span class="faculty-mini-chip muted">View only</span>';
    if (!(state.user?.role === 'admin' || state.user?.role === 'faculty')) return '-';
    if (status === 'pending') {
        return `<div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button ${row.CanDecide===false?'hidden':''} class="faculty-button secondary fl-decision" data-id="${row.id}" data-status="Approved">Approve</button>
            <button ${row.CanDecide===false?'hidden':''} class="faculty-button warning fl-decision" data-id="${row.id}" data-status="Rejected">Reject</button>
            <button ${row.CanDecide===false?'hidden':''} class="faculty-button fl-decision" data-id="${row.id}" data-status="Clarification">Clarify</button>
            <button ${row.CanCancel===false?'hidden':''} class="faculty-button fl-decision" data-id="${row.id}" data-status="Cancelled">Cancel</button>
        </div>`;
    }
    if (status === 'approved') {
        return `<button class="faculty-button warning fl-decision" data-id="${row.id}" data-status="Cancelled">Cancel Approved Leave</button>`;
    }
    return '<span class="faculty-mini-chip muted">No action</span>';
}

let applicationRequest=0;
async function loadApplications() {
    const request=++applicationRequest;
    const params=new URLSearchParams({page:String(state.serverPage||1),page_size:String(document.getElementById('flw-size')?.value||10),sort:document.getElementById('flw-sort')?.value||'recent'});
    for(const [key,id]of [['status','fl-status-filter'],['search','flu-search'],['department','flu-department'],['designation','flu-designation'],['leave_type','flw-type'],['from_date','flw-from'],['to_date','flw-to'],['academic_year','flw-year']]){const value=document.getElementById(id)?.value;if(value)params.set(key,value);}
    if(state.activeTab==='approvals')params.set('queue','true');
    const result = await apiClient.get('/faculty-hrm/leaves/applications?'+params);
    if(request!==applicationRequest)return;
    state.serverTotal=result.total;state.serverSummary=result.summary;state.serverPage=result.page||1;
    const rows = result.applications || [];state.applications=rows;
    document.getElementById('fl-applications-body').innerHTML = rows.length ? rows.map((row) => `
        <tr data-application-id="${row.id}">
            <td>${escapeHtml(row.FacultyName || row.FacultyID || '-')}</td>
            <td>${escapeHtml(row.LeaveType || '-')}</td>
            <td>${escapeHtml(row.FromDate || '-')}<br><small>${escapeHtml(row.ToDate || '-')}</small></td>
            <td>${escapeHtml(row.TotalDays || 0)}<br><small>${escapeHtml(row.SessionMode || '-')}</small></td>
            <td>${pill(row.Status)}</td>
            <td>${escapeHtml(row.Reason || '-')}</td>
            <td>${decisionActions(row)}</td>
        </tr>
    `).join('') : `<tr><td colspan="7" class="faculty-empty">No leave applications found.</td></tr>`;

    document.querySelectorAll('#fl-applications-body button[data-id]').forEach((button) => {
        button.addEventListener('click', () => safeAction(button,async () => {
            const application=state.applications.find(row=>String(row.id)===button.dataset.id);
            const note=await leaveUsability.review(application,button.dataset.status);if(note===null)return;
            if(button.dataset.status==='Respond')await apiClient.post(`/faculty-hrm/leaves/applications/${button.dataset.id}/respond`,{reason:note});
            else await apiClient.put(`/faculty-hrm/leaves/applications/${button.dataset.id}`, { status: button.dataset.status,approver_note:note,expected_revision:application.Revision??0 });
            showToast(`Application ${button.dataset.status.toLowerCase()}.`);
            await Promise.all([loadApplications(), loadBalances()]);
        }));
    });
    leaveUsability?.loaded('applications');
}

let balanceRequest=0;
async function loadBalances() {
    const request=++balanceRequest;
    const year=document.getElementById('flw-year')?.value;
    const params=new URLSearchParams({page:state.balancePage||1,page_size:50});
    for(const [key,id]of [['academic_year','flw-year'],['search','flu-search'],['department','flu-department'],['designation','flu-designation'],['leave_type','flw-type']])if(document.getElementById(id)?.value)params.set(key,document.getElementById(id).value);
    const result = await apiClient.get('/faculty-hrm/leaves/balances?'+params);
    if(request!==balanceRequest)return;
    state.balanceTotal=result.total;state.balancePage=result.page||1;state.balanceSummary=result.summary;
    const rows = result.balances || [];state.balances=rows;
    document.getElementById('fl-balances-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td><strong>${escapeHtml(row.faculty_name || row.faculty_id)}</strong><br><small>${escapeHtml(row.department || '-')} | ${escapeHtml(row.designation || '-')}</small></td>
            <td colspan="3">
                <div class="leave-balance-chip-row">
                    ${(row.leave_balances || []).map((item) => `
                        <span class="leave-balance-chip">
                            <strong>${escapeHtml(item.leave_type)}</strong>
                            A:${Number(item.allotted || 0)} U:${Number(item.used || 0)} B:${Number(item.balance || 0)}
                            ${Number(item.special_allotted || 0) ? `<em>+${Number(item.special_allotted)} special</em>` : ''}
                        </span>
                    `).join('')}
                </div>
            </td>
        </tr>
    `).join('') : `<tr><td colspan="4" class="faculty-empty">No leave balance data found.</td></tr>`;
    leaveUsability?.loaded('balances');
}

async function loadHolidays() {
    const result = await apiClient.get('/faculty-hrm/holidays');
    const rows = result.holidays || [];state.holidays=rows;
    document.getElementById('fh-body').innerHTML = rows.length ? rows.map((row) => `
        <tr>
            <td>${escapeHtml(row.HolidayDate || '-')}</td>
            <td>${escapeHtml(row.Title || '-')}</td>
            <td>${escapeHtml(row.HolidayType || '-')}</td>
            <td>${escapeHtml(row.AppliesTo || '-')}</td>
            <td>${escapeHtml(row.Remarks || '-')}</td>
        </tr>
    `).join('') : `<tr><td colspan="5" class="faculty-empty">No faculty holidays found.</td></tr>`;
    leaveUsability?.loaded('holidays');
}

async function createLeaveApplication() {
    const from=document.getElementById('fl-from').value,to=document.getElementById('fl-to').value;
    if(!from||!to||from>to){showToast('Choose a valid leave date range; end date must be on or after start date.','error');return;}

    if (!document.getElementById('fl-faculty').value) {
        showToast('Select a faculty member first.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/leaves/applications', {
        client_key:submissionKey,
        academic_year:document.getElementById('flw-year')?.value||state.academicYear,
        faculty_id: document.getElementById('fl-faculty').value,
        leave_type: document.getElementById('fl-type').value,
        from_date: document.getElementById('fl-from').value,
        to_date: document.getElementById('fl-to').value,
        session_mode: document.getElementById('fl-session').value,
        reason: document.getElementById('fl-reason').value,
    });
    submissionKey=crypto.randomUUID();
    document.getElementById('flw-application')?.close();
    showToast('Leave application submitted.');
    document.getElementById('fl-reason').value = '';
    await Promise.all([loadApplications(), loadBalances()]);
}

async function createHoliday() {
    if (!document.getElementById('fh-date').value || !document.getElementById('fh-title').value.trim()) {
        showToast('Enter holiday date and title.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/holidays', {
        holiday_date: document.getElementById('fh-date').value,
        title: document.getElementById('fh-title').value,
        holiday_type: document.getElementById('fh-type').value,
        applies_to: document.getElementById('fh-applies').value,
        remarks: document.getElementById('fh-remarks').value,
    });
    showToast('Holiday saved.');
    document.getElementById('fh-title').value = '';
    document.getElementById('fh-remarks').value = '';
    await loadHolidays();
}

async function saveLeaveTypeConfig() {
    if(!document.getElementById('lc-default-days').checkValidity()){document.getElementById('lc-default-days').reportValidity();return;}
    const leaveType = document.getElementById('lc-type-name').value.trim();
    if (!leaveType) {
        showToast('Enter leave type name.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/leaves/config/types', {
        leave_type: leaveType,
        default_days: Number(document.getElementById('lc-default-days').value || 0),
        description: document.getElementById('lc-description').value.trim() || null,
        active: document.getElementById('lc-active').value === 'true',
        is_paid: document.getElementById('lc-paid').checked,
        carry_forward: document.getElementById('lc-carry').checked,
        requires_approval: document.getElementById('lc-approval').checked,
    });
    showToast('Leave type configuration saved.');
    document.getElementById('lc-type-name').value = '';
    document.getElementById('lc-default-days').value = '0';
    document.getElementById('lc-description').value = '';
    document.getElementById('lc-active').value = 'true';
    document.getElementById('lc-paid').checked = true;
    document.getElementById('lc-carry').checked = false;
    document.getElementById('lc-approval').checked = true;
    await Promise.all([loadMeta(), loadConfig(), loadBalances()]);
}

async function saveSpecialLeaveAllotment() {
    const from=document.getElementById('lsa-from').value,to=document.getElementById('lsa-to').value;
    if(from&&to&&from>to){showToast('Special leave validity end must be on or after its start.','error');return;}
    if(!document.getElementById('lsa-days').checkValidity()){document.getElementById('lsa-days').reportValidity();return;}

    const facultyId = document.getElementById('lsa-faculty').value;
    const leaveType = document.getElementById('lsa-type').value;
    if (!facultyId || !leaveType) {
        showToast('Select faculty and leave type.', 'error');
        return;
    }
    await apiClient.post('/faculty-hrm/leaves/config/allotments', {
        faculty_id: facultyId,
        leave_type: leaveType,
        academic_year: document.getElementById('lsa-year').value.trim() || null,
        allotted_days: Number(document.getElementById('lsa-days').value || 0),
        valid_from: document.getElementById('lsa-from').value || null,
        valid_to: document.getElementById('lsa-to').value || null,
        reason: document.getElementById('lsa-reason').value.trim() || null,
    });
    showToast('Special faculty leave saved.');
    document.getElementById('lsa-days').value = '1';
    document.getElementById('lsa-reason').value = '';
    await Promise.all([loadConfig(), loadBalances()]);
}

async function init() {
    await loadMeta();
    document.getElementById('fl-submit-btn').addEventListener('click',event=>safeAction(event.currentTarget,createLeaveApplication));
    document.getElementById('fh-save-btn').addEventListener('click',event=>safeAction(event.currentTarget,createHoliday));
    document.getElementById('lc-save-type-btn').addEventListener('click',event=>safeAction(event.currentTarget,saveLeaveTypeConfig));
    document.getElementById('lsa-save-btn').addEventListener('click',event=>safeAction(event.currentTarget,saveSpecialLeaveAllotment));
    document.getElementById('fl-config-refresh-btn').addEventListener('click', event=>safeAction(event.currentTarget,()=>Promise.all([loadMeta(),loadConfig(),loadBalances()])));
    await Promise.all([loadConfig(), loadApplications(), loadBalances(), loadHolidays()]);leaveUsability?.resetDraft();
}

leaveUsability=installLeaveUsability({state,escapeHtml,loadApplications,loadBalances,apiClient});
init().catch((error) => showToast(error.message || 'Failed to load faculty leave page.', 'error'));

async function safeAction(button,action){if(button.disabled)return;button.disabled=true;try{await action();}catch(error){leaveUsability?.error('Operation failed; draft retained. Use Refresh records or retry the save. '+error.message);if(![...document.querySelectorAll('#toast-container .toast.error')].some(toast=>toast.textContent===error.message))showToast(error.message||'Unable to save leave changes. Please retry.','error');}finally{button.disabled=false;}}
