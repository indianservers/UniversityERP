import { apiClient, API_BASE, parseResponsePayload, getSchoolProfileCached } from './common/common.js';
import { mountCampusMasters } from './common/campus-masters.js';

document.addEventListener('DOMContentLoaded', () => {
    adminEngine.init();
    getSchoolProfileCached().then(profile => {
        document.getElementById('school-promotion-link').hidden = profile?.institution_profile !== 'school';
    }).catch(() => {});
});
window.addEventListener('erp-sample-data-changed',async()=>{
    await Promise.all([adminEngine.fetchData('courses'),adminEngine.fetchData('sections')]);
    await Promise.allSettled([
        adminEngine.renderCard('course-container','courses','ph-books'),
        adminEngine.renderCard('section-container','sections','ph-list-bullets'),
        adminEngine.populateDangerZoneCourses(),
        ...Object.values(adminEngine.masterViews||{}).map(async pending=>(await pending)?.refresh())
    ]);
});

const adminEngine = {
    schemas: {
        "courses": { key: "courses", label: "Classes / Courses", addLabel: "Add Class or Course", description: "Create and manage classes or courses (e.g., I Class, II Class, Degree).", map: [{"name": "Course", "type": "text"}], title_col: "Course" },
        "sections": { key: "sections", label: "Sections", addLabel: "Add Section", description: "Create and manage sections for each class (e.g., A, B, C).", map: [{"name": "Section", "type": "text"}, {"name": "Course", "type": "select", "source": "courses"}], title_col: "Section", parent_col: "Course" },
        "academicyears": { key: "academicyears", label: "Academic Years", map: [{"name": "AcademicYears", "type": "text"}], title_col: "AcademicYears" },
        "semesters": { key: "semesters", label: "Semesters", map: [{"name": "Course", "type": "select", "source": "courses"}, {"name": "Semester", "type": "text"}], title_col: "Semester", parent_col: "Course" },
        "batches": { key: "batches", label: "Batches", map: [{"name": "Batch", "type": "text"}], title_col: "Batch" },
        "publishers": { key: "publishers", label: "Publishers", map: [{"name": "Publisher", "type": "text"}], title_col: "Publisher" },
        "rackno": { key: "rackno", label: "Rack No", map: [{"name": "RackNo", "type": "text"}], title_col: "RackNo" },
        "rowno": { key: "rowno", label: "Row No", map: [{"name": "RowNo", "type": "text"}], title_col: "RowNo" },
        "categories": { key: "categories", label: "Categories", map: [{"name": "Catogery", "type": "text"}], title_col: "Catogery" },
        "subcat": { key: "subcat", label: "Sub Categories", map: [{"name": "Category", "type": "select", "source": "categories", sourceKey: "Catogery"}, {"name": "SubCategery", "type": "text"}], title_col: "SubCategery", parent_col: "Category" },
        "religion": { key: "religion", label: "Religion", map: [{"name": "Religion", "type": "text"}], title_col: "Religion" },
        "seattype": { key: "seattype", label: "Seat Types", map: [{"name": "Seattype", "type": "text"}], title_col: "Seattype" },
        "shifts": { key: "shifts", label: "Shifts", map: [{"name": "Seattype", "type": "text"}], title_col: "Seattype" },
        "medium": { key: "medium", label: "Medium", map: [{"name": "Medium", "type": "text"}], title_col: "Medium" },
        "mothertongue": { key: "mothertongue", label: "Mother Tongue", map: [{"name": "MT", "type": "text"}], title_col: "MT" },
        "firstlanguage": { key: "firstlanguage", label: "First Language", map: [{"name": "FL", "type": "text"}], title_col: "FL" },
        "secondlanguage": { key: "secondlanguage", label: "Second Language", map: [{"name": "SL", "type": "text"}], title_col: "SL" },
        "nationality": { key: "nationality", label: "Nationality", map: [{"name": "Nation", "type": "text"}], title_col: "Nation" },
        "departments": { key: "departments", label: "Departments", map: [{"name": "department", "type": "text"}], title_col: "department" },
        "banks": { key: "banks", label: "Banks", map: [{"name": "Bank", "type": "text"}], title_col: "Bank" },
        "attended_exams": { key: "attended_exams", label: "Attended Exams", map: [{"name": "Attended_Exam", "type": "text"}], title_col: "Attended_Exam" },
        "misc_groups": { key: "misc_groups", label: "Misc Fee Groups", map: [{"name": "id", "type": "text"}], title_col: "id" },
        "misc_subgroups": { key: "misc_subgroups", label: "Misc Fee SubGroups", map: [{"name": "Group", "type": "select", "source": "misc_groups", sourceKey: "id"}, {"name": "SubGroup", "type": "text"}, {"name": "Amount", "type": "number"}], title_col: "SubGroup", parent_col: "Group" }
    },
    
    globalDataStore: {},

    escapeHtml: function(value) {
        return String(value ?? '').replace(/[&<>"']/g, (char) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[char]));
    },

    getAcademicYearRows: function() {
        return (this.globalDataStore['academicyears'] || [])
            .map((row) => String(row.AcademicYears || '').trim())
            .filter(Boolean);
    },

    setCurrentYearUi: function(value, tone = '') {
        const badge = document.getElementById('current-academic-year-badge');
        const note = document.getElementById('current-academic-year-note');
        if (badge) badge.textContent = value ? `Current: ${value}` : 'Not set';
        if (note) {
            note.className = `current-year-note ${tone}`.trim();
        }
    },

    init: async function() {
        this.setupTabs();
        this.setupSchoolProfileForm();
        const initialTab = this.getInitialTabFromUrl() || 'course-section';
        this.activateTab(initialTab);
        this.ensureInitialTabVisible(initialTab);
        this.showLoader();
        await Promise.all([
            this.fetchData("courses"), 
            this.fetchData("categories"),
            this.fetchData("misc_groups"),
            this.fetchData("academicyears")
        ]);

        await Promise.allSettled([
            this.renderCard("course-container", "courses", "ph-books"),
            this.renderCard("section-container", "sections", "ph-list-bullets"),
            this.renderCard("academic-year-container", "academicyears", "ph-calendar"),
            this.renderCard("semesters-container", "semesters", "ph-calendar-check"),
            this.renderCard("batches-container", "batches", "ph-users-three"),
            this.renderCard("attended-exams-container", "attended_exams", "ph-exam"),
            this.renderCard("nationality-container", "nationality", "ph-flag"),
            this.renderCard("religion-container", "religion", "ph-pray"),
            this.renderCard("mothertongue-container", "mothertongue", "ph-chat-circle"),
            this.renderCard("firstlanguage-container", "firstlanguage", "ph-translate"),
            this.renderCard("secondlanguage-container", "secondlanguage", "ph-translate"),
            this.renderCard("medium-container", "medium", "ph-chalkboard-teacher"),
            this.renderCard("category-container", "categories", "ph-tag"),
            this.renderCard("subcat-container", "subcat", "ph-tag-chevron"),
            this.renderCard("seattype-container", "seattype", "ph-armchair"),
            this.renderCard("shifts-container", "shifts", "ph-clock"),
            this.renderCard("banks-container", "banks", "ph-bank"),
            this.renderCard("misc-groups-container", "misc_groups", "ph-coins"),
            this.renderCard("misc-subgroups-container", "misc_subgroups", "ph-coin-vertical"),
            this.renderCard("departments-container", "departments", "ph-buildings")
        ]).then((results) => {
            results.forEach((result) => {
                if (result.status === "rejected") {
                    console.error("Administration card render failed:", result.reason);
                }
            });
        });

        await this.loadCurrentAcademicYear();
        await this.loadSchoolProfile();
        await this.populateDangerZoneCourses();
        this.applyInitialTabFromUrl();
        this.ensureInitialTabVisible(initialTab);
        this.hideLoader();
        setTimeout(() => this.ensureInitialTabVisible(initialTab), 0);
        setTimeout(() => this.logAdministrationVisibility(initialTab), 250);
    },

    setupTabs: function() {
        const tabs = document.querySelectorAll('.tab-btn[data-target]');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.activateTab(tab.getAttribute('data-target'));
            });
        });
    },

    activateTab: function(targetId) {
        document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        const tab = document.querySelector(`.tab-btn[data-target="${targetId}"]`);
        const pane = document.getElementById(targetId);
        if (tab) tab.classList.add('active');
        if (pane) pane.classList.add('active');
        if(targetId==='library-tab' || targetId==='hostel-tab') {
            this.masterViews ||= {};
            if(!this.masterViews[targetId]) {
                const module=targetId==='library-tab'?'library':'hostel';
                this.masterViews[targetId]=mountCampusMasters(document.getElementById('admin-'+module+'-masters'),module).catch(error=>{
                    this.masterViews[targetId]=null;
                    document.getElementById('admin-'+module+'-masters').textContent='Unable to load setup: '+error.message;
                });
            }
        }

    },

    applyInitialTabFromUrl: function() {
        const tab = this.getInitialTabFromUrl();
        if (tab) {
            this.activateTab(tab);
        }
    },

    getInitialTabFromUrl: function() {
        const params = new URLSearchParams(window.location.search);
        const tab = params.get('tab');
        if (tab && document.getElementById(tab)) {
            return tab;
        }
        return '';
    },

    ensureInitialTabVisible: function(targetId = 'course-section') {
        const pane = document.getElementById(targetId);
        const tab = document.querySelector(`.tab-btn[data-target="${targetId}"]`);
        const sidebar = document.getElementById('adminSidebar');
        const content = document.getElementById('adminContent');

        if (sidebar) {
            sidebar.hidden = false;
            sidebar.removeAttribute('aria-hidden');
        }
        if (content) {
            content.hidden = false;
            content.removeAttribute('aria-hidden');
        }
        if (tab) {
            tab.hidden = false;
            tab.removeAttribute('aria-hidden');
            tab.classList.add('active');
        }
        if (pane) {
            pane.hidden = false;
            pane.removeAttribute('aria-hidden');
            pane.classList.add('active');
        }

        if (targetId === 'course-section') {
            ['courseComponentsAnchor', 'course-container', 'section-container'].forEach((id) => {
                const element = document.getElementById(id);
                if (!element) return;
                element.hidden = false;
                element.removeAttribute('aria-hidden');
            });
        }
    },

    logAdministrationVisibility: function(targetId = 'course-section') {
        const describe = (id) => {
            const element = document.getElementById(id);
            if (!element) return { id, exists: false };
            const style = window.getComputedStyle(element);
            return {
                id,
                exists: true,
                classes: element.className,
                childCount: element.children.length,
                display: style.display,
                visibility: style.visibility,
                opacity: style.opacity,
                hidden: element.hidden,
                height: element.offsetHeight,
                width: element.offsetWidth
            };
        };
        console.info('Administration visibility check', {
            targetId,
            path: window.location.pathname,
            query: window.location.search,
            loaderHidden: document.getElementById('admin-loader')?.classList.contains('hidden') ?? false,
            activeTabs: Array.from(document.querySelectorAll('.tab-btn.active')).map((tab) => tab.getAttribute('data-target')),
            elements: [
                describe('adminSidebar'),
                describe('adminContent'),
                describe('course-section'),
                describe('courseComponentsAnchor'),
                describe('course-container'),
                describe('section-container')
            ]
        });
    },

    showLoader: function() { document.getElementById('admin-loader').classList.remove('hidden'); },
    hideLoader: function() { document.getElementById('admin-loader').classList.add('hidden'); },

    setupSchoolProfileForm: function() {
        const form = document.getElementById('school-profile-form');
        const fileInput = document.getElementById('school-logo');
        if (!form) return;

        fileInput?.addEventListener('change', () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            this.setSchoolLogoPreview(URL.createObjectURL(file));
            const clearBox = document.getElementById('school-logo-clear');
            if (clearBox) clearBox.checked = false;
        });

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            await this.saveSchoolProfile();
        });
    },

    setSchoolLogoPreview: function(src) {
        const preview = document.getElementById('school-logo-preview');
        if (!preview) return;
        if (src) {
            preview.src = src;
            preview.classList.remove('hidden');
        } else {
            preview.removeAttribute('src');
            preview.classList.add('hidden');
        }
    },

    loadSchoolProfile: async function() {
        try {
            const result = await apiClient.get('/admin/school-profile');
            const data = result.data || {};
            const assign = (id, value) => {
                const element = document.getElementById(id);
                if (element) element.value = value || '';
            };
            assign('school-name', data.school_name);
            assign('school-sub-line', data.sub_line);
            assign('school-address-1', data.address_line1);
            assign('school-address-2', data.address_line2);
            assign('school-address-3', data.address_line3);
            assign('school-contact', data.contact_info);
            assign('school-receipt-note', data.receipt_note);
            assign('login-ticker-text', data.login_ticker_text);
            assign('school-sign-left', data.signature_left);
            assign('school-sign-center', data.signature_center);
            assign('school-sign-right', data.signature_right);
            this.setSchoolLogoPreview(data.logo_base64 ? `data:image/*;base64,${data.logo_base64}` : '');
            const status = document.getElementById('school-profile-status');
            if (status && data.updated_at) {
                status.textContent = `Last updated: ${String(data.updated_at).replace('T', ' ').slice(0, 19)}`;
            }
        } catch (error) {
            console.error('Failed to load institute profile', error);
        }
    },

    saveSchoolProfile: async function() {
        const form = document.getElementById('school-profile-form');
        if (!form) return;

        this.showLoader();
        try {
            const formData = new FormData(form);
            formData.set('clear_logo', document.getElementById('school-logo-clear')?.checked ? 'true' : 'false');

            const response = await fetch(`${API_BASE}/admin/school-profile`, {
                method: 'POST',
                credentials: 'include',
                body: formData,
            });
            const result = await parseResponsePayload(response);
            if (!response.ok) throw new Error(result.detail || 'Failed to save institute profile');

            const status = document.getElementById('school-profile-status');
            if (status) status.textContent = 'Institute profile saved successfully.';
            await this.loadSchoolProfile();
            const fileInput = document.getElementById('school-logo');
            if (fileInput) fileInput.value = '';
        } catch (error) {
            console.error(error);
            alert(error.message || 'Failed to save institute profile');
        } finally {
            this.hideLoader();
        }
    },

    fetchData: async function(key) {
        try {
            const json = await apiClient.get(`/admin/settings/${key}`,{fresh:true});
            if (json.status === 'success') {
                this.globalDataStore[key] = json.data;
                return json.data;
            }
            return [];
        } catch (e) {
            console.error(`Fetch error for ${key}:`, e);
            return [];
        }
    },

    renderCard: async function(containerId, schemaKey, iconClass) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const schema = this.schemas[schemaKey];
        const template = document.getElementById('settings-card-template').content.cloneNode(true);
        
        template.querySelector('.card-title').textContent = schema.label;
        template.querySelector('.settings-card').dataset.setting = schemaKey;
        template.querySelector('.card-description').textContent = schema.description || (schemaKey === 'medium' ? 'Manage teaching mediums. English is provided by default when no medium is configured.' : `Create and manage ${schema.label.toLowerCase()} for your institute.`);
        template.querySelector('.card-header i').className = `ph ${iconClass}`;
        const addButton = template.querySelector('.add-btn');
        const addLabel = schema.addLabel || `Add ${schema.label}`;
        addButton.title = addLabel;
        addButton.setAttribute('aria-label', addLabel);
        addButton.querySelector('.add-btn-label').textContent = addLabel;
        
        let data = this.globalDataStore[schemaKey];
        if (!data) data = await this.fetchData(schemaKey);
        
        template.querySelector('.item-count').textContent = data.length;

        const itemsList = template.querySelector('.items-list');
        itemsList.innerHTML = '';

        if (data.length === 0) {
            itemsList.innerHTML = `<div class="item-row" style="color: #94a3b8; justify-content: center;">No items found.</div>`;
        } else {
            data.forEach(row => {
                const titleStr = schema.parent_col ? `<small style="color: #64748b; margin-right: 0.5rem;">[${row[schema.parent_col]}]</small> ${row[schema.title_col]}` : row[schema.title_col];
                let idVal = row['ID'] || row['id'];
                if(idVal === undefined) idVal = row[schema.title_col];
                
                const extraCols = Object.keys(row).filter(k => k !== 'ID' && k !== 'id' && k !== schema.title_col && k !== schema.parent_col && k !== 'Show').map(k => `<span class="badge" style="margin-left: 0.5rem;">${k}: ${row[k]}</span>`).join('');

                const div = document.createElement('div');
                div.className = 'item-row';
                div.innerHTML = `
                    <div style="display:flex; align-items:center;">${titleStr} ${extraCols}</div>
                    <div class="item-actions">
                        <button type="button" onclick="adminEngine.deleteSetting('${schemaKey}', '${idVal}')"><i class="ph ph-trash"></i></button>
                    </div>
                `;
                itemsList.appendChild(div);
            });
        }

        const form = template.querySelector('.add-form');
        const dynamicInputs = form.querySelector('.dynamic-inputs');
        dynamicInputs.innerHTML = '';
        let mainInput = form.querySelector('.add-input');

        const createFieldElement = (field) => {
            if (field.type === 'select') {
                const sel = document.createElement('select');
                sel.name = field.name;
                sel.required = true;
                sel.setAttribute('aria-label', field.name === 'Course' ? 'Class / Course' : field.name);
                const sourceData = this.globalDataStore[field.source] || [];
                sel.innerHTML = `<option value="">Select ${field.name === 'Course' ? 'Class / Course' : field.name}</option>` +
                    sourceData.map(r => {
                        const optionValue = r[field.sourceKey || field.name];
                        return `<option value="${this.escapeHtml(optionValue)}">${this.escapeHtml(optionValue)}</option>`;
                    }).join('');
                return sel;
            }

            const inp = document.createElement('input');
            inp.type = field.type === 'number' ? 'number' : 'text';
            inp.name = field.name;
            inp.placeholder = schema.addLabel && field.name === schema.title_col ? schema.addLabel : field.name;
            inp.required = true;
            inp.setAttribute('aria-label', field.name === 'Course' ? 'Class / Course' : field.name);
            return inp;
        };

        schema.map.forEach((field, index) => {
            if (index === 0) {
                const replacement = createFieldElement(field);
                replacement.classList.add('add-input');
                mainInput.replaceWith(replacement);
                mainInput = replacement;
            } else {
                dynamicInputs.appendChild(createFieldElement(field));
                if (schemaKey === 'sections') dynamicInputs.style.order = '-1';
            }
        });

        form.onsubmit = async (e) => {
            e.preventDefault();
            this.showLoader();
            const formData = new FormData(form);
            const payload = {};
            for(let [k,v] of formData.entries()) payload[k] = v;

            const isFirstAcademicYear = schemaKey === 'academicyears' && !(this.globalDataStore.academicyears || []).length;
            try {
                const j = await apiClient.post(`/admin/settings/${schemaKey}`, {data: payload});
                if(j.status === 'success') {
                    await this.fetchData(schemaKey);
                    this.renderCard(containerId, schemaKey, iconClass);
                    if (schemaKey === 'courses') {
                        this.renderCard("section-container", "sections", "ph-list-bullets");
                        await this.populateDangerZoneCourses();
                    }
                    if (schemaKey === 'categories') this.renderCard("subcat-container", "subcat", "ph-tag-chevron");
                    if (schemaKey === 'misc_groups') this.renderCard("misc-subgroups-container", "misc_subgroups", "ph-coin-vertical");
                    if (schemaKey === 'academicyears') {
                        await this.loadCurrentAcademicYear();
                        if (isFirstAcademicYear && confirm(`Make ${payload.AcademicYears} the Current Academic Year? This year will be used by ERP modules.`)) {
                            document.getElementById('global-academic-year').value = payload.AcademicYears;
                            await this.saveCurrentAcademicYear();
                        }
                    }
                    window.dispatchEvent(new Event('erp-setup-changed'));
                } else {
                    alert(j.detail || "Error adding item");
                }
            } catch(e) {
                console.error(e);
                alert(e.message || `Failed to add ${schema.label}.`);
            }
            finally { this.hideLoader(); }
        };

        container.innerHTML = '';
        container.appendChild(template);
    },

    deleteSetting: async function(schemaKey, idVal) {
        if (!confirm('Are you sure you want to delete this setting? Related data might be affected.')) return;
        this.showLoader();
        try {
            const j = await apiClient.delete(`/admin/settings/${schemaKey}/${encodeURIComponent(idVal)}`);
            if(j.status === 'success') {
                await this.fetchData(schemaKey);
                if (schemaKey === 'academicyears') {
                    await this.loadCurrentAcademicYear();
                }
                location.reload(); 
            } else {
                alert(j.detail || "Failed to delete item. Please check if there are dependent records.");
            }
        } catch(e) { console.error(e); }
        finally { this.hideLoader(); }
    },

    loadCurrentAcademicYear: async function() {
        try {
            const select = document.getElementById('global-academic-year');
            const note = document.getElementById('current-academic-year-note');
            if (!select) return;
            const years = this.getAcademicYearRows();
            select.innerHTML = years.length
                ? years.map(year => `<option value="${this.escapeHtml(year)}">${this.escapeHtml(year)}</option>`).join('')
                : '<option value="">Add an academic year first</option>';
            select.disabled = years.length === 0;
            const j = await apiClient.get('/admin/currentAcademicYear');
            let currentYear = '';
            if(j.status === 'success' && j.data) {
                currentYear = String(j.data.AcademicYear || '').trim();
                if (currentYear && years.includes(currentYear)) {
                    select.value = currentYear;
                }
            }
            this.setCurrentYearUi(currentYear, currentYear ? 'success' : 'warning');
            if (note) {
                if (!years.length) {
                    note.textContent = 'No academic years found. Add one in the Academic Years card, then set it as current.';
                } else if (currentYear && years.includes(currentYear)) {
                    note.textContent = `${currentYear} is active across reports, attendance, fee, exams and parent portal modules.`;
                } else if (currentYear) {
                    note.textContent = `Current year is saved as ${currentYear}, but it is not in the Academic Years list. Add it or choose another year.`;
                    note.className = 'current-year-note warning';
                } else {
                    note.textContent = 'Choose one academic year and click Set Current Year.';
                }
            }
        } catch(e){
            console.error('Failed to load current academic year', e);
            this.setCurrentYearUi('', 'warning');
            const note = document.getElementById('current-academic-year-note');
            if (note) note.textContent = 'Unable to load current academic year right now.';
        }
    },

    saveCurrentAcademicYear: async function() {
        const select = document.getElementById('global-academic-year');
        const val = select?.value || '';
        if (!val) return;
        this.showLoader();
        try {
            const j = await apiClient.post('/admin/currentAcademicYear', {data: {AcademicYear: val}});
            if(j.status === 'success') {
                this.setCurrentYearUi(val, 'success');
                window.dispatchEvent(new Event('erp-setup-changed'));
                const note = document.getElementById('current-academic-year-note');
                if (note) note.textContent = `${val} is now the current academic year.`;
            }
        } catch(e){
            console.error('Failed to update academic year', e);
            const note = document.getElementById('current-academic-year-note');
            if (note) {
                note.className = 'current-year-note warning';
                note.textContent = 'Failed to update current academic year. Please try again.';
            }
        }
        finally { this.hideLoader(); }
    },

    populateDangerZoneCourses: async function() {
        const select = document.getElementById('danger-course-select');
        const data = this.globalDataStore['courses'] || [];
        select.innerHTML = '<option value="">Select Course to Wipe</option>' + 
                          data.map(c => `<option value="${c.Course}">${c.Course}</option>`).join('');
    },

    loadParentManagement: async function() {
        try {
            const parentsResp = await apiClient.get('/parent/admin/parents');
            const studentsResp = await apiClient.get('/parent/admin/students');
            const assignmentsResp = await apiClient.get('/parent/admin/assignments');

            const parentSelect = document.getElementById('assign-parent-select');
            const studentSelect = document.getElementById('assign-student-select');
            const tBody = document.querySelector('#parent-assignments-table tbody');

            if (parentsResp.status === 'success') {
                parentSelect.innerHTML = '<option value="">Select Parent</option>' + parentsResp.parents.map(p => `<option value="${p.username}">${p.username} - ${p.full_name || ''}</option>`).join('');
            }
            if (studentsResp.status === 'success') {
                studentSelect.innerHTML = '<option value="">Select Student</option>' + studentsResp.students.map(s => `<option value="${s.Stud_ID}">${s.Stud_ID} - ${s.Stud_Name}</option>`).join('');
            }

            if (assignmentsResp.status === 'success') {
                tBody.innerHTML = assignmentsResp.assignments.map(a => `
                    <tr>
                        <td>${a.parent_username}</td>
                        <td>${a.stud_id}</td>
                        <td>${a.Stud_Name || ''}</td>
                        <td><button class="btn btn-danger" onclick="adminEngine.deleteParentAssignment(${a.id})">Delete</button></td>
                    </tr>
                `).join('');
            }

        } catch (e) {
            console.error('Failed to load parent management data', e);
        }
    },

    createParent: async function() {
        const username = document.getElementById('parent-username').value.trim();
        const password = document.getElementById('parent-password').value.trim();
        const full_name = document.getElementById('parent-fullname').value.trim();
        const email = document.getElementById('parent-email').value.trim();

        if (!username || !password || !full_name) {
            alert('Please fill in username, password, and full name.');
            return;
        }

        this.showLoader();

        try {
            const result = await apiClient.post('/auth/parent/register', {username, password, full_name, email});
            if (result.status === 'success') {
                alert('Parent user created successfully.');
                document.getElementById('parent-username').value = '';
                document.getElementById('parent-password').value = '';
                document.getElementById('parent-fullname').value = '';
                document.getElementById('parent-email').value = '';
                await this.loadParentManagement();
            } else {
                alert(result.detail || 'Failed to create parent account.');
            }
        } catch (e) {
            console.error(e);
            alert('Failed to create parent account.');
        } finally {
            this.hideLoader();
        }
    },

    assignStudentToParent: async function() {
        const parent = document.getElementById('assign-parent-select').value;
        const student = document.getElementById('assign-student-select').value;

        if (!parent || !student) {
            alert('Select a parent and a student first.');
            return;
        }

        this.showLoader();

        try {
            const result = await apiClient.post('/parent/assign', {parent_username: parent, stud_id: student});
            if (result.status === 'success') {
                alert('Assignment saved.');
                await this.loadParentManagement();
            } else {
                alert(result.detail || 'Failed to assign student.');
            }
        } catch (e) {
            console.error(e);
            alert('Failed to assign student.');
        } finally {
            this.hideLoader();
        }
    },

    deleteParentAssignment: async function(id) {
        if (!confirm('Delete this assignment?')) return;
        this.showLoader();
        try {
            const result = await apiClient.delete(`/parent/admin/assignments/${id}`);
            if (result.status === 'success') {
                await this.loadParentManagement();
            } else {
                alert(result.detail || 'Failed to delete assignment.');
            }
        } catch (e) {
            console.error(e);
            alert('Failed to delete assignment.');
        } finally {
            this.hideLoader();
        }
    },

    wipeCourse: async function() {
        const course = document.getElementById('danger-course-select').value;
        if (!course) { alert("Please select a course first."); return; }
        const cf1 = confirm(`EXTREME DANGER: Are you absolutely sure you want to permanently DELETE ALL student data, fee schedules, exam reports, and tracking records for EVERY student in the course "${course}"? This action CANNOT BE UNDONE.`);
        if (!cf1) return;
        const cf2 = prompt(`To confirm this destructive action, please type the name of the course exactly: "${course}"`);
        if (cf2 !== course) { alert("Course name did not match. Operation aborted."); return; }
        this.showLoader();
        try {
            const j = await apiClient.post('/admin/danger/deleteCourseStudents', {data: {Course: course}});
            if (j.status === 'success') {
                alert(`Data Wipe Complete: ${j.message}`);
                location.reload();
            } else {
                alert(`Failed: ${j.detail}`);
            }
        } catch(e) { console.error(e); }
        finally { this.hideLoader(); }
    }
};

window.adminEngine = adminEngine;

window.adminEngine = adminEngine;
