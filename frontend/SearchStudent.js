/* SearchStudent.js */
import { API_BASE, apiClient, applyRememberedValue, getCurrentAcademicYearCached, rememberFieldValue } from './common/common.js';

let gridApi;
let currentRows = [];
const getStudentMobile = (row) => row?.MobileNumber || row?.mobile || row?.Mobile || row?.Mobile_No || '';
const PHOTO_BASE = `${API_BASE}/studentDetailedView/photo`;
const FALLBACK_PHOTO = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTQwIiBoZWlnaHQ9IjE0MCIgdmlld0JveD0iMCAwIDE0MCAxNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZyI+PHJlY3Qgd2lkdGg9IjE0MCIgaGVpZ2h0PSIxNDAiIHJ4PSIyOCIgZmlsbD0iI2U0ZThmMCIvPjxjaXJjbGUgY3g9IjcwIiBjeT0iNTQiIHI9IjI2IiBmaWxsPSIjOTRhM2I4Ii8+PHBhdGggZD0iTTI4IDEyMGM3LTI4IDc3LTI4IDg0IDB6IiBmaWxsPSIjOTRhM2I4Ii8+PC9zdmc+';
const cardThemes = ['aurora', 'mint', 'sunset', 'ocean', 'berry', 'graphite', 'gold', 'cyber'];
const cardSizeLabels = ['Small', 'Medium', 'Large'];
const mobileResultsQuery = window.matchMedia('(max-width: 900px)');

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function firstValue(row, keys, fallback = '-') {
    for (const key of keys) {
        const value = row?.[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
    return fallback;
}

function getStudentPhotoUrl(studId) {
    return `${PHOTO_BASE}/${encodeURIComponent(studId || '')}?ts=${Date.now()}`;
}

function openStudentPreview(studId) {
    if (!studId) return;
    window.location.href = `StudentDetailedView.html?stud_id=${encodeURIComponent(studId)}`;
}

function openStudentEdit(studId) {
    if (!studId) return;
    window.location.href = `editStudent.html?stud_id=${encodeURIComponent(studId)}`;
}

function renderActionButtons(params) {
    const studId = params?.data?.Stud_ID;
    if (!studId) return '';

    return `
        <div class="student-action-group">
            <button type="button" class="student-action-btn student-action-btn--preview" data-action="preview" data-stud-id="${studId}" title="Preview Student">
                <i class="ph ph-eye"></i>
            </button>
            <button type="button" class="student-action-btn student-action-btn--edit" data-action="edit" data-stud-id="${studId}" title="Edit Student">
                <i class="ph ph-pencil-simple"></i>
            </button>
        </div>
    `;
}

const gridOptions = {
    theme: 'legacy',
    columnDefs: [
        { headerName: 'Student', field: 'Stud_Name', minWidth: 220, flex: 1.7, cellRenderer: params => {
            const wrap = document.createElement('div'); wrap.className = 'table-student';
            const avatar = document.createElement('span'); avatar.className = 'student-avatar'; avatar.textContent = String(params.value || '?').split(/\s+/).slice(0, 2).map(word => word[0]).join('');
            const photo = document.createElement('img'); photo.src = getStudentPhotoUrl(params.data.Stud_ID); photo.alt = ''; photo.loading = 'lazy'; photo.onerror = () => photo.remove(); avatar.append(photo);
            const text = document.createElement('span'); text.innerHTML = `<strong>${escapeHtml(params.value)}</strong><small>ID: ${escapeHtml(params.data.Stud_ID)}</small>`;
            wrap.append(avatar, text); return wrap;
        } },
        { headerName: 'Admission no.', field: 'AdmnNo', minWidth: 150, flex: 1.1 },
        { headerName: 'Class / Section', field: 'Course', minWidth: 130, flex: 1, valueGetter: p => [p.data.Course, p.data.Section].filter(Boolean).join(' - ') },
        { headerName: 'Parent / Contact', field: 'Father_Name', minWidth: 190, flex: 1.4, cellRenderer: p => `<div class="table-contact">${escapeHtml(p.value || '—')}<small>${escapeHtml(getStudentMobile(p.data) || '—')}</small></div>` },
        { headerName: 'Gender', field: 'Sex', minWidth: 95, flex: .7 },
        { headerName: 'Category', field: 'Category', minWidth: 95, flex: .7 },
        { headerName: 'Hostel', field: 'Hostler', minWidth: 90, flex: .6, cellRenderer: p => { const yes = p.value === true || ['true','yes','1'].includes(String(p.value).toLowerCase()); return `<span class="hostel-pill ${yes ? 'yes' : ''}">${yes ? 'Yes' : 'No'}</span>`; } },
        { headerName: 'Actions', field: 'action', width: 100, sortable: false, filter: false, cellRenderer: renderActionButtons }
    ],
    rowHeight: 62,
    headerHeight: 44,
    onSelectionChanged: updateSelection,
    defaultColDef: {
        resizable: true,
        sortable: true,
        filter: true
    },
    rowSelection: {
        mode: 'multiRow',
        enableClickSelection: false,
        selectAll: 'currentPage',
    },
    animateRows: true,
    pagination: true,
    paginationPageSize: 20,
    onRowDoubleClicked: (event) => {
        // Redirect to student detailed view
        const studId = event.data.Stud_ID;
        openStudentPreview(studId);
    }
};

document.addEventListener('DOMContentLoaded', async () => {
    initGrid();
    initWorkspace();
    await setAcademicYearNote();
    await loadFilterOptions();
    initMultiFilters();
    updateFilterChips();
    
    // Check if there are any predefined search params in URL (optional)
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('course') || urlParams.has('name') || urlParams.has('q') || urlParams.has('studid')) {
        setFilterValue(document.getElementById('flt-course'), urlParams.get('course') || '');
        document.getElementById('flt-name').value = urlParams.get('name') || "";
        const rawQ = urlParams.get('q') || '';
        if (urlParams.get('studid')) {
            document.getElementById('flt-studid').value = urlParams.get('studid') || '';
        } else if (rawQ) {
            if (/^\d+$/.test(rawQ) || rawQ.toLowerCase().startsWith('st') || rawQ.toLowerCase().startsWith('adm')) {
                document.getElementById('flt-studid').value = rawQ;
            } else {
                document.getElementById('flt-name').value = rawQ;
            }
        }
        performSearch();
    }



    // Event Listeners
    document.getElementById('btn-search').addEventListener('click', performSearch);
    document.getElementById('btn-search-floating')?.addEventListener('click', () => {
        document.getElementById('btn-search')?.click();
    });
    document.getElementById('btn-search').disabled = false;
    document.getElementById('btn-search-floating').disabled = false;
    document.getElementById('btn-reset').addEventListener('click', resetFilters);
    document.getElementById('btn-export-excel').addEventListener('click', exportToExcel);
    document.getElementById('btn-export-csv').addEventListener('click', exportToCsv);
    document.getElementById('btn-print-results')?.addEventListener('click', printResults);
    document.getElementById('searchGrid').addEventListener('click', handleGridActionClick);
    document.getElementById('mobileGridView')?.addEventListener('click', handleGridActionClick);
    document.getElementById('studentCardView')?.addEventListener('click', handleGridActionClick);
    document.getElementById('studentSummaryView')?.addEventListener('click', handleGridActionClick);
    window.addEventListener('erp-offline-cache-updated', handleSearchCacheUpdated);
    document.getElementById('show-style')?.addEventListener('change', applyShowStyle);
    document.getElementById('card-size-slider')?.addEventListener('input', applyCardSize);
    document.getElementById('btn-export-cards-pdf')?.addEventListener('click', exportCardsToPdf);
    mobileResultsQuery.addEventListener?.('change', () => {
        applyResponsiveGridColumns();
        applyShowStyle();
    });
    applyCardSize();
    document.getElementById('flt-quick-search').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            applyQuickSearch();
            performSearch();
        }
    });
    
    // Press Enter to search in text inputs
    const textInputs = document.querySelectorAll('.filter-group input');
    textInputs.forEach(input => {
        if (input.id === 'flt-quick-search') return;
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') performSearch();
        });
    });
});

