import {
  apiClient,
  getSchoolProfileCached,
  getSessionUserCached,
  API_BASE,
} from "./common/common.js";
import {
  steps,
  basicTabs,
  basicGroups,
  collections,
  clone,
  get,
  set,
  hydrate,
  validate,
  completion,
  progress,
  experienceYears,
} from "./faculty-profile-model.mjs";
import {
  readFaculty,
  readFacultyDocuments,
  saveFaculty,
  uploadAcademicFile,
  draftStore,
} from "./faculty-profile-service.mjs";
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (n) => `<i class="ph ph-${n}" aria-hidden="true"></i>`;
const params = new URLSearchParams(location.search),
  view = document.body.dataset.facultyMode === "view";
let id = params.get("faculty_id") || "",
  existing = Boolean(id),
  profile = hydrate(),
  baseline = "",
  step = Number(params.get("step") ?? (view ? 7 : 0)),
  subtab = 0,
  dirty = false,
  busy = false,
  draftKey = "",
  saveTimer,
  issues = [],
  rows = [],
  pending = {},
  draftCandidate = null,
  displayEdited = false,
  documents = null,
  documentError = "",
  publicationFilter = "all";
step = Number.isInteger(step) ? Math.max(0, Math.min(view ? 8 : 7, step)) : 0;
const pageSteps = view ? [...steps.slice(0, 7), "Overview", "Documents"] : steps;
const publicationTypes = [
  ["papers", "Research papers", ["Research Paper", "Journal Article", "Conference Paper"]],
  ["chapters", "Book chapters", ["Book Chapter"]],
  ["books", "Books", ["Book"]],
];

function publicationGroup(row) {
  const type = String(row.publication_type || "").trim().toLowerCase();
  return publicationTypes.find(([, , types]) => types.some(value => value.toLowerCase() === type))?.[0] || "other";
}

function documentLink(id) {
  return `${API_BASE}/faculty-hrm/documents/${encodeURIComponent(id)}/download`;
}

