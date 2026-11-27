import { apiClient, API_BASE, showToast, loadDependentSections, applyRememberedValue, getCurrentAcademicYearCached, initStudentGlobalSearch, rememberFieldValue } from './common/common.js';
import { initRegistrationExperience } from './student-registration.js';
import { mountStudentInsurance } from './student-insurance-fields.js';

document.addEventListener('DOMContentLoaded', () => {
    const insurance = mountStudentInsurance(document.getElementById('Studidmarks2').closest('section'));
    let currentStudId = null;
    let currentStudentData = null;
    let loading = false;
    let saving = false;
    let deleting = false;
    let queuedUpdateId = null;
    let academicYear = '';
    const prefilledStudId = (new URLSearchParams(location.search).get('stud_id') || new URLSearchParams(location.search).get('id') || '').trim();
    const form = document.getElementById('addStudentForm');
    const loader = document.getElementById('loaderConfig');
    const tabLinks = [...document.querySelectorAll('.tab-link')];
    const btnPrevTab = document.getElementById('btnPrevTab');
    const btnNextTab = document.getElementById('btnNextTab');
    const btnUpdate = document.getElementById('btnUpdateStudent');
    const btnDelete = document.getElementById('btnDeleteStudent');
    const searchQuery = document.getElementById('searchQuery');
    const btnSearch = document.getElementById('btnSearch');
    const getTabLabel = link => link.querySelector('span').textContent.trim();
    function activateTab(targetId, scroll = false) {
        const active = tabLinks.find(link => link.dataset.target === targetId);
        if (!active) return;
        tabLinks.forEach(link => {
            const selected = link === active;
            link.classList.toggle('active', selected);
            link.setAttribute('aria-selected', String(selected));
            link.tabIndex = selected ? 0 : -1;
            document.getElementById(link.dataset.target).classList.toggle('active', selected);
        });
        const index = tabLinks.indexOf(active);
        btnPrevTab.disabled = index === 0;
        btnNextTab.disabled = index === tabLinks.length - 1;
        btnPrevTab.innerHTML = `<i class="ph ph-arrow-left"></i> ${index ? getTabLabel(tabLinks[index - 1]) : 'Previous'}`;
        btnNextTab.innerHTML = index < tabLinks.length - 1 ? `Next: ${getTabLabel(tabLinks[index + 1])} <i class="ph ph-arrow-right"></i>` : 'Next <i class="ph ph-arrow-right"></i>';
        document.getElementById('tabWizardStatus').textContent = `${index + 1} of ${tabLinks.length}: ${getTabLabel(active)}`;
        if (scroll) document.querySelector('.tabs-container').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    tabLinks.forEach(link => link.addEventListener('click', () => activateTab(link.dataset.target)));
    const moveTab = direction => {
        const current = tabLinks.findIndex(link => link.classList.contains('active'));
        activateTab(tabLinks[Math.max(0, Math.min(tabLinks.length - 1, current + direction))].dataset.target, true);
    };
    btnPrevTab.addEventListener('click', () => moveTab(-1));
    btnNextTab.addEventListener('click', () => moveTab(1));
    activateTab('tab-personal');
    const experience = initRegistrationExperience(form, activateTab, { mode: 'edit' });
    initStudentGlobalSearch('#student-global-search-host', { showActions: false, onSearch: searchStudents })
        .then(search => {
            if (search?.input) {
                search.input.placeholder = 'Search student by ID or name…';
                search.input.setAttribute('aria-label', 'Search students by ID or name');
            }
        }).catch(() => {
            document.getElementById('student-global-search-host').textContent = 'Search toolbar unavailable. Use the exact Student ID lookup below.';
        });
    const configReady = apiClient.get('/addStudent/config').then(async result => {
        if (!result.data) throw new Error('Form configuration is unavailable.');
        academicYear = await populateConfig(result.data);
        loader.hidden = true;
        form.style.display = 'block';
        toggleForm(false);
        return true;
    }).catch(error => {
        loader.textContent = 'Unable to load form configuration. Refresh to retry.';
        loader.classList.add('has-error');
        experience.failed(error.message);
        return false;
    });
    function populateSelect(id, options) {
        const el = document.getElementById(id);
        if(!el) return;
        el.innerHTML = '';
        const uniqueSet = [...new Set(options)];
        uniqueSet.forEach(opt => {
            const o = document.createElement('option'); o.value = opt; o.textContent = opt; el.appendChild(o);
        });
    }

    let refreshSubCategoriesForCategory = null;

    function buildSubCategoryMap(cfg) {
        if (cfg.subCategoryByCategory && typeof cfg.subCategoryByCategory === 'object') {
            return cfg.subCategoryByCategory;
        }
        const map = {};
        (cfg.subCategoryRows || []).forEach((row) => {
            const category = String(row.Category || '').trim();
            const subCategory = String(row.SubCategery || row.SubCategory || '').trim();
            if (!category || !subCategory) return;
            map[category] ||= [];
            if (!map[category].includes(subCategory)) map[category].push(subCategory);
        });
        return map;
    }

    function wireDependentSubCategories(cfg) {
        const categorySelect = document.getElementById('Studcategory');
        const subCategorySelect = document.getElementById('Studsubcategory');
        if (!categorySelect || !subCategorySelect) return;
        const subCategoryMap = buildSubCategoryMap(cfg);
        refreshSubCategoriesForCategory = (preferredValue = '') => {
            const category = categorySelect.value;
            const options = subCategoryMap[category] || [];
            populateSelect('Studsubcategory', options);
            if (!options.length) {
                subCategorySelect.innerHTML = '<option value="">No Sub Categories</option>';
            }
            if (preferredValue && ![...subCategorySelect.options].some((option) => option.value === preferredValue)) {
                const preserved = document.createElement('option');
                preserved.value = preferredValue;
                preserved.textContent = preferredValue;
                subCategorySelect.appendChild(preserved);
            }
            if (preferredValue) {
                subCategorySelect.value = preferredValue;
            }
        };
        categorySelect.addEventListener('change', () => refreshSubCategoriesForCategory());
        refreshSubCategoriesForCategory();
    }

    async function populateConfig(cfg) {
        const currentAcademicYear = await getCurrentAcademicYearCached();
        populateSelect('StudCourse', cfg.courses || []);
        
        const courseSelect = document.getElementById('StudCourse');
        const sectionSelect = document.getElementById('StudSection');
        rememberFieldValue('student_module_course', courseSelect);
        rememberFieldValue('student_module_section', sectionSelect);
        if (courseSelect) {
            courseSelect.addEventListener('change', async (e) => {
                const courseName = e.target.value;
                const sectionLabel = document.querySelector('label[for="StudSection"]') || document.getElementById('StudSection').previousElementSibling;
                const newSections = await loadDependentSections(courseName, currentAcademicYear, sectionLabel);
                populateSelect('StudSection', newSections);
                applyRememberedValue('student_module_section', sectionSelect);
            });
            if (cfg.courses && cfg.courses.length > 0) {
                courseSelect.value = applyRememberedValue('student_module_course', courseSelect) || cfg.courses[0];
                populateSelect('StudSection', await loadDependentSections(courseSelect.value, currentAcademicYear));
                applyRememberedValue('student_module_section', sectionSelect);
            }
        } else {
            populateSelect('StudSection', cfg.sections || []);
        }

        populateSelect('Studmothertongue', cfg.motherTongue || []);
        populateSelect('Studcategory', cfg.category || []);
        wireDependentSubCategories(cfg);
        populateSelect('Studmedium', cfg.medium || []);
        populateSelect('StudFirstLang', cfg.firstLanguage || []);
        populateSelect('StudSecondLang', cfg.secondLanguage || []);
        populateSelect('Studnationality', cfg.nationality || []);
        populateSelect('Studreligion', cfg.religion || []);
        populateSelect('StudSeatType', cfg.seatType || []);
        populateSelect('Studattexam', cfg.exams || []);
        populateSelect('Batch', cfg.batches || []);
        return currentAcademicYear;
    }


    function recordState(title, state, meta) {
        document.getElementById('editRecordTitle').textContent = title;
        document.getElementById('editRecordState').textContent = state;
        document.getElementById('editRecordMeta').textContent = meta;
    }
    function setSearchBusy(busy) {
        for (const id of ['btnSearch', 'searchQuery', 'student-global-search-btn', 'student-global-search-input']) {
            const control = document.getElementById(id);
            if (control) control.disabled = busy;
        }
    }
    function toggleForm(enable) {
        form.dataset.loaded = String(enable);
        form.querySelectorAll('input, select, textarea, button').forEach(control => {
            if (['btnPrevTab', 'btnNextTab', 'btnCancelEdit'].includes(control.id)) return;
            control.disabled = !enable;
        });
        btnUpdate.style.display = 'inline-flex';
        btnDelete.style.display = 'inline-flex';
        activateTab(document.querySelector('.tab-link.active')?.dataset.target || 'tab-personal');
    }
    async function searchStudents(query) {
        if (saving || deleting || loading || queuedUpdateId) return;
        const text = String(query || '').trim();
        if (!text) return;
        const results = document.getElementById('editSearchResults');
        const list = document.getElementById('editSearchList');
        const message = document.getElementById('editSearchMessage');
        results.hidden = false;
        list.replaceChildren();
        message.textContent = 'Searching student records…';
        setSearchBusy(true);
        try {
            const result = await apiClient.get(`/editStudent/search?query=${encodeURIComponent(text)}`);
            const rows = result.data || [];
            const exact = rows.find(row => String(row.Stud_ID) === text);
            if (exact) {
                results.hidden = true;
                await loadStudentData(exact.Stud_ID);
                return;
            }
            message.textContent = rows.length ? `${rows.length} matching student${rows.length === 1 ? '' : 's'} · Select a record to edit` : 'No students found. Try another Student ID or name.';
            rows.forEach(row => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'edit-search-result';
                const name = document.createElement('strong');
                name.textContent = row.Stud_Name || 'Unnamed student';
                const detail = document.createElement('span');
                detail.textContent = `ID ${row.Stud_ID} · ${row.Course || 'No class'}${row.Section ? ' / ' + row.Section : ''}${row.Deactive == 1 ? ' · Inactive' : ''}`;
                button.append(name, detail);
                button.addEventListener('click', () => loadStudentData(row.Stud_ID));
                list.append(button);
            });
        } catch (error) {
            message.textContent = error.message || 'Student search is unavailable. Please retry.';
        } finally {
            setSearchBusy(saving || deleting || loading || Boolean(queuedUpdateId));
        }
    }
    btnSearch.addEventListener('click', () => {
        const query = searchQuery.value.trim();
        if (query) loadStudentData(query);
        else showToast('Enter a Student ID to load its profile.', 'warning');
    });
    searchQuery.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); btnSearch.click(); }
    });
    function appendAcademicRow(record = {}) {
        const row = document.createElement('tr');
        const columns = [
            ['qual', record.Qualification ?? record.Qualify_Exam],
            ['board', record.Board ?? record.Board_Institute],
            ['year', record.YearOfPassing ?? record.Year_Of_Passing],
            ['marks', record.TotalMarks ?? record.Percentage],
            ['class', record.ClassObtained ?? record.Class_Division],
        ];
        columns.forEach(([key, value]) => {
            const cell = document.createElement('td');
            const input = document.createElement('input');
            input.type = 'text'; input.className = `acad-${key}`; input.value = value ?? '';
            cell.append(input); row.append(cell);
        });
        const cell = document.createElement('td');
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'btn-outline btn-row-remove';
        remove.setAttribute('aria-label', 'Remove qualification');
        remove.innerHTML = '<i class="ph ph-trash" aria-hidden="true"></i>';
        cell.append(remove); row.append(cell);
        document.getElementById('academicTbody').append(row);
    }
    async function loadStudentData(studId) {
        if (saving || deleting || loading || queuedUpdateId) return;
        if (!experience.confirmReplace()) return;
        loading = true;
        setSearchBusy(true);
        form.setAttribute('aria-busy', 'true');
        toggleForm(false);
        recordState('Loading student profile…', 'Loading', 'Retrieving saved details and qualifications.');
        try {
            if (!await configReady) {
                recordState('Profile unavailable', 'Configuration unavailable', 'Refresh this page to retry loading the form configuration.');
                return;
            }
            const response = await apiClient.get(`/editStudent/get/${encodeURIComponent(studId)}`);
            const d = response.data;
            if (!d?.Stud_ID) throw new Error('Student record is unavailable.');
            // Fetch dependent options before replacing any fields, keeping the current record intact on failure.
            const sections = await loadDependentSections(d.Course, academicYear);
            populateSelect('StudSection', sections);
            const fields = {
                StudId: d.Stud_ID, StudAdmno: d.AdmnNo, PEN: d.PEN, APAAR_Number: d.APAAR_Number,
                Student_Aadhar_Number: d.Student_Aadhar_Number, Father_Aadhar_Number: d.Father_Aadhar_Number, Mother_Aadhar_Number: d.Mother_Aadhar_Number,
                StudName: d.Stud_Name, StudSecondName: d.SecondName, StudSurName: d.SurName, StudCourse: d.Course, StudSection: d.Section,
                StudSex: d.Sex, Studdobst: d.DOB, Studdojst: d.Doj, Studbloodgroup: d.BloodGroup,
                StudFatherName: d.Father_Name, StudMotherName: d.Mother_Name, StudFatherQualification: d.Father_Qualification,
                StudFatherOccupation: d.Father_Occupation, StudMotherQualification: d.Mother_Qualification, StudMotherOccupation: d.Mother_Occupation,
                StudAnnIncome: d.Annual_Income ?? 0, Studmothertongue: d.Mother_Tongue, Studnationality: d.Nationality,
                Studreligion: d.Religion, Studcaste: d.Caste, Studcategory: d.Category,
                Studresdorno: d.Res_Door_no, StudresStreet: d.Res_Street, Studrescity: d.Res_City, Studresdist: d.Res_Dist, Studresphonenumber: d.Res_Phone_Number,
                StudOffdorno: d.Office_Door_no ?? d.Off_Door_no, StudOffStreet: d.Office_Street, StudOffcity: d.Office_City,
                StudOffdist: d.Office_Dist, StudOffphonenumber: d.OfficePhone_Number,
                StudMobile: d.MobileNumber, Studemail: d.EmailId, Studemrgname: d.EmegencyName, Studemrgnamenumber: d.EmegencyNameNumber,
                Studemrgphysician: d.EmegencyPhysician, Studemrgphysiciannumber: d.EmegencyPhysicianNum,
                StudFirstLang: d.First_Language, StudSecondLang: d.Second_Language, Studmedium: d.Medium,
                StudprevInstituteName: d.Prev_Institute_Name, StudPrevInstitueclassstudied: d.Prev_Institute_classStudied,
                Studidtmarks1: d.Identification_Marks_1, Studidmarks2: d.Identification_Marks_2,
                StudRemarks: d.Remarks, StudSeatType: d.Seattype, Studattexam: d.Attended_Exam, StudRank: d.Secured_Rank, Batch: d.Batch,
            };
            Object.entries(fields).forEach(([id, value]) => {
                const field = document.getElementById(id);
                const normalized = value == null ? '' : String(value);
                // Retain legacy values even when they are no longer in the current configuration.
                if (field.tagName === 'SELECT' && ![...field.options].some(option => option.value === normalized)) {
                    field.add(new Option(normalized || 'Not specified', normalized));
                }
                field.value = field.type === 'date' ? normalized.slice(0, 10) : normalized;
            });
            refreshSubCategoriesForCategory?.(d.SubCategory);
            const subCategory = document.getElementById('Studsubcategory');
            const storedSubCategory = d.SubCategory == null ? '' : String(d.SubCategory);
            if (![...subCategory.options].some(option => option.value === storedSubCategory)) {
                subCategory.add(new Option(storedSubCategory || 'Not specified', storedSubCategory));
            }
            subCategory.value = storedSubCategory;
            for (const [id, value] of Object.entries({ Studprivate: d.Pvt, StudHostler: d.Hostler, StudDeactive: d.Deactive })) {
                document.getElementById(id).checked = value === true || value === 1 || value === '1';
            }
            document.getElementById('academicTbody').replaceChildren();
            (response.academic || []).forEach(appendAcademicRow);
            insurance.load(response.insurance);
            currentStudId = String(d.Stud_ID);
            currentStudentData = d;
            experience.loaded(`${API_BASE}/studentDetailedView/photo/${encodeURIComponent(currentStudId)}?ts=${Date.now()}`);
            document.getElementById('editSearchResults').hidden = true;
            recordState([d.Stud_Name, d.SecondName, d.SurName].filter(Boolean).join(' ') || 'Student profile', d.Deactive == 1 ? 'Inactive student' : 'Editing student', `ID ${currentStudId} · Admission ${d.AdmnNo || '—'} · ${d.Course || 'No class'}${d.Section ? ' / ' + d.Section : ''}`);
            showToast('Student profile loaded.', 'success');
        } catch (error) {
            experience.failed(error.message || 'Unable to load student. Please retry.');
            if (!currentStudId) recordState('No student loaded', 'Record unavailable', 'Check the Student ID or choose another search result.');
            else recordState('Current student retained', 'Load failed', `ID ${currentStudId} · Your current details have been kept.`);
        } finally {
            loading = false;
            form.removeAttribute('aria-busy');
            toggleForm(Boolean(currentStudId));
            setSearchBusy(false);
        }
    }
    document.getElementById('btnAddAcademic').addEventListener('click', () => {
        if (currentStudId && !saving && !queuedUpdateId) appendAcademicRow();
    });
    // The shared UI module focuses newly added rows after this page's row builder runs.
    window.addEventListener('erp-offline-write-synced', event => {
        if (!queuedUpdateId || event.detail?.id !== queuedUpdateId) return;
        queuedUpdateId = null;
        saving = false;
        toggleForm(true);
        setSearchBusy(false);
        experience.saved();
        btnUpdate.removeAttribute('aria-busy');
        btnUpdate.innerHTML = '<i class="ph ph-floppy-disk"></i> Update Student';
        recordState(document.getElementById('StudName').value, 'Changes synced', `ID ${currentStudId} · Student changes are saved to the database.`);
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!currentStudId || loading || saving || deleting || queuedUpdateId || !form.checkValidity()) return;
        saving = true;
        setSearchBusy(true);
        const originalText = btnUpdate.innerHTML;
        btnUpdate.disabled = true;
        btnDelete.disabled = true;
        btnUpdate.setAttribute('aria-busy', 'true');
        btnUpdate.textContent = 'Updating student…';
        try {
            const photoInput = document.getElementById('StudentPhoto');
            let photoBase64 = '';
            if (photoInput.files.length) {
                photoBase64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(new Error('Unable to read the selected photo. Please choose it again.'));
                    reader.readAsDataURL(photoInput.files[0]);
                });
            }
            const academicDetails = [...document.querySelectorAll('#academicTbody tr')].map(row => ({
                Qualification: row.querySelector('.acad-qual').value || '', Board: row.querySelector('.acad-board').value || '',
                YearOfPassing: row.querySelector('.acad-year').value || '', TotalMarks: row.querySelector('.acad-marks').value || '',
                ClassObtained: row.querySelector('.acad-class').value || '',
            }));
            const v = id => document.getElementById(id)?.value || '';
            const c = id => document.getElementById(id)?.checked ? 1 : 0;
            const payload = {
                insurance: insurance.value(),
                StudAdmno: v('StudAdmno'),
                PEN: v('PEN'), APAAR_Number: v('APAAR_Number'),
                Student_Aadhar_Number: v('Student_Aadhar_Number'),
                Father_Aadhar_Number: v('Father_Aadhar_Number'),
                Mother_Aadhar_Number: v('Mother_Aadhar_Number'),
                StudName: v('StudName'), 
                StudSecondName: v('StudSecondName'), StudSurName: v('StudSurName'),
                StudCourse: v('StudCourse'), StudSection: v('StudSection'), StudSex: v('StudSex'),
                Studdobst: v('Studdobst'), Studdojst: v('Studdojst'), Studbloodgroup: v('Studbloodgroup'),
                
                StudFatherName: v('StudFatherName'), StudMotherName: v('StudMotherName'),
                StudFatherQualification: v('StudFatherQualification'), StudFatherOccupation: v('StudFatherOccupation'),
                StudMotherQualification: v('StudMotherQualification'), StudMotherOccupation: v('StudMotherOccupation'),
                StudAnnIncome: parseFloat(v('StudAnnIncome') || 0), Studmothertongue: v('Studmothertongue'),
                Studnationality: v('Studnationality'), Studreligion: v('Studreligion'),
                Studcaste: v('Studcaste'), Studcategory: v('Studcategory'), Studsubcategory: v('Studsubcategory'),
                
                Studresdorno: v('Studresdorno'), StudresStreet: v('StudresStreet'),
                Studrescity: v('Studrescity'), Studresdist: v('Studresdist'), Studresphonenumber: v('Studresphonenumber'),
                StudOffdorno: v('StudOffdorno'), StudOffStreet: v('StudOffStreet'),
                StudOffcity: v('StudOffcity'), StudOffdist: v('StudOffdist'), StudOffphonenumber: v('StudOffphonenumber'),
                StudMobile: v('StudMobile'), Studemail: v('Studemail'),
                
                Studemrgname: v('Studemrgname'), Studemrgnamenumber: v('Studemrgnamenumber'),
                Studemrgphysician: v('Studemrgphysician'), Studemrgphysiciannumber: v('Studemrgphysiciannumber'),
                
                StudFirstLang: v('StudFirstLang'), StudSecondLang: v('StudSecondLang'),
                Studmedium: v('Studmedium'), StudprevInstituteName: v('StudprevInstituteName'),
                StudPrevInstitueclassstudied: v('StudPrevInstitueclassstudied'), Studidtmarks1: v('Studidtmarks1'),
                Studidmarks2: v('Studidmarks2'), Studprivate: c('Studprivate'), StudHostler: c('StudHostler'), StudDeactive: c('StudDeactive'),
                Studrating: Number(currentStudentData?.Rating) || 0, StudRemarks: v('StudRemarks'), StudSeatType: v('StudSeatType'),
                Studattexam: v('Studattexam'), StudRank: v('StudRank'), DOL: currentStudentData?.Date_Of_Leaving || "", Batch: v('Batch'),
                AcademicDetails: academicDetails, PhotoBase64: photoBase64
            };

            // Freeze the displayed snapshot while the server acknowledges the update.
            toggleForm(false);
            const result = await apiClient.put(`/editStudent/update/${encodeURIComponent(currentStudId)}`, payload);
            if (result?.queued) {
                queuedUpdateId = result.queue_id;
                experience.pending();
                btnUpdate.textContent = 'Awaiting database sync';
                recordState(document.getElementById('StudName').value, 'Awaiting sync', `ID ${currentStudId} · Changes saved locally; awaiting database sync.`);
                return;
            }
            experience.saved();
            recordState(document.getElementById('StudName').value, 'Changes saved', `ID ${currentStudId} · Your changes have been saved to this student.`);
            showToast('Student updated successfully.', 'success');
        } catch (error) {
            experience.failed(error.message || 'Update failed. Your changes are retained; please retry.');
            showToast(error.message || 'Update failed. Your changes are retained.', 'error');
        } finally {
            btnUpdate.removeAttribute('aria-busy');
            if (!queuedUpdateId) {
                saving = false;
                toggleForm(Boolean(currentStudId));
                setSearchBusy(false);
                btnUpdate.innerHTML = originalText;
            }
        }
    });
    btnDelete.addEventListener('click', async () => {
        if (!currentStudId || loading || saving || deleting || queuedUpdateId) return;
        const ok = window.confirm(`Delete student ${currentStudId} from all live records?\n\n`
            + 'This also removes the student from fee dues, fee transactions, concessions, refunds, reports, attendance, and other linked modules. '
            + 'A recovery snapshot will remain in the delete archive.');
        if (!ok) return;
        deleting = true;
        const originalText = btnDelete.innerHTML;
        toggleForm(false);
        setSearchBusy(true);
        btnDelete.textContent = 'Archiving…';
        btnDelete.setAttribute('aria-busy', 'true');
        try {
            const result = await apiClient.delete(`/editStudent/delete/${encodeURIComponent(currentStudId)}`);
            experience.saved();
            experience.failed('Student archived successfully.');
            showToast(result?.message || 'Student moved to the delete archive.', 'success');
            setTimeout(() => location.reload(), 1200);
        } catch (error) {
            deleting = false;
            toggleForm(true);
            setSearchBusy(false);
            btnDelete.innerHTML = originalText;
            btnDelete.removeAttribute('aria-busy');
            experience.failed(error.message || 'Could not archive this student.');
            showToast(error.message || 'Could not complete delete action.', 'error');
        }
    });
    document.getElementById('btnBackToReports').addEventListener('click', () => { location.href = '/FeeReports.html'; });
    if (prefilledStudId) { searchQuery.value = prefilledStudId; loadStudentData(prefilledStudId); }
});