function applySearchRows(rows = [], totalCount = rows.length) {
    currentRows = rows;
    gridApi.setGridOption('rowData', currentRows);
    renderStudentCards(currentRows);
    renderMobileGrid(currentRows);
    renderStudentSummary(currentRows);
    applyShowStyle();
    document.getElementById('lbl-total-count').textContent = `${totalCount} students`;
    document.getElementById('search-status').textContent = 'Last updated just now';
    updateFilterChips();
}

function handleSearchCacheUpdated(event) {
    const detail = event?.detail || {};
    if (detail.endpoint !== '/search/students') return;
    const data = detail.data || {};
    if (data.status !== 'success') return;
    applySearchRows(data.data || [], data.total_count ?? (data.data || []).length);
}

async function setAcademicYearNote() {
    const note = document.getElementById('search-academic-year-note');
    try {
        const academicYear = await getCurrentAcademicYearCached();
        note.textContent = `Academic Year: ${academicYear || '---'}`;
    } catch (_) {
        note.textContent = 'Academic Year: ---';
    }
}

function initGrid() {
    const gridDiv = document.querySelector('#searchGrid');
    gridApi = agGrid.createGrid(gridDiv, gridOptions);
    applyResponsiveGridColumns();
}

function getShowStyle() {
    return document.getElementById('show-style')?.value || 'grid';
}

