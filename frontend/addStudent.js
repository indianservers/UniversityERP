import { initRegistrationExperience } from './student-registration.js';
import { mountStudentInsurance } from './student-insurance-fields.js';
import { attachDocuments } from './common/drive-documents.js';
import { apiClient, showToast, loadDependentSections, applyCurrentDateDefaults, applyRememberedValue, getCurrentAcademicYearCached, initStudentGlobalSearch, rememberFieldValue } from './common/common.js';

document.addEventListener('DOMContentLoaded', () => {
    const insurance = mountStudentInsurance(document.getElementById('Studidmarks2').closest('section'));
    initStudentGlobalSearch('#student-global-search-host', { showActions: false }).catch(() => {
        document.getElementById('student-global-search-host').textContent = 'Student search is unavailable until the academic year is configured.';
    });
    applyCurrentDateDefaults('#Studdojst');
    const admissionLeadId = Number(new URLSearchParams(window.location.search).get('lead_id')) || null;
    let conversionReady = !admissionLeadId;
    let studentSetupReady = true;
    let studentSetupMessage = '';
    // 1. Tab Switching Logic
    const tabLinks = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');
    const btnPrevTab = document.getElementById('btnPrevTab');
    const btnNextTab = document.getElementById('btnNextTab');
    const tabWizardStatus = document.getElementById('tabWizardStatus');
    const tabsContainer = document.querySelector('.tabs-container');

    const getTabLabel = (link) => link?.querySelector('span')?.textContent?.trim() || 'Section';

    const activateTab = (targetId, scrollToTop = false) => {
        const targetLink = [...tabLinks].find((link) => link.getAttribute('data-target') === targetId);
        const targetContent = document.getElementById(targetId);
        if (!targetLink || !targetContent) return;

        tabLinks.forEach(t => {
            t.classList.remove('active');
            t.setAttribute('aria-selected', 'false');
            t.tabIndex = -1;
        });
        tabContents.forEach(c => c.classList.remove('active'));
        targetLink.classList.add('active');
        targetLink.setAttribute('aria-selected', 'true');
        targetLink.tabIndex = 0;
        targetContent.classList.add('active');
        const documents = document.getElementById('registration-documents');
        if (documents) documents.hidden = targetId !== 'tab-certificates';

        const currentIndex = [...tabLinks].indexOf(targetLink);
        if (btnPrevTab) {
            btnPrevTab.disabled = currentIndex <= 0;
            btnPrevTab.innerHTML = currentIndex > 0
                ? `<i class="ph ph-arrow-left"></i> ${getTabLabel(tabLinks[currentIndex - 1])}`
                : '<i class="ph ph-arrow-left"></i> Previous';
        }
        if (btnNextTab) {
            btnNextTab.disabled = currentIndex >= tabLinks.length - 1;
            btnNextTab.innerHTML = currentIndex < tabLinks.length - 1
                ? `Next: ${getTabLabel(tabLinks[currentIndex + 1])} <i class="ph ph-arrow-right"></i>`
                : 'Next <i class="ph ph-arrow-right"></i>';
        }
        if (tabWizardStatus) {
            tabWizardStatus.textContent = `${currentIndex + 1} of ${tabLinks.length}: ${getTabLabel(targetLink)}`;
        }
        if (scrollToTop) {
            tabsContainer?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    const moveTab = (direction) => {
        const currentIndex = [...tabLinks].findIndex((link) => link.classList.contains('active'));
        const nextIndex = Math.min(tabLinks.length - 1, Math.max(0, currentIndex + direction));
        const nextTarget = tabLinks[nextIndex]?.getAttribute('data-target');
        if (nextTarget) activateTab(nextTarget, true);
    };

    tabLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            activateTab(link.getAttribute('data-target'));
        });
    });
    btnPrevTab?.addEventListener('click', () => moveTab(-1));
    btnNextTab?.addEventListener('click', () => moveTab(1));
    activateTab(document.querySelector('.tab-link.active')?.getAttribute('data-target') || 'tab-personal');

    // 2. Fetch Config
    const loader = document.getElementById('loaderConfig');
    const form = document.getElementById('addStudentForm');
    const experience = initRegistrationExperience(form, activateTab);
    let saving = false;
    let queuedSaveId = null;
    window.addEventListener('erp-offline-write-synced', event => {
        if (!queuedSaveId || event.detail?.id !== queuedSaveId) return;
        queuedSaveId = null;
        experience.saved();
        const button = document.getElementById('btnSaveStudent');
        button.removeAttribute('aria-busy');
        button.textContent = 'Student saved';
        showToast('Student synced successfully. Use Edit existing student for further changes.', 'success');
    });
    const studentIdInput = document.getElementById('StudId');
    attachDocuments({host:'#registration-documents',context:()=>({record_type:'student',record_id:studentIdInput.value}),categories:['admission','student_other'],title:'Admission documents · Drive'});
    const admissionInput = document.getElementById('StudAdmno');
    const duplicateWarning = document.getElementById('duplicate-student-warning');
    const duplicateWarningTitle = document.getElementById('duplicate-student-warning-title');
    const duplicateWarningText = document.getElementById('duplicate-student-warning-text');

    const hideDuplicateWarning = () => {
        duplicateWarning?.classList.add('hidden');
        studentIdInput?.classList.remove('student-id-conflict');
        admissionInput?.classList.remove('student-id-conflict');
    };

    const showDuplicateWarning = (message, field = 'studentId') => {
        const isAdmission = field === 'admission';
        const hint = document.getElementById('duplicate-student-warning-hint');
        if (hint) hint.textContent = `Change the ${isAdmission ? 'Admission No' : 'Student ID'} before saving this record.`;
        if (duplicateWarningTitle) {
            duplicateWarningTitle.textContent = isAdmission ? 'Admission No already assigned' : 'Student ID already assigned';
        }
        if (duplicateWarningText) {
            duplicateWarningText.textContent = message || (isAdmission
                ? 'This Admission No is already assigned to another student. Please choose a different Admission No.'
                : 'This Student ID is already assigned to another student. Please choose a different ID.');
        }
        duplicateWarning?.classList.remove('hidden');
        const targetInput = isAdmission ? admissionInput : studentIdInput;
        targetInput?.classList.add('student-id-conflict');
        activateTab('tab-personal');
        targetInput?.focus();
        duplicateWarning?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    studentIdInput?.addEventListener('input', hideDuplicateWarning);
    admissionInput?.addEventListener('input', hideDuplicateWarning);

    const renderSetupBlocker = (readiness = {}) => {
        studentSetupReady = readiness?.ready !== false && readiness?.can_add_students !== false;
        studentSetupMessage = (readiness?.missing || []).join(' ');
        if (studentSetupReady) return;

        const warning = document.createElement('section');
        warning.className = 'student-setup-blocker';
        warning.innerHTML = `
            <div>
                <strong>Student entry is locked until setup is completed.</strong>
                <ul>${(readiness.missing || []).map((item) => `<li>${item}</li>`).join('')}</ul>
            </div>
            <a href="Administration.html">Open Administration Settings</a>
        `;
        form.parentNode?.insertBefore(warning, form);
        form.querySelectorAll('input, select, textarea, button').forEach((field) => {
            if (field.id === 'btnBackToReports') return;
            field.disabled = true;
        });
        showToast('Complete class, section, and academic year setup before adding students.', 'error', 6000);
    };

    apiClient.get('/addStudent/config')
        .then(async data => {
            if(data.data) {
                renderSetupBlocker(data.data.setupReadiness || {});
                const academicYear = await populateConfig(data.data);
                if (admissionLeadId) await prefillAdmissionLead(data.data);
                loader.style.display = 'none';
                form.style.display = 'block';
                experience.ready(academicYear);
            }
        })
        .catch(err => {
            console.error("Failed to load config", err);
            loader.textContent = "Failed to load configurations from server. Is backend running?";
            loader.style.color = "#ef4444";
        });

    async function prefillAdmissionLead(cfg) {
        const { lead } = await apiClient.get(`/admissions-pipeline/leads/${admissionLeadId}`);
        if (lead.archived || lead.status !== 'won') throw new Error('Close the active lead as won before converting');
        if (lead.converted_student_id) {
            window.location.replace(`StudentDetailedView.html?stud_id=${encodeURIComponent(lead.converted_student_id)}`);
            return;
        }
        const fields = { StudName: lead.student_name, StudFatherName: lead.parent_name,
            StudMobile: lead.primary_phone, Studemail: lead.email, StudresStreet: lead.address,
            StudAdmno: lead.admission_number, StudCourse: lead.class_interest,
            Studdojst: lead.joining_date || '', Studdobst: '', StudRemarks: lead.notes };
        for (const [id, value] of Object.entries(fields)) {
            const field = document.getElementById(id);
            if (field) field.value = value || '';
        }
        const sections = await loadDependentSections(lead.class_interest, cfg.academicYear);
        populateSelect('StudSection', sections);
        document.getElementById('StudAdmno').readOnly = true;
        document.getElementById('StudCourse').disabled = true;
        document.getElementById('StudHostler').checked = lead.hostel_required === 'Required';
        const notice = document.createElement('p');
        notice.textContent = `Converting ${lead.lead_code || 'admission enquiry'}: review details, choose a Student ID, section and gender, then save to create and link the student.`;
        form.before(notice);
        conversionReady = true;
    }

    function populateSelect(id, options) {
        const el = document.getElementById(id);
        if(!el) return;
        el.innerHTML = '';
        const uniqueSet = [...new Set(options)];
        uniqueSet.forEach(opt => {
            const o = document.createElement('option'); o.value = opt; o.textContent = opt; el.appendChild(o);
        });
    }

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
        const refreshSubCategories = (preferredValue = '') => {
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
        categorySelect.addEventListener('change', () => refreshSubCategories());
        refreshSubCategories();
    }

    async function populateConfig(cfg) {
        const currentAcademicYear = await getCurrentAcademicYearCached();
        populateSelect('StudCourse', cfg.courses || []);
        
        // Dynamic Seciton Loading
        const courseSelect = document.getElementById('StudCourse');
        const sectionSelect = document.getElementById('StudSection');
        rememberFieldValue('student_module_course', courseSelect);
        rememberFieldValue('student_module_section', sectionSelect);
        if (courseSelect) {
            courseSelect.addEventListener('change', async (e) => {
                const courseName = e.target.value;
                // Add loading spinner to label of Section
                const sectionLabel = document.querySelector('label[for="StudSection"]') || document.getElementById('StudSection').previousElementSibling;
                const newSections = await loadDependentSections(courseName, currentAcademicYear, sectionLabel);
                populateSelect('StudSection', newSections);
                applyRememberedValue('student_module_section', sectionSelect);
            });
            // Initial load trigger
            const restoredCourse = applyRememberedValue('student_module_course', courseSelect);
            if (cfg.courses && cfg.courses.length > 0) {
                courseSelect.value = restoredCourse || cfg.courses[0];
                const initialSections = await loadDependentSections(courseSelect.value, currentAcademicYear);
                populateSelect('StudSection', initialSections);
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

    // 3. Dynamic Academic Rows
    const btnAddAcademic = document.getElementById('btnAddAcademic');
    const academicTbody = document.getElementById('academicTbody');

    btnAddAcademic.addEventListener('click', () => {
        const tr = document.createElement('tr');
        tr.style.animation = 'fadeIn 0.3s ease';
        tr.innerHTML = `
            <td><input type="text" class="acad-qual" placeholder="Degree/Class"></td>
            <td><input type="text" class="acad-board" placeholder="Board/University"></td>
            <td><input type="text" class="acad-year" placeholder="Year"></td>
            <td><input type="text" class="acad-marks" placeholder="Marks"></td>
            <td><input type="text" class="acad-class" placeholder="Grade/Pct"></td>
            <td><button type="button" class="btn-outline btn-row-remove" onclick="this.closest('tr').remove()" aria-label="Remove academic row">X</button></td>
        `;
        academicTbody.appendChild(tr);
    });

    // 4. Submit Logic
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (saving) return;
        if (!conversionReady) return showToast('Lead details could not be loaded. Reload before saving.', 'error');
        if (!studentSetupReady) {
            showToast(studentSetupMessage || 'Complete setup before adding students.', 'error', 6000);
            return;
        }
        
        const btnSave = document.getElementById('btnSaveStudent');
        const originalText = btnSave.innerHTML;
        
        saving = true;
        btnSave.disabled = true;
        btnSave.setAttribute('aria-busy', 'true');
        btnSave.textContent = "⏳ Saving to Database...";
        showToast("Processing student details...", "warning", 2000);

        try {
            const photoInput = document.getElementById('StudentPhoto');
            let photoBase64 = "";
            if (photoInput.files.length > 0) {
                const file = photoInput.files[0];
                photoBase64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = error => reject(error);
                    reader.readAsDataURL(file);
                });
            }

            const academicDetails = [];
            document.querySelectorAll('#academicTbody tr').forEach(tr => {
                academicDetails.push({
                    Qualification: tr.querySelector('.acad-qual').value || "",
                    Board: tr.querySelector('.acad-board').value || "",
                    YearOfPassing: tr.querySelector('.acad-year').value || "",
                    TotalMarks: tr.querySelector('.acad-marks').value || "",
                    ClassObtained: tr.querySelector('.acad-class').value || ""
                });
            });

            const v = (id) => { const el = document.getElementById(id); return el ? el.value : ""; };
            const c = (id) => { const el = document.getElementById(id); return el ? (el.checked ? 1 : 0) : 0; };

            const payload = {
                insurance: insurance.value(),
                StudId: v('StudId'), StudAdmno: v('StudAdmno'),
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
                Studidmarks2: v('Studidmarks2'), Studprivate: c('Studprivate'), StudHostler: c('StudHostler'),
                Studrating: 0, StudRemarks: v('StudRemarks'), StudSeatType: v('StudSeatType'),
                Studattexam: v('Studattexam'), StudRank: v('StudRank'), DOL: "", Batch: v('Batch'),
                AcademicDetails: academicDetails, PhotoBase64: photoBase64
            };

            const result = await apiClient.post(admissionLeadId ? `/admissions-pipeline/leads/${admissionLeadId}/convert` : '/addStudent/save', payload);
            if (result?.queued) {
                queuedSaveId = result.queue_id;
                experience.pending();
                form.querySelectorAll('input, select, textarea, #btnIssueCertificate').forEach(field => { field.disabled = true; });
                btnSave.removeAttribute('aria-busy');
                btnSave.textContent = 'Awaiting database sync';
                return;
            }

            experience.saved();
            showToast("✅ Student Added Successfully!", "success", 4000);
            
            setTimeout(() => {
                if (admissionLeadId) window.location.href = 'AdmissionsPipeline.html';
                else window.location.reload();
            }, 3000);

        } catch (error) {
            console.error("Save Error:", error);
            const message = error?.message || 'Failed to save student.';
            if (/student id|studid|already assigned|already exists|duplicate/i.test(message)) {
                // Student names can contain "Admission"; classify the conflicting field first.
                showDuplicateWarning(message, /student id|studid/i.test(message) ? 'studentId' : /admission|admn/i.test(message) ? 'admission' : 'studentId');
            } else {
                showToast(message, "error", 5000);
            }
            saving = false;
            btnSave.disabled = false;
            btnSave.removeAttribute('aria-busy');
            btnSave.innerHTML = originalText;
            experience.failed(message);
        }
    });
    
    const btnNav = document.getElementById('btnBackToReports');
    if(btnNav) {
        btnNav.addEventListener('click', () => window.location.href = '/FeeReports.html');
    }

    const printStudyButton = document.getElementById('btnPrintStudyCertificate');
    let issuedStudyCertificate = null;
    const escapeCertificateText = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);

    const clearStudyPrint = () => {
        issuedStudyCertificate = null;
        if (printStudyButton) printStudyButton.hidden = true;
        document.getElementById('certIssueResult').textContent = '';
    };
    document.getElementById('certType')?.addEventListener('change', clearStudyPrint);
    studentIdInput?.addEventListener('input', clearStudyPrint);

    printStudyButton?.addEventListener('click', () => {
        if (!issuedStudyCertificate) return;
        const certificate = issuedStudyCertificate;
        const safe = (value) => escapeCertificateText(value || '—');
        const institute = document.getElementById('cw-school-name')?.textContent?.trim() || 'Institute';
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            showToast('Allow pop-ups to print the study certificate.', 'error');
            return;
        }
        printWindow.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Study Certificate ${safe(certificate.certificate_id)}</title>
            <style>
                @page { size: A4 portrait; margin: 18mm; }
                body { margin: 0; color: #172033; font: 16px Georgia, serif; }
                .actions { padding: 16px; text-align: right; font: 14px Arial, sans-serif; }
                .actions button { padding: 10px 18px; cursor: pointer; }
                .certificate { min-height: 240mm; box-sizing: border-box; border: 2px solid #172033; padding: 18mm; }
                h1, h2, .meta, .signature { text-align: center; }
                h1 { font-size: 25px; margin: 0 0 8px; }
                h2 { font-size: 21px; margin: 24px 0 32px; text-decoration: underline; }
                .meta { display: flex; justify-content: space-between; text-align: left; font-size: 14px; }
                .body { margin-top: 38px; line-height: 2; text-align: justify; }
                .details { margin-top: 26px; line-height: 1.8; }
                .signature { margin-top: 80px; text-align: right; }
                @media print { .actions { display: none; } }
            </style></head><body>
            <div class="actions"><button type="button" onclick="window.print()">Print</button></div>
            <article class="certificate">
                <h1>${safe(institute)}</h1><h2>Study Certificate</h2>
                <div class="meta"><span>Certificate No: ${safe(certificate.certificate_id)}</span><span>Date: ${safe(certificate.issue_date)}</span></div>
                <p class="body">This is to certify that <strong>${safe(certificate.stud_name)}</strong>, son/daughter of <strong>${safe(certificate.father_name)}</strong>,
                    bearing Student ID <strong>${safe(certificate.stud_id)}</strong> and Admission No <strong>${safe(certificate.admn_no)}</strong>,
                    is/was a student of <strong>${safe(institute)}</strong> in <strong>${safe(certificate.course)}</strong>${certificate.section ? `, Section <strong>${safe(certificate.section)}</strong>` : ''}${certificate.academic_year ? ` during the academic year <strong>${safe(certificate.academic_year)}</strong>` : ''}.</p>
                <div class="details"><div>Conduct: ${safe(certificate.conduct)}</div>${certificate.reason ? `<div>Purpose: ${safe(certificate.reason)}</div>` : ''}${certificate.remarks ? `<div>Remarks: ${safe(certificate.remarks)}</div>` : ''}</div>
                <div class="signature">Authorized Signature &amp; Seal</div>
            </article></body></html>`);
        printWindow.document.close();
        printWindow.focus();
    });

    let issuing = false;
    const issuanceRequests = new Map();
    document.getElementById('btnIssueCertificate')?.addEventListener('click', async () => {
        if (issuing) return;
        const previousStudyCertificate = issuedStudyCertificate;
        clearStudyPrint();
        const studId = document.getElementById('StudId')?.value?.trim();
        if (!studId) {
            showToast('Enter/select Student ID before creating a certificate.', 'error');
            return;
        }
        const certificateType = document.getElementById('certType')?.value || 'study_certificate';
        const button = document.getElementById('btnIssueCertificate');
        issuing = true;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        try {
            const payload = {
                stud_id: studId,
                certificate_type: certificateType,
                academic_year: document.getElementById('certAcademicYear')?.value || '',
                issued_to: document.getElementById('certIssuedTo')?.value || '',
                conduct: document.getElementById('certConduct')?.value || 'Good',
                reason: document.getElementById('certReason')?.value || '',
                remarks: document.getElementById('certRemarks')?.value || '',
            };
            // Reuse the existing server idempotency contract for retries and repeated clicks.
            const fingerprint = JSON.stringify(payload);
            if (!issuanceRequests.has(fingerprint)) {
                const requestId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
                    : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
                issuanceRequests.set(fingerprint, requestId);
            }
            payload.request_id = issuanceRequests.get(fingerprint);
            const result = await apiClient.post('/student-certificates/issue', payload);
            if (studentIdInput?.value?.trim() !== studId) {
                showToast('Certificate created for the previously selected student.', 'success');
                return;
            }
            document.getElementById('certIssueResult').textContent = `Certificate ID: ${result.certificate_id}`;
            if (result.reused && previousStudyCertificate?.certificate_id === result.certificate_id) {
                issuedStudyCertificate = previousStudyCertificate;
                if (printStudyButton) printStudyButton.hidden = false;
            }
            if (certificateType === 'study_certificate' && document.getElementById('certType')?.value === certificateType && studentIdInput?.value?.trim() === studId && result.certificate) {
                issuedStudyCertificate = result.certificate;
                if (printStudyButton) printStudyButton.hidden = false;
            }
            form.dispatchEvent(new Event('certificate-issued'));
            showToast(result.message || 'Certificate ID created.', 'success');
        } catch (error) {
            showToast(error?.message || 'Unable to create certificate ID. Save the student before issuing a certificate.', 'error');
        } finally {
            issuing = false;
            button.disabled = false;
            button.removeAttribute('aria-busy');
        }
    });
});