function vaultLink() {
  return `FacultyDocumentVault.html?faculty_id=${encodeURIComponent(id)}`;
}
const root = document.getElementById("faculty-registration");
const nav = [
  ["Faculty Overview", "house", "FacultyManagement.html"],
  ["Faculty Directory", "identification-card", "FacultyManagement.html"],
  ["New Faculty", "user-plus", "FacultyRegistration.html"],
  ["Profile 360°", "user-focus", "FacultyProfile360.html"],
  [
    "Certificates Manager",
    "certificate",
    "FacultyManagement.html?section=certificates",
  ],
  [
    "Education & Qualifications",
    "clipboard-text",
    "FacultyManagement.html?section=education",
  ],
  [
    "Specialization & Skills",
    "graduation-cap",
    "FacultyManagement.html?section=subjects",
  ],
  [
    "Publications & Research",
    "chart-bar",
    "FacultyManagement.html?section=publications",
  ],
  ["Previous Experience", "briefcase", "FacultyProfile360.html?step=5"],
  ["Profile Documents", "folder-open", "FacultyProfile360.html?step=8"],
  ["Reports & Analytics", "chart-bar", "FacultyManagement.html"],
];
function message(text, type = "info") {
  const el = document.getElementById("fr-message");
  el.className = `fr-message ${type}`;
  el.textContent = text;
  el.hidden = false;
}
function field(f, path = f.key) {
  const val = get(profile, path),
    error = issues.find((e) => e.path === path),
    domId = `fr-${path.replaceAll(".", "-")}`,
    type = [
      "department",
      "designation",
      "qualification",
      "subject",
      "skill",
    ].includes(f.type)
      ? "text"
      : f.type;
  if (f.type === "file") {
    const parent = path.slice(0, path.lastIndexOf(".")),
      row = get(profile, parent),
      file = pending[row._key];
    return `<div class="fr-field fr-file"><label for="${domId}">${esc(f.label)}</label>${!view ? `<input id="${domId}" type="file" data-file="${esc(parent)}" accept="application/pdf,image/png,image/jpeg">` : ""}${file ? `<span>${esc(file.name)} · Pending upload</span><button type="button" data-preview-pending="${row._key}">Preview</button>` : ""}${row.document_id ? `<a href="${API_BASE}/faculty-hrm/documents/${encodeURIComponent(row.document_id)}/download" target="_blank" rel="noopener">${icon("file")} View saved document</a>` : ""}${row.document_id && !view ? `<button type="button" data-unlink="${esc(parent)}">Remove attachment link</button>` : ""}</div>`;
  }
  let input;
  if (type === "select")
    input = `<select id="${domId}" data-field="${path}" ${f.required ? 'aria-required="true"' : ""}>${(
      val && path.endsWith(".publication_type") && !(f.options || []).includes(val)
        ? [...f.options, val] : (f.options || [])
    )
      .map((o) => {
        const v = path === "active" ? o === "Active" : o;
        return `<option value="${esc(o)}" ${String(val) === String(v) ? "selected" : ""}>${esc(o || "Select…")}</option>`;
      })
      .join("")}</select>`;
  else if (type === "textarea")
    input = `<textarea id="${domId}" data-field="${path}" maxlength="${f.max}" rows="2">${esc(val || "")}</textarea>`;
  else if (type === "checkbox")
    input = `<input id="${domId}" data-field="${path}" type="checkbox" ${val ? "checked" : ""}>`;
  else
    input = `<input id="${domId}" data-field="${path}" type="${type}" value="${esc(val ?? "")}" ${path === "faculty_id" && existing ? "readonly" : ""} ${f.type !== type ? `list="fr-options-${f.type}"` : ""} ${type === "number" ? 'min="0" step="any"' : ""} ${type === "date" && ["dob", "doj"].includes(path) ? `max="${new Date().toISOString().slice(0, 10)}"` : ""} maxlength="${f.max}" ${f.required ? 'aria-required="true"' : ""} ${error ? 'aria-invalid="true"' : ""} aria-describedby="${domId}-error">`;
  return `<div class="fr-field ${type === "textarea" ? "wide" : ""} ${type === "checkbox" ? "check" : ""}"><label for="${domId}">${esc(f.label)}${f.required ? "<b>*</b>" : ""}</label><div class="fr-input-row">${input}${path === "faculty_id" && !existing && !view ? `<button type="button" data-do="generate" title="Generate faculty ID" aria-label="Generate faculty ID">${icon("arrows-clockwise")}</button>` : ""}</div><small id="${domId}-error" class="fr-field-error">${esc(error?.message || "")}</small></div>`;
}
function group(title, fields, cls = "") {
  return `<section class="fr-group ${cls}"><h3>${icon(title.startsWith("Professional") ? "briefcase" : "user")} ${esc(title)}</h3><div class="fr-grid">${fields.map((f) => field(f)).join("")}</div></section>`;
}
function repeater(key) {
  const c = collections[key],
    items = get(profile, key) || [];
  if (view) return savedCollection(key, c, items);
  const addPublication = key === "publications" ? ["Research Paper", "Book Chapter", "Book"].map(type =>
    `<button class="fr-outline" type="button" data-add="publications" data-publication-type="${type}">${icon("plus")} Add ${type}</button>`).join("") : "";
  return `<div class="fr-section-intro"><p>${key === "a.experience_records" ? `Total experience: ${experienceYears(items)} years. Overlapping periods count once.` : key === "a.emergency_contacts" ? "Private institutional contacts. Excluded from ordinary directory exports." : "This section is optional. Add as many records as needed."}</p><button class="fr-outline" type="button" data-add="${key}">${icon("plus")} Add ${esc(c.title === "Qualifications" ? "Qualification" : c.title === "Certifications" ? "Certificate" : c.title === "Skills" ? "Skill" : c.title === "Publications" ? "Publication" : c.title === "Emergency Contacts" ? "Contact" : "Experience")}</button></div>${addPublication ? `<div class="fr-publication-actions">${addPublication}</div>` : ""}${
    items.length
      ? items
          .map(
            (r, i) =>
              `<section class="fr-group fr-repeat"><h3>${icon("notebook")} ${esc(r[c.required] || `${c.title} ${i + 1}`)}${key === "a.credentials" ? `<span class="fr-badge">${r.expiry_date ? (r.expiry_date < new Date().toISOString().slice(0, 10) ? "Expired" : "Valid until " + esc(r.expiry_date)) : "Non-expiring"} · Unverified</span>` : ""}${!view ? `<button type="button" data-remove="${key}" data-index="${i}" aria-label="Remove ${esc(c.title)} record ${i + 1}">${icon("trash")}</button>` : ""}</h3><div class="fr-grid">${c.fields
                .filter((f) => !(f.key === "end_date" && r.current))
                .map((f) => field(f, `${key}.${i}.${f.key}`))
                .join("")}</div></section>`,
          )
          .join("")
      : `<div class="fr-empty">${icon("notebook")}<h3>No ${esc(c.title.toLowerCase())} added yet</h3></div>`
  }`;
}

function savedCollection(key, collection, items) {
  const isPublications = key === "publications";
  const filters = [["all", "All publications"], ...publicationTypes, ["other", "Other"]];
  const shown = isPublications && publicationFilter !== "all"
    ? items.filter(row => publicationGroup(row) === publicationFilter) : items;
  const toolbar = isPublications ? `<div class="fr-publication-actions" aria-label="Filter publications">${filters.map(([value, label]) =>
    `<button class="fr-outline" type="button" data-publication-filter="${value}" aria-pressed="${value === publicationFilter}">${esc(label)} (${value === "all" ? items.length : items.filter(row => publicationGroup(row) === value).length})</button>`).join("")}</div>`
    : key === "a.experience_records" && items.length ? `<p class="fr-record-context">${experienceYears(items)} years of recorded experience. Overlapping periods count once.</p>` : "";
  return toolbar + (shown.length ? shown.map(row => {
    const fields = collection.fields.filter(f => f.key !== collection.required && (f.type === "file" ? row.document_id : row[f.key]));
    const values = fields.map(f => {
      const value = row[f.key];
      const text = f.type === "file"
        ? `<a href="${esc(documentLink(row.document_id))}" target="_blank" rel="noopener">View attachment</a>`
        : f.type === "url" && /^https?:\/\/[^\s]+$/i.test(value)
          ? `<a href="${esc(value)}" target="_blank" rel="noopener">${esc(value)}</a>`
          : f.type === "checkbox" ? "Yes" : esc(value);
      return `<div><dt>${esc(f.label)}</dt><dd>${text}</dd></div>`;
    }).join("");
    return `<section class="fr-group fr-saved-record"><h3>${icon(isPublications ? "book-open" : "notebook")} ${esc(row[collection.required])}</h3>${values ? `<dl class="fr-record-fields">${values}</dl>` : ""}</section>`;
  }).join("") : `<div class="fr-empty"><p>No ${esc(collection.title.toLowerCase())} recorded in this view.</p></div>`);
}

