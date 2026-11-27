import { getCurrentAcademicYearCached, setCurrentAcademicYearField, apiClient, showToast } from './common/common.js';

const feeMastering = {
    state: {
        meta: null,
        structure: [],
        transactions: [],
        studentFees: [],
        concessions: [],
        feeTypesByKey: {},
        concessionStudents: [],
        selectedConcessionStudent: null,
        concessionStudentGridApi: null,
        concessionLoadScope: 'class',
    },

    async init() {
        this.bindTabs();
        await this.loadMeta();
        await this.loadStructure();
        this.bindEvents();
        this.initConcessionStudentGrid();
    },

    bindTabs() {
        const tabs = [...document.querySelectorAll('.tab-btn')];
        const tablist = document.querySelector('[role="tablist"]');
        const mobileTabs = window.matchMedia('(max-width:700px)');
        const syncOrientation = () => tablist.setAttribute('aria-orientation', mobileTabs.matches ? 'horizontal' : 'vertical');
        syncOrientation();
        mobileTabs.addEventListener('change', syncOrientation);
        const copy = {
            'master-tab': ['Fee Type Master', 'Create and manage fee types for your classes and courses.'],
            'transactions-tab': ['Modify Fee Transactions', 'Review and update student payments, receipts and transaction details.'],
            'student-fees-tab': ['Modify Individual Student Fee', 'Update fee amounts for a selected student, class or fee type.'],
            'concession-tab': ['Student Fee Concession', 'Apply and manage student concessions against the appropriate fee header.'],
        };
        const activate = (btn) => {
            tabs.forEach(tab => {
                const active = tab === btn;
                tab.classList.toggle('active', active);
                tab.setAttribute('aria-selected', String(active));
                tab.tabIndex = active ? 0 : -1;
            });
            document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === btn.dataset.tab));
            const [title, description] = copy[btn.dataset.tab];
            document.getElementById('fee-page-title').textContent = title;
            document.getElementById('fee-page-description').textContent = description;
            document.getElementById('fee-current-tab').textContent = btn.textContent.trim();
            document.querySelector('.fee-hero').dataset.active = btn.dataset.tab;
        };
        tabs.forEach((btn, index) => {
            btn.addEventListener('click', () => activate(btn));
            btn.addEventListener('keydown', event => {
                let next;
                if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % tabs.length;
                if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index - 1 + tabs.length) % tabs.length;
                if (event.key === 'Home') next = 0;
                if (event.key === 'End') next = tabs.length - 1;
                if (next === undefined) return;
                event.preventDefault();
                activate(tabs[next]);
                tabs[next].focus();
            });
        });
    },

    bindEvents() {
        document.getElementById('fm-add-btn').addEventListener('click', () => this.runAction(() => this.addFeeType()));
        document.getElementById('fm-refresh-btn').addEventListener('click', () => this.runAction(() => this.loadStructure()));
        document.getElementById('fm-academic-year').addEventListener('change', () => this.runAction(() => this.loadStructure()));
        document.getElementById('fm-course').addEventListener('change', () => this.syncSectionOptions());
        document.getElementById('ft-load-btn').addEventListener('click', () => this.runAction(() => this.loadTransactions()));
        document.getElementById('sf-load-btn').addEventListener('click', () => this.runAction(() => this.loadStudentFees()));
        document.getElementById('sf-course').addEventListener('change', async () => {
            this.syncSectionOptions();
            await this.runAction(() => this.refreshStudentFeeTypes());
        });
        document.getElementById('sf-academic-year').addEventListener('change', () => this.runAction(() => this.refreshStudentFeeTypes()));
        document.getElementById('cc-load-btn').addEventListener('click', () => this.runAction(() => this.loadConcessions('class')));
        document.getElementById('cc-load-all-btn').addEventListener('click', () => this.runAction(() => this.loadConcessions('all')));
        document.getElementById('cc-add-btn').addEventListener('click', () => this.runAction(() => this.addConcession()));
        document.getElementById('cc-course').addEventListener('change', async () => {
            this.syncSectionOptions();
            await this.runAction(() => this.refreshConcessionFeeTypes());
            this.clearConcessionStudentPicker();
        });
        document.getElementById('cc-section').addEventListener('change', () => this.runAction(() => this.loadConcessionStudents()));
        document.getElementById('cc-academic-year').addEventListener('change', () => this.runAction(() => this.refreshConcessionFeeTypes()));
        document.getElementById('cc-student-search').addEventListener('input', () => this.filterConcessionStudents());
        document.addEventListener('input', (event) => {
            if (event.target.matches('input[type="number"][min="0"]') && Number(event.target.value) < 0) {
                event.target.value = '0';
                showToast('Negative numbers are not allowed.', 'error');
            }
        });
    },

    async runAction(action) {
        try {
            return await action();
        } catch (error) {
            this.handleActionError(error);
            return null;
        }
    },

    handleActionError(error) {
        const message = error?.message || String(error || 'Action failed');
        const isMissingStructure = /No fee structure found/i.test(message);
        showToast(
            isMissingStructure
                ? `${message} Add that fee header in Fee Structure before adding payment or concession.`
                : message,
            isMissingStructure ? 'warning' : 'error',
            isMissingStructure ? 6500 : 4500,
        );
    },

    async loadMeta() {
        const result = await apiClient.get('/feemaster/meta');
        this.state.meta = result;
        const courses = result.courses || [];
        const currentYear = await getCurrentAcademicYearCached();
        const years = currentYear ? [currentYear] : [];
        const seatTypes = result.seat_types || ['ALL', 'Hostel'];

        this.populateSelect('fm-course', courses, 'Select Course');
        this.populateSelect('ft-course', [''].concat(courses), 'All Courses');
        this.populateSelect('sf-course', [''].concat(courses), 'All Courses');
        this.populateSelect('cc-course', [''].concat(courses), 'All Courses');
        this.populateSelect('fm-academic-year', years, 'Select Academic Year');
        this.populateSelect('ft-academic-year', years, 'Select Academic Year');
        this.populateSelect('sf-academic-year', years, 'Select Academic Year');
        this.populateSelect('cc-academic-year', years, 'Select Academic Year');
        this.populateSelect('fm-seat-type', seatTypes, 'Seat Type');
        ['fm-academic-year', 'ft-academic-year', 'sf-academic-year', 'cc-academic-year'].forEach((id) => {
            const el = document.getElementById(id);
            setCurrentAcademicYearField(el, currentYear);
        });
        this.syncSectionOptions();
        await this.refreshStudentFeeTypes();
        await this.refreshConcessionFeeTypes();
    },

    populateSelect(id, items, blankLabel) {
        const el = document.getElementById(id);
        const prev = el.value;
        const normalized = items.filter((item) => item !== '');
        el.innerHTML = `<option value="">${blankLabel}</option>`;
        normalized.forEach((item) => {
            const opt = document.createElement('option');
            opt.value = item;
            opt.textContent = item;
            el.appendChild(opt);
        });
        if (normalized.includes(prev)) {
            el.value = prev;
        } else if (!prev && normalized.length && id === 'fm-academic-year') {
            el.value = normalized[0];
        } else if (!prev && normalized.length && (id === 'ft-academic-year' || id === 'sf-academic-year' || id === 'cc-academic-year')) {
            el.value = normalized[0];
        }
    },

    syncSectionOptions() {
        const sectionsMap = this.state.meta?.sections || {};
        ['sf', 'cc'].forEach((prefix) => {
            const courseEl = document.getElementById(`${prefix}-course`);
            const sectionEl = document.getElementById(`${prefix}-section`);
            if (!courseEl || !sectionEl) return;
            const course = courseEl.value;
            const sections = course ? (sectionsMap[course] || []) : [];
            this.populateSelect(`${prefix}-section`, sections, 'All Sections');
        });
    },

    async refreshConcessionFeeTypes(preferredValue = '') {
        const course = document.getElementById('cc-course').value;
        const academicYear = document.getElementById('cc-academic-year').value;
        const feeTypeSelect = document.getElementById('cc-fee-type');
        if (!course || !academicYear) {
            feeTypeSelect.innerHTML = '<option value="">Fee Header</option>';
            return;
        }
        const feeTypes = await this.getFeeTypes(course, academicYear, { includeOther: false });
        this.populateSelect('cc-fee-type', feeTypes, 'Fee Header');
        if (preferredValue) {
            if (![...feeTypeSelect.options].some((option) => option.value === preferredValue)) {
                const opt = document.createElement('option');
                opt.value = preferredValue;
                opt.textContent = preferredValue;
                feeTypeSelect.insertBefore(opt, feeTypeSelect.firstChild.nextSibling);
            }
            feeTypeSelect.value = preferredValue;
        }
    },

    async refreshStudentFeeTypes(preferredValue = '') {
        const course = document.getElementById('sf-course').value;
        const academicYear = document.getElementById('sf-academic-year').value;
        const feeTypeSelect = document.getElementById('sf-fee-type');
        if (!course || !academicYear) {
            feeTypeSelect.innerHTML = '<option value="">All Fee Types</option>';
            return;
        }
        const feeTypes = await this.getFeeTypes(course, academicYear, { includeOther: false });
        this.populateSelect('sf-fee-type', feeTypes, 'All Fee Types');
        if (preferredValue) feeTypeSelect.value = preferredValue;
    },

    async getFeeTypes(course, academicYear, options = {}) {
        const includeOther = options.includeOther !== false;
        const cacheKey = `${course}__${academicYear}__${includeOther ? 'withOther' : 'dbOnly'}`;
        if (this.state.feeTypesByKey[cacheKey]) {
            return this.state.feeTypesByKey[cacheKey];
        }
        if (!course || !academicYear) {
            return includeOther ? ['Other'] : [];
        }
        const result = await apiClient.get(`/frmFeesReport/filters/dependent?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(academicYear)}`);
        const feeTypes = (result.fee_types || [])
            .filter((type) => includeOther || String(type).toLowerCase() !== 'other');
        this.state.feeTypesByKey[cacheKey] = feeTypes;
        return feeTypes;
    },

    readNonNegativeAmount(id, label, options = {}) {
        const input = document.getElementById(id);
        const raw = input?.value ?? '';
        const amount = Number(raw || 0);
        const allowZero = options.allowZero !== false;
        if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount <= 0)) {
            showToast(`${label} cannot be negative${allowZero ? '' : ' or zero'}.`, 'error');
            if (input && amount < 0) input.value = '0';
            return null;
        }
        return amount;
    },

    buildFeeTypeSelect(id, feeTypes, selectedValue) {
        const values = [...feeTypes];
        if (selectedValue && !values.includes(selectedValue)) {
            values.unshift(selectedValue);
        }
        return `
            <select id="${id}">
                ${values.map((type) => `<option value="${this.escapeAttr(type)}" ${type === selectedValue ? 'selected' : ''}>${this.escapeHtml(type)}</option>`).join('')}
            </select>
        `;
    },

    initConcessionStudentGrid() {
        const gridDiv = document.getElementById('cc-student-grid');
        if (!gridDiv || !window.agGrid) return;
        this.state.concessionStudentGridApi = agGrid.createGrid(gridDiv, {
            columnDefs: [
                { field: 'Stud_ID', headerName: 'ID', width: 92, flex: 0 },
                { field: 'Stud_Name', headerName: 'Student Name', flex: 1.4, minWidth: 150 },
                { field: 'Father_Name', headerName: "Father's Name", flex: 1.2, minWidth: 140 },
                { field: 'AdmnNo', headerName: 'Adm No', width: 100, flex: 0 },
            ],
            rowData: [],
            rowSelection: {
                mode: 'singleRow',
                enableClickSelection: true,
            },
            rowHeight: 42,
            headerHeight: 34,
            animateRows: true,
            defaultColDef: { sortable: true, resizable: true },
            overlayNoRowsTemplate:
                '<span style="padding:1rem;opacity:.7;font-size:.84rem;color:#cbd5e1">Select a class and section to list students.</span>',
            onRowClicked: (event) => this.selectConcessionStudent(event.data),
            onSelectionChanged: (event) => {
                const selected = event.api.getSelectedRows()?.[0];
                if (selected) this.selectConcessionStudent(selected);
            },
        });
    },

    clearConcessionStudentPicker() {
        this.state.concessionStudents = [];
        this.state.selectedConcessionStudent = null;
        const search = document.getElementById('cc-student-search');
        const hidden = document.getElementById('cc-stud-id');
        const grid = document.getElementById('cc-student-grid');
        if (search) {
            search.value = '';
            search.disabled = true;
        }
        if (hidden) hidden.value = '';
        if (grid) grid.classList.add('hidden');
        this.state.concessionStudentGridApi?.setGridOption('rowData', []);
        this.renderSelectedConcessionStudent();
    },

    async loadConcessionStudents() {
        const course = document.getElementById('cc-course').value;
        const section = document.getElementById('cc-section').value;
        this.clearConcessionStudentPicker();
        if (!course || !section) return;

        const result = await apiClient.get(`/feepayment/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
        this.state.concessionStudents = result.students || [];
        const search = document.getElementById('cc-student-search');
        const grid = document.getElementById('cc-student-grid');
        if (search) search.disabled = false;
        if (grid) grid.classList.remove('hidden');
        this.state.concessionStudentGridApi?.setGridOption('rowData', this.state.concessionStudents);
        if (!this.state.concessionStudents.length) {
            showToast('No students found for this section.', 'warning');
        }
    },

    filterConcessionStudents() {
        const query = (document.getElementById('cc-student-search').value || '').toLowerCase().trim();
        document.getElementById('cc-stud-id').value = '';
        this.state.selectedConcessionStudent = null;
        this.renderSelectedConcessionStudent();
        const rows = query
            ? this.state.concessionStudents.filter((student) =>
                String(student.Stud_ID || '').toLowerCase().includes(query)
                || String(student.Stud_Name || '').toLowerCase().includes(query)
                || String(student.Father_Name || '').toLowerCase().includes(query)
                || String(student.AdmnNo || '').toLowerCase().includes(query)
            )
            : this.state.concessionStudents;
        this.state.concessionStudentGridApi?.setGridOption('rowData', rows);
    },

    selectConcessionStudent(student) {
        if (!student?.Stud_ID) return;
        this.state.selectedConcessionStudent = student;
        document.getElementById('cc-stud-id').value = student.Stud_ID;
        document.getElementById('cc-student-search').value = `${student.Stud_ID} - ${student.Stud_Name || ''}`.trim();
        this.renderSelectedConcessionStudent();
    },

    renderSelectedConcessionStudent() {
        const card = document.getElementById('cc-selected-student');
        if (!card) return;
        const student = this.state.selectedConcessionStudent;
        if (!student?.Stud_ID) {
            card.classList.add('is-empty');
            card.innerHTML = `
                <div>
                    <strong>No student selected</strong>
                    <span>Select a student from the list below before adding concession.</span>
                </div>
            `;
            return;
        }
        card.classList.remove('is-empty');
        card.innerHTML = `
            <div>
                <strong>${this.escapeHtml(student.Stud_ID)} - ${this.escapeHtml(student.Stud_Name || '')}</strong>
                <span>${this.escapeHtml(student.Father_Name || 'Father name not available')}${student.AdmnNo ? ` | Adm No: ${this.escapeHtml(student.AdmnNo)}` : ''}</span>
            </div>
        `;
    },

    async loadStructure() {
        const year = document.getElementById('fm-academic-year').value;
        const course = document.getElementById('fm-course').value || this.state.meta?.courses?.[0];
        if (!year || !course) return;
        document.getElementById('fm-academic-year').value = year;
        document.getElementById('fm-course').value = course;
        const result = await apiClient.get(`/feepayment/structure?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(year)}`);
        this.state.structure = result.structure || [];
        this.renderStructure();
    },

    renderStructure() {
        const year = document.getElementById('fm-academic-year').value;
        const body = document.getElementById('fm-structure-body');
        if (!this.state.structure.length) {
            body.innerHTML = '<tr><td colspan="7">No fee structure found for this class and academic year.</td></tr>';
            return;
        }

        body.innerHTML = this.state.structure.map((row, index) => `
            <tr>
                <td>${this.escapeHtml(document.getElementById('fm-course').value)}</td>
                <td>${this.escapeHtml(row.Type || '')}</td>
                <td>${this.escapeHtml(row.StudSeatType || 'ALL')}</td>
                <td><input type="number" min="0" step="0.01" id="fs-amount-${index}" value="${Number(row.Amount || 0)}"></td>
                <td>
                    <select id="fs-due-${index}">
                        <option value="true" ${(row.AddToDue ? 'selected' : '')}>Yes</option>
                        <option value="false" ${(!row.AddToDue ? 'selected' : '')}>No</option>
                    </select>
                </td>
                <td>${this.escapeHtml(row.AcademicYear || year || '')}</td>
                <td class="inline-actions">
                    <button class="btn-primary" onclick="feeMastering.runAction(() => feeMastering.saveStructure(${index}))">Save</button>
                    <button class="btn-danger" onclick="feeMastering.runAction(() => feeMastering.deleteStructure('${this.escapeAttr(row.Type || '')}', '${this.escapeAttr(row.StudSeatType || 'ALL')}'))">Delete</button>
                </td>
            </tr>
        `).join('');
    },

    async addFeeType() {
        const applyMode = document.getElementById('fm-apply-mode').value;
        const selectedCourse = document.getElementById('fm-course').value;
        const academicYear = document.getElementById('fm-academic-year').value;
        const feeType = document.getElementById('fm-fee-type').value.trim();
        const amount = this.readNonNegativeAmount('fm-amount', 'Amount');
        const seatType = document.getElementById('fm-seat-type').value || 'ALL';
        const addToDue = document.getElementById('fm-add-to-due').checked;

        if (amount === null || !academicYear || !feeType || (applyMode === 'selected' && !selectedCourse)) {
            showToast('Academic year, fee type, amount, and class are required.', 'error');
            return;
        }

        const targetCourses = applyMode === 'all' ? (this.state.meta?.courses || []) : [selectedCourse];
        if (!targetCourses.length) {
            showToast('No class targets were found.', 'error');
            return;
        }

        let response;
        if (applyMode === 'all') {
            response = await apiClient.post('/feepayment/add-structure-item-bulk', {
                courses: targetCourses,
                fee_type: feeType,
                amount,
                academic_year: academicYear,
                seat_type: seatType,
                add_to_due: addToDue,
            });
        } else {
            response = await apiClient.post('/feepayment/add-structure-item', {
                course: selectedCourse,
                fee_type: feeType,
                amount,
                academic_year: academicYear,
                seat_type: seatType,
                add_to_due: addToDue,
            });
        }

        const successCount = applyMode === 'all'
            ? (response.results || []).length
            : 1;
        const studentCount = applyMode === 'all'
            ? Number(response.total_students || 0)
            : Number(response.student_rows || 0);

        showToast(applyMode === 'all'
            ? `Fee type added to ${successCount} class(es) and ${studentCount} student row(s).`
            : `Fee type added to ${studentCount} student row(s).`);
        document.getElementById('fm-fee-type').value = '';
        document.getElementById('fm-amount').value = '';
        await this.loadStructure();

        if (applyMode === 'all') {
            showToast('Switch the class dropdown to review other classes updated by this action.', 'success', 4500);
        }
    },

    async saveStructure(index) {
        const row = this.state.structure[index];
        const amount = this.readNonNegativeAmount(`fs-amount-${index}`, 'Amount');
        if (amount === null) return;
        const addToDue = document.getElementById(`fs-due-${index}`).value === 'true';
        await apiClient.put('/feepayment/update-structure-item', {
            course: document.getElementById('fm-course').value,
            fee_type: row.Type,
            academic_year: row.AcademicYear,
            seat_type: row.StudSeatType || 'ALL',
            amount,
            add_to_due: addToDue,
        });
        showToast('Fee type updated.');
        await this.loadStructure();
    },

    async deleteStructure(feeType, seatType) {
        const course = document.getElementById('fm-course').value;
        const academicYear = document.getElementById('fm-academic-year').value;
        if (!window.confirm(`Delete fee type "${feeType}" from ${course}? This also deletes matching student fees and transactions.`)) return;
        await apiClient.delete(`/feepayment/delete-structure-item?course=${encodeURIComponent(course)}&fee_type=${encodeURIComponent(feeType)}&academic_year=${encodeURIComponent(academicYear)}`);
        showToast('Fee type deleted.');
        await this.loadStructure();
    },

    async loadTransactions() {
        const params = new URLSearchParams();
        const course = document.getElementById('ft-course').value;
        const studId = document.getElementById('ft-stud-id').value.trim();
        const fromDate = document.getElementById('ft-from-date').value;
        const toDate = document.getElementById('ft-to-date').value;
        const academicYear = document.getElementById('ft-academic-year').value || this.state.meta?.current_academic_year || '';
        if (academicYear) params.set('academic_year', academicYear);
        if (course) params.set('course', course);
        if (studId) params.set('stud_id', studId);
        if (fromDate) params.set('from_date', fromDate);
        if (toDate) params.set('to_date', toDate);
        const result = await apiClient.get(`/feepayment/transactions-list${params.toString() ? `?${params}` : ''}`);
        this.state.transactions = result.transactions || [];
        await this.renderTransactions();
    },

    async renderTransactions() {
        const body = document.getElementById('ft-body');
        const year = document.getElementById('ft-academic-year').value;
        const filtered = this.state.transactions.filter((row) => !year || String(row.AcademicYear || '') === String(year));
        if (!filtered.length) {
            body.innerHTML = '<tr><td colspan="11">No transactions found for the selected filters.</td></tr>';
            return;
        }

        const optionMap = {};
        await Promise.all(filtered.map(async (row) => {
            const course = row.Course || document.getElementById('ft-course').value;
            const academicYear = row.AcademicYear || year;
            const cacheKey = `${course}__${academicYear}`;
            if (!optionMap[cacheKey]) {
                optionMap[cacheKey] = await this.getFeeTypes(course, academicYear);
            }
        }));

        body.innerHTML = filtered.map((row, index) => `
            <tr>
                <td>${row.ID}</td>
                <td>${this.escapeHtml(row.Stud_ID || '')}<br><small>${this.escapeHtml(row.ST_Name || '')}</small></td>
                <td>${this.escapeHtml(row.Course || '')}<br><small>${this.escapeHtml(row.Section || '')}</small></td>
                <td><input type="number" min="0" step="0.01" id="ft-amount-${index}" value="${Number(row.Amount_Paid || 0)}"></td>
                <td><input type="date" id="ft-date-${index}" value="${this.formatDate(row.On_Date)}"></td>
                <td>${this.buildFeeTypeSelect(`ft-type-${index}`, optionMap[`${row.Course || document.getElementById('ft-course').value}__${row.AcademicYear || year}`] || ['Other'], row.Type || '')}</td>
                <td><input type="text" id="ft-details-${index}" value="${this.escapeAttr(row.Details || '')}"></td>
                <td><input type="time" id="ft-time-${index}" value="${this.escapeAttr((row.Time || '').slice(0,5))}"></td>
                <td><input type="text" id="ft-paidby-${index}" value="${this.escapeAttr(row.PaidBy || '')}"></td>
                <td><input type="number" id="ft-receipt-${index}" value="${Number(row.Fee_Reciept_No || 0)}"></td>
                <td class="inline-actions">
                    <button class="btn-primary" onclick="feeMastering.runAction(() => feeMastering.saveTransaction(${index}, ${row.ID}))">Save</button>
                    <button class="btn-danger" onclick="feeMastering.runAction(() => feeMastering.deleteTransaction(${row.ID}))">Delete</button>
                </td>
            </tr>
        `).join('');
    },

    async saveTransaction(index, id) {
        const academicYear = document.getElementById('ft-academic-year').value;
        const amountPaid = this.readNonNegativeAmount(`ft-amount-${index}`, 'Amount paid');
        if (amountPaid === null) return;
        await apiClient.put(`/feepayment/transaction/${id}`, {
            amount_paid: amountPaid,
            on_date: document.getElementById(`ft-date-${index}`).value,
            fee_type: document.getElementById(`ft-type-${index}`).value.trim(),
            details: document.getElementById(`ft-details-${index}`).value.trim(),
            time: document.getElementById(`ft-time-${index}`).value,
            paid_by: document.getElementById(`ft-paidby-${index}`).value.trim(),
            academic_year: academicYear,
            fee_receipt_no: Number(document.getElementById(`ft-receipt-${index}`).value || 0),
        });
        showToast('Transaction updated.');
        await this.loadTransactions();
    },

    async deleteTransaction(id) {
        if (!window.confirm('Delete this fee transaction?')) return;
        await apiClient.delete(`/feepayment/delete-transaction/${id}`);
        showToast('Transaction deleted.');
        await this.loadTransactions();
    },

    async loadStudentFees() {
        const params = new URLSearchParams();
        const academicYear = document.getElementById('sf-academic-year').value;
        const course = document.getElementById('sf-course').value;
        const section = document.getElementById('sf-section').value;
        const studId = document.getElementById('sf-stud-id').value.trim();
        const feeType = document.getElementById('sf-fee-type').value;
        if (!academicYear) {
            showToast('Academic year is required for student fee lookup.', 'error');
            return;
        }
        params.set('academic_year', academicYear);
        if (course) params.set('course', course);
        if (section) params.set('section', section);
        if (studId) params.set('stud_id', studId);
        if (feeType) params.set('fee_type', feeType);
        const result = await apiClient.get(`/feepayment/student-fees?${params}`);
        this.state.studentFees = result.student_fees || [];
        await this.renderStudentFees();
    },

    async renderStudentFees() {
        const body = document.getElementById('sf-body');
        if (!this.state.studentFees.length) {
            body.innerHTML = '<tr><td colspan="7">No student fee rows found.</td></tr>';
            return;
        }

        const optionMap = {};
        await Promise.all(this.state.studentFees.map(async (row) => {
            const cacheKey = `${row.Course || ''}__${row.AcademicYear || ''}`;
            if (!optionMap[cacheKey]) {
                optionMap[cacheKey] = await this.getFeeTypes(row.Course || '', row.AcademicYear || '');
            }
        }));

        body.innerHTML = this.state.studentFees.map((row, index) => `
            <tr>
                <td>${this.escapeHtml(row.Stud_ID || '')}<br><small>${this.escapeHtml(row.STName || '')}</small></td>
                <td>${this.escapeHtml(row.Course || '')}</td>
                <td>${this.escapeHtml(row.Section || '')}</td>
                <td>${this.buildFeeTypeSelect(`sf-type-${index}`, optionMap[`${row.Course || ''}__${row.AcademicYear || ''}`] || ['Other'], row.Type || '')}</td>
                <td><input type="number" min="0" step="0.01" id="sf-amount-${index}" value="${Number(row.Amount || 0)}"></td>
                <td>${this.escapeHtml(row.AcademicYear || '')}</td>
                <td><button class="btn-primary" onclick="feeMastering.runAction(() => feeMastering.saveStudentFee(${index}))">Save</button></td>
            </tr>
        `).join('');
    },

    async saveStudentFee(index) {
        const row = this.state.studentFees[index];
        const amount = this.readNonNegativeAmount(`sf-amount-${index}`, 'Student fee amount');
        if (amount === null) return;
        await apiClient.put(`/feepayment/student-fee/${row.ID}`, {
            fee_type: document.getElementById(`sf-type-${index}`).value,
            amount,
            academic_year: row.AcademicYear,
        });
        showToast('Student fee updated.');
        await this.loadStudentFees();
    },

    async loadConcessions(scope = 'class') {
        const params = new URLSearchParams();
        const selectedAcademicYear = document.getElementById('cc-academic-year').value;
        const academicYear = scope === 'all'
            ? (this.state.meta?.current_academic_year || selectedAcademicYear)
            : selectedAcademicYear;
        const course = document.getElementById('cc-course').value;
        if (!academicYear) {
            showToast('Academic year is required for concession lookup.', 'error');
            return;
        }
        params.set('academic_year', academicYear);
        if (scope === 'class') {
            if (!course) {
                showToast('Select a class to load class concessions.', 'error');
                return;
            }
            params.set('course', course);
        } else if (scope === 'filters') {
            const section = document.getElementById('cc-section').value;
            const studId = document.getElementById('cc-stud-id').value;
            const feeType = document.getElementById('cc-fee-type').value;
            if (course) params.set('course', course);
            if (section) params.set('section', section);
            if (studId) params.set('stud_id', studId);
            if (feeType) params.set('fee_type', feeType);
        }
        this.state.concessionLoadScope = scope;
        const result = await apiClient.get(`/feepayment/concessions?${params}`);
        this.state.concessions = result.concessions || [];
        this.renderConcessions();
        showToast(scope === 'all'
            ? 'Loaded all concessions for the institute.'
            : scope === 'class'
                ? 'Loaded concessions for the selected class.'
                : 'Loaded concessions for the selected filters.');
    },

    async addConcession() {
        const academicYear = document.getElementById('cc-academic-year').value;
        const course = document.getElementById('cc-course').value;
        const gridSelectedStudent = this.state.concessionStudentGridApi?.getSelectedRows?.()?.[0];
        if (gridSelectedStudent?.Stud_ID) {
            this.selectConcessionStudent(gridSelectedStudent);
        }
        const studId = document.getElementById('cc-stud-id').value.trim();
        const feeType = document.getElementById('cc-fee-type').value;
        const amount = this.readNonNegativeAmount('cc-amount', 'Concession amount', { allowZero: false });
        const remarks1 = document.getElementById('cc-remarks1').value.trim();
        const remarks2 = document.getElementById('cc-remarks2').value.trim();

        if (amount === null || !academicYear || !course || !studId || !feeType) {
            showToast('Academic year, course, student ID, fee header, and amount are required.', 'error');
            return;
        }

        await apiClient.post('/feepayment/add-concession', {
            stud_id: studId,
            course,
            fee_type: feeType,
            amount,
            academic_year: academicYear,
            remarks1,
            remarks2,
        });
        showToast('Concession added.');
        document.getElementById('cc-amount').value = '';
        await this.loadConcessions('class');
    },

    renderConcessions() {
        const body = document.getElementById('cc-body');
        if (!this.state.concessions.length) {
            body.innerHTML = '<tr><td colspan="12">No concessions found for the selected filters.</td></tr>';
            return;
        }

        body.innerHTML = this.state.concessions.map((row, index) => `
            <tr>
                <td>${row.id}</td>
                <td>${this.escapeHtml(row.Stud_ID || '')}<br><small>${this.escapeHtml(row.STName || '')}</small></td>
                <td>${this.escapeHtml(row.Course || '')}</td>
                <td>${this.escapeHtml(row.Section || '')}</td>
                <td>${this.escapeHtml(row.Feetype || '')}</td>
                <td>${this.money(row.Expected)}</td>
                <td>${this.money(row.Paid)}</td>
                <td>${this.money(row.TotalConcession)}</td>
                <td>${this.money(row.BalanceAfterConcession)}</td>
                <td>
                    <input type="number" min="0" step="0.01" id="cc-row-amount-${index}" value="${Number(row.Amount || 0)}"
                        ${row.ConcessionMode === 'percentage' ? 'readonly' : ''}>
                    ${row.ConcessionMode === 'percentage' ? `<small>${Number(row.ConcessionValue || 0)}% of the assigned fee</small>` : ''}
                    ${row.ApprovalStatus && !row.AppliesToday ? `<small>${this.escapeHtml(row.ApprovalStatus === 'approved' ? 'Outside validity dates' : row.ApprovalStatus)}</small>` : ''}
                </td>
                <td>
                    <input type="text" id="cc-row-remarks1-${index}" value="${this.escapeAttr(row.Remarks1 || '')}" placeholder="Remarks">
                    <input type="text" id="cc-row-remarks2-${index}" value="${this.escapeAttr(row.Remarks2 || '')}" placeholder="Reference" style="margin-top:6px;">
                </td>
                <td class="inline-actions">
                    <button class="btn-primary" onclick="feeMastering.runAction(() => feeMastering.saveConcession(${index}))">Save</button>
                    <button class="btn-danger" onclick="feeMastering.runAction(() => feeMastering.deleteConcession(${row.id}))">Delete</button>
                </td>
            </tr>
        `).join('');
    },

    async saveConcession(index) {
        const row = this.state.concessions[index];
        const amount = this.readNonNegativeAmount(`cc-row-amount-${index}`, 'Concession amount', { allowZero: false });
        if (amount === null) return;
        await apiClient.put(`/feepayment/concession/${row.id}`, {
            amount,
            remarks1: document.getElementById(`cc-row-remarks1-${index}`).value.trim(),
            remarks2: document.getElementById(`cc-row-remarks2-${index}`).value.trim(),
        });
        showToast('Concession updated.');
        await this.loadConcessions(this.state.concessionLoadScope || 'class');
    },

    async deleteConcession(id) {
        if (!window.confirm('Delete this concession?')) return;
        await apiClient.delete(`/feepayment/concession/${id}`);
        showToast('Concession deleted.');
        await this.loadConcessions(this.state.concessionLoadScope || 'class');
    },

    money(value) {
        return Number(value || 0).toFixed(2);
    },

    formatDate(value) {
        if (!value) return '';
        const text = String(value);
        return text.length >= 10 ? text.slice(0, 10) : text;
    },

    escapeHtml(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    },

    escapeAttr(value) {
        return this.escapeHtml(value);
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    await feeMastering.runAction(() => feeMastering.init());
});

window.feeMastering = feeMastering;
