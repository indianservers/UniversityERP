import { createTcWorkflow } from "./tc-workflow-ui.js";
import { normalizeTcDate, dobInWords } from "./tc-domain.js";
import { attachDocuments, saveGeneratedPdf } from "./common/drive-documents.js";
import {
  apiClient,
  showToast,
  getCurrentAcademicYearCached,
  getSchoolProfileCached,
  API_BASE,
  apiFetch,
} from "./common/common.js";

// Issuance and validity checks require a live response; never queue certificate writes offline.
async function tcRequest(method, endpoint, payload) {
  if (!endpoint.startsWith("/transfer-certificate"))
    return method === "GET"
      ? apiClient.get(endpoint)
      : apiClient[method.toLowerCase()](endpoint, payload);
  const response = await apiFetch(endpoint, {
    method,
    cache: "no-store",
    ...(payload === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(
      typeof data.detail === "string"
        ? data.detail
        : data.detail?.message || "Unable to complete TC request",
    );
    error.detail = data.detail;
    error.status = response.status;
    throw error;
  }
  return data;
}
const tcLiveGet = (endpoint) => tcRequest("GET", endpoint);
const tcApi = {
  get: tcLiveGet,
  post: (endpoint, payload) => tcRequest("POST", endpoint, payload),
  put: (endpoint, payload) => tcRequest("PUT", endpoint, payload),
};

const state = {
  selectedStudent: null,
  editingId: "",
  issueStatus: null,
  meta: { courses: [], sections: {} },
  settings: {
    id_format: "TC-{year}-{seq:05d}",
    block_fee_dues: 0,
    auto_deactivate_student: 0,
  },
  issuedRecords: [],
  bulkStudents: [],
  bulkRecords: [],
};

const optionalFieldDefs = [
  [
    "college_name_place",
    "Name of Junior College (Place and District)",
    "input",
  ],
  ["parent_guardian_mother_name", "Father/Guardian's and Mother Name", "input"],
  ["nationality_religion", "Nationality and Religion", "input"],
  ["caste_category", "SC/ST/BC/EBC/EWS Caste and Sub-caste", "input"],
  ["dob_words", "Date of Birth in Words", "input"],
  ["mother_tongue", "Mother Tongue", "input"],
  ["medium_instruction", "Medium of Instruction", "input"],
  ["languages_part1", "First Language Part I", "input"],
  ["languages_part2", "Second Language Part II", "input"],
  ["optional_part3", "Optional Part III", "input"],
  ["date_admission", "Date of Admission", "input"],
  ["first_admitted_class_year", "Class and Year First Admitted", "input"],
  [
    "qualified_study_next_class",
    "Qualified to Study Next Class / Course",
    "input",
  ],
  [
    "eligible_university_course",
    "Declared Eligible for University Course",
    "input",
  ],
  ["scholarship", "Scholarship", "input"],
  ["scholarship_details", "Scholarship Details", "input"],
  ["concession", "Concession", "input"],
  ["concession_details", "Concession Details", "input"],
  ["identification_mark_1", "Personal Mark of Identification 1", "input"],
  ["identification_mark_2", "Personal Mark of Identification 2", "input"],
  ["checked_by", "Checked By", "input"],
  ["principal_label", "Principal Signature Label", "input"],
  ["note_text", "Note Text", "textarea"],
  ["certificate_type", "Certificate Type", "input"],
];

const fields = {
  certId: document.getElementById("tc-certificate-id"),
  studId: document.getElementById("tc-stud-id"),
  studName: document.getElementById("tc-stud-name"),
  admnNo: document.getElementById("tc-admn-no"),
  classSection: document.getElementById("tc-class-section"),
  academicYear: document.getElementById("tc-academic-year"),
  classJoined: document.getElementById("tc-class-joined"),
  classLeft: document.getElementById("tc-class-left"),
  dateLeaving: document.getElementById("tc-date-leaving"),
  applicationDate: document.getElementById("tc-application-date"),
  issueDate: document.getElementById("tc-issue-date"),
  promotion: document.getElementById("tc-promotion"),
  feesPaid: document.getElementById("tc-fees-paid"),
  conduct: document.getElementById("tc-conduct"),
  duplicate: document.getElementById("tc-duplicate"),
  originalCertId: document.getElementById("tc-original-cert-id"),
  subjects: document.getElementById("tc-subjects"),
  attendance: document.getElementById("tc-attendance"),
  abilities: document.getElementById("tc-abilities"),
  reason: document.getElementById("tc-reason"),
  remarks: document.getElementById("tc-remarks"),
  status: document.getElementById("tc-status"),
  duplicateReason: document.getElementById("tc-duplicate-reason"),
  correctionNote: document.getElementById("tc-correction-note"),
  collectedBy: document.getElementById("tc-collected-by"),
  collectedMobile: document.getElementById("tc-collected-mobile"),
  collectedRelation: document.getElementById("tc-collected-relation"),
  attachmentName: document.getElementById("tc-attachment-name"),
  attachmentNote: document.getElementById("tc-attachment-note"),
  deactivateStudent: document.getElementById("tc-deactivate-student"),
  allowFeeDue: document.getElementById("tc-allow-fee-due"),
};

const optionalFields = {};
const optionalChecks = {};

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const value = (node) => node?.value?.trim() || "";

function escapeHtml(raw) {
  return String(raw ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

function setValue(node, raw) {
  if (!node) return;
  if (node.type === "checkbox") {
    node.checked = Boolean(raw);
    return;
  }
  node.value = raw || "";
}

function renderOptionalFieldControls() {
  const host = document.getElementById("tc-optional-fields");
  host.innerHTML = optionalFieldDefs
    .map(
      ([key, label, type]) => `
        <label class="tc-optional-field">
            <span><input type="checkbox" data-print-key="${escapeHtml(key)}"> Print</span>
            <strong>${escapeHtml(label)}</strong>
            ${
              type === "textarea"
                ? `<textarea id="tc-opt-${escapeHtml(key)}" rows="2"></textarea>`
                : `<input id="tc-opt-${escapeHtml(key)}">`
            }
        </label>
    `,
    )
    .join("");
  optionalFieldDefs.forEach(([key]) => {
    optionalFields[key] = document.getElementById(`tc-opt-${key}`);
    optionalChecks[key] = host.querySelector(
      `[data-print-key="${CSS.escape(key)}"]`,
    );
    optionalFields[key]?.addEventListener("input", () => renderPreview());
    optionalChecks[key]?.addEventListener("change", () => renderPreview());
  });
}

function optionalValue(key) {
  return optionalFields[key]?.value?.trim() || "";
}

function setOptionalValue(key, raw) {
  if (optionalFields[key]) optionalFields[key].value = raw || "";
}

function getPrintOptions() {
  return Object.fromEntries(
    optionalFieldDefs.map(([key]) => [
      key,
      Boolean(optionalChecks[key]?.checked),
    ]),
  );
}

function applyPrintOptions(options = {}) {
  optionalFieldDefs.forEach(([key]) => {
    if (optionalChecks[key])
      optionalChecks[key].checked = options[key] !== false;
  });
}

function formatDateTime(raw) {
  const text = String(raw || "")
    .replace("T", " ")
    .replace(/\.\d+$/, "");
  return text || "";
}

function getCopyTypeLabel(row = {}) {
  const override =
    document.getElementById("tc-print-copy-type")?.value || "auto";
  if (override === "original") return "Original";
  if (override === "duplicate")
    return `Duplicate Copy of ${row.original_certificate_id || value(fields.originalCertId) || "-"}`;
  return Number(row.is_duplicate || 0)
    ? `Duplicate Copy of ${row.original_certificate_id || value(fields.originalCertId) || "-"}`
    : "Original";
}

function splitDateTime(raw) {
  const text = formatDateTime(raw);
  if (!text) return { date: "", time: "" };
  const [date = "", time = ""] = text.split(" ");
  return { date, time: time.slice(0, 8) };
}

function setOptions(select, items = [], placeholder = "") {
  if (!select) return;
  select.innerHTML = `${placeholder ? `<option value="">${escapeHtml(placeholder)}</option>` : ""}${items.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("")}`;
}

function updateSectionOptions(
  courseSelectId,
  sectionSelectId,
  allLabel = "All Sections",
) {
  const course = document.getElementById(courseSelectId)?.value || "";
  const sections = course
    ? state.meta.sections?.[course] || []
    : [...new Set(Object.values(state.meta.sections || {}).flat())].sort();
  setOptions(document.getElementById(sectionSelectId), sections, allLabel);
}

function showIssuedAlert(status) {
  const alert = document.getElementById("tc-issued-alert");
  state.issueStatus = status;
  if (!status?.already_issued) {
    alert.classList.add("hidden");
    alert.innerHTML = "";
    if (!state.savedRecord) setValue(fields.originalCertId, "");
    return;
  }
  const original = status.original || {};
  if (!state.savedRecord)
    setValue(fields.originalCertId, original.certificate_id || "");
  alert.classList.remove("hidden");
  alert.innerHTML = `
        <strong>TC already issued</strong>
        <span>Certificate ${escapeHtml(original.certificate_id || "")} was issued on ${escapeHtml(original.issue_date || "")} ${escapeHtml(formatDateTime(original.issued_at))}.</span>
        <button type="button" id="tc-use-duplicate">Issue Duplicate with this ID</button>
    `;
  document.getElementById("tc-use-duplicate")?.addEventListener("click", () => {
    if (state.savedRecord) {
      if (!wf.confirmDiscard()) return;
      const student = {
        ...state.selectedStudent,
        tc_issued: true,
        tc_certificate_id: original.certificate_id,
        tc_issue_date: original.issue_date,
      };
      resetForm(false);
      fillFromStudent(student);
    }
    setValue(fields.duplicate, "true");
    setValue(fields.originalCertId, original.certificate_id || "");
    renderPreview();
  });
}

function showFeeAlert(feeDue = null) {
  const alert = document.getElementById("tc-fee-alert");
  if (!alert) return;
  const pending = Number(feeDue?.pending || 0);
  if (!pending) {
    alert.classList.add("hidden");
    alert.innerHTML = "";
    return;
  }
  alert.classList.remove("hidden");
  alert.innerHTML = `
        <strong>Pending fee due exists</strong>
        <span>Academic Year: ${escapeHtml(feeDue.academic_year || "-")} | Expected: ${escapeHtml(feeDue.expected || 0)} | Paid: ${escapeHtml(feeDue.paid || 0)} | Pending: ${escapeHtml(pending)}</span>
    `;
}

function applyAttendanceSummary(summary = null) {
  if (!summary || value(fields.attendance)) return;
  const working = Number(summary.working_days || 0);
  if (!working) return;
  setValue(
    fields.attendance,
    `${summary.present_days || 0} / ${working} working days (${summary.percentage || 0}%)`,
  );
}

function fillFromStudent(student) {
  if (!wf.confirmDiscard()) return;
  resetForm(false);
  state.selectedStudent = student;
  setValue(fields.studId, student.Stud_ID);
  setValue(fields.studName, student.Stud_Name);
  setValue(fields.admnNo, student.AdmnNo);
  setValue(
    fields.classSection,
    [student.Course, student.Section].filter(Boolean).join(" / "),
  );
  setValue(fields.classLeft, student.Course);
  setValue(fields.dateLeaving, normalizeDate(student.Date_Of_Leaving));
  setOptionalValue(
    "college_name_place",
    state.settings.defaults?.college_name_place || "",
  );
  wf.fillParents(student);
  setOptionalValue("dob_words", dobInWords(student.DOB));
  setOptionalValue(
    "nationality_religion",
    [student.Nationality, student.Religion].filter(Boolean).join(" "),
  );
  setOptionalValue(
    "caste_category",
    [student.Caste, student.Category, student.SubCategory]
      .filter(Boolean)
      .join(" "),
  );
  setOptionalValue(
    "date_admission",
    normalizeDate(student.Doj) || student.Doj || "",
  );
  setOptionalValue("principal_label", "Signature and seal of Principal");
  showIssuedAlert({
    already_issued: Boolean(student.tc_issued),
    original: {
      certificate_id: student.tc_certificate_id,
      issue_date: student.tc_issue_date,
      issued_at: student.tc_issued_at,
    },
  });
  showFeeAlert(student.fee_due);
  applyAttendanceSummary(student.attendance_summary);
  renderPreview();
  wf.markClean();
  loadIssueStatus(student.Stud_ID).catch(() => {});
}

async function loadIssueStatus(studId) {
  if (!studId) return;
  const result = await tcLiveGet(
    `/transfer-certificate/student/${encodeURIComponent(studId)}/issue-status`,
  );
  if (String(value(fields.studId)) !== String(studId)) return;
  showIssuedAlert(result);
  showFeeAlert(result.fee_due);
  applyAttendanceSummary(result.attendance_summary);
  wf.update();
}

function normalizeDate(raw) {
  return normalizeTcDate(raw);
}

async function searchStudents() {
  const q = document.getElementById("tc-student-search").value.trim();
  const result = await tcLiveGet(
    `/transfer-certificate/students?q=${encodeURIComponent(q)}`,
  );
  const students = result.students || [];
  const host = document.getElementById("tc-student-list");
  host.innerHTML = students.length
    ? students
        .map(
          (student) => `
        <article class="tc-student-card" data-id="${escapeHtml(student.Stud_ID)}">
            <strong>${escapeHtml(student.Stud_Name || "")}</strong>
            ${student.tc_issued ? `<span class="tc-issued-pill">TC issued ${escapeHtml(student.tc_issue_date || "")}</span>` : ""}
            <div class="tc-card-meta">ID ${escapeHtml(student.Stud_ID || "")} | Adm ${escapeHtml(student.AdmnNo || "-")} | ${escapeHtml(student.Course || "")} / ${escapeHtml(student.Section || "")}</div>
            <div class="tc-card-meta">Father: ${escapeHtml(student.Father_Name || "-")} | DOB: ${escapeHtml(student.DOB || "-")}</div>
        </article>
    `,
        )
        .join("")
    : '<div class="tc-card-meta">No students found.</div>';
  host.querySelectorAll(".tc-student-card").forEach((card) => {
    card.addEventListener("click", () => {
      const student = students.find(
        (item) => String(item.Stud_ID) === card.dataset.id,
      );
      if (student) fillFromStudent(student);
    });
  });
}

function buildPayload() {
  return {
    stud_id: value(fields.studId),
    ...wf.extraPayload(),
    academic_year: value(fields.academicYear),
    class_joined: value(fields.classJoined),
    class_left: value(fields.classLeft),
    date_of_leaving: value(fields.dateLeaving),
    tc_application_date: value(fields.applicationDate),
    issue_date: value(fields.issueDate),
    reason_for_leaving: value(fields.reason),
    qualified_for_promotion: value(fields.promotion) || "YES",
    fees_paid: value(fields.feesPaid) || "YES",
    conduct: value(fields.conduct) || "Satisfactory",
    subjects: value(fields.subjects),
    attendance: value(fields.attendance),
    abilities: value(fields.abilities),
    is_duplicate: value(fields.duplicate) === "true",
    original_certificate_id: value(fields.originalCertId),
    college_name_place: optionalValue("college_name_place"),
    parent_guardian_mother_name: optionalValue("parent_guardian_mother_name"),
    mother_tongue: optionalValue("mother_tongue"),
    medium_instruction: optionalValue("medium_instruction"),
    languages_part1: optionalValue("languages_part1"),
    languages_part2: optionalValue("languages_part2"),
    optional_part3: optionalValue("optional_part3"),
    first_admitted_class_year: optionalValue("first_admitted_class_year"),
    qualified_study_next_class: optionalValue("qualified_study_next_class"),
    eligible_university_course: optionalValue("eligible_university_course"),
    scholarship: optionalValue("scholarship"),
    scholarship_details: optionalValue("scholarship_details"),
    concession: optionalValue("concession"),
    concession_details: optionalValue("concession_details"),
    identification_mark_1: optionalValue("identification_mark_1"),
    identification_mark_2: optionalValue("identification_mark_2"),
    checked_by: optionalValue("checked_by"),
    principal_label:
      optionalValue("principal_label") || "Signature and seal of Principal",
    note_text: optionalValue("note_text"),
    print_options: getPrintOptions(),
    remarks: value(fields.remarks),
    status: value(fields.status) || "issued",
    duplicate_reason: value(fields.duplicateReason),
    correction_note: value(fields.correctionNote),
    collected_by: value(fields.collectedBy),
    collected_mobile: value(fields.collectedMobile),
    collected_relation: value(fields.collectedRelation),
    attachment_name: value(fields.attachmentName),
    attachment_note: value(fields.attachmentNote),
    deactivate_student: Boolean(fields.deactivateStudent?.checked),
    allow_fee_due: Boolean(fields.allowFeeDue?.checked),
  };
}

async function saveCertificate(event) {
  event.preventDefault();
  if (state.saving) return;
  const payload = buildPayload();
  if (!wf.validate(true)) return;
  if (!payload.stud_id) {
    showToast("Select a student before saving TC.", "error");
    return;
  }
  const certId = value(fields.certId);
  if (payload.is_duplicate && !payload.original_certificate_id) {
    showToast(
      "Duplicate TC requires the original TC ID. Search/select the student again to load the issued TC details.",
      "error",
    );
    return;
  }
  if (!certId && !payload.is_duplicate) {
    const status = state.issueStatus?.original
      ? state.issueStatus
      : await tcLiveGet(
          `/transfer-certificate/student/${encodeURIComponent(payload.stud_id)}/issue-status`,
        );
    if (status?.already_issued) {
      showIssuedAlert(status);
      showToast(
        `TC already issued on ${status.original?.issue_date || status.original?.issued_at || ""}. Select Duplicate to issue again.`,
        "error",
      );
      return;
    }
  }
  if (
    payload.status === "issued" &&
    !confirm(
      `Issue ${payload.is_duplicate ? "duplicate" : "original"} TC for ${value(fields.studName)}?\nAdmission: ${value(fields.admnNo)} | Class: ${value(fields.classSection)}\nIssue date: ${payload.issue_date}\n${payload.correction_note ? "Correction: " + payload.correction_note : "Review the checklist and A4 preview before issuing."}`,
    )
  )
    return;
  const saveButton = document.getElementById("tc-save-btn");
  if (saveButton.disabled) return;
  saveButton.disabled = true;
  state.saving = true;
  let result;
  try {
    result = certId
      ? await tcApi.put(
          `/transfer-certificate/${encodeURIComponent(certId)}`,
          payload,
        )
      : await tcApi.post("/transfer-certificate", payload);
  } catch (error) {
    const detail = error?.payload?.detail || error?.detail;
    if (detail?.fields) {
      wf.showErrors(detail.fields, true);
      return;
    }
    if (detail?.certificate_id) {
      showToast(
        `TC already issued on ${detail.issue_date || detail.issued_at || ""}. Select Duplicate to issue again.`,
        "error",
      );
      showIssuedAlert({ already_issued: true, original: detail });
      setValue(fields.duplicate, "true");
      setValue(fields.originalCertId, detail.certificate_id || "");
      renderPreview();
      return;
    }
    showToast(error.message || "Unable to save TC.", "error");
    return;
  } finally {
    saveButton.disabled = false;
    state.saving = false;
  }
  wf.markClean();
  showToast(result.message || "Transfer Certificate saved.", "success");
  await openCertificate(result.certificate_id);
  await loadRegister();
}

async function openCertificate(certificateId) {
  if (!wf.confirmDiscard()) return;
  const result = await tcLiveGet(
    `/transfer-certificate/${encodeURIComponent(certificateId)}`,
  );
  const row = result.record;
  state.savedRecord = row;
  state.selectedStudent = {
    Stud_ID: row.stud_id,
    Stud_Name: row.stud_name,
    AdmnNo: row.admn_no,
    Course: row.course,
    Section: row.section,
    DOB: row.dob,
    Doj: row.doj,
    Father_Name: row.father_name,
    Mother_Name: row.mother_name,
  };
  wf.fillParents({
    ...state.selectedStudent,
    Guardian_Name: row.guardian_name,
  });
  state.editingId = row.certificate_id;
  setValue(fields.certId, row.certificate_id);
  setValue(fields.studId, row.stud_id);
  setValue(fields.studName, row.stud_name);
  setValue(fields.admnNo, row.admn_no);
  setValue(
    fields.classSection,
    [row.course, row.section].filter(Boolean).join(" / "),
  );
  setValue(fields.academicYear, row.academic_year);
  setValue(fields.classJoined, row.class_joined);
  setValue(fields.classLeft, row.class_left);
  setValue(fields.dateLeaving, normalizeDate(row.date_of_leaving));
  setValue(fields.applicationDate, normalizeDate(row.tc_application_date));
  setValue(fields.issueDate, normalizeDate(row.issue_date));
  setValue(fields.promotion, row.qualified_for_promotion);
  setValue(fields.feesPaid, row.fees_paid);
  setValue(fields.conduct, row.conduct);
  setValue(fields.duplicate, Number(row.is_duplicate || 0) ? "true" : "false");
  setValue(fields.originalCertId, row.original_certificate_id);
  setValue(fields.subjects, row.subjects);
  setValue(fields.attendance, row.attendance);
  setValue(fields.abilities, row.abilities);
  setValue(fields.reason, row.reason_for_leaving);
  setValue(fields.remarks, row.remarks);
  setValue(fields.status, row.status === "cancelled" ? "issued" : row.status);
  setValue(fields.duplicateReason, row.duplicate_reason);
  setValue(fields.correctionNote, row.correction_note);
  setValue(fields.collectedBy, row.collected_by);
  setValue(fields.collectedMobile, row.collected_mobile);
  setValue(fields.collectedRelation, row.collected_relation);
  setValue(fields.attachmentName, row.attachment_name);
  setValue(fields.attachmentNote, row.attachment_note);
  setValue(fields.deactivateStudent, true);
  setValue(fields.allowFeeDue, false);
  optionalFieldDefs.forEach(([key]) => setOptionalValue(key, row[key] || ""));
  setOptionalValue(
    "nationality_religion",
    row.nationality_religion ||
      [row.nationality, row.religion].filter(Boolean).join(" / "),
  );
  setOptionalValue("caste_category", row.caste_category || "");
  setOptionalValue("dob_words", row.dob_words || dobInWords(row.dob));
  setOptionalValue("date_admission", row.doj || "");
  applyPrintOptions(row.print_options || {});
  document.getElementById("tc-mode-chip").textContent =
    `Editing ${row.certificate_id}`;
  document.getElementById("tc-preview-id").textContent = row.certificate_id;
  loadPrintLog(row.certificate_id).catch(() => {});
  renderPreview();
  wf.markClean();
  loadIssueStatus(row.stud_id).catch(() => {});
  wf.loadHistory(row.certificate_id);
}

function renderPreview() {
  wf.render();
}

async function loadRegister() {
  const q = document.getElementById("tc-register-search").value.trim();
  const status = document.getElementById("tc-register-status").value;
  const result = await tcLiveGet(
    `/transfer-certificate?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`,
  );
  const records = result.records || [];
  const host = document.getElementById("tc-register-list");
  host.innerHTML = records.length
    ? records
        .map(
          (record) => `
        <article class="tc-register-card" data-id="${escapeHtml(record.certificate_id)}">
            <strong>${escapeHtml(record.certificate_id)} - ${escapeHtml(record.stud_name || "")}</strong>
            <div class="tc-card-meta">ID ${escapeHtml(record.stud_id || "")} | Adm ${escapeHtml(record.admn_no || "-")} | ${escapeHtml(record.course || "")} / ${escapeHtml(record.section || "")}</div>
            <div class="tc-card-meta">Issued: ${escapeHtml(record.issue_date || record.issued_at || "-")} | Status: ${escapeHtml(record.status || "-")}</div>
        </article>
    `,
        )
        .join("")
    : '<div class="tc-card-meta">No TC records found.</div>';
  host.querySelectorAll(".tc-register-card").forEach((card) => {
    card.addEventListener("click", () => openCertificate(card.dataset.id));
  });
}

async function loadPrintLog(certificateId) {
  const host = document.getElementById("tc-print-log");
  if (!host || !certificateId) return;
  try {
    const result = await tcLiveGet(
      `/transfer-certificate/${encodeURIComponent(certificateId)}/print-log`,
    );
    const logs = result.logs || [];
    host.innerHTML = logs.length
      ? `<strong>Print History</strong>${logs
          .slice(0, 4)
          .map(
            (log) =>
              `<span>${escapeHtml(formatDateTime(log.printed_at))} - ${escapeHtml(log.copy_type || "auto")} by ${escapeHtml(log.printed_by || "-")}</span>`,
          )
          .join("")}`
      : "<strong>Print History</strong><span>No prints logged yet.</span>";
  } catch {
    host.innerHTML = "";
  }
}

async function logCurrentPrint(copyType = "") {
  const certId = value(fields.certId);
  if (!certId || certId === "Draft") return;
  await tcApi
    .post(`/transfer-certificate/${encodeURIComponent(certId)}/print-log`, {
      copy_type:
        copyType ||
        document.getElementById("tc-print-copy-type")?.value ||
        "auto",
      reason: "Printed from TC module",
    })
    .catch(() => {});
  await loadPrintLog(certId).catch(() => {});
}

async function downloadCurrentCertificate() {
  await wf.download();
}

async function restoreTcStudents(records) {
  const originals = records.filter(r => !Number(r.is_duplicate));
  if (!originals.length) return showToast("Select original certificates to restore.", "error");
  const course = prompt("Review class to restore students into", originals[0].course || "");
  if (!course?.trim()) return;
  const section = prompt("Review section to restore students into", originals[0].section || "");
  if (!section?.trim()) return;
  const reason = prompt("Reason for cancelling TC and restoring student(s)");
  if (!reason?.trim()) return;
  if (!confirm(`Cancel original TCs and their duplicates, and restore ${originals.length} students to ${course} / ${section}?`)) return;
  try {
    const result = await tcApi.post("/transfer-certificate/bulk-restore", {
      certificate_ids: originals.map(r => r.certificate_id), course: course.trim(), section: section.trim(), reason: reason.trim()
    });
    showToast(result.message, "success");
    await loadIssuedCertificates();
    await loadRegister();
    if (originals.some(r => r.certificate_id === state.savedRecord?.certificate_id)) {
      wf.markClean();
      await openCertificate(state.savedRecord.certificate_id);
    }
  } catch (error) { showToast(error.message || "Restoration failed; no students were restored.", "error"); }
}

async function cancelCurrentCertificate() {
  const certId = value(fields.certId);
  if (!certId) {
    showToast("Open a saved TC before cancelling.", "error");
    return;
  }
  if (!wf.confirmDiscard()) return;
  const reason = prompt("Enter cancellation reason (recorded in history)");
  if (!reason?.trim()) return;
  const result = await tcApi.post(
    `/transfer-certificate/${encodeURIComponent(certId)}/cancel`,
    { reason: reason.trim() },
  );
  wf.markClean();
  showToast(result.message || "TC cancelled.", "success");
  await openCertificate(certId);
  await loadRegister();
  await loadIssuedCertificates();
}

async function loadIssuedCertificates() {
  const q = document.getElementById("tc-issued-search")?.value.trim() || "";
  const course = document.getElementById("tc-issued-course")?.value || "";
  const section = document.getElementById("tc-issued-section")?.value || "";
  const dateFrom = document.getElementById("tc-issued-from")?.value || "";
  const dateTo = document.getElementById("tc-issued-to")?.value || "";
  const retrievalParams = new URLSearchParams({q, status: document.getElementById("tc-retrieve-status").value,
    course, section, date_from: dateFrom, date_to: dateTo,
    academic_year: document.getElementById("tc-retrieve-year").value.trim(),
    batch_id: document.getElementById("tc-retrieve-batch").value.trim()});
  const result = await tcLiveGet(`/transfer-certificate?${retrievalParams}&limit=500`);
  state.issuedRecords = result.records || [];
  for (let offset = state.issuedRecords.length; result.records?.length === 500; offset += 500) {
    const next = await tcLiveGet(`/transfer-certificate?${retrievalParams}&limit=500&offset=${offset}`);
    state.issuedRecords.push(...(next.records || []));
    if ((next.records || []).length < 500) break;
  }
  document.getElementById("tc-restore-all").checked = false;
  const body = document.getElementById("tc-issued-body");
  if (!body) return;
  body.innerHTML = state.issuedRecords.length
    ? state.issuedRecords
        .map((record) => {
          const issued = splitDateTime(record.issued_at);
          const isDuplicate = Number(record.is_duplicate || 0) === 1;
          return `
            <tr>
                <td><input type="checkbox" aria-label="Select for restoration" data-restore-tc="${escapeHtml(record.certificate_id)}" ${Number(record.is_duplicate) ? "disabled" : ""} /> <strong>${escapeHtml(record.certificate_id || "")}</strong><br><small>${escapeHtml(record.status)} · Batch ${escapeHtml(record.batch_id || "—")}</small></td>
                <td>${escapeHtml(record.issue_date || issued.date || "-")}</td>
                <td>${escapeHtml(issued.time || "-")}</td>
                <td>${escapeHtml(record.stud_id || "")}</td>
                <td>${escapeHtml(record.stud_name || "")}<br><small>Adm ${escapeHtml(record.admn_no || "-")}</small></td>
                <td>${escapeHtml(record.course || "")}</td>
                <td>${escapeHtml(record.section || "")}</td>
                <td><span class="tc-type-pill ${isDuplicate ? "duplicate" : ""}">${isDuplicate ? "Duplicate" : "Original"}</span></td>
                <td>${escapeHtml(record.print_count || 0)}<br><small>${escapeHtml(formatDateTime(record.last_printed_at) || "-")}</small></td>
                <td><button class="tc-row-action" type="button" data-open-tc="${escapeHtml(record.certificate_id || "")}">Open</button></td>
            </tr>
        `;
        })
        .join("")
    : '<tr><td colspan="10">No issued TC certificates found.</td></tr>';
  body.querySelectorAll("[data-open-tc]").forEach((button) => {
    button.addEventListener("click", async () => {
      await openCertificate(button.dataset.openTc);
      switchTcTab("issue");
    });
  });
  const originals = state.issuedRecords.filter(
    (record) => Number(record.is_duplicate || 0) !== 1,
  ).length;
  const duplicates = state.issuedRecords.length - originals;
  const summary = document.getElementById("tc-issued-summary");
  if (summary) {
    summary.innerHTML = `
            <span><strong>${state.issuedRecords.length}</strong> issued records</span>
            <span><strong>${originals}</strong> originals</span>
            <span><strong>${duplicates}</strong> duplicates</span>
        `;
  }
}

function exportIssuedCsv() {
  const rows = [
    [
      "Certificate ID",
      "Issued Date",
      "Issued Time",
      "Student ID",
      "Student Name",
      "Admission No",
      "Class",
      "Section",
      "Type",
    ],
  ];
  state.issuedRecords.forEach((record) => {
    const issued = splitDateTime(record.issued_at);
    rows.push([
      record.certificate_id || "",
      record.issue_date || issued.date || "",
      issued.time || "",
      record.stud_id || "",
      record.stud_name || "",
      record.admn_no || "",
      record.course || "",
      record.section || "",
      Number(record.is_duplicate || 0) === 1 ? "Duplicate" : "Original",
    ]);
  });
  const csv = rows
    .map((row) =>
      row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
    )
    .join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `issued-transfer-certificates-${today()}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function switchTcTab(tabId) {
  if (
    tabId !== "issue" &&
    wf.isDirty() &&
    !confirm(
      "You have unsaved TC changes. Switch tabs and keep them for later?",
    )
  )
    return;
  document.body.classList.toggle("tc-other-tab", tabId !== "issue");
  document
    .querySelectorAll(".tc-tab")
    .forEach((tab) =>
      tab.classList.toggle("is-active", tab.dataset.tcTab === tabId),
    );
  document
    .querySelectorAll(".tc-tab-panel")
    .forEach((panel) =>
      panel.classList.toggle("is-active", panel.id === `tc-tab-${tabId}`),
    );
  if (tabId === "issued")
    loadIssuedCertificates().catch((error) =>
      showToast(
        error.message || "Unable to load issued certificates.",
        "error",
      ),
    );
}

async function loadTcMeta() {
  const result = await tcLiveGet("/transfer-certificate/meta");
  state.meta = {
    courses: result.courses || [],
    sections: result.sections || {},
  };
  state.settings = result.settings || state.settings;
  setOptions(
    document.getElementById("tc-issued-course"),
    state.meta.courses,
    "All Classes",
  );
  setOptions(
    document.getElementById("tc-bulk-course"),
    state.meta.courses,
    "Select Class",
  );
  updateSectionOptions("tc-issued-course", "tc-issued-section", "All Sections");
  updateSectionOptions("tc-bulk-course", "tc-bulk-section", "Whole Class");
  setValue(
    document.getElementById("tc-id-format"),
    state.settings.id_format || "TC-{year}-{seq:05d}",
  );
  setValue(
    document.getElementById("tc-setting-block-dues"),
    Number(state.settings.block_fee_dues || 0) === 1,
  );
  setValue(
    document.getElementById("tc-setting-auto-inactive"),
    true,
  );
  wf.renderDefaults();
}

async function saveTcSettings(event) {
  event.preventDefault();
  const result = await tcApi.put("/transfer-certificate/settings", {
    id_format:
      value(document.getElementById("tc-id-format")) || "TC-{year}-{seq:05d}",
    block_fee_dues: Boolean(
      document.getElementById("tc-setting-block-dues")?.checked,
    ),
    auto_deactivate_student: Boolean(
      document.getElementById("tc-setting-auto-inactive")?.checked,
    ),
    defaults: wf.getDefaults(),
  });
  showToast(result.message || "TC settings saved.", "success");
  await loadTcMeta().catch(() => {});
}

function buildBulkPayload() {
  return {
    ...state.settings.defaults,
    ...wf.bulkExtras(),
    course: value(document.getElementById("tc-bulk-course")),
    section: value(document.getElementById("tc-bulk-section")),
    academic_year: value(document.getElementById("tc-bulk-academic-year")),
    class_joined: value(document.getElementById("tc-bulk-class-joined")),
    class_left: value(document.getElementById("tc-bulk-class-left")),
    date_of_leaving: value(document.getElementById("tc-bulk-leaving-date")),
    tc_application_date: value(
      document.getElementById("tc-bulk-application-date"),
    ),
    issue_date: value(document.getElementById("tc-bulk-issue-date")),
    reason_for_leaving: value(document.getElementById("tc-bulk-reason")),
    qualified_for_promotion:
      value(document.getElementById("tc-bulk-promotion")) || "YES",
    fees_paid: value(document.getElementById("tc-bulk-fees-paid")) || "YES",
    conduct:
      value(document.getElementById("tc-bulk-conduct")) || "Satisfactory",
    subjects: value(document.getElementById("tc-bulk-subjects")),
    note_text: value(document.getElementById("tc-bulk-note")),
    allow_duplicates: Boolean(
      document.getElementById("tc-bulk-duplicates")?.checked,
    ),
    deactivate_student: Boolean(
      document.getElementById("tc-bulk-deactivate")?.checked,
    ),
    allow_fee_due: Boolean(
      document.getElementById("tc-bulk-allow-fee-due")?.checked,
    ),
    print_options: getPrintOptions(),
    status: "issued",
  };
}

let bulkRequestId = null;
async function previewBulkStudents() {
  bulkRequestId = null;
  const payload = buildBulkPayload();
  if (!payload.course) {
    showToast("Select a class before previewing students.", "error");
    return;
  }
  const result = await tcLiveGet(
    `/transfer-certificate/students?course=${encodeURIComponent(payload.course)}&section=${encodeURIComponent(payload.section)}&limit=5000`,
  );
  state.bulkStudents = result.students || [];
  if (state.bulkStudents.length === 5000) {
    state.bulkStudents = [];
    throw new Error("Class exceeds 4,999 students. Issue one section at a time to ensure every student is reviewed.");
  }
  wf.clearExclusions();
  wf.renderBulkReview();
  const host = document.getElementById("tc-bulk-result");
  const count = document.getElementById("tc-bulk-count");
  if (count)
    count.textContent = `${state.bulkStudents.length} student${state.bulkStudents.length === 1 ? "" : "s"}`;
  const issuedCount = state.bulkStudents.filter(
    (student) => student.tc_issued,
  ).length;
  const feeDueCount = state.bulkStudents.filter(
    (student) => Number(student.fee_due?.pending || 0) > 0,
  ).length;
  host.innerHTML = state.bulkStudents.length
    ? state.bulkStudents
        .map(
          (student) => `
        <div class="tc-bulk-student-row">
            <strong>ID ${escapeHtml(student.Stud_ID || "")}</strong>
            <span>${escapeHtml(student.Stud_Name || "")}<br><small>Adm ${escapeHtml(student.AdmnNo || "-")}</small></span>
            <small>${escapeHtml(student.Course || "")} / ${escapeHtml(student.Section || "")}<br>Due: ${escapeHtml(student.fee_due?.pending || 0)}</small>
            ${student.tc_issued ? `<span class="tc-type-pill duplicate">Already issued</span>` : Number(student.fee_due?.pending || 0) > 0 ? '<span class="tc-type-pill duplicate">Fee due</span>' : '<span class="tc-type-pill">Ready</span>'}
        </div>
    `,
        )
        .join("")
    : '<div class="tc-card-meta">No students found for selected class/section.</div>';
  if (state.bulkStudents.length) {
    host.insertAdjacentHTML(
      "afterbegin",
      `<div class="tc-issued-alert"><strong>Bulk preview</strong><span>${state.bulkStudents.length} selected | ${issuedCount} already issued | ${feeDueCount} with fee dues</span></div>`,
    );
  }
  renderStudentPopup();
  // The eligibility review stays inline; the detailed popup is optional.
}

async function ensureBulkStudentsLoaded() {
  if (state.bulkStudents.length) return true;
  await previewBulkStudents();
  return state.bulkStudents.length > 0;
}

function renderStudentPopup() {
  const body = document.getElementById("tc-popup-students");
  const subtitle = document.getElementById("tc-popup-subtitle");
  if (!body) return;
  const payload = buildBulkPayload();
  if (subtitle) {
    subtitle.textContent = `${payload.course || "Class"}${payload.section ? ` / ${payload.section}` : " / Whole Class"} - ${state.bulkStudents.length} student${state.bulkStudents.length === 1 ? "" : "s"}`;
  }
  body.innerHTML = state.bulkStudents.length
    ? state.bulkStudents
        .map(
          (student) => `
        <tr>
            <td><strong>${escapeHtml(student.Stud_ID || "")}</strong></td>
            <td>${escapeHtml(student.Stud_Name || "")}</td>
            <td>${escapeHtml(student.AdmnNo || "-")}</td>
            <td>${escapeHtml(student.Course || "")}</td>
            <td>${escapeHtml(student.Section || "")}</td>
            <td>${escapeHtml(student.Father_Name || "-")}</td>
            <td>${student.tc_issued ? `<span class="tc-type-pill duplicate">Issued ${escapeHtml(student.tc_issue_date || "")}</span>` : '<span class="tc-type-pill">Not issued</span>'}</td>
        </tr>
    `,
        )
        .join("")
    : '<tr><td colspan="7">No students found for selected class/section.</td></tr>';
}

function showStudentPopup() {
  const modal = document.getElementById("tc-student-popup");
  if (!modal) return;
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function hideStudentPopup() {
  const modal = document.getElementById("tc-student-popup");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
}

function buildCertificatePrintHtml(record) {
  return wf.certificateHtml(record);
}

async function generateBulkCertificates(event) {
  event.preventDefault();
  const payload = buildBulkPayload();
  if (!payload.course) {
    showToast("Select a class before generating TC.", "error");
    return;
  }
  if (!state.bulkStudents.length) {
    await previewBulkStudents();
  }
  Object.assign(payload, wf.bulkExtras());
  wf.renderBulkReview();
  const eligible = wf.bulkEligibleCount();
  if (!eligible) {
    showToast(
      "No eligible students. Review details, dates and exclusions.",
      "error",
    );
    return;
  }
  const issuedCount = state.bulkStudents.filter(
    (student) => student.tc_issued,
  ).length;
  const feeDueCount = state.bulkStudents.filter(
    (student) => Number(student.fee_due?.pending || 0) > 0,
  ).length;
  if (
    !confirm(
      `Generate Transfer Certificates for ${payload.section ? `${payload.course} / ${payload.section}` : `whole ${payload.course}`}?\n\nSelected: ${state.bulkStudents.length}\nAlready issued: ${issuedCount}\nFee dues: ${feeDueCount}`,
    )
  )
    return;
  const button = document.querySelector('#tc-bulk-form button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  let result;
  try {
    const signature = JSON.stringify(payload);
    if (!bulkRequestId || bulkRequestId.signature !== signature) bulkRequestId = {signature, id: crypto.randomUUID()};
    result = await tcApi.post("/transfer-certificate/bulk-generate", {...payload, request_id: bulkRequestId.id});
  } catch (error) {
    showToast(error.message || "Bulk generation failed.", "error");
    return;
  } finally {
    button.disabled = false;
  }
  state.bulkRecords = result.created || [];
  document.getElementById("tc-bulk-print").disabled = !state.bulkRecords.length;
  document.getElementById("tc-bulk-download").disabled =
    !state.bulkRecords.length;
  document.getElementById("tc-bulk-print-area").innerHTML = state.bulkRecords
    .map(buildCertificatePrintHtml)
    .join("");
  const skipped = result.skipped || [];
  document.getElementById("tc-bulk-result").innerHTML = `
        <div class="tc-issued-alert">
            <strong>${escapeHtml(result.message || "Bulk generation completed.")}</strong>
            <span>Batch ${escapeHtml(result.batch_id || "")} — ${state.bulkRecords.length} created, ${skipped.length} skipped from ${result.total_students || 0} selected students.</span>
            ${skipped.length ? "<span>Review the reasons below for excluded, invalid, already-issued or fee-blocked students.</span>" : ""}
        </div>
        ${state.bulkRecords
          .map(
            (record) => `
            <div class="tc-bulk-student-row">
                <strong>${escapeHtml(record.certificate_id || "")}</strong>
                <span>${escapeHtml(record.stud_name || "")}<br><small>ID ${escapeHtml(record.stud_id || "")}</small></span>
                <small>${escapeHtml(record.course || "")} / ${escapeHtml(record.section || "")}</small>
                <span class="tc-type-pill">Generated</span>
            </div>
        `,
          )
          .join("")}
        ${skipped
          .map(
            (record) => `
            <div class="tc-bulk-student-row">
                <strong>ID ${escapeHtml(record.stud_id || "")}</strong>
                <span>${escapeHtml(record.stud_name || "")}</span>
                <small>${escapeHtml(record.certificate_id || "")}</small>
                <span class="tc-type-pill duplicate">${escapeHtml(record.reason || "Skipped")}</span>
            </div>
        `,
          )
          .join("")}
    `;
  showToast(result.message || "Bulk TC generation completed.", "success");
  await loadIssuedCertificates();
  await loadRegister();
}

function printBulkCertificates() {
  wf.openOutput(true);
}

async function executeBulkPrint() {
  if (!state.bulkRecords.length) {
    showToast("Generate TC records before bulk printing.", "error");
    return;
  }
  await Promise.all(
    state.bulkRecords
      .filter(
        (record) =>
          record.certificate_id &&
          !String(record.certificate_id).includes("-PRINT-DUP"),
      )
      .map((record) =>
        tcApi
          .post(
            `/transfer-certificate/${encodeURIComponent(record.certificate_id)}/print-log`,
            {
              copy_type: Number(record.is_duplicate || 0)
                ? "duplicate"
                : "original",
              reason: "Bulk print from TC module",
            },
          )
          .catch(() => {}),
      ),
  );
  document.body.classList.add("tc-print-bulk");
  window.print();
}

async function printExistingDuplicatesForScope() {
  const payload = buildBulkPayload();
  if (!payload.course) {
    showToast(
      "Select a class before printing existing duplicate copies.",
      "error",
    );
    return;
  }
  const result = await tcLiveGet(
    `/transfer-certificate?status=issued&course=${encodeURIComponent(payload.course)}&section=${encodeURIComponent(payload.section)}&copy_type=original&limit=500`,
  );
  const originals = result.records || [];
  if (!originals.length) {
    showToast(
      "No original issued TC records found for this class/section.",
      "error",
    );
    return;
  }
  const duplicateCopies = originals.map((record) => ({
    ...record,
    is_duplicate: 1,
    original_certificate_id: record.certificate_id,
    certificate_id: `${record.certificate_id}-PRINT-DUP`,
  }));
  state.bulkRecords = duplicateCopies;
  document.getElementById("tc-bulk-print-area").innerHTML = state.bulkRecords
    .map(buildCertificatePrintHtml)
    .join("");
  printBulkCertificates();
}

async function downloadBulkCertificates() {
  await wf.download(state.bulkRecords);
}

function resetForm(checkDiscard = true) {
  if (checkDiscard && !wf.confirmDiscard()) return;
  state.savedRecord = null;
  state.editingId = "";
  state.selectedStudent = null;
  Object.values(fields).forEach((node) => setValue(node, ""));
  setValue(fields.issueDate, today());
  setValue(fields.applicationDate, today());
  setValue(fields.promotion, "YES");
  setValue(fields.feesPaid, "YES");
  setValue(fields.conduct, "Satisfactory");
  setValue(fields.duplicate, "false");
  setValue(fields.originalCertId, "");
  setValue(fields.status, "issued");
  optionalFieldDefs.forEach(([key]) => setOptionalValue(key, ""));
  setOptionalValue("principal_label", "Signature and seal of Principal");
  applyPrintOptions(
    Object.fromEntries(optionalFieldDefs.map(([key]) => [key, true])),
  );
  showIssuedAlert(null);
  setValue(document.getElementById("tc-print-copy-type"), "auto");
  wf.fillParents({});
  wf.applyDefaults();
  document.getElementById("tc-history-list").textContent =
    "Open a saved certificate to view its history.";
  document.getElementById("tc-mode-chip").textContent = "New Certificate";
  document.getElementById("tc-preview-id").textContent = "TC Draft";
  renderPreview();
  wf.markClean();
}

const wf = createTcWorkflow({
  state,
  fields,
  apiClient: tcApi,
  showToast,
  getSchoolProfileCached,
  API_BASE,
  value,
  setValue,
  escapeHtml,
  optionalFields,
  optionalChecks,
  optionalFieldDefs,
  optionalValue,
  setOptionalValue,
  getPrintOptions,
  buildPayload,
  buildBulkPayload,
  logCurrentPrint,
  executeBulkPrint,
  switchTcTab,
});

document.addEventListener("DOMContentLoaded", async () => {
  renderOptionalFieldControls();
  applyPrintOptions(
    Object.fromEntries(optionalFieldDefs.map(([key]) => [key, true])),
  );
  setValue(fields.issueDate, today());
  setValue(fields.applicationDate, today());
  setValue(document.getElementById("tc-bulk-issue-date"), today());
  setValue(document.getElementById("tc-bulk-application-date"), today());
  try {
    const academicYear = await getCurrentAcademicYearCached();
    setValue(fields.academicYear, academicYear);
    setValue(document.getElementById("tc-bulk-academic-year"), academicYear);
  } catch {
    setValue(fields.academicYear, "");
  }
  await loadTcMeta().catch(() => {});
  document.querySelectorAll(".tc-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTcTab(tab.dataset.tcTab));
  });
  document
    .getElementById("tc-search-btn")
    .addEventListener("click", searchStudents);
  document
    .getElementById("tc-student-search")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") searchStudents();
    });
  document
    .getElementById("tc-form")
    .addEventListener("submit", saveCertificate);
  document
    .getElementById("tc-register-load")
    .addEventListener("click", loadRegister);
  document
    .getElementById("tc-register-search")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") loadRegister();
    });
  document
    .getElementById("tc-register-status")
    .addEventListener("change", loadRegister);
  document
    .getElementById("tc-issued-load")
    .addEventListener("click", loadIssuedCertificates);
  document
    .getElementById("tc-issued-export")
    .addEventListener("click", exportIssuedCsv);
  document
    .getElementById("tc-issued-search")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") loadIssuedCertificates();
    });
  document.getElementById("tc-issued-course").addEventListener("change", () => {
    updateSectionOptions(
      "tc-issued-course",
      "tc-issued-section",
      "All Sections",
    );
    loadIssuedCertificates();
  });
  document
    .getElementById("tc-issued-section")
    .addEventListener("change", loadIssuedCertificates);
  document
    .getElementById("tc-issued-from")
    .addEventListener("change", loadIssuedCertificates);
  document
    .getElementById("tc-issued-to")
    .addEventListener("change", loadIssuedCertificates);
  document
    .getElementById("tc-settings-form")
    .addEventListener("submit", saveTcSettings);
  document.getElementById("tc-bulk-course").addEventListener("change", () => {
    updateSectionOptions("tc-bulk-course", "tc-bulk-section", "Whole Class");
    state.bulkStudents = [];
    document.getElementById("tc-bulk-count").textContent = "Preview needed";
  });
  document.getElementById("tc-bulk-section").addEventListener("change", () => {
    state.bulkStudents = [];
    document.getElementById("tc-bulk-count").textContent = "Preview needed";
  });
  document
    .getElementById("tc-bulk-preview")
    .addEventListener("click", previewBulkStudents);
  document
    .getElementById("tc-bulk-popup")
    .addEventListener("click", async () => {
      if (await ensureBulkStudentsLoaded()) {
        renderStudentPopup();
        showStudentPopup();
      }
    });
  document
    .getElementById("tc-bulk-form")
    .addEventListener("submit", generateBulkCertificates);
  document
    .getElementById("tc-bulk-print")
    .addEventListener("click", printBulkCertificates);
  document
    .getElementById("tc-bulk-print-duplicates")
    .addEventListener("click", printExistingDuplicatesForScope);
  document
    .getElementById("tc-bulk-download")
    .addEventListener("click", downloadBulkCertificates);
  document
    .getElementById("tc-popup-close")
    .addEventListener("click", hideStudentPopup);
  document
    .getElementById("tc-student-popup")
    .addEventListener("click", (event) => {
      if (event.target.id === "tc-student-popup") hideStudentPopup();
    });
  document
    .getElementById("tc-print-copy-type")
    .addEventListener("change", () => renderPreview());
  document
    .getElementById("tc-new-btn")
    .addEventListener("click", () => resetForm());
  document
    .getElementById("tc-cancel-btn")
    .addEventListener("click", cancelCurrentCertificate);
  document
    .getElementById("tc-download-btn")
    .addEventListener("click", downloadCurrentCertificate);
  document
    .getElementById("tc-print-btn")
    .addEventListener("click", () => wf.openOutput());
  Object.values(fields).forEach((node) =>
    node?.addEventListener("input", () => renderPreview()),
  );
  await loadRegister();
  await loadIssuedCertificates();
  await wf.init();
  wf.applyDefaults();
  renderPreview();
  wf.markClean();
});

attachDocuments({
  context: () => ({
    record_type: "student",
    record_id: value(fields.studId),
    academic_year: value(fields.academicYear),
  }),
  categories: ["certificate"],
  title: "Student certificates · Drive",
});
const driveButton = document.createElement("button");
driveButton.type = "button";
driveButton.className = "btn btn-secondary";
driveButton.textContent = "Save PDF to Drive";
document.getElementById("tc-download-btn").after(driveButton);
driveButton.onclick = async () => {
  if (!value(fields.certId) || wf.isDirty())
    return showToast("Open a saved TC without unsaved changes first.", "error");
  driveButton.disabled = true;
  try {
    const { blob, filename } = await wf.buildPdf();
    wf.downloadBlob(blob, filename);
    const result = await saveGeneratedPdf(blob, filename, {
      category: "certificate",
      record_id: value(fields.studId),
      academic_year: value(fields.academicYear),
      source_ref: "certificate:" + value(fields.certId),
    });
    showToast(
      result.skipped
        ? "PDF downloaded. Connect Drive to save a cloud copy."
        : result.error
          ? "PDF downloaded; Drive copy could not be saved."
          : "PDF saved privately to Drive.",
    );
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    driveButton.disabled = false;
  }
};

// Retrieval includes departed students because it searches preserved TC snapshots.
const retrievalFilters = document.querySelector(".tc-issued-filters");
retrievalFilters.insertAdjacentHTML("beforeend", `
  <select id="tc-retrieve-status" aria-label="Certificate status"><option value="issued">Issued / Left students</option><option value="">All including cancelled</option><option value="cancelled">Cancelled</option></select>
  <input id="tc-retrieve-year" placeholder="Academic year" aria-label="Academic year" />
  <input id="tc-retrieve-batch" placeholder="Batch ID" aria-label="Batch ID" />
  <label><input id="tc-restore-all" type="checkbox" /> Select all originals</label>
  <button id="tc-restore-selected" type="button" class="btn btn-secondary">Cancel TC & Restore Selected</button>`);
document.getElementById("tc-restore-selected").addEventListener("click", async event => {
  const ids = new Set([...document.querySelectorAll("[data-restore-tc]:checked")].map(el => el.dataset.restoreTc));
  const button = event.currentTarget;
  button.disabled = true;
  try { await restoreTcStudents(state.issuedRecords.filter(r => ids.has(r.certificate_id))); }
  finally { button.disabled = false; }
});
for (const id of ["tc-deactivate-student", "tc-bulk-deactivate", "tc-setting-auto-inactive"]) {
  const input = document.getElementById(id);
  input.checked = true;
  input.disabled = true;
  input.closest("label").title = "Original TC issuance always marks the student inactive. History is preserved.";
}

const restoreCurrent = document.createElement("button");
restoreCurrent.type = "button";
restoreCurrent.className = "btn btn-secondary";
restoreCurrent.textContent = "Cancel TC & Restore Student";
restoreCurrent.addEventListener("click", async () => {
  if (!state.savedRecord) return showToast("Open a saved original TC first.", "error");
  if (!wf.confirmDiscard()) return;
  restoreCurrent.disabled = true;
  try { await restoreTcStudents([state.savedRecord]); }
  finally { restoreCurrent.disabled = false; }
});
document.getElementById("tc-cancel-btn").after(restoreCurrent);

document.getElementById("tc-restore-all").addEventListener("change", event => {
  document.querySelectorAll("[data-restore-tc]:not(:disabled)").forEach(input => { input.checked = event.target.checked; });
});