function applyShowStyle() {
    const style = getShowStyle();
    const showCards = style === 'card';
    const showSummary = style === 'summary';
    const showMobileGrid = false;
    const resultsPanel = document.getElementById('searchGrid')?.closest('.glass-panel');
    resultsPanel?.classList.toggle('is-mobile-native-grid', showMobileGrid);
    document.getElementById('searchGrid')?.classList.toggle('hidden', showCards || showSummary || showMobileGrid);
    document.getElementById('mobileGridView')?.classList.toggle('hidden', !showMobileGrid);
    document.getElementById('studentCardView')?.classList.toggle('hidden', !showCards);
    document.getElementById('studentSummaryView')?.classList.toggle('hidden', !showSummary);
    if (showCards) {
        renderStudentCards(currentRows);
    } else if (showSummary) {
        renderStudentSummary(currentRows);
    } else if (showMobileGrid) {
        renderMobileGrid(currentRows);
    } else if (gridApi) {
        applyResponsiveGridColumns();
        setTimeout(() => gridApi.sizeColumnsToFit?.(), 80);
    }
}

function getSummaryStatus(student, index) {
    const hostler = Number(firstValue(student, ['Hostler'], 0));
    const seat = String(firstValue(student, ['Seat_Type', 'Seattype', 'SeatType'], '')).toLowerCase();
    const category = firstValue(student, ['Category'], '');
    if (hostler) return { tone: 'violet', progress: 82 };
    if (seat.includes('conv') || seat.includes('scholar')) return { tone: 'green', progress: 74 };
    if (String(category).toLowerCase().includes('bc')) return { tone: 'amber', progress: 58 };
    const presets = [
        { tone: 'green', progress: 86 },
        { tone: 'orange', progress: 67 },
        { tone: 'blue', progress: 78 },
        { tone: 'red', progress: 35 },
    ];
    return presets[index % presets.length];
}

function renderStudentSummary(rows = []) {
    const container = document.getElementById('studentSummaryView');
    if (!container) return;

    if (!rows.length) {
        container.innerHTML = `
            <div class="student-summary-empty">
                <i class="ph ph-squares-four"></i>
                <h3>No summary yet</h3>
                <p>Search students to see grouped summary cards.</p>
            </div>
        `;
        return;
    }

    const grouped = new Map();
    rows.forEach((student) => {
        const course = firstValue(student, ['Course', 'StudCourse'], 'Unassigned');
        const section = firstValue(student, ['Section', 'StudSection'], '');
        const key = `${course}${section && section !== '-' ? ` - ${section}` : ''}`;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(student);
    });

    const groups = Array.from(grouped.entries());
    container.innerHTML = `
        <div class="student-summary-phone">
            <div class="summary-appbar">
                <h3>All students</h3>
                <div class="summary-appbar-actions">
                    <i class="ph ph-magnifying-glass"></i>
                    <i class="ph ph-arrows-down-up"></i>
                </div>
            </div>
            <div class="summary-groups">
                ${groups.map(([groupName, students], groupIndex) => `
                    <section class="summary-group">
                        <div class="summary-group-head">
                            <h4>${escapeHtml(groupName)}</h4>
                            <span>${students.length}</span>
                        </div>
                        <div class="summary-card-grid">
                            ${students.map((student, index) => {
                                const rowIndex = groupIndex + index;
                                const studId = firstValue(student, ['Stud_ID', 'id'], '');
                                const name = firstValue(student, ['Stud_Name', 'Student_Name', 'Name'], 'Student');
                                const father = firstValue(student, ['Father_Name', 'father_name'], '');
                                const admNo = firstValue(student, ['AdmnNo', 'AdmissionNo'], '-');
                                const status = getSummaryStatus(student, rowIndex);
                                const isStarred = rowIndex % 3 === 1;
                                return `
                                    <article class="summary-student-card summary-tone-${status.tone}" data-stud-id="${escapeHtml(studId)}">
                                        <div class="summary-student-top">
                                            <img src="${getStudentPhotoUrl(studId)}" alt="${escapeHtml(name)} photo" onerror="this.src='${FALLBACK_PHOTO}'">
                                            ${isStarred ? '<i class="ph ph-star-fill summary-star"></i>' : ''}
                                            <button type="button" class="summary-menu student-action-btn" data-action="preview" data-stud-id="${escapeHtml(studId)}" title="Open student">
                                                <i class="ph ph-dots-three-vertical"></i>
                                            </button>
                                        </div>
                                        <div class="summary-status">${escapeHtml(name)}</div>
                                        <div class="summary-progress">
                                            <span style="width:${Math.max(8, Math.min(100, status.progress))}%"></span>
                                            <b>${status.progress}%</b>
                                        </div>
                                        <h5>${escapeHtml(father || 'Student Profile')}</h5>
                                        <p>ID ${escapeHtml(studId || '-')} | Adm ${escapeHtml(admNo)}</p>
                                        ${father ? `<small>${escapeHtml(father)}</small>` : ''}
                                    </article>
                                `;
                            }).join('')}
                        </div>
                    </section>
                `).join('')}
            </div>
        </div>
    `;
}