function profileOverview() {
  const cards = [
    ...publicationTypes.map(([key, label]) => [label, profile.publications.filter(row => publicationGroup(row) === key).length, 4, key]),
    ["Experience records", profile.a.experience_records.length, 5],
    ["Qualifications", profile.education_background.length, 1],
    ["Documents", documents?.length ?? "—", 8],
  ];
  return `<div class="fr-overview-grid">${cards.map(([label, total, target, filter]) =>
    `<button type="button" class="fr-overview-card" data-step="${target}" ${filter ? `data-overview-filter="${filter}"` : ""}><strong>${total}</strong><span>${esc(label)}</span>${icon("arrow-up-right")}</button>`).join("")}</div><p><a class="fr-outline" href="FacultyHRMProfile360.html?faculty_id=${encodeURIComponent(id)}">${icon("briefcase")} Attendance, leave, payroll and performance</a></p>${review()}`;
}

function profileDocuments() {
  const contents = documentError ? `<p role="status">${esc(documentError)}</p>` : documents === null
    ? '<p role="status">Loading documents…</p>' : documents.length
    ? `<div class="fr-document-list">${documents.map(row => `<article><div><strong>${esc(row.Title || row.FileName || row.DocumentType || "Document")}</strong><p>${[row.DocumentType, row.VerificationStatus, row.ExpiryDate ? "Expires " + row.ExpiryDate : ""].filter(Boolean).map(esc).join(" · ")}</p></div><a class="fr-outline" href="${esc(documentLink(row.id))}" target="_blank" rel="noopener">${icon("download-simple")} Download</a></article>`).join("")}</div>`
    : '<div class="fr-empty"><p>No documents in this faculty member’s vault.</p></div>';
  return `<div class="fr-section-intro"><p>Documents for this faculty member.</p><a class="fr-outline" href="${vaultLink()}">${icon("folder-open")} Open Document Vault</a></div>${contents}`;
}
function review() {
  const heading = view ? "" : `<div class="fr-review-head"><div><h3>${esc(profile.a.display_name || [profile.a.title, profile.first_name, profile.last_name].filter(Boolean).join(" ") || "New Faculty")}</h3><p>${esc(profile.faculty_id || "No ID")} · ${esc(profile.department || "No department")} · ${esc(profile.designation || "No designation")}</p></div><strong>${completion(profile)}% complete</strong></div>`;
  return `${heading}${issues.length ? `<div class="fr-errors" role="alert"><strong>Please correct the following before saving:</strong>${issues.map((e) => `<button type="button" data-error="${esc(e.path)}" data-step="${e.step}">${esc(e.message)}</button>`).join("")}</div>` : ""}<div class="fr-review-grid">${steps
    .slice(0, 7)
    .map((label, i) => {
      let text;
      if (i === 0)
        text = [
          profile.first_name,
          profile.last_name,
          profile.mobile_no,
          profile.email,
        ]
          .filter(Boolean)
          .join(" · ");
      else {
        const key = Object.keys(collections)[i - 1],
          c = collections[key];
        text =
          (get(profile, key) || [])
            .map((r) => r[c.required])
            .filter(Boolean)
            .join(", ") || "Optional · Not recorded";
      }
      return `<section class="fr-group"><h3>${esc(label)}<button type="button" data-step="${i}">${view ? "View" : "Edit"}</button></h3><p>${esc(text || "Not recorded")}</p></section>`;
    })
    .join("")}</div>`;
}
function content() {
  if (view && !id)
    return '<div class="fr-empty"><h3>Select a faculty member above</h3><p>The academic profile uses the same saved records as Add and Edit Faculty.</p></div>';
  if (step === 0)
    return `<div class="fr-subtabs" role="tablist" aria-label="Basic details sections">${basicTabs.map((t, i) => `<button type="button" role="tab" aria-selected="${i === subtab}" data-subtab="${i}" class="${i === subtab ? "selected" : ""}">${icon(["user", "phone", "briefcase", "dots-three"][i])}${t}</button>`).join("")}</div>${subtab === 1 && !view ? '<label class="fr-same-address"><input type="checkbox" id="fr-same-address"> Permanent address is the same as current address</label>' : ""}${basicGroups[
      subtab
    ]
      .map(([title, fields]) => {
        if (subtab !== 0) return group(title, fields);
        const more = fields.filter((f) =>
          [
            "a.middle_name",
            "a.nationality",
            "marital_status",
            "reporting_to",
            "active",
          ].includes(f.key),
        );
        const main = fields.filter((f) => !more.includes(f));
        if (title === "Personal Information")
          main.sort(
            (a, b) =>
              [
                "faculty_id",
                "a.title",
                "first_name",
                "last_name",
                "a.display_name",
                "dob",
                "gender",
                "blood_group",
              ].indexOf(a.key) -
              [
                "faculty_id",
                "a.title",
                "first_name",
                "last_name",
                "a.display_name",
                "dob",
                "gender",
                "blood_group",
              ].indexOf(b.key),
          );
        return (
          group(title, main) +
          (more.length
            ? `<details class="fr-more"><summary>More ${title.toLowerCase()} · optional</summary><div class="fr-grid">${more.map((f) => field(f)).join("")}</div></details>`
            : "")
        );
      })
      .join("")}`;
  if (step === 2)
    return `${group("Academic Specializations", [
      {
        key: "subject_specialization",
        label: "Specializations · comma separated",
        type: "text",
        max: 200,
      },
      {
        key: "a.primary_specialization",
        label: "Primary Specialization",
        type: "text",
        max: 80,
      },
    ])}<div class="fr-skill-tags">${(profile.a.skills || []).map((r) => `<span>${esc(r.name || "New skill")} · ${esc(r.level || "Not rated")}</span>`).join("")}</div>${repeater("a.skills")}`;
  if (step === 7) return view ? profileOverview() : review();
  if (step === 8) return profileDocuments();
  return repeater(
    Object.keys(collections).find((k) => collections[k].step === step),
  );
}
function summary() {
  const name =
      profile.a.display_name ||
      [profile.a.title, profile.first_name, profile.last_name]
        .filter(Boolean)
        .join(" "),
    pct = completion(profile),
    statuses = progress(profile);
  document.getElementById("fr-summary").innerHTML =
    `<div class="fr-photo">${profile.a.photo ? `<img src="${esc(profile.a.photo)}" alt="Faculty photograph">` : icon("user")}</div>${!view ? `<label class="fr-upload" for="fr-photo-input">${icon("upload-simple")} ${profile.a.photo ? "Replace" : "Upload"} Photo</label><input id="fr-photo-input" type="file" accept="image/png,image/jpeg" hidden><small>JPG, PNG (Max 2 MB)</small>${profile.a.photo ? '<button type="button" data-do="remove-photo">Remove photo</button>' : ""}` : ""}<h3>${esc(name || "New Faculty")}</h3><p>${esc(profile.faculty_id || "Faculty ID not assigned")}</p><p>${esc([profile.department, profile.designation].filter(Boolean).join(" · "))}</p><div class="fr-completion"><strong>${view ? "Saved profile completion" : "Validated profile progress"}</strong><b>${pct}%</b></div><progress max="100" value="${pct}"></progress><span class="fr-draft-status">${view ? "Saved database records" : dirty ? "Unsaved changes · Auto-draft on this browser" : existing ? "All changes saved" : "Not yet saved as faculty"}</span><ol>${steps
      .slice(0, 7)
      .map(
        (s, i) =>
          `<li><button type="button" data-step="${i}"><span class="fr-state ${statuses[i].state === "Completed" ? "done" : ""}">${statuses[i].state === "Completed" ? icon("check") : i + 1}</span><span title="${statuses[i].state}">${s}<small>${statuses[i].state}</small></span></button></li>`,
      )
      .join("")}</ol>`;
}
function render() {
  document.title = `${view ? "Profile 360°" : existing ? "Edit Faculty" : "Add New Faculty"} · Faculty Management`;
  document.getElementById("fr-page-title").textContent = view
    ? "Faculty Profile 360°"
    : existing
      ? "Edit Faculty"
      : "Add New Faculty";
  document.querySelector(".fr-page-header p strong").textContent = view
    ? "Profile 360°"
    : existing
      ? "Edit Faculty"
      : "Add New Faculty";
  document.getElementById("fr-step-title").textContent = pageSteps[step];
  document.getElementById("fr-step-description").textContent =
    view
      ? ["Identity, contact and employment details.", "", "", "", "Research papers, authored chapters, books and other scholarly work.", "Previous appointments and supporting documents.", "", "Academic, career and document records.", "Faculty document vault and verification status."][step]
      : step === 0
      ? "Enter the faculty’s personal, contact and professional information."
      : step === 7
        ? "Review the profile and save your academic records."
        : "Manage saved academic records. Optional sections may be skipped.";
  const orderedSteps = view ? [7, 0, 1, 2, 3, 4, 5, 6, 8] : steps.map((_, index) => index);
  document.getElementById("fr-steps").innerHTML = orderedSteps
    .map(
      i =>
        `<button type="button" data-step="${i}" class="${step === i ? "selected" : ""}" aria-current="${step === i ? (view ? "true" : "step") : "false"}">${view ? "" : `<span>${i + 1}</span>`}<strong>${pageSteps[i]}</strong></button>`,
    )
    .join("");
  document.getElementById("fr-content").innerHTML = content();
  document
    .querySelectorAll(
      "#fr-edit-fields input, #fr-edit-fields select, #fr-edit-fields textarea",
    )
    .forEach((el) => (el.disabled = view));
  // Step navigation, review actions and attachment links remain usable in read-only mode.
  document.getElementById("fr-footer").innerHTML =
    `<a href="FacultyManagement.html" data-cancel>Cancel</a>${step > 0 ? '<button type="button" data-do="back">Back</button>' : ""}<span class="fr-footer-note">${view ? "Saved academic profile" : "Optional sections can be completed later."}</span>${view ? `<a class="fr-primary" href="FacultyRegistration.html?faculty_id=${encodeURIComponent(id)}&step=${step < 7 ? step : 0}">${icon("pencil-simple")} ${id ? "Edit Faculty" : "Add Faculty"}</a>` : `<button type="button" data-do="draft">${icon("floppy-disk")} Save as Draft</button>${step === 7 ? '<button type="button" data-do="another">Save & Add Another</button>' : ""}<button type="button" class="fr-primary" data-do="${step === 7 ? "finish" : "continue"}">${icon("floppy-disk")} ${step === 7 ? "Save Faculty" : "Save & Continue"} ${icon("arrow-right")}</button>`}`;
  summary();
  paintErrors();
  document
    .querySelectorAll("#fr-content .fr-repeat")
    .forEach((n) => n.classList.toggle("fr-readonly", view));
}
function paintErrors() {
  document.querySelectorAll("[data-field]").forEach((input) => {
    const e = issues.find((e) => e.path === input.dataset.field);
    input.setAttribute("aria-invalid", e ? "true" : "false");
    const el = document.getElementById(input.id + "-error");
    if (el) el.textContent = e?.message || "";
  });
}
function update() {
  dirty = true;
  if (issues.length) issues = validate(profile);
  summary();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => storeDraft(false), 700);
}
async function storeDraft(notify = true) {
  if (view || !draftKey) return;
  try {
    await draftStore("put", draftKey, {
      profile: clone(profile),
      pending,
      step,
      subtab,
      baseline,
      existing,
      id,
      updatedAt: new Date().toISOString(),
    });
    if (notify)
      message(
        "Draft saved on this browser for your signed-in account. It is not an active faculty record.",
      );
  } catch {
    message(
      "This browser could not save the draft. Keep this page open until the faculty record is saved.",
      "error",
    );
  }
}
function rowKeys() {
  for (const key of Object.keys(collections))
    for (const row of get(profile, key) || []) row._key ||= crypto.randomUUID();
}
async function duplicateCheck() {
  const data = (await apiClient.get("/faculty-hrm/manage/list")).faculty || [];
  const duplicate = data.find(
    (r) =>
      r.Facultyid !== id &&
      (String(r.Facultyid).toLowerCase() ===
        String(profile.faculty_id).trim().toLowerCase() ||
        (profile.email &&
          String(r.email || "").toLowerCase() ===
            profile.email.toLowerCase()) ||
        (profile.mobile_no &&
          String(r.MobileNo || "").replace(/\D/g, "") ===
            profile.mobile_no.replace(/\D/g, ""))),
  );
  if (duplicate)
    throw Error(
      `Faculty ID, email or mobile already belongs to ${duplicate.FullName} (${duplicate.Facultyid}).`,
    );
}
async function save(kind) {
  if (busy || view) return;
  issues = validate(profile);
  if (issues.length) {
    step = issues[0].step;
    if (step === 0) {
      subtab = basicGroups.findIndex((groups) =>
        groups.some(([, fields]) =>
          fields.some((f) => f.key === issues[0].path),
        ),
      );
    }
    render();
    message("Please correct the highlighted fields before saving.", "error");
    document.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  busy = true;
  document.getElementById("fr-edit-fields").disabled = true;
  const photoInput = document.getElementById("fr-photo-input");
  if (photoInput) photoInput.disabled = true;
  root.setAttribute("aria-busy", "true");
  root
    .querySelectorAll("#fr-footer button")
    .forEach((b) => (b.disabled = true));
  try {
    if (existing) {
      const latest = await readFaculty(id);
      if (baseline && JSON.stringify(latest) !== baseline)
        throw Error(
          "This faculty profile changed in another session. Your draft is retained; reload and review the latest saved profile before saving.",
        );
    }
    await duplicateCheck();
    await saveFaculty(profile, existing);
    id = profile.faculty_id;
    existing = true;
    const saved = await readFaculty(id);
    baseline = JSON.stringify(saved);
    profile._revision = saved._revision;
    // Files use the existing authenticated, tenant-scoped document vault.
    let uploaded = false;
    for (const key of Object.keys(collections))
      for (const row of get(profile, key) || []) {
        const file = pending[row._key];
        if (!file) continue;
        const result = await uploadAcademicFile(
          id,
          file,
          row.name || row.title || row.qualify_exam || row.organization,
        );
        row.document_id = result.document_id;
        uploaded = true;
        delete pending[row._key];
        await storeDraft(false);
      }
    if (uploaded) await saveFaculty(profile, true);
    const final = await readFaculty(id);
    baseline = JSON.stringify(final);
    profile = hydrate(final);
    rowKeys();
    dirty = false;
    clearTimeout(saveTimer);
    await draftStore("delete", draftKey);
    draftKey = makeDraftKey(id);
    await draftStore("delete", draftKey);
    history.replaceState(
      null,
      "",
      `FacultyRegistration.html?faculty_id=${encodeURIComponent(id)}&step=${step}`,
    );
    if (kind === "finish") {
      location.href = `FacultyProfile360.html?faculty_id=${encodeURIComponent(id)}`;
      return;
    }
    if (kind === "another") {
      location.href = "FacultyRegistration.html";
      return;
    }
    step = Math.min(7, step + 1);
    render();
    message(
      "Faculty profile saved. Continue adding academic details.",
      "success",
    );
  } catch (error) {
    dirty = true;
    await storeDraft(false);
    render();
    message(
      error.message ||
        "The profile could not be saved. Your entries have been retained.",
      "error",
    );
  } finally {
    busy = false;
    document.getElementById("fr-edit-fields").disabled = false;
    const photoInput = document.getElementById("fr-photo-input");
    if (photoInput) photoInput.disabled = false;
    root.removeAttribute("aria-busy");
    root
      .querySelectorAll("#fr-footer button")
      .forEach((b) => (b.disabled = false));
  }
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (
      !dirty ||
      confirm(
        "Open the faculty directory? Your browser draft remains available.",
      )
    ) {
      dirty = false;
      location.href = "FacultyManagement.html";
    }
  }
});
let userKey = "";
function makeDraftKey(facultyId) {
  return `${location.host}:${userKey}:${facultyId || "new"}`;
}
async function init() {
  root.innerHTML = `<header class="fr-top"><button type="button" data-do="menu" class="fr-mobile" aria-label="Toggle navigation">${icon("list")}</button><a href="FacultyManagement.html" class="fr-brand">${icon("graduation-cap")}<span id="fr-school">School ERP</span></a><strong>Faculty Management System</strong><a class="fr-directory-link" href="FacultyManagement.html">${icon("magnifying-glass")} Search faculty, ID, department, skills…</a><a class="fr-primary" href="FacultyRegistration.html">${icon("plus")} Add Faculty</a><button type="button" data-do="help" aria-label="Help" title="Help">${icon("question")}</button></header><aside class="fr-sidebar"><nav>${nav.map(([label, i, href]) => `<a href="${href}" class="${(view && label === "Profile 360°") || (!view && label === "New Faculty") ? "selected" : ""}">${icon(i)}<span>${label}</span></a>`).join("")}</nav><div class="fr-sidebar-art">${icon("graduation-cap")}<span>Empowering educators.<br>Inspiring futures.</span></div></aside><main class="fr-main"><div class="fr-page-header"><p><a href="FacultyManagement.html">Faculty Management</a> › <strong>${view ? "Profile 360°" : "New Faculty"}</strong></p><h1 id="fr-page-title">${view ? "Faculty Profile 360°" : "Add New Faculty"}</h1><p>${view ? "Review qualifications, research, career history and faculty documents." : "Create a complete academic profile with qualifications, skills, certifications and more."}</p></div>${view ? '<label class="fr-picker">Select Faculty <select id="fr-faculty-picker"><option value="">Select a faculty member</option></select></label>' : ""}<div id="fr-message" role="status" class="fr-message" hidden></div><div id="fr-resume" class="fr-resume" hidden><span>A saved browser draft is available.</span><button type="button" data-do="resume">Resume draft</button><button type="button" data-do="discard">Discard draft</button></div><nav class="fr-steps" id="fr-steps" aria-label="Faculty registration steps"></nav><section class="fr-card"><div class="fr-card-layout"><div class="fr-form"><div class="fr-section-heading">${icon("user")}<div><h2 id="fr-step-title">Basic Details</h2><p id="fr-step-description"></p></div></div><fieldset id="fr-edit-fields"><div id="fr-content"></div></fieldset></div><aside id="fr-summary" class="fr-summary" aria-label="Faculty profile preview"></aside></div><div class="fr-tip">${icon("info")} ${view ? "This profile is read-only. Use the section tabs to explore the faculty record." : "You can save this profile and continue to add Education, Skills, Certifications and other details in the next steps."}</div><footer id="fr-footer" class="fr-footer"></footer></section><dialog id="fr-help"><h2>Academic faculty profile</h2><p>Only identity, department, designation, faculty type and primary contact fields are required. All academic sections are optional.</p><p>Drafts are stored on this browser for your signed-in school account. Save & Continue writes the profile to the school database. Files selected in drafts upload when the profile is saved.</p><form method="dialog"><button>Close</button></form></dialog></main>`;
  const [list, school, user] = await Promise.all([
    apiClient.get("/faculty-hrm/manage/list"),
    getSchoolProfileCached(),
    getSessionUserCached(),
  ]);
  rows = list.faculty || [];
  userKey = user?.username || user?.user?.username || "";
  if (!userKey)
    throw Error(
      "Could not identify your signed-in account. Please sign in again.",
    );
  draftKey = makeDraftKey(id);
  document.getElementById("fr-school").textContent =
    school.SchoolName || school.school_name || school.name || "School ERP";
  if (existing) {
    const raw = await readFaculty(id);
    baseline = JSON.stringify(raw);
    profile = hydrate(raw);
    displayEdited = Boolean(profile.a.display_name);
    root.querySelectorAll('.fr-sidebar a[href^="FacultyProfile360.html"]').forEach(link => {
      const target = new URL(link.href);
      target.searchParams.set("faculty_id", id);
      link.href = target.href;
    });
    if (view) {
      readFacultyDocuments(id).then(items => {
        documents = items || [];
      }).catch(() => {
        documentError = "Documents could not be loaded. Open the Document Vault to retry.";
      }).finally(() => {
        if (step === 7 || step === 8) document.getElementById("fr-content").innerHTML = content();
      });
    }
  }
  rowKeys();
  if (view) {
    const select = document.getElementById("fr-faculty-picker");
    select.innerHTML += [...rows]
      .map(
        (r) =>
          `<option value="${esc(r.Facultyid)}">${esc(r.FullName)} (${esc(r.Facultyid)})</option>`,
      )
      .join("");
    select.value = id;
    select.addEventListener(
      "change",
      () => {
        const target = new URL("FacultyProfile360.html", location.href);
        if (select.value) target.searchParams.set("faculty_id", select.value);
        target.searchParams.set("step", step);
        location.href = target.href;
      },
    );
  }
  const options = {
    department: rows.map((r) => r.department),
    designation: rows.map((r) => r.Designation),
    subject: rows.flatMap((r) => [r.PrimarySubject, r.SecondarySubject]),
    qualification: [
      "Ph.D.",
      "M.Phil.",
      "M.Tech.",
      "M.E.",
      "M.Sc.",
      "M.A.",
      "MBA",
      "B.Tech.",
      "B.Ed.",
      "M.Ed.",
      "NET",
      "SET",
      ...rows.map((r) => r.Qualification),
    ],
    skill: [
      "Teaching & Mentoring",
      "Curriculum Development",
      "Research",
      "Python",
      "MATLAB",
      "Data Analysis",
      "Communication",
      "Leadership",
    ],
  };
  for (const [k, values] of Object.entries(options)) {
    const dl = document.createElement("datalist");
    dl.id = `fr-options-${k}`;
    dl.innerHTML = [...new Set(values.filter(Boolean))]
      .sort()
      .map((v) => `<option value="${esc(v)}">`)
      .join("");
    root.append(dl);
  }
  if (!view) {
    draftCandidate = await draftStore("get", draftKey).catch(() => null);
    document.getElementById("fr-resume").hidden = !draftCandidate;
  }
  render();
}
root.addEventListener("input", (e) => {
  const input = e.target;
  if (!input.dataset.field || view) return;
  const path = input.dataset.field;
  let val = input.type === "checkbox" ? input.checked : input.value;
  if (path === "active") val = input.value === "Active";
  set(profile, path, val);
  if (path === "a.display_name") displayEdited = true;
  if (
    ["first_name", "last_name", "a.title", "a.middle_name"].includes(path) &&
    !displayEdited
  ) {
    profile.a.display_name = [
      profile.a.title,
      profile.first_name,
      profile.a.middle_name,
      profile.last_name,
    ]
      .filter(Boolean)
      .join(" ");
    const display = root.querySelector('[data-field="a.display_name"]');
    if (display) display.value = profile.a.display_name;
  }
  if (path.endsWith(".primary") && val)
    profile.a.emergency_contacts.forEach((r, i) => {
      r.primary = String(i) === path.split(".")[2];
    });
  if (
    path === "current_address" &&
    document.getElementById("fr-same-address")?.checked
  ) {
    profile.permanent_address = val;
    root.querySelector('[data-field="permanent_address"]').value = val;
  }
  update();
  paintErrors();
  if (
    path.startsWith("a.experience_records.") &&
    document.querySelector(".fr-section-intro p")
  )
    document.querySelector(".fr-section-intro p").textContent =
      `Total experience: ${experienceYears(profile.a.experience_records)} years. Overlapping periods count once.`;
});
root.addEventListener("change", async (e) => {
  const input = e.target;
  if (input.id === "fr-same-address" && input.checked) {
    profile.permanent_address = profile.current_address || "";
    root.querySelector('[data-field="permanent_address"]').value =
      profile.permanent_address;
    update();
  }
  if (input.id === "fr-photo-input") {
    const file = input.files[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png"].includes(file.type) ||
      file.size > 2 * 1024 * 1024
    ) {
      message("Choose a JPG or PNG photo within 2 MB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      profile.a.photo = reader.result;
      update();
    };
    reader.readAsDataURL(file);
  }
  if (input.dataset.file) {
    const file = input.files[0];
    if (!file) return;
    if (
      !["application/pdf", "image/png", "image/jpeg"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      message("Choose a PDF, JPG or PNG within 10 MB.", "error");
      return;
    }
    const row = get(profile, input.dataset.file);
    pending[row._key] = file;
    update();
    render();
  }
  if (
    input.dataset.field?.endsWith(".current") ||
    input.dataset.field?.endsWith(".primary")
  )
    render();
});
root.addEventListener("click", async (e) => {
  const b = e.target.closest("button,a");
  if (!b) return;
  if (b.tagName === "A" && !b.target && dirty) {
    e.preventDefault();
    if (
      !confirm(
        "Leave this page? Your latest browser draft will remain available.",
      )
    )
      return;
    await storeDraft(false);
    dirty = false;
    location.href = b.href;
    return;
  }
  if (busy) {
    e.preventDefault();
    return;
  }
  if (b.dataset.publicationFilter !== undefined) {
    publicationFilter = b.dataset.publicationFilter;
    render();
    root.querySelector(`[data-publication-filter="${publicationFilter}"]`)?.focus();
    return;
  }
  if (b.dataset.step !== undefined) {
    if (b.dataset.overviewFilter) publicationFilter = b.dataset.overviewFilter;
    issues = view ? [] : validate(profile);
    step = +b.dataset.step;
    if (view) {
      const url = new URL(location.href);
      url.searchParams.set("step", step);
      history.replaceState(null, "", url);
    }
    render();
    if (b.dataset.error) {
      const groups = basicGroups.findIndex((g) =>
        g.some(([, fields]) => fields.some((f) => f.key === b.dataset.error)),
      );
      if (step === 0 && groups >= 0) {
        subtab = groups;
        render();
      }
      root
        .querySelector(`[data-field="${CSS.escape(b.dataset.error)}"]`)
        ?.focus();
    }
    return;
  }
  if (b.dataset.subtab !== undefined) {
    subtab = +b.dataset.subtab;
    render();
    return;
  }
  if (b.dataset.add) {
    const items = get(profile, b.dataset.add) || [];
    items.push({
      _key: crypto.randomUUID(),
      ...Object.fromEntries(
        collections[b.dataset.add].fields
          .filter((f) => f.type === "select")
          .map((f) => [f.key, f.options[0]]),
      ),
      ...(b.dataset.publicationType ? { publication_type: b.dataset.publicationType } : {}),
    });
    set(profile, b.dataset.add, items);
    update();
    render();
    return;
  }
  if (b.dataset.remove) {
    const items = get(profile, b.dataset.remove),
      i = +b.dataset.index;
    if (
      !confirm("Remove this record from the profile? Save to apply the change.")
    )
      return;
    delete pending[items[i]._key];
    items.splice(i, 1);
    update();
    render();
    return;
  }
  if (b.dataset.unlink) {
    delete get(profile, b.dataset.unlink).document_id;
    update();
    render();
    return;
  }
  if (b.dataset.previewPending) {
    const file = pending[b.dataset.previewPending];
    if (file) {
      const url = URL.createObjectURL(file);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    return;
  }
  switch (b.dataset.do) {
    case "continue":
    case "finish":
    case "another":
      await save(b.dataset.do);
      break;
    case "draft":
      await storeDraft();
      break;
    case "back":
      step = Math.max(0, step - 1);
      render();
      break;
    case "generate":
      profile.faculty_id = `FAC-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      update();
      render();
      break;
    case "remove-photo":
      delete profile.a.photo;
      update();
      break;
    case "menu":
      root.classList.toggle("fr-menu-open");
      break;
    case "help":
      document.getElementById("fr-help").showModal();
      break;
    case "resume":
      if (draftCandidate) {
        if (existing && draftCandidate.baseline !== baseline) {
          message(
            "The saved profile changed since this draft. Start from the latest record to avoid overwriting newer information.",
            "error",
          );
          break;
        }
        profile = draftCandidate.profile;
        existing = draftCandidate.existing;
        id = draftCandidate.id || "";
        baseline = draftCandidate.baseline || "";
        pending = draftCandidate.pending || {};
        step = draftCandidate.step || 0;
        subtab = draftCandidate.subtab || 0;
        dirty = true;
        rowKeys();
        render();
        document.getElementById("fr-resume").hidden = true;
      }
      break;
    case "discard":
      await draftStore("delete", draftKey);
      draftCandidate = null;
      document.getElementById("fr-resume").hidden = true;
      break;
  }
});
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
init().catch((error) => {
  if (!document.getElementById("fr-message")) root.textContent = error.message;
  else {
    message(
      error.message || "Could not load the faculty profile. Please reload.",
      "error",
    );
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry loading";
    retry.addEventListener("click", () => location.reload());
    document.getElementById("fr-message").append(retry);
  }
});
