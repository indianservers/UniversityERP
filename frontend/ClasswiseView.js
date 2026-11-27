import { apiClient, API_BASE, applyRememberedValue, getSchoolProfileCached, rememberFieldValue, showToast } from './common/common.js';

document.addEventListener('DOMContentLoaded', () => {
    const getStudentMobile = (student) => student?.MobileNumber || student?.mobile || student?.Mobile || student?.Mobile_No || '';
    // UI Elements
    const selCourse = document.getElementById('sel-course');
    const selSection = document.getElementById('sel-section');
    const btnLoad = document.getElementById('btn-load-class');
    
    // Grid Elements
    const metricTotal = document.getElementById('metric-total');
    const metricMale = document.getElementById('metric-male');
    const metricFemale = document.getElementById('metric-female');
    const quickFilter = document.getElementById('quick-filter');
    const lookupPanel = document.getElementById('student-lookup-panel');
    const lookupToggle = document.getElementById('student-lookup-toggle');
    const lookupBody = document.getElementById('student-lookup-body');
    const inlineSearchInput = document.getElementById('student-inline-search');
    const inlineSearchBtn = document.getElementById('btn-inline-student-search');
    const lookupResult = document.getElementById('student-lookup-result');
    const compareBtn = document.getElementById('btn-compare-students');
    const comparePanel = document.getElementById('student-compare-panel');
    const compareContent = document.getElementById('student-compare-content');
    const compareCloseBtn = document.getElementById('btn-close-compare');
    const insightTotal = document.getElementById('insight-total');
    const insightFeePending = document.getElementById('insight-fee-pending');
    const insightLowAttendance = document.getElementById('insight-low-attendance');
    const insightExamRisk = document.getElementById('insight-exam-risk');
    const insightMissingDocs = document.getElementById('insight-missing-docs');
    const insightNewAdmissions = document.getElementById('insight-new-admissions');
    let gridApi = null;
    
    // Selected Student Detail Elements
    const detailPanel = document.getElementById('student-detail-panel');
    const detailEmpty = document.getElementById('student-detail-empty');
    const detailContent = document.getElementById('student-detail-content');
    const detailPhoto = document.getElementById('detail-photo');
    const detailName = document.getElementById('detail-name');
    const detailId = document.getElementById('detail-id');
    const detailClass = document.getElementById('detail-class');
    const detailAy = document.getElementById('detail-ay');
    const detailOpenProfile = document.getElementById('detail-open-profile');
    const detailPrevBtn = document.getElementById('detail-prev-student');
    const detailNextBtn = document.getElementById('detail-next-student');
    const detailAiSummary = document.getElementById('detail-ai-summary');
    const themeToggle = document.getElementById('cw-theme-toggle');
    const themePanel = document.getElementById('cw-theme-panel');
    const loader = document.getElementById('loader');
    const loaderTitle = document.getElementById('loader-title');
    const loaderMessage = document.getElementById('loader-message');
    const loaderProgressBar = document.getElementById('loader-progress-bar');
    const loaderPercent = document.getElementById('loader-percent');
    
    // State
    let sectionsMap = {};
    let currentSelectedStudentId = null;
    let studentsData = [];
    let selectedDetailAbortController = null;
    let currentStudentDetail = null;
    let examCharts = [];
    let latestSubjectCatalog = [];
    let currentAcademicYear = '';
    
    const PHOTO_BASE = `${API_BASE}/studentDetailedView/photo`;
    const FALLBACK_PHOTO = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjY2JkNWUxIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PGNpcmNsZSBjeD0iMTIiIGN5PSI4IiByPSI1Ij48L2NpcmNsZT48cGF0aCBkPSJNMjAgMjFhOCA4IDAgMCAwLTE2IDAiPjwvcGF0aD48L3N2Zz4=';

    function setLoadingProgress(percent, title = 'Loading Student Intelligence', message = 'Preparing data...') {
        if (!loader) return;
        const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
        loaderTitle.textContent = title;
        loaderMessage.textContent = message;
        loaderProgressBar.style.width = `${safePercent}%`;
        loaderPercent.textContent = `${safePercent}%`;
    }

    function showLoader(title, message, percent = 12) {
        setLoadingProgress(percent, title, message);
        loader?.classList.remove('hidden');
    }

    function hideLoader() {
        setLoadingProgress(100, 'Ready', 'Completed.');
        setTimeout(() => loader?.classList.add('hidden'), 180);
    }

    function destroyExamCharts() {
        while (examCharts.length) {
            examCharts.pop()?.destroy();
        }
    }

    function getInitials(value = 'IS') {
        const words = String(value || '').trim().split(/\s+/).filter(Boolean);
        if (!words.length) return 'IS';
        if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
        return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
    }

    async function loadCompactSchoolHeader() {
        try {
            const profile = await getSchoolProfileCached();
            const name = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';
            const subLine = profile.sub_line || profile.SubLine || '';
            const address = [profile.address_line1, profile.address_line2, profile.address_line3, profile.contact_info]
                .filter(Boolean)
                .join(' | ');
            document.getElementById('cw-school-name').textContent = name;
            document.getElementById('cw-school-meta').textContent = subLine || address || 'Classwise student intelligence workspace';
            const logo = document.getElementById('cw-school-logo');
            const logoBase64 = profile.logo_base64 || profile.LogoBase64 || '';
            if (logoBase64) {
                logo.innerHTML = `<img src="data:image/*;base64,${escapeHtml(logoBase64)}" alt="">`;
                logo.classList.add('has-image');
            } else {
                logo.textContent = getInitials(name);
            }
        } catch {
            // Non-blocking cosmetic header only.
        }
    }

    themeToggle?.addEventListener('click', () => {
        themePanel?.classList.toggle('hidden');
    });

    // 1. Initialize Filters
    async function initFilters() {
        try {
            const [data, academicYearPayload] = await Promise.all([
                apiClient.get('/classwise/filters'),
                apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
            ]);
            currentAcademicYear = academicYearPayload?.data?.AcademicYear || academicYearPayload?.AcademicYear || '';
            sectionsMap = data.sections;
            
            selCourse.innerHTML = '<option value="">Select Course...</option>';
            data.courses.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c; opt.textContent = c;
                selCourse.appendChild(opt);
            });
            rememberFieldValue('student_module_course', selCourse);
            rememberFieldValue('student_module_section', selSection);
            const restoredCourse = applyRememberedValue('student_module_course', selCourse, { triggerChange: true });
            if (!restoredCourse) {
                selSection.disabled = true;
                btnLoad.disabled = true;
            } else {
                setTimeout(() => {
                    if (!btnLoad.disabled) btnLoad.click();
                }, 200);
            }
        } catch (e) {
            console.error("Filter init failed:", e);
        }
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function buildSearchAttempts(query) {
        const q = query.trim();
        const lower = q.toLowerCase();
        const attempts = [];
        const push = (filters) => {
            const signature = JSON.stringify(filters);
            if (!attempts.some((item) => JSON.stringify(item) === signature)) attempts.push(filters);
        };

        if (/^\d+$/.test(q) || lower.startsWith('st')) {
            push({ Stud_ID: q });
        }
        if (lower.startsWith('adm')) {
            push({ AdmnNo: q });
        }
        if (/^\d{10,}$/.test(q)) {
            push({ Phone: q });
            push({ Student_Aadhar_Number: q });
        }

        push({ Stud_ID: q });
        push({ AdmnNo: q });
        push({ Phone: q });
        push({ Stud_Name: q });
        push({ Father_Name: q });
        return attempts;
    }

    function profileEndpoint(studId) {
        const yearParam = currentAcademicYear ? `?academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
        return `/studentDetailedView/profile/${encodeURIComponent(studId)}${yearParam}`;
    }

    function normalizeSearchStudent(student) {
        if (!student) return null;
        const address = student.Address || [student.Res_Door_no, student.Res_Street, student.Res_City, student.Res_State]
            .filter(Boolean)
            .join(', ');
        return {
            Stud_ID: student.Stud_ID,
            AdmnNo: student.AdmnNo,
            Stud_Name: student.Stud_Name,
            Father_Name: student.Father_Name,
            Mother_Name: student.Mother_Name,
            Course: student.Course,
            Section: student.Section,
            Sex: student.Sex,
            MobileNumber: getStudentMobile(student),
            Address: address || 'Not provided',
            Category: student.Category,
            Blood_Group: student.Blood_Group,
            DOB: student.DOB,
        };
    }

    function firstValue(source = {}, keys = []) {
        for (const key of keys) {
            const value = source[key];
            if (value !== undefined && value !== null && value !== '') return value;
        }
        return '';
    }

    function toNumber(value) {
        if (value === undefined || value === null || value === '') return null;
        const parsed = Number(String(value).replace(/[^\d.-]/g, ''));
        return Number.isFinite(parsed) ? parsed : null;
    }

    function isTruthyFlag(value) {
        return ['yes', 'y', 'true', '1', 'active', 'enabled', 'hostel', 'transport'].includes(String(value || '').trim().toLowerCase());
    }

    function parseDate(value) {
        if (!value) return null;
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    function hasRecentDate(value, days = 45) {
        const date = parseDate(value);
        if (!date) return false;
        const diffDays = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24);
        return diffDays >= 0 && diffDays <= days;
    }

    function getRiskFlags(student = {}) {
        const feeBalance = toNumber(firstValue(student, ['FeeBalance', 'fee_balance', 'Balance', 'DueAmount', 'Fee_Due', 'pending_fee', 'PendingFee']));
        const attendancePercent = toNumber(firstValue(student, ['attendance_percentage', 'AttendancePercentage', 'Attendance_Percentage', 'Attendance', 'attendance']));
        const examPercent = toNumber(firstValue(student, ['exam_percentage', 'ExamPercentage', 'LastExamPercentage', 'percentage', 'Percentage']));
        const studentAadhar = firstValue(student, ['Student_Aadhar_Number', 'StudentAadhar', 'Aadhar', 'Aadhaar']);
        const pen = firstValue(student, ['PEN', 'PenNo']);
        const apaar = firstValue(student, ['APAAR_Number', 'APAAR']);
        const joinDate = firstValue(student, ['Doj', 'DOJ', 'DateOfJoining', 'Date_Of_Joining', 'Admission_Date', 'AdmissionDate']);
        return {
            feeDue: feeBalance !== null ? feeBalance > 0 : isTruthyFlag(firstValue(student, ['FeeDue', 'fee_due', 'HasFeeDue'])),
            lowAttendance: attendancePercent !== null ? attendancePercent < 75 : isTruthyFlag(firstValue(student, ['LowAttendance', 'attendance_risk'])),
            examRisk: examPercent !== null ? examPercent < 40 : isTruthyFlag(firstValue(student, ['ExamRisk', 'exam_risk', 'LowMarks'])),
            missingDocs: !(studentAadhar && (pen || apaar)),
            transport: isTruthyFlag(firstValue(student, ['Transport', 'transport', 'Transport_Status', 'BusRoute', 'RouteName'])),
            hostel: isTruthyFlag(firstValue(student, ['Hostel', 'hostel', 'Hostel_Status', 'HostelName'])),
            noPhoto: isTruthyFlag(firstValue(student, ['NoPhoto', 'no_photo', 'MissingPhoto'])),
            newAdmission: hasRecentDate(joinDate),
            feeBalance,
            attendancePercent,
            examPercent,
        };
    }

    function renderRiskBadges(flags = {}) {
        const badges = [
            flags.feeDue ? ['danger', 'Fee Due'] : null,
            flags.lowAttendance ? ['warning', 'Low Attendance'] : null,
            flags.noPhoto ? ['muted', 'No Photo'] : null,
            flags.transport ? ['info', 'Transport'] : null,
            flags.hostel ? ['purple', 'Hostel'] : null,
            flags.examRisk ? ['danger', 'Exam Risk'] : null,
        ].filter(Boolean);
        if (!badges.length) return '<span class="cw-risk-badge success">Clear</span>';
        return badges.map(([tone, label]) => `<span class="cw-risk-badge ${tone}">${label}</span>`).join('');
    }

    function applyRiskFlags(students = []) {
        return students.map((student) => ({
            ...student,
            _cwRiskFlags: getRiskFlags(student),
        }));
    }

    function updateClassInsights(students = []) {
        const flags = students.map((student) => student._cwRiskFlags || getRiskFlags(student));
        setSafeText(insightTotal, students.length);
        setSafeText(insightFeePending, flags.filter((flag) => flag.feeDue).length);
        setSafeText(insightLowAttendance, flags.filter((flag) => flag.lowAttendance).length);
        setSafeText(insightExamRisk, flags.filter((flag) => flag.examRisk).length);
        setSafeText(insightMissingDocs, flags.filter((flag) => flag.missingDocs || flag.noPhoto).length);
        setSafeText(insightNewAdmissions, flags.filter((flag) => flag.newAdmission).length);
    }

    async function searchStudentInline() {
        const query = inlineSearchInput?.value?.trim() || '';
        if (!query) {
            showToast('Enter student ID, admission no, name, or mobile.', 'error');
            return;
        }

        inlineSearchBtn.disabled = true;
        lookupResult.innerHTML = `
            <div class="cw-lookup-empty">
                <i class="ph ph-spinner-gap"></i>
                <p>Searching student details...</p>
            </div>
        `;

        try {
            let payload = null;
            for (const filters of buildSearchAttempts(query)) {
                const data = await apiClient.post('/search/students', filters);
                if (data.status === 'success' && Array.isArray(data.data) && data.data.length) {
                    payload = data;
                    break;
                }
            }

            if (!payload) {
                renderLookupEmpty(`No student found for "${query}".`);
                return;
            }

            renderLookupResult(normalizeSearchStudent(payload.data[0]), payload.total_count || payload.data.length);
        } catch (error) {
            console.error('Inline student lookup failed:', error);
            renderLookupEmpty('Search failed. Please try again.');
        } finally {
            inlineSearchBtn.disabled = false;
        }
    }

    function renderLookupEmpty(message) {
        lookupResult.innerHTML = `
            <div class="cw-lookup-empty">
                <i class="ph ph-warning-circle"></i>
                <p>${escapeHtml(message)}</p>
            </div>
        `;
    }

    function renderLookupResult(student, totalCount = 1) {
        if (!student?.Stud_ID) {
            renderLookupEmpty('No student details available.');
            return;
        }

        const photoUrl = `${PHOTO_BASE}/${encodeURIComponent(student.Stud_ID)}?ts=${Date.now()}`;
        lookupResult.innerHTML = `
            <div class="cw-found-card">
                <img class="cw-found-photo" src="${photoUrl}" alt="Student photo">
                <div class="cw-found-main">
                    <span class="cw-found-kicker">${totalCount > 1 ? `${totalCount} matches, showing first` : 'Student found'}</span>
                    <h3>${escapeHtml(student.Stud_Name || student.Stud_ID)}</h3>
                    <p>ID ${escapeHtml(student.Stud_ID)}${student.AdmnNo ? ` | Adm No ${escapeHtml(student.AdmnNo)}` : ''}</p>
                    <div class="cw-found-grid">
                        <span><strong>Class</strong>${escapeHtml([student.Course, student.Section].filter(Boolean).join(' - ') || '---')}</span>
                        <span><strong>Father</strong>${escapeHtml(student.Father_Name || '---')}</span>
                        <span><strong>Mother</strong>${escapeHtml(student.Mother_Name || '---')}</span>
                        <span><strong>Mobile</strong>${escapeHtml(student.MobileNumber || '---')}</span>
                        <span><strong>Gender</strong>${escapeHtml(student.Sex || '---')}</span>
                        <span><strong>Category</strong>${escapeHtml(student.Category || '---')}</span>
                    </div>
                    <p class="cw-found-address"><i class="ph ph-map-pin"></i>${escapeHtml(student.Address || 'Not provided')}</p>
                </div>
            </div>
        `;
        lookupResult.querySelector('.cw-found-photo').onerror = function handleImageError() {
            this.src = FALLBACK_PHOTO;
        };

        if (gridApi && studentsData.length) {
            const matched = studentsData.find((row) => String(row.Stud_ID) === String(student.Stud_ID));
            if (matched) loadSelectedStudentDetail(matched);
        }
    }

    lookupToggle?.addEventListener('click', () => {
        const collapsed = lookupPanel.classList.toggle('is-collapsed');
        lookupToggle.setAttribute('aria-expanded', String(!collapsed));
        lookupBody.classList.toggle('hidden', collapsed);
        const icon = lookupToggle.querySelector('.ph-caret-up, .ph-caret-down');
        icon?.classList.toggle('ph-caret-up', !collapsed);
        icon?.classList.toggle('ph-caret-down', collapsed);
    });

    inlineSearchBtn?.addEventListener('click', searchStudentInline);
    inlineSearchInput?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') searchStudentInline();
    });

    document.addEventListener('click', (event) => {
        if (!themePanel || themePanel.classList.contains('hidden')) return;
        if (event.target.closest('.cw-theme-fab')) return;
        themePanel.classList.add('hidden');
    });

    selCourse.addEventListener('change', () => {
        const course = selCourse.value;
        selSection.innerHTML = '<option value="">All Sections</option>';
        selSection.disabled = true;
        btnLoad.disabled = true;
        
        if (course && sectionsMap[course] && sectionsMap[course].length > 0) {
            sectionsMap[course].forEach(s => {
                const opt = document.createElement('option');
                opt.value = s; opt.textContent = s;
                selSection.appendChild(opt);
            });
            selSection.disabled = false;
            btnLoad.disabled = false;
            applyRememberedValue('student_module_section', selSection);
        } else if (course) {
            btnLoad.disabled = false;
        }
    });

    selSection.addEventListener('change', () => {
        btnLoad.disabled = !selCourse.value;
    });

    // 2. Load Grid
    btnLoad.addEventListener('click', async () => {
        const course = selCourse.value;
        const section = selSection.value;
        if (!course) return;
        
        showLoader('Loading Class Roster', 'Fetching students, photos, and class metrics...', 18);
        document.getElementById('main-workspace').classList.remove('hidden');
        
        if (gridApi) gridApi.setGridOption('rowData', []);
        resetSelectedStudentDetail();
        studentsData = [];
        
        try {
            let endpoint = `/classwise/students?course=${encodeURIComponent(course)}`;
            if (section) endpoint += `&section=${encodeURIComponent(section)}`;
            
            const data = await apiClient.get(endpoint);
            setLoadingProgress(72, 'Building Grid', 'Preparing classwise rows and metrics...');
            
            if (data.status === 'success') {
                studentsData = data.data;
                populateGrid(studentsData);
                setLoadingProgress(94, 'Finalizing View', 'Grid is ready.');
            } else {
                alert("Could not load students: " + data.message);
            }
        } catch (e) {
            console.error(e);
        } finally {
            hideLoader();
        }
    });

    function initGrid() {
        const gridOptions = {
            columnDefs: [
                {
                    headerName: "Photo",
                    field: "Photo",
                    sortable: false,
                    filter: false,
                    width: 90,
                    cellRenderer: params => {
                        if (!params.data?.Stud_ID) return '';
                        const fallbackImg = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjY2JkNWUxIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PGNpcmNsZSBjeD0iMTIiIGN5PSI4IiByPSI1Ij48L2NpcmNsZT48cGF0aCBkPSJNMjAgMjFhOCA4IDAgMCAwLTE2IDAiPjwvcGF0aD48L3N2Zz4=';
                        const photoUrl = `${PHOTO_BASE}/${encodeURIComponent(params.data.Stud_ID)}?ts=${new Date().getTime()}`;
                        return `<img src="${photoUrl}" class="grid-photo" style="width:36px; height:36px; border-radius:50%; object-fit:cover; margin-top:2px;" onerror="this.src='${fallbackImg}'">`;
                    }
                },
                { field: "Stud_ID", headerName: "ID", width: 120, enableRowGroup: true },
                { field: "Stud_Name", headerName: "Name", flex: 1, minWidth: 150, enableRowGroup: true },
                { field: "Section", headerName: "Section", width: 110, enableRowGroup: true },
                { field: "Sex", headerName: "Gender", width: 120, enableRowGroup: true },
                { field: "MobileNumber", headerName: "Phone", valueGetter: (params) => params.data ? getStudentMobile(params.data) : '', width: 150, enableRowGroup: true },
                {
                    field: "_cwRiskFlags",
                    cellDataType: false,
                    headerName: "Signals",
                    minWidth: 260,
                    sortable: false,
                    filter: false,
                    enableRowGroup: false,
                    cellRenderer: (params) => params.data ? `<div class="cw-risk-stack">${renderRiskBadges(params.data._cwRiskFlags || {})}</div>` : ''
                }
            ],
            rowData: [],
            rowSelection: {
                mode: 'multiRow',
                enableClickSelection: true,
                checkboxes: true,
                headerCheckbox: true,
            },
            onSelectionChanged: () => {
                if (!comparePanel?.classList.contains('hidden')) renderComparisonFromSelection();
            },
            onRowClicked: (event) => {
                if (event.data?.Stud_ID) loadSelectedStudentDetail(event.data);
            },
            defaultColDef: {
                sortable: true,
                filter: true,
                resizable: true,
                enableRowGroup: true
            },
            autoGroupColumnDef: {
                headerName: 'Group',
                minWidth: 240,
                cellRendererParams: {
                    suppressCount: false
                }
            },
            groupDisplayType: 'singleColumn',
            groupDefaultExpanded: 0,
            rowGroupPanelShow: 'always',
            pagination: true,
            paginationPageSize: 20,
            overlayNoRowsTemplate: '<span style="padding: 10px; border: 2px solid #ccc; background: #fff;">No students found in this section.</span>'
        };

        const gridDiv = document.querySelector('#myGrid');
        gridApi = agGrid.createGrid(gridDiv, gridOptions);
        
        if(quickFilter) {
            quickFilter.addEventListener('input', () => {
                gridApi.setGridOption('quickFilterText', quickFilter.value);
            });
        }
    }

    function populateGrid(students) {
        let maleCount = 0;
        let femaleCount = 0;
        const enrichedStudents = applyRiskFlags(students);
        studentsData = enrichedStudents;
        enrichedStudents.forEach((s) => {
            if (s.Sex === 'Male') maleCount++;
            if (s.Sex === 'Female') femaleCount++;
        });
        if (gridApi) gridApi.setGridOption('rowData', enrichedStudents);
        const selectedCourse = selCourse.value || 'Students';
        const selectedSection = selSection.value ? ` - Section ${selSection.value}` : ' - All Sections';
        document.getElementById('grid-title').innerHTML = `<i class="ph ph-users-three"></i> ${selectedCourse}${selectedSection}`;
        metricTotal.textContent = `Total: ${enrichedStudents.length}`;
        metricMale.textContent = `Boys: ${maleCount}`;
        metricFemale.textContent = `Girls: ${femaleCount}`;
        updateClassInsights(enrichedStudents);
    }

    function resetSelectedStudentDetail() {
        detailPanel.classList.remove('hidden');
        detailContent.classList.add('hidden');
        detailEmpty.classList.remove('hidden');
        currentSelectedStudentId = null;
        currentStudentDetail = null;
        updateDetailNavigationState();
    }

    function formatCurrency(value) {
        return `Rs. ${(Number(value) || 0).toFixed(2)}`;
    }

    function setSafeText(node, value, fallback = '---') {
        if (node) node.textContent = value === undefined || value === null || value === '' ? fallback : value;
    }

    function renderInfoGrid(items) {
        return `
            <div class="cw-info-grid">
                ${items.map((item) => `
                    <div class="cw-info-box ${item.wide ? 'wide' : ''}">
                        <span>${escapeHtml(item.label)}</span>
                        <strong>${escapeHtml(item.value || '---')}</strong>
                    </div>
                `).join('')}
            </div>
        `;
    }

    function renderTable(headers, rows, emptyText) {
        if (!rows.length) {
            return `<div class="cw-detail-note"><i class="ph ph-info"></i>${escapeHtml(emptyText)}</div>`;
        }
        return `
            <div class="cw-table-wrap">
                <table class="cw-detail-table">
                    <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead>
                    <tbody>${rows.join('')}</tbody>
                </table>
            </div>
        `;
    }

    function groupFeePending(structures = [], transactions = []) {
        const pendingMap = new Map();
        structures.forEach((item) => {
            const feeType = item.Type || item.FeeType || item.Details || item.Fee_Name || 'General Fee';
            const current = pendingMap.get(feeType) || { feeType, expected: 0, paid: 0 };
            current.expected += Number(item.Amount || item.Total || item.Fee_Amount || 0);
            pendingMap.set(feeType, current);
        });
        transactions.forEach((item) => {
            const feeType = item.Type || item.Details || item.FeeType || item.Fee_Name || 'General Fee';
            const current = pendingMap.get(feeType) || { feeType, expected: 0, paid: 0 };
            current.paid += Number(item.Amount_Paid || item.Amount || 0);
            pendingMap.set(feeType, current);
        });
        return Array.from(pendingMap.values())
            .map((item) => ({ ...item, pending: Math.max(0, item.expected - item.paid) }))
            .sort((a, b) => a.feeType.localeCompare(b.feeType));
    }

    function renderProfile(personal = {}) {
        document.getElementById('profile-basic').innerHTML = renderInfoGrid([
            { label: 'Student Name', value: [personal.Stud_Name, personal.SecondName, personal.SurName].filter(Boolean).join(' ') || personal.Stud_Name },
            { label: 'Admission No', value: personal.AdmnNo },
            { label: 'Gender', value: personal.Sex },
            { label: 'Date of Birth', value: personal.DOB || personal.Dob },
            { label: 'Blood Group', value: personal.BloodGroup },
            { label: 'Date of Joining', value: personal.Doj || personal.DOJ },
            { label: 'Medium', value: personal.Medium },
            { label: 'Seat Type', value: personal.Seattype || personal.Seat_Type },
        ]);
        document.getElementById('profile-family').innerHTML = renderInfoGrid([
            { label: "Father's Name", value: personal.Father_Name },
            { label: 'Father Qualification', value: personal.Father_Qualification },
            { label: 'Father Occupation', value: personal.Father_Occupation },
            { label: "Mother's Name", value: personal.Mother_Name },
            { label: 'Mother Qualification', value: personal.Mother_Qualification },
            { label: 'Mother Occupation', value: personal.Mother_Occupation },
            { label: 'Mobile', value: personal.MobileNumber },
            { label: 'Email', value: personal.EmailId },
        ]);
        document.getElementById('profile-address').innerHTML = renderInfoGrid([
            { label: 'Residential Address', value: [personal.Res_Door_no, personal.Res_Street, personal.Res_Village, personal.Res_Mandal, personal.Res_Dist, personal.Res_Pin].filter(Boolean).join(', '), wide: true },
            { label: 'Office Address', value: [personal.Office_Door_no, personal.Office_Street, personal.Office_City, personal.Office_Dist].filter(Boolean).join(', '), wide: true },
            { label: 'Emergency Contact', value: personal.EmegencyName },
            { label: 'Emergency Number', value: personal.EmegencyNameNumber },
        ]);
        document.getElementById('profile-identity').innerHTML = renderInfoGrid([
            { label: 'PEN', value: personal.PEN },
            { label: 'APAAR Number', value: personal.APAAR_Number },
            { label: 'Student Aadhar', value: personal.Student_Aadhar_Number },
            { label: 'Father Aadhar', value: personal.Father_Aadhar_Number },
            { label: 'Mother Aadhar', value: personal.Mother_Aadhar_Number },
            { label: 'Nationality / Religion', value: [personal.Nationality, personal.Religion].filter(Boolean).join(' / ') },
            { label: 'Category', value: [personal.Category, personal.SubCategory].filter(Boolean).join(' - ') },
            { label: 'Remarks', value: personal.Remarks, wide: true },
        ]);
    }

    function renderAttendance(attendance = {}) {
        const monthRows = (attendance.months || []).map((month) => `
            <tr><td><b>${escapeHtml(month.month_short || month.month || '')}</b></td><td>${month.working_days || 0}</td><td>${month.present_days || 0}</td><td>${month.absent_days || 0}</td><td>${month.percentage || 0}%</td></tr>
        `);
        const absentRows = (attendance.absent_dates || []).slice(0, 50).map((entry) => `
            <tr><td>${escapeHtml(entry.date || '')}</td><td>${escapeHtml(entry.month_group || '')}</td><td>${escapeHtml((entry.periods || []).join(', ') || 'Full day / unspecified')}</td></tr>
        `);
        document.getElementById('detail-attendance').innerHTML = `
            <div class="cw-kpi-grid">
                <div class="cw-kpi"><span>Attendance</span><strong>${Number(attendance.percentage || 0)}%</strong><small>${escapeHtml(attendance.academic_year || 'Academic year')}</small></div>
                <div class="cw-kpi"><span>Working Days</span><strong>${attendance.total_days || 0}</strong><small>Total scheduled days</small></div>
                <div class="cw-kpi success"><span>Present</span><strong>${attendance.present_days || 0}</strong><small>Recorded present days</small></div>
                <div class="cw-kpi danger"><span>Absent</span><strong>${attendance.absent_days || 0}</strong><small>${attendance.absent_date_count || 0} date entries</small></div>
            </div>
            <div class="cw-nested-grid">
                <section class="cw-detail-card"><h3><i class="ph ph-calendar-dots"></i> Monthwise Attendance</h3>${renderTable(['Month', 'Working', 'Present', 'Absent', '%'], monthRows, 'No monthly attendance records found.')}</section>
                <section class="cw-detail-card"><h3><i class="ph ph-calendar-x"></i> Absent Dates</h3>${renderTable(['Date', 'Month', 'Periods'], absentRows, 'No absence records found.')}</section>
            </div>
        `;
    }

    function renderFees(data = {}) {
        const summary = data.fees_summary || {};
        const pendingRows = groupFeePending(data.fee_structures || [], data.fee_transactions || []).map((item) => `
            <tr><td><b>${escapeHtml(item.feeType)}</b></td><td>${formatCurrency(item.expected)}</td><td>${formatCurrency(item.paid)}</td><td><b>${formatCurrency(item.pending)}</b></td></tr>
        `);
        const transactionRows = (data.fee_transactions || []).map((item) => `
            <tr><td>${escapeHtml(item.On_Date || '')}</td><td><b>${escapeHtml(item.Fee_Reciept_No || '')}</b></td><td>${escapeHtml(item.Type || item.Details || 'Fee')}</td><td>${escapeHtml(item.PaidBy || '')}</td><td><b>${formatCurrency(item.Amount_Paid)}</b></td></tr>
        `);
        document.getElementById('detail-fees').innerHTML = `
            <div class="cw-kpi-grid">
                <div class="cw-kpi"><span>Expected</span><strong>${formatCurrency(summary.total_expected)}</strong><small>Total fee structure</small></div>
                <div class="cw-kpi success"><span>Paid</span><strong>${formatCurrency(summary.total_paid)}</strong><small>Received amount</small></div>
                <div class="cw-kpi"><span>Concession</span><strong>${formatCurrency(summary.total_concession)}</strong><small>Approved discount</small></div>
                <div class="cw-kpi danger"><span>Balance</span><strong>${formatCurrency(Math.max(0, summary.balance || 0))}</strong><small>Outstanding</small></div>
            </div>
            <div class="cw-nested-grid">
                <section class="cw-detail-card"><h3><i class="ph ph-hourglass-medium"></i> Pending Fee Details</h3>${renderTable(['Fee Type', 'Expected', 'Paid', 'Pending'], pendingRows, 'No fee structure or pending rows found.')}</section>
                <section class="cw-detail-card"><h3><i class="ph ph-list-numbers"></i> Transactions</h3>${renderTable(['Date', 'Receipt', 'Fee Type', 'Paid By', 'Amount'], transactionRows, 'No fee transactions found.')}</section>
            </div>
        `;
    }

    function softenResultLabel(value) {
        const normalized = String(value || '').toLowerCase();
        if (normalized === 'fail') return 'Progressing';
        if (normalized === 'pass') return 'On Track';
        return value || 'Developing';
    }

    function getSelectedDetailExams() {
        return Array.from(document.querySelectorAll('#detail-exam-list input[type="checkbox"]:checked'))
            .map((input) => input.value);
    }

    function renderExamMatrix(examReports = []) {
        const allSubjects = latestSubjectCatalog.length
            ? latestSubjectCatalog.map((subject) => ({
                index: subject.index,
                name: subject.name,
                max_mark: subject.max_mark,
                pass_mark: subject.pass_mark,
            }))
            : [...new Map(
                examReports.flatMap((report) => (report.subjects || []).map((subject) => [subject.index || subject.name, subject]))
            ).values()];

        if (!examReports.length) {
            return '<div class="cw-detail-note"><i class="ph ph-info"></i>Select one or more exams to automatically build the marks table and charts.</div>';
        }

        return `
            <section class="cw-detail-card cw-exam-matrix-card">
                <h3><i class="ph ph-grid-four"></i> Consolidated Marks Matrix</h3>
                <div class="cw-table-wrap">
                    <table class="cw-detail-table cw-exam-matrix">
                        <thead>
                            <tr>
                                <th>Exam</th>
                                ${allSubjects.map((subject) => `<th>${escapeHtml(subject.name)}</th>`).join('')}
                                <th>Total</th>
                                <th>%</th>
                                <th>Signal</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${examReports.map((report) => `
                                <tr>
                                    <td><b>${escapeHtml(report.exam)}</b></td>
                                    ${allSubjects.map((catalogSubject) => {
                                        const subject = (report.subjects || []).find((item) => (item.index || item.name) === (catalogSubject.index || catalogSubject.name));
                                        if (!subject) return '<td>-</td>';
                                        return `
                                            <td>
                                                <div class="cw-matrix-cell">
                                                    <strong>${subject.student_mark} / ${subject.max_mark || catalogSubject.max_mark}</strong>
                                                    <span>Grade: ${escapeHtml(subject.student_grade || '-')}</span>
                                                    <span>Class Avg: ${subject.class_average_mark}</span>
                                                    <span>${escapeHtml(softenResultLabel(subject.status))}</span>
                                                </div>
                                            </td>
                                        `;
                                    }).join('')}
                                    <td><b>${report.student_total}</b> / ${report.total_max}</td>
                                    <td><b>${report.student_percentage}%</b><br><span class="cw-muted">Grade ${escapeHtml(report.student_grade || '-')}</span></td>
                                    <td>${escapeHtml(report.student_percentage >= report.class_average_percentage ? 'Above Class Avg' : 'Needs Support')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function renderExamCharts(examReports = []) {
        destroyExamCharts();
        const host = document.getElementById('detail-exam-charts');
        if (!host) return;
        if (!examReports.length) {
            host.innerHTML = '';
            return;
        }

        host.innerHTML = `
            <section class="cw-detail-card">
                <h3><i class="ph ph-chart-line-up"></i> Multi-Exam Trend</h3>
                <div class="cw-chart-wrap"><canvas id="cw-exam-trend-chart"></canvas></div>
            </section>
            ${examReports.map((report, index) => `
                <section class="cw-detail-card">
                    <h3><i class="ph ph-chart-bar"></i> ${escapeHtml(report.exam)} Subject Comparison</h3>
                    <div class="cw-chart-wrap"><canvas id="cw-exam-chart-${index}"></canvas></div>
                </section>
            `).join('')}
        `;

        const trendCtx = document.getElementById('cw-exam-trend-chart')?.getContext('2d');
        if (trendCtx) {
            examCharts.push(new Chart(trendCtx, {
                type: 'line',
                data: {
                    labels: examReports.map((report) => report.exam),
                    datasets: [
                        {
                            label: 'Student %',
                            data: examReports.map((report) => report.student_percentage),
                            borderColor: '#2563eb',
                            backgroundColor: 'rgba(37, 99, 235, 0.12)',
                            fill: true,
                            tension: 0.35,
                        },
                        {
                            label: 'Class Avg %',
                            data: examReports.map((report) => report.class_average_percentage),
                            borderColor: '#f59e0b',
                            backgroundColor: 'rgba(245, 158, 11, 0.10)',
                            fill: true,
                            tension: 0.35,
                        },
                    ],
                },
                options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } },
            }));
        }

        examReports.forEach((report, index) => {
            const ctx = document.getElementById(`cw-exam-chart-${index}`)?.getContext('2d');
            if (!ctx) return;
            examCharts.push(new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: report.chart?.labels || (report.subjects || []).map((subject) => subject.name),
                    datasets: [
                        {
                            label: 'Student Marks',
                            data: report.chart?.student_marks || (report.subjects || []).map((subject) => subject.student_mark),
                            backgroundColor: '#2563eb',
                            borderRadius: 8,
                        },
                        {
                            label: 'Class Average',
                            data: report.chart?.class_average_marks || (report.subjects || []).map((subject) => subject.class_average_mark),
                            backgroundColor: 'rgba(37, 99, 235, 0.24)',
                            borderRadius: 8,
                        },
                    ],
                },
                options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
            }));
        });
    }

    function renderProgressExamReports(examReports = [], subjectCatalog = []) {
        latestSubjectCatalog = subjectCatalog || [];
        if (currentStudentDetail) currentStudentDetail.examReports = examReports || [];
        const matrixHost = document.getElementById('detail-exam-matrix-host');
        if (matrixHost) matrixHost.innerHTML = renderExamMatrix(examReports);
        renderExamCharts(examReports);
        if (currentStudentDetail?.data) {
            renderAiSummary(currentStudentDetail.data);
            renderTeacherView(currentStudentDetail.data);
        }
    }

    async function generateSelectedExamView({ silentEmpty = false } = {}) {
        if (!currentStudentDetail?.studId || !currentStudentDetail?.data) return;
        const selectedExams = getSelectedDetailExams();
        if (!selectedExams.length) {
            renderProgressExamReports([], latestSubjectCatalog);
            if (!silentEmpty) showToast('Select at least one exam.', 'error');
            return;
        }

        const personal = currentStudentDetail.data.personal || {};
        const attendance = currentStudentDetail.data.attendance || {};
        showLoader('Generating Exam Intelligence', 'Building marks tables and chart comparisons...', 20);
        try {
            const report = await apiClient.post('/progress-report/generate', {
                academic_year: attendance.academic_year || '',
                course: personal.Course || selCourse.value,
                section: personal.Section || selSection.value,
                stud_id: currentStudentDetail.studId,
                exams: selectedExams,
            });
            setLoadingProgress(78, 'Rendering Charts', 'Preparing exam matrix and charts...');
            renderProgressExamReports(report.exam_reports || [], report.subject_catalog || []);
            setLoadingProgress(96, 'Exam View Ready', 'Exam intelligence completed.');
        } catch (error) {
            console.error(error);
            showToast(error?.message || 'Unable to generate exam intelligence.', 'error');
        } finally {
            hideLoader();
        }
    }

    async function loadExamOptionsForSelectedStudent(studId, data = {}) {
        const personal = data.personal || {};
        const attendance = data.attendance || {};
        const course = personal.Course || selCourse.value;
        const academicYear = attendance.academic_year || '';
        const host = document.getElementById('detail-exam-list');
        if (!host || !course) return;
        host.innerHTML = '<p class="cw-detail-note"><i class="ph ph-spinner-gap"></i>Loading available exams...</p>';
        try {
            const result = await apiClient.get(`/progress-report/exams?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(academicYear)}`);
            const exams = result.exams || [];
            if (!exams.length) {
                host.innerHTML = '<p class="cw-detail-note"><i class="ph ph-info"></i>No exams found for this course and academic year.</p>';
                renderProgressExamReports([], []);
                return;
            }
            host.innerHTML = exams.map((exam) => `
                <label class="cw-exam-option">
                    <input type="checkbox" value="${escapeHtml(exam)}" checked>
                    <span>${escapeHtml(exam)}</span>
                </label>
            `).join('');
            host.querySelectorAll('input[type="checkbox"]').forEach((input) => {
                input.addEventListener('change', () => generateSelectedExamView({ silentEmpty: true }));
            });
            await generateSelectedExamView();
        } catch (error) {
            console.error(error);
            host.innerHTML = '<p class="cw-detail-note"><i class="ph ph-warning-circle"></i>Unable to load exams right now.</p>';
        }
    }

    function renderExams(data = {}, studId = currentSelectedStudentId) {
        document.getElementById('detail-exams').innerHTML = `
            <section class="cw-detail-card cw-exam-control-card">
                <div class="cw-exam-head">
                    <div>
                        <h3><i class="ph ph-exam"></i> Complete Exams & Marks</h3>
                        <p>Select multiple exams to compare marks, grades, class average, totals, and trends.</p>
                    </div>
                    <div class="cw-exam-actions">
                        <button type="button" class="btn btn-secondary" id="detail-exams-all">Select All</button>
                        <button type="button" class="btn btn-secondary" id="detail-exams-clear">Clear</button>
                    </div>
                </div>
                <div class="cw-exam-checklist" id="detail-exam-list">
                    <p class="cw-detail-note"><i class="ph ph-spinner-gap"></i>Loading exams...</p>
                </div>
            </section>
            <div id="detail-exam-matrix-host"></div>
            <div class="cw-exam-chart-grid" id="detail-exam-charts"></div>
        `;
        document.getElementById('detail-exams-all')?.addEventListener('click', () => {
            document.querySelectorAll('#detail-exam-list input[type="checkbox"]').forEach((input) => { input.checked = true; });
            generateSelectedExamView({ silentEmpty: true });
        });
        document.getElementById('detail-exams-clear')?.addEventListener('click', () => {
            document.querySelectorAll('#detail-exam-list input[type="checkbox"]').forEach((input) => { input.checked = false; });
            renderProgressExamReports([], []);
        });
        loadExamOptionsForSelectedStudent(studId, data);
    }

    function renderHistory(data = {}) {
        const academicRows = (data.academic || []).map((item) => `
            <tr><td><b>${escapeHtml(item.Qualify_Exam || '')}</b></td><td>${escapeHtml(item.Year_Of_Passing || '')}</td><td>${escapeHtml(item.Board_Institute || '')}</td><td>${escapeHtml(item.Class_Division || '')}</td><td>${escapeHtml(item.Percentage || '')}</td></tr>
        `);
        const complaintRows = (data.complaints || []).map((item) => `
            <tr><td>${escapeHtml(item.Date || item.On_Date || '')}</td><td>${escapeHtml(item.Complaint || item.Details || '')}</td><td>${escapeHtml(item.Action || item.Taken_Action || '')}</td><td>${escapeHtml(item.Reported_By || item.ComplaintFrom || '')}</td></tr>
        `);
        document.getElementById('detail-history').innerHTML = `
            <div class="cw-nested-grid">
                <section class="cw-detail-card"><h3><i class="ph ph-certificate"></i> Qualifications</h3>${renderTable(['Exam', 'Year', 'Board/Institute', 'Division', '%'], academicRows, 'No qualification records found.')}</section>
                <section class="cw-detail-card"><h3><i class="ph ph-warning-circle"></i> Discipline & Complaints</h3>${renderTable(['Date', 'Complaint', 'Action', 'Reported By'], complaintRows, 'No discipline records found.')}</section>
            </div>
        `;
    }

    function getFeeBalance(data = {}) {
        const summary = data.fees_summary || {};
        const balance = toNumber(summary.balance);
        if (balance !== null) return Math.max(0, balance);
        return groupFeePending(data.fee_structures || [], data.fee_transactions || [])
            .reduce((sum, item) => sum + Number(item.pending || 0), 0);
    }

    function getExamAverageFromReports(reports = []) {
        if (!reports.length) return null;
        const total = reports.reduce((sum, report) => sum + Number(report.student_percentage || 0), 0);
        return Math.round((total / reports.length) * 10) / 10;
    }

    function buildAiSummaryText(data = {}) {
        const personal = data.personal || {};
        const attendance = data.attendance || {};
        const name = personal.Stud_Name || 'This student';
        const attendancePct = toNumber(attendance.percentage) ?? 0;
        const balance = getFeeBalance(data);
        const examAverage = getExamAverageFromReports(currentStudentDetail?.examReports || []);
        const attendanceTone = attendancePct >= 90 ? 'excellent attendance' : attendancePct >= 75 ? 'steady attendance' : 'attendance below the expected 75% level';
        const feeTone = balance > 0 ? `fee balance of ${formatCurrency(balance)}` : 'no visible fee balance';
        const examTone = examAverage === null
            ? 'exam trend will appear after marks load'
            : examAverage >= 75 ? `strong exam average of ${examAverage}%`
                : examAverage >= 40 ? `developing exam average of ${examAverage}%`
                    : `exam risk with ${examAverage}% average`;
        return `${name} has ${attendancePct}% attendance, ${feeTone}, and ${examTone}. Overall signal: ${attendanceTone}; review parent follow-up if attendance, fee, or marks need support.`;
    }

    function renderAiSummary(data = {}) {
        if (!detailAiSummary) return;
        detailAiSummary.innerHTML = `
            <div class="cw-ai-icon"><i class="ph ph-sparkle"></i></div>
            <div>
                <span>AI Academic Intelligence</span>
                <p>${escapeHtml(buildAiSummaryText(data))}</p>
            </div>
        `;
    }

    function renderTeacherView(data = {}) {
        const personal = data.personal || {};
        const attendance = data.attendance || {};
        const balance = getFeeBalance(data);
        const examAverage = getExamAverageFromReports(currentStudentDetail?.examReports || []);
        const parentContact = [
            personal.Father_Name ? `Father: ${personal.Father_Name}` : '',
            personal.Mother_Name ? `Mother: ${personal.Mother_Name}` : '',
            personal.MobileNumber ? `Mobile: ${personal.MobileNumber}` : '',
        ].filter(Boolean).join(' | ');
        const followUp = [
            Number(attendance.percentage || 0) < 75 ? 'Attendance follow-up required' : '',
            balance > 0 ? 'Fee reminder required' : '',
            examAverage !== null && examAverage < 40 ? 'Academic support required' : '',
        ].filter(Boolean).join(', ') || 'No urgent follow-up visible from available data';
        document.getElementById('detail-teacher').innerHTML = `
            <div class="cw-teacher-grid">
                <section class="cw-detail-card"><h3><i class="ph ph-calendar-check"></i> Attendance</h3><p>${Number(attendance.percentage || 0)}% attendance, ${attendance.absent_days || 0} absent days.</p></section>
                <section class="cw-detail-card"><h3><i class="ph ph-exam"></i> Marks</h3><p>${examAverage === null ? 'Marks summary will update after exam data loads.' : `Current selected-exam average is ${examAverage}%.`}</p></section>
                <section class="cw-detail-card"><h3><i class="ph ph-phone"></i> Parent Contact</h3><p>${escapeHtml(parentContact || 'Parent contact is not available.')}</p></section>
                <section class="cw-detail-card"><h3><i class="ph ph-note-pencil"></i> Remarks</h3><p>${escapeHtml(personal.Remarks || 'No remarks recorded.')}</p></section>
                <section class="cw-detail-card wide"><h3><i class="ph ph-flag"></i> Follow-up</h3><p>${escapeHtml(followUp)}</p></section>
            </div>
        `;
    }

    function updateDetailNavigationState() {
        const index = studentsData.findIndex((student) => String(student.Stud_ID) === String(currentSelectedStudentId));
        if (detailPrevBtn) detailPrevBtn.disabled = index <= 0;
        if (detailNextBtn) detailNextBtn.disabled = index < 0 || index >= studentsData.length - 1;
    }

    function navigateSelectedStudent(direction) {
        const index = studentsData.findIndex((student) => String(student.Stud_ID) === String(currentSelectedStudentId));
        const nextStudent = studentsData[index + direction];
        if (!nextStudent) return;
        gridApi?.forEachNode((node) => {
            node.setSelected(String(node.data?.Stud_ID) === String(nextStudent.Stud_ID));
        });
        loadSelectedStudentDetail(nextStudent);
    }

    async function fetchStudentProfileForCompare(student) {
        try {
            const payload = await apiClient.get(profileEndpoint(student.Stud_ID));
            if (payload.status === 'success') return payload.data;
        } catch (error) {
            console.warn('Comparison detail fetch failed:', student.Stud_ID, error);
        }
        return { personal: student, attendance: {}, fees_summary: {} };
    }

    async function fetchStudentExamsForCompare(student, detail = {}) {
        const personal = detail.personal || student;
        const attendance = detail.attendance || {};
        const course = personal.Course || student.Course || selCourse.value;
        const section = personal.Section || student.Section || selSection.value;
        const academicYear = attendance.academic_year || '';
        if (!course || !student.Stud_ID) return { examReports: [], subjectCatalog: [], error: '' };
        try {
            const examList = await apiClient.get(`/progress-report/exams?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(academicYear)}`);
            const exams = examList.exams || [];
            if (!exams.length) return { examReports: [], subjectCatalog: [], error: 'No exams found' };
            const report = await apiClient.post('/progress-report/generate', {
                academic_year: academicYear,
                course,
                section,
                stud_id: student.Stud_ID,
                exams,
            });
            return {
                examReports: report.exam_reports || [],
                subjectCatalog: report.subject_catalog || [],
                error: '',
            };
        } catch (error) {
            console.warn('Comparison exam fetch failed:', student.Stud_ID, error);
            return { examReports: [], subjectCatalog: [], error: error?.message || 'Exam comparison unavailable' };
        }
    }

    async function fetchStudentComparisonBundle(student) {
        const detail = await fetchStudentProfileForCompare(student);
        const exams = await fetchStudentExamsForCompare(student, detail);
        return { student, detail, ...exams };
    }

    function renderCompareOverview(items = []) {
        const rows = items.map(({ student, detail, examReports, error }) => {
            const personal = detail.personal || student;
            const attendance = detail.attendance || {};
            const balance = getFeeBalance(detail);
            const flags = student._cwRiskFlags || getRiskFlags(student);
            const examAverage = getExamAverageFromReports(examReports || []);
            return `
                <tr>
                    <td><b>${escapeHtml(personal.Stud_Name || student.Stud_Name || student.Stud_ID)}</b><br><span>${escapeHtml(student.Stud_ID || '')}</span></td>
                    <td>${escapeHtml([personal.Course || student.Course, personal.Section || student.Section].filter(Boolean).join(' - ') || '---')}</td>
                    <td>${Number(attendance.percentage || flags.attendancePercent || 0)}%</td>
                    <td>${formatCurrency(balance || flags.feeBalance || 0)}</td>
                    <td>${examAverage === null ? escapeHtml(error || 'No exam data') : `${examAverage}%`}</td>
                    <td><div class="cw-risk-stack">${renderRiskBadges(flags)}</div></td>
                    <td>${escapeHtml(getStudentMobile(personal) || getStudentMobile(student) || '---')}</td>
                </tr>
            `;
        });
        return renderTable(['Student', 'Class', 'Attendance', 'Fee Balance', 'Exam %', 'Signals', 'Parent Mobile'], rows, 'No comparison data found.');
    }

    function renderModuleComparison(title, icon, headers, rows, emptyText) {
        return `
            <section class="cw-detail-card cw-compare-module">
                <h3><i class="ph ${icon}"></i> ${escapeHtml(title)}</h3>
                ${renderTable(headers, rows, emptyText)}
            </section>
        `;
    }

    function renderFullComparison(items = []) {
        const profileRows = items.map(({ student, detail }) => {
            const personal = detail.personal || student;
            return `
                <tr>
                    <td><b>${escapeHtml(personal.Stud_Name || student.Stud_Name || student.Stud_ID)}</b><br><span>${escapeHtml(student.Stud_ID || '')}</span></td>
                    <td>${escapeHtml(personal.AdmnNo || student.AdmnNo || '---')}</td>
                    <td>${escapeHtml(personal.Sex || student.Sex || '---')}</td>
                    <td>${escapeHtml(personal.DOB || personal.Dob || student.DOB || '---')}</td>
                    <td>${escapeHtml([personal.Category, personal.SubCategory].filter(Boolean).join(' - ') || student.Category || '---')}</td>
                    <td>${escapeHtml([personal.PEN, personal.APAAR_Number].filter(Boolean).join(' / ') || '---')}</td>
                </tr>
            `;
        });

        const attendanceRows = items.map(({ student, detail }) => {
            const attendance = detail.attendance || {};
            const flags = student._cwRiskFlags || getRiskFlags(student);
            return `
                <tr>
                    <td><b>${escapeHtml(detail.personal?.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                    <td>${Number(attendance.percentage || flags.attendancePercent || 0)}%</td>
                    <td>${attendance.total_days || 0}</td>
                    <td>${attendance.present_days || 0}</td>
                    <td>${attendance.absent_days || 0}</td>
                    <td>${escapeHtml((attendance.absent_dates || []).slice(0, 4).map((entry) => entry.date).filter(Boolean).join(', ') || '---')}</td>
                </tr>
            `;
        });

        const feeRows = items.map(({ student, detail }) => {
            const summary = detail.fees_summary || {};
            const balance = getFeeBalance(detail);
            return `
                <tr>
                    <td><b>${escapeHtml(detail.personal?.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                    <td>${formatCurrency(summary.total_expected || 0)}</td>
                    <td>${formatCurrency(summary.total_paid || 0)}</td>
                    <td>${formatCurrency(summary.total_concession || 0)}</td>
                    <td><b>${formatCurrency(balance)}</b></td>
                    <td>${(detail.fee_transactions || []).length}</td>
                </tr>
            `;
        });

        const examRows = items.flatMap(({ student, detail, examReports, error }) => {
            if (!(examReports || []).length) {
                return [`
                    <tr>
                        <td><b>${escapeHtml(detail.personal?.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                        <td colspan="6">${escapeHtml(error || 'No exam data available')}</td>
                    </tr>
                `];
            }
            return examReports.map((report) => `
                <tr>
                    <td><b>${escapeHtml(detail.personal?.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                    <td>${escapeHtml(report.exam || 'Exam')}</td>
                    <td>${report.student_total || 0} / ${report.total_max || 0}</td>
                    <td>${report.student_percentage || 0}%</td>
                    <td>${escapeHtml(report.student_grade || '---')}</td>
                    <td>${report.class_average_percentage || 0}%</td>
                    <td>${escapeHtml((report.subjects || []).map((subject) => `${subject.name}: ${subject.student_mark}/${subject.max_mark}`).join(', ') || '---')}</td>
                </tr>
            `);
        });

        const parentRows = items.map(({ student, detail }) => {
            const personal = detail.personal || student;
            return `
                <tr>
                    <td><b>${escapeHtml(personal.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                    <td>${escapeHtml(personal.Father_Name || '---')}</td>
                    <td>${escapeHtml(personal.Mother_Name || '---')}</td>
                    <td>${escapeHtml(getStudentMobile(personal) || getStudentMobile(student) || '---')}</td>
                    <td>${escapeHtml(personal.EmailId || '---')}</td>
                    <td>${escapeHtml([personal.Res_Door_no, personal.Res_Street, personal.Res_Village, personal.Res_Mandal, personal.Res_Dist].filter(Boolean).join(', ') || student.Address || '---')}</td>
                </tr>
            `;
        });

        const followUpRows = items.map(({ student, detail, examReports }) => {
            const attendance = detail.attendance || {};
            const flags = student._cwRiskFlags || getRiskFlags(student);
            const balance = getFeeBalance(detail);
            const examAverage = getExamAverageFromReports(examReports || []);
            const actions = [
                Number(attendance.percentage || flags.attendancePercent || 0) < 75 ? 'Attendance follow-up' : '',
                balance > 0 ? 'Fee reminder' : '',
                examAverage !== null && examAverage < 40 ? 'Academic support' : '',
                flags.missingDocs ? 'Documents pending' : '',
            ].filter(Boolean);
            return `
                <tr>
                    <td><b>${escapeHtml(detail.personal?.Stud_Name || student.Stud_Name || student.Stud_ID)}</b></td>
                    <td><div class="cw-risk-stack">${renderRiskBadges(flags)}</div></td>
                    <td>${escapeHtml(actions.join(', ') || 'No urgent follow-up visible')}</td>
                    <td>${escapeHtml(buildAiSummaryForComparison(detail, examReports || []))}</td>
                </tr>
            `;
        });

        return `
            <div class="cw-compare-modules">
                ${renderModuleComparison('Overview', 'ph-gauge', ['Student', 'Class', 'Attendance', 'Fee Balance', 'Exam %', 'Signals', 'Parent Mobile'], extractRowsFromTable(renderCompareOverview(items)), 'No overview data found.')}
                ${renderModuleComparison('Profile & Documents', 'ph-identification-card', ['Student', 'Adm No', 'Gender', 'DOB', 'Category', 'PEN / APAAR'], profileRows, 'No profile data found.')}
                ${renderModuleComparison('Attendance', 'ph-calendar-check', ['Student', '%', 'Working', 'Present', 'Absent', 'Recent Absences'], attendanceRows, 'No attendance data found.')}
                ${renderModuleComparison('Fees', 'ph-wallet', ['Student', 'Expected', 'Paid', 'Concession', 'Balance', 'Transactions'], feeRows, 'No fee data found.')}
                ${renderModuleComparison('Exams & Marks', 'ph-exam', ['Student', 'Exam', 'Total', '%', 'Grade', 'Class Avg', 'Subject Marks'], examRows, 'No exam data found.')}
                ${renderModuleComparison('Parent Contact', 'ph-phone', ['Student', 'Father', 'Mother', 'Mobile', 'Email', 'Address'], parentRows, 'No parent contact data found.')}
                ${renderModuleComparison('AI Follow-up', 'ph-sparkle', ['Student', 'Signals', 'Action', 'AI Summary'], followUpRows, 'No follow-up data found.')}
            </div>
        `;
    }

    function extractRowsFromTable(tableHtml = '') {
        const match = tableHtml.match(/<tbody>([\s\S]*)<\/tbody>/);
        return match ? [match[1]] : [];
    }

    function buildAiSummaryForComparison(detail = {}, examReports = []) {
        const previousDetail = currentStudentDetail;
        currentStudentDetail = { ...(currentStudentDetail || {}), examReports };
        const text = buildAiSummaryText(detail);
        currentStudentDetail = previousDetail;
        return text;
    }

    async function renderComparisonFromSelection() {
        if (!compareContent || !gridApi) return;
        const selectedRows = gridApi.getSelectedRows().filter((row) => row?.Stud_ID);
        if (selectedRows.length < 2 || selectedRows.length > 5) {
            compareContent.innerHTML = '<div class="cw-detail-note"><i class="ph ph-info"></i>Select 2 to 5 students from the grid for quick comparison.</div>';
            return;
        }
        compareContent.innerHTML = '<div class="cw-detail-note"><i class="ph ph-spinner-gap"></i>Loading full comparison: profile, attendance, fees, exams, and follow-up...</div>';
        const bundles = await Promise.all(selectedRows.map((student) => fetchStudentComparisonBundle(student)));
        compareContent.innerHTML = renderFullComparison(bundles);
    }

    function renderSelectedStudentDetail(studId, data) {
        const personal = data.personal || {};
        const attendance = data.attendance || {};
        currentSelectedStudentId = studId;
        currentStudentDetail = { studId, data, examReports: [] };
        setSafeText(detailName, personal.Stud_Name || studId);
        setSafeText(detailId, `ID: ${studId} | Adm No: ${personal.AdmnNo || '---'}`);
        setSafeText(detailClass, `Class: ${personal.Course || '---'} - ${personal.Section || '---'}`);
        setSafeText(detailAy, `Academic Year: ${attendance.academic_year || '---'}`);
        detailPhoto.src = `${PHOTO_BASE}/${encodeURIComponent(studId)}?ts=${Date.now()}`;
        detailPhoto.onerror = function handlePhotoError() {
            this.src = FALLBACK_PHOTO;
        };
        detailOpenProfile.href = `StudentDetailedView.html?stud_id=${encodeURIComponent(studId)}`;

        renderProfile(personal);
        renderAttendance(attendance);
        renderFees(data);
        renderExams(data, studId);
        renderAiSummary(data);
        renderTeacherView(data);
        renderHistory(data);
        detailEmpty.classList.add('hidden');
        detailContent.classList.remove('hidden');
        detailPanel.classList.remove('hidden');
        updateDetailNavigationState();
    }

    async function loadSelectedStudentDetail(student) {
        currentSelectedStudentId = student.Stud_ID;
        detailPanel.classList.remove('hidden');
        detailEmpty.classList.add('hidden');
        detailContent.classList.remove('hidden');
        setSafeText(detailName, student.Stud_Name || student.Stud_ID);
        setSafeText(detailId, `ID: ${student.Stud_ID} | Loading complete record...`);
        setSafeText(detailClass, `Class: ${selCourse.value || '---'} - ${student.Section || selSection.value || '---'}`);
        setSafeText(detailAy, 'Academic Year: Loading...');
        showLoader('Loading Complete Student Profile', 'Collecting profile, attendance, fee, and exam history...', 22);

        if (selectedDetailAbortController) selectedDetailAbortController.abort();
        selectedDetailAbortController = new AbortController();
        try {
            const data = await apiClient.get(profileEndpoint(student.Stud_ID));
            setLoadingProgress(74, 'Preparing Student Tabs', 'Rendering profile and academic intelligence...');
            if (data.status === 'success') {
                renderSelectedStudentDetail(student.Stud_ID, data.data);
                setLoadingProgress(92, 'Almost Ready', 'Opening selected student workspace...');
                detailPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
                showToast(data.message || 'Student detail not found.', 'error');
                resetSelectedStudentDetail();
            }
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error(error);
                showToast('Failed to load selected student detail.', 'error');
            }
        } finally {
            hideLoader();
        }
    }

    document.getElementById('student-detail-tabs')?.addEventListener('click', (event) => {
        const tab = event.target.closest('.cw-tab');
        if (!tab) return;
        document.querySelectorAll('.cw-tab').forEach((item) => item.classList.remove('active'));
        document.querySelectorAll('.cw-tab-panel').forEach((item) => item.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(tab.dataset.tab)?.classList.add('active');
    });

    document.querySelector('#detail-profile')?.addEventListener('click', (event) => {
        const tab = event.target.closest('.cw-sub-tab');
        if (!tab) return;
        document.querySelectorAll('.cw-sub-tab').forEach((item) => item.classList.remove('active'));
        document.querySelectorAll('.cw-sub-panel').forEach((item) => item.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(tab.dataset.subtab)?.classList.add('active');
    });

    detailPrevBtn?.addEventListener('click', () => navigateSelectedStudent(-1));
    detailNextBtn?.addEventListener('click', () => navigateSelectedStudent(1));

    document.querySelectorAll('.cw-size-btn').forEach((button) => {
        button.addEventListener('click', () => {
            document.querySelectorAll('.cw-size-btn').forEach((item) => item.classList.remove('active'));
            button.classList.add('active');
            detailPanel.classList.remove('is-compact', 'is-comfort', 'is-full');
            detailPanel.classList.add(`is-${button.dataset.size || 'comfort'}`);
        });
    });

    compareBtn?.addEventListener('click', () => {
        comparePanel?.classList.remove('hidden');
        renderComparisonFromSelection();
        comparePanel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    compareCloseBtn?.addEventListener('click', () => {
        comparePanel?.classList.add('hidden');
    });

    loadCompactSchoolHeader();
    initGrid();
    initFilters();
});