function applyResponsiveGridColumns() {
    // Column visibility is controlled by the user's column menu.
}

function applyCardSize() {
    const slider = document.getElementById('card-size-slider');
    const value = Number(slider?.value || 1);
    const size = cardSizeLabels[value] || 'Medium';
    const container = document.getElementById('studentCardView');
    document.getElementById('card-size-label').textContent = size;
    container?.classList.toggle('card-size-small', value === 0);
    container?.classList.toggle('card-size-medium', value === 1);
    container?.classList.toggle('card-size-large', value === 2);
}

function renderStudentCards(rows = []) {
    const container = document.getElementById('studentCardView');
    if (!container) return;

    if (!rows.length) {
        container.innerHTML = `
            <div class="student-card-empty">
                <i class="ph ph-identification-card"></i>
                <h3>No student cards yet</h3>
                <p>Search students, then switch to Card view for business-card style profiles.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = rows.map((student, index) => {
        const studId = firstValue(student, ['Stud_ID', 'id'], '');
        const name = firstValue(student, ['Stud_Name', 'Student_Name', 'Name'], 'Student');
        const father = firstValue(student, ['Father_Name', 'father_name'], '-');
        const mother = firstValue(student, ['Mother_Name', 'mother_name'], '-');
        const course = firstValue(student, ['Course', 'course'], '-');
        const section = firstValue(student, ['Section', 'section'], '-');
        const gender = firstValue(student, ['Sex', 'Gender', 'gender'], '-');
        const mobile = getStudentMobile(student) || '-';
        const admNo = firstValue(student, ['AdmnNo', 'AdmissionNo'], '-');
        const seat = firstValue(student, ['Seat_Type', 'Seattype', 'SeatType'], '-');
        const category = firstValue(student, ['Category'], '-');
        const blood = firstValue(student, ['Blood_Group', 'BloodGroup'], '-');
        const theme = cardThemes[index % cardThemes.length];

        return `
            <article class="student-business-card card-theme-${theme}" data-stud-id="${escapeHtml(studId)}">
                <div class="card-orb card-orb-one"></div>
                <div class="card-orb card-orb-two"></div>
                <div class="student-card-top">
                    <div class="student-card-photo-wrap">
                        <img class="student-card-photo" src="${getStudentPhotoUrl(studId)}" alt="${escapeHtml(name)} photo" onerror="this.src='${FALLBACK_PHOTO}'">
                    </div>
                    <div class="student-card-title">
                        <span class="student-card-id">ID ${escapeHtml(studId || '-')} | Adm ${escapeHtml(admNo)}</span>
                        <h3>${escapeHtml(name)}</h3>
                        <p>${escapeHtml(course)} / Section ${escapeHtml(section)}</p>
                    </div>
                </div>
                <div class="student-card-metrics">
                    <span>${escapeHtml(gender)}</span>
                    <span>${escapeHtml(seat)}</span>
                    <span>${escapeHtml(category)}</span>
                </div>
                <div class="student-card-details">
                    <div><b>Father</b><span>${escapeHtml(father)}</span></div>
                    <div><b>Mother</b><span>${escapeHtml(mother)}</span></div>
                    <div><b>Mobile</b><span>${escapeHtml(mobile)}</span></div>
                    <div><b>Blood</b><span>${escapeHtml(blood)}</span></div>
                </div>
                <div class="student-card-actions">
                    <button type="button" class="student-action-btn" data-action="preview" data-stud-id="${escapeHtml(studId)}"><i class="ph ph-eye"></i> View</button>
                    <button type="button" class="student-action-btn" data-action="edit" data-stud-id="${escapeHtml(studId)}"><i class="ph ph-pencil-simple"></i> Edit</button>
                </div>
            </article>
        `;
    }).join('');
}

function renderMobileGrid(rows = []) {
    const container = document.getElementById('mobileGridView');
    if (!container) return;

    if (!rows.length) {
        container.innerHTML = `
            <div class="mobile-grid-empty">
                <i class="ph ph-table"></i>
                <h3>No students found</h3>
                <p>Change filters and search again.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="mobile-grid-table-wrap">
            <table class="mobile-grid-table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Student</th>
                        <th>Class</th>
                        <th>Sec</th>
                        <th>Mobile</th>
                        <th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows.map((student) => {
                        const studId = firstValue(student, ['Stud_ID', 'id'], '');
                        const name = firstValue(student, ['Stud_Name', 'Student_Name', 'Name'], '-');
                        const course = firstValue(student, ['Course', 'StudCourse'], '-');
                        const section = firstValue(student, ['Section', 'StudSection'], '-');
                        const mobile = getStudentMobile(student) || '-';
                        return `
                            <tr>
                                <td><strong>${escapeHtml(studId || '-')}</strong></td>
                                <td>${escapeHtml(name)}</td>
                                <td>${escapeHtml(course)}</td>
                                <td>${escapeHtml(section)}</td>
                                <td>${escapeHtml(mobile)}</td>
                                <td>
                                    <div class="student-action-group mobile-grid-actions">
                                        <button type="button" class="student-action-btn student-action-btn--preview" data-action="preview" data-stud-id="${escapeHtml(studId)}" title="Preview Student">
                                            <i class="ph ph-eye"></i>
                                        </button>
                                        <button type="button" class="student-action-btn student-action-btn--edit" data-action="edit" data-stud-id="${escapeHtml(studId)}" title="Edit Student">
                                            <i class="ph ph-pencil-simple"></i>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

async function loadFilterOptions() {
    showLoader(true);
    try {
        const data = await apiClient.get('/search/filters');

        if (data.status === 'success') {
            populateSelect('flt-course', data.filters.courses);
            populateSelect('flt-section', data.filters.sections);
            populateSelect('flt-category', data.filters.categories);
            populateSelect('flt-subcategory', data.filters.sub_categories);
            populateSelect('flt-seattype', data.filters.seat_types);
            populateSelect('flt-bloodgroup', data.filters.blood_groups);
        }
    } catch (error) {
        console.error('Error loading filters:', error);
    } finally {
        showLoader(false);
    }
}

function populateSelect(id, items) {
    const select = document.getElementById(id);
    const defaultValue = select.options[0].text;
    select.innerHTML = `<option value="">${defaultValue}</option>`; // Keep first option
    
    if (items && Array.isArray(items)) {
        items.forEach(item => {
            if (item) {
                const opt = document.createElement('option');
                opt.value = item;
                opt.textContent = item;
                select.appendChild(opt);
            }
        });
    }
    if (id === 'flt-course') {
        applyRememberedValue('student_search_course', select);
    }
    if (id === 'flt-section') {
        applyRememberedValue('student_search_section', select);
    }
}

async function performSearch() {
    applyQuickSearch();
    updateFilterChips();
    const filters = {
        AdmnNo: document.getElementById('flt-admno').value,
        Stud_ID: document.getElementById('flt-studid').value,
        PEN: document.getElementById('flt-pen').value,
        APAAR_Number: document.getElementById('flt-apaar').value,
        Student_Aadhar_Number: document.getElementById('flt-student-aadhar').value,
        Father_Aadhar_Number: document.getElementById('flt-father-aadhar').value,
        Mother_Aadhar_Number: document.getElementById('flt-mother-aadhar').value,
        Course: readFilterValue(document.getElementById('flt-course')),
        Section: readFilterValue(document.getElementById('flt-section')),
        Stud_Name: document.getElementById('flt-name').value,
        SurName: document.getElementById('flt-surname').value,
        Father_Name: document.getElementById('flt-father-name').value,
        Mother_Name: document.getElementById('flt-mother-name').value,
        Sex: readFilterValue(document.getElementById('flt-sex')),
        Hostler: readFilterValue(document.getElementById('flt-hostler')).map(value => value === 'true'),
        Category: readFilterValue(document.getElementById('flt-category')),
        SubCategory: readFilterValue(document.getElementById('flt-subcategory')),
        Seattype: readFilterValue(document.getElementById('flt-seattype')),
        Phone: document.getElementById('flt-phone').value,
        BloodGroup: readFilterValue(document.getElementById('flt-bloodgroup')),
        Village: document.getElementById('flt-village').value
    };

    setGridLoader(true);
    try {
        const data = await apiClient.post('/search/students', filters);

        if (data.status === 'success') {
            applySearchRows(data.data || [], data.total_count ?? (data.data || []).length);
        }
    } catch (error) {
        console.error('Search failed:', error);
        document.getElementById('search-status').textContent = 'Search failed. Please try again.';
    } finally {
        setGridLoader(false);
    }
}

function applyQuickSearch() {
    const input = document.getElementById('flt-quick-search');
    const query = (input?.value || '').trim();
    if (!query) return;

    const queryLower = query.toLowerCase();
    document.getElementById('flt-admno').value = '';
    document.getElementById('flt-studid').value = '';
    document.getElementById('flt-pen').value = '';
    document.getElementById('flt-apaar').value = '';
    document.getElementById('flt-student-aadhar').value = '';
    document.getElementById('flt-father-aadhar').value = '';
    document.getElementById('flt-mother-aadhar').value = '';
    document.getElementById('flt-name').value = '';
    document.getElementById('flt-surname').value = '';
    document.getElementById('flt-father-name').value = '';
    document.getElementById('flt-mother-name').value = '';
    document.getElementById('flt-phone').value = '';

    if (queryLower.startsWith('adm')) { document.getElementById('flt-admno').value = query; return; }
    if (/^\+?[\d\s-]{10,14}$/.test(query) && query.replace(/\D/g, '').length === 10) { document.getElementById('flt-phone').value = query.replace(/\D/g, ''); return; }
    if (query.length === 12 && /^\d+$/.test(query)) { document.getElementById('flt-student-aadhar').value = query; return; }
    if (/^\d+$/.test(query) || queryLower.startsWith('st')) {
        document.getElementById('flt-studid').value = query;
        return;
    }
    if (queryLower.startsWith('pen')) {
        document.getElementById('flt-pen').value = query;
        return;
    }
    if (query.length >= 12 && /^\d+$/.test(query)) {
        document.getElementById('flt-student-aadhar').value = query;
        return;
    }
    document.getElementById('flt-name').value = query;
}

function resetFilters() {
    document.getElementById('flt-quick-search').value = '';
    const inputs = document.querySelectorAll('.filter-group input, .filter-group select');
    inputs.forEach(input => {
        setFilterValue(input, '');
    });
    document.getElementById('show-style').value = 'grid';
    currentRows = [];
    gridApi.setGridOption('rowData', []);
    renderStudentCards(currentRows);
    renderMobileGrid(currentRows);
    renderStudentSummary(currentRows);
    applyShowStyle();
    document.getElementById('lbl-total-count').textContent = "Showing 0 matching students";
    updateFilterChips();
}

function handleGridActionClick(event) {
    const actionButton = event.target.closest('.student-action-btn');
    if (!actionButton) return;

    event.preventDefault();
    event.stopPropagation();

    const studId = actionButton.dataset.studId;
    const action = actionButton.dataset.action;

    if (action === 'preview') {
        openStudentPreview(studId);
        return;
    }

    if (action === 'edit') {
        openStudentEdit(studId);
    }
}

async function exportToExcel() {
    const XLSX = await import('xlsx');
    const rows = []; gridApi.forEachNodeAfterFilterAndSort(node => rows.push(node.data));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Students');
    XLSX.writeFile(book, 'Student_Search_Results.xlsx');
}

function exportToCsv() {
    gridApi.exportDataAsCsv({
        fileName: `Student_Search_Results_${new Date().toISOString().split('T')[0]}`
    });
}

function exportCardsToPdf() {
    if (!currentRows.length) {
        alert('Search students first, then export card view to PDF.');
        return;
    }
    const previousStyle = getShowStyle();
    document.getElementById('show-style').value = 'card';
    applyShowStyle();
    document.body.classList.add('print-card-view');
    setTimeout(() => {
        window.print();
        document.body.classList.remove('print-card-view');
        document.getElementById('show-style').value = previousStyle;
        applyShowStyle();
    }, 250);
}

function printResults() {
    window.print();
}

function showLoader(show) {
    const loader = document.getElementById('loader');
    if (show) loader.classList.remove('hidden');
    else loader.classList.add('hidden');
}

function setGridLoader(show) {
    const loader = document.getElementById('grid-loader');
    if (show) loader.classList.remove('hidden');
    else loader.classList.add('hidden');
}

function updateSelection() {
    const count = gridApi.getSelectedRows().length;
    document.getElementById('selection-bar').hidden = !count;
    document.getElementById('selection-count').textContent = `${count} selected`;
}

function filterFields() { return [...document.querySelectorAll('[id^="flt-"]')]; }
function readFilterValue(field) {
    return field.multiple ? [...field.selectedOptions].map(option => option.value).filter(Boolean) : field.value;
}
function setFilterValue(field, value) {
    if (field.multiple) {
        const values = Array.isArray(value) ? value : value ? [value] : [];
        [...field.options].forEach(option => { option.selected = values.includes(option.value); });
        field.dispatchEvent(new Event('change'));
    } else field.value = value;
}
function initMultiFilters() {
    document.querySelectorAll('.filter-group select').forEach(field => {
        const placeholder = field.options[0].textContent;
        const initial = field.value;
        field.multiple = true; field.hidden = true;
        [...field.options].forEach(option => { option.selected = !!initial && option.value === initial; });
        const menu = document.createElement('details'); menu.className = 'multi-filter';
        const summary = document.createElement('summary');
        const label = field.closest('.filter-group').querySelector('label');
        label.htmlFor = `${field.id}-summary`; summary.id = label.htmlFor;
        const choices = document.createElement('div'); choices.className = 'multi-filter-options';
        const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'text-button'; clear.textContent = 'Clear selection';
        clear.onclick = () => setFilterValue(field, []); choices.append(clear);
        const boxes = [];
        [...field.options].filter(option => option.value).forEach(option => {
            const row = document.createElement('label'); const box = document.createElement('input'); box.type = 'checkbox'; box.checked = option.selected;
            box.onchange = () => { option.selected = box.checked; field.dispatchEvent(new Event('change')); };
            boxes.push([box, option]); row.append(box, document.createTextNode(option.textContent)); choices.append(row);
        });
        const sync = () => {
            const selected = [...field.selectedOptions].filter(option => option.value);
            summary.textContent = selected.length ? selected.map(option => option.textContent).join(', ') : placeholder;
            summary.setAttribute('aria-label', `${label.textContent}: ${summary.textContent}`);
            boxes.forEach(([box, option]) => { box.checked = option.selected; });
        };
        field.addEventListener('change', sync); sync(); menu.append(summary, choices); field.after(menu);
        menu.addEventListener('keydown', event => { if (event.key === 'Escape') { menu.open = false; summary.focus(); } });
    });
}
function updateFilterChips() {
    const container = document.getElementById('active-filters'); container.replaceChildren();
    let count = 0;
    for (const field of filterFields()) {
        if (field.id === 'flt-quick-search') continue;
        const values = field.multiple ? readFilterValue(field) : field.value ? [field.value] : [];
        if (values.length) count++;
        for (const value of values) {
            const chip = document.createElement('button'); chip.className = 'filter-chip';
            const label = field.closest('.filter-group')?.querySelector('label')?.textContent || 'Search';
            const text = field.tagName === 'SELECT' ? [...field.options].find(option => option.value === value)?.textContent : value;
            chip.textContent = `${label} ${text} ×`; chip.title = `Remove ${label} ${text}`;
            chip.onclick = () => { setFilterValue(field, field.multiple ? readFilterValue(field).filter(item => item !== value) : ''); document.getElementById('flt-quick-search').value = ''; updateFilterChips(); performSearch(); };
            container.append(chip);
        }
    }
    document.getElementById('filter-count').textContent = count;
    if (count) { const clear = document.createElement('button'); clear.className = 'text-button'; clear.textContent = 'Clear all'; clear.onclick = () => { resetFilters(); performSearch(); }; container.append(clear); }
}

function initWorkspace() {
    const quick = document.getElementById('flt-quick-search');
    quick.placeholder = 'Search student name, admission number, ID or phone...'; quick.setAttribute('aria-label', 'Search students');
    document.querySelector('.quick-search-slot').append(quick);
    document.querySelector('.filter-section').remove();
    const sections = [...document.querySelectorAll('.filter-section')];
    const names = { 'Course & Section': ['Academic details', 'graduation-cap'], 'Identity': ['Identity', 'identification-card'], 'Personal Details': ['Personal & family', 'users'], 'Classification': ['Classification', 'stack'], 'Other Info': ['Contact & location', 'map-pin'], 'Seat & Hostel': ['Seat & hostel', 'bed'] };
    sections.forEach(section => {
        const title = section.querySelector('h4'); const [name, icon] = names[title.textContent] || [title.textContent, 'funnel'];
        const details = document.createElement('details'); details.className = 'filter-section'; details.open = ['Academic details', 'Personal & family'].includes(name);
        const summary = document.createElement('summary'); summary.innerHTML = `<i class="ph ph-${icon}"></i><strong>${name}</strong><i class="ph ph-caret-down"></i>`;
        title.remove(); const content = document.createElement('div'); content.className = 'filter-content'; content.append(...section.childNodes); details.append(summary, content); section.replaceWith(details);
        if (name === 'Personal & family') { content.classList.add('personal-fields'); content.prepend(document.getElementById('flt-sex').closest('.filter-row')); }
    });
    const academic = [...document.querySelectorAll('.filter-section')].find(s => s.textContent.includes('Academic details'));
    document.querySelector('.filter-sections-container').prepend(academic);
    document.querySelector('label + #flt-course')?.previousElementSibling?.replaceChildren('Class');
    document.getElementById('top-search').onclick = () => document.getElementById('btn-search').click();
    document.getElementById('find-filter').oninput = event => {
        const term = event.target.value.toLowerCase().trim();
        document.querySelectorAll('.filter-section').forEach(section => { section.hidden = !section.textContent.toLowerCase().includes(term); if (term && !section.hidden) section.open = true; });
    };
    document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => {
        document.getElementById('show-style').value = button.dataset.view; applyShowStyle();
        document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('is-active', b === button));
    });
    document.getElementById('clear-selection').onclick = () => gridApi.deselectAll();
    document.getElementById('export-selected').onclick = () => gridApi.exportDataAsCsv({ onlySelected: true, fileName: 'Selected_students.csv' });
    let compact = false; document.getElementById('density-toggle').onclick = () => { compact = !compact; gridApi.setGridOption('rowHeight', compact ? 48 : 62); gridApi.resetRowHeights(); };
    gridOptions.columnDefs.filter(c => c.field !== 'action').forEach(column => {
        const label = document.createElement('label'); const input = document.createElement('input'); input.type = 'checkbox'; input.checked = true;
        input.onchange = () => gridApi.setColumnsVisible([column.field], input.checked); label.append(input, column.headerName); document.getElementById('column-options').append(label);
    });
    const key = `bestschool.student-searches.${localStorage.getItem('school_id') || 'local'}`;
    let saved = []; try { saved = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(saved)) saved = []; } catch {}
    const select = document.getElementById('saved-searches');
    const refresh = () => { select.length = 1; saved.forEach((item, index) => select.add(new Option(item.name, String(index)))); }; refresh();
    document.getElementById('save-search').onclick = () => {
        const name = prompt('Name this saved search'); if (!name?.trim()) return;
        saved.push({ name: name.trim(), fields: Object.fromEntries(filterFields().map(el => [el.id, readFilterValue(el)])) });
        try { localStorage.setItem(key, JSON.stringify(saved)); refresh(); select.value = String(saved.length - 1); } catch { document.getElementById('search-status').textContent = 'Unable to save this search in browser storage.'; }
    };
    select.onchange = () => { const item = saved[Number(select.value)]; if (select.value === '' || !item) return; filterFields().forEach(el => { setFilterValue(el, item.fields[el.id] || ''); }); updateFilterChips(); performSearch(); };
    document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); quick.focus(); } });
    filterFields().forEach(field => field.addEventListener('change', updateFilterChips));
}
