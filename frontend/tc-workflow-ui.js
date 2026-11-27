import {
  dobInWords,
  tcFilename,
  certificateErrors,
  normalizeWhatsAppPhone,
  schoolLogoSource,
  fitTcPrintBox,
} from "./tc-domain.js";

export function createTcWorkflow(c) {
  const {
    state,
    fields,
    apiClient,
    showToast,
    value,
    setValue,
    escapeHtml: e,
    optionalFields,
    optionalChecks,
    optionalFieldDefs,
    optionalValue,
    setOptionalValue,
  } = c;
  const $ = (id) => document.getElementById(id);
  const defaultsKeys = [
    "conduct",
    "college_name_place",
    "mother_tongue",
    "medium_instruction",
    "languages_part1",
    "languages_part2",
    "optional_part3",
    "checked_by",
    "principal_label",
    "note_text",
  ];
  const excluded = new Set();
  const prefKey = `tc-print-preferences:${location.host}`;
  let header = "app",
    clearance = 35,
    showLogo = true,
    profile = c.schoolProfile || {},
    initialized = false,
    baseline = "",
    outputBulk = false,
    previewIndex = 0,
    printActive = false,
    frame = 0,
    shareBundle = null,
    shareGeneration = 0;
  const extraPayload = () => ({
    father_name: value($("tc-father-name")),
    mother_name: value($("tc-mother-name")),
    guardian_name: value($("tc-guardian-name")),
    dob_words: optionalValue("dob_words"),
    date_admission: optionalValue("date_admission"),
    nationality_religion: optionalValue("nationality_religion"),
    caste_category: optionalValue("caste_category"),
  });
  const fingerprint = () => JSON.stringify(c.buildPayload());
  const isDirty = () => initialized && baseline !== fingerprint();
  const confirmDiscard = () =>
    !isDirty() ||
    confirm("Discard unsaved TC changes? The saved certificate will be kept.");
  function markClean() {
    baseline = fingerprint();
    render();
  }
  function parents() {
    return [
      ["Father", "tc-father-name"],
      ["Mother", "tc-mother-name"],
      ["Guardian", "tc-guardian-name"],
    ]
      .map(([label, id]) => (value($(id)) ? `${label}: ${value($(id))}` : ""))
      .filter(Boolean)
      .join("; ");
  }
  function fillParents(student) {
    setValue($("tc-father-name"), student.Father_Name);
    setValue($("tc-mother-name"), student.Mother_Name);
    setValue($("tc-guardian-name"), student.Guardian_Name);
    setOptionalValue("parent_guardian_mother_name", parents());
  }
  function currentRecord() {
    return {
      ...(state.savedRecord || {}),
      ...c.buildPayload(),
      certificate_id: value(fields.certId) || "Draft",
      unsaved_changes: Boolean(state.savedRecord && isDirty()),
      stud_name: value(fields.studName),
      admn_no: value(fields.admnNo),
      course: state.selectedStudent?.Course || "",
      section: state.selectedStudent?.Section || "",
      dob: state.selectedStudent?.DOB || "",
      doj: optionalValue("date_admission") || state.selectedStudent?.Doj || "",
      status:
        state.savedRecord?.status === "cancelled"
          ? "cancelled"
          : value(fields.status),
    };
  }
  async function refreshSchoolBranding() {
    const latest = await c.getSchoolProfileCached(true);
    if (latest && Object.keys(latest).length) profile = latest;
    const source = schoolLogoSource(profile);
    if (source) {
      const image = new Image();
      image.src = source;
      await image.decode();
    }
    if ($("tc-logo-status"))
      $("tc-logo-status").textContent = source
        ? "Using the logo saved in main school settings."
        : "No logo is saved in main school settings. The header will use the school name.";
  }
  function logoHtml(layout = null) {
    if (!(layout?.showLogo ?? showLogo)) return "";
    const source = schoolLogoSource(profile);
    return source
      ? `<img class="tc-header-logo" src="${e(source)}" alt="School logo">`
      : "";
  }
  function headerHtml(layout = null) {
    const p = profile;
    const name =
      p.school_name ||
      p.SchoolName ||
      p.name ||
      p.schoolName ||
      "Institute ERP";
    const lines = [
      p.sub_line || p.SubLine || p.tagline || p.motto,
      p.address_line1 || p.AddressLine1 || p.address1 || p.address,
      p.address_line2 || p.AddressLine2 || p.address2,
      p.address_line3 || p.AddressLine3 || p.address3,
      p.contact_info || p.ContactInfo || p.contact || p.phone,
    ].filter(Boolean);
    return `<header class="tc-school-header">${logoHtml(layout)}<strong>${e(name)}</strong>${lines.map((line) => `<div>${e(line)}</div>`).join("")}</header>`;
  }
  function copyLabel(record, single = false) {
    if (Number(record.is_duplicate))
      return `Duplicate of ${record.original_certificate_id || "original TC"}`;
    if (single && value($("tc-print-copy-type")) === "duplicate")
      return `Duplicate copy of ${record.certificate_id || "original TC"}`;
    return "Original";
  }
  function certificateHtml(record, single = false, layout = null) {
    const outputHeader = layout?.header ?? header,
      outputClearance = layout?.clearance ?? clearance;
    let options = record.print_options || {};
    if (!record.print_options && record.print_options_json) {
      try {
        options = JSON.parse(record.print_options_json);
      } catch {
        options = {};
      }
    }
    const copy = copyLabel(record, single);
    const watermark =
      record.status === "cancelled"
        ? "CANCELLED"
        : record.unsaved_changes ||
            record.status === "draft" ||
            !record.certificate_id ||
            record.certificate_id === "Draft"
          ? "DRAFT"
          : copy.startsWith("Duplicate")
            ? "DUPLICATE"
            : "";
    const rows = [
      [
        "college_name_place",
        "Name of School / College (Place and District)",
        record.college_name_place,
      ],
      ["student_name", "Name of Pupil", record.stud_name],
      [
        "parent_guardian_mother_name",
        "Father / Mother / Guardian",
        record.parent_guardian_mother_name ||
          [
            record.father_name && `Father: ${record.father_name}`,
            record.mother_name && `Mother: ${record.mother_name}`,
            record.guardian_name && `Guardian: ${record.guardian_name}`,
          ]
            .filter(Boolean)
            .join("; "),
      ],
      [
        "nationality_religion",
        "Nationality and Religion",
        record.nationality_religion ||
          [record.nationality, record.religion].filter(Boolean).join(" / "),
      ],
      ["caste_category", "Caste / Category / Sub-caste", record.caste_category],
      [
        "dob_words",
        "Date of Birth (in words)",
        record.dob_words || dobInWords(record.dob),
      ],
      [
        "date_of_leaving",
        "Class and date at leaving",
        [record.class_left, record.date_of_leaving].filter(Boolean).join(" / "),
      ],
      [
        "languages",
        "Languages / Subjects",
        [
          options.languages_part1 !== false && record.languages_part1,
          options.languages_part2 !== false && record.languages_part2,
          options.optional_part3 !== false && record.optional_part3,
          record.subjects,
        ]
          .filter(Boolean)
          .join("; "),
      ],
      [
        "mother_tongue_medium",
        "Mother tongue / Medium",
        [
          options.mother_tongue !== false && record.mother_tongue,
          options.medium_instruction !== false && record.medium_instruction,
        ]
          .filter(Boolean)
          .join(" / "),
      ],
      [
        "date_admission",
        "Date of Admission",
        record.date_admission || record.doj,
      ],
      [
        "first_admitted_class_year",
        "Class and year first admitted",
        record.first_admitted_class_year || record.class_joined,
      ],
      [
        "qualified_study_next_class",
        "Qualified for next class / course",
        record.qualified_study_next_class || record.qualified_for_promotion,
      ],
      [
        "eligible_university_course",
        "Eligible for university study",
        record.eligible_university_course,
      ],
      [
        "scholarship",
        "Scholarship",
        [
          record.scholarship,
          options.scholarship_details !== false && record.scholarship_details,
        ]
          .filter(Boolean)
          .join(" - "),
      ],
      [
        "concession",
        "Concession",
        [
          record.concession,
          options.concession_details !== false && record.concession_details,
        ]
          .filter(Boolean)
          .join(" - "),
      ],
      [
        "identification_marks",
        "Personal identification marks",
        [
          options.identification_mark_1 !== false &&
            record.identification_mark_1,
          options.identification_mark_2 !== false &&
            record.identification_mark_2,
        ]
          .filter(Boolean)
          .join("; "),
      ],
      [
        "tc_application_date",
        "Date of application",
        record.tc_application_date,
      ],
      ["conduct", "Conduct", record.conduct],
      ["issue_date", "Date of issue", record.issue_date],
      ["certificate_type", "Certificate type", copy],
      ["reason_for_leaving", "Reason for leaving", record.reason_for_leaving],
      ["attendance", "Attendance", record.attendance],
      ["abilities", "Character / abilities", record.abilities],
      ["fees_paid", "Fees paid", record.fees_paid],
      ...(record.duplicate_reason
        ? [["duplicate_reason", "Duplicate reason", record.duplicate_reason]]
        : []),
      ...(record.correction_note
        ? [["correction_note", "Correction note", record.correction_note]]
        : []),
      ...(record.collected_by
        ? [
            [
              "collected_by",
              "Collected by",
              [record.collected_by, record.collected_relation]
                .filter(Boolean)
                .join(" / "),
            ],
          ]
        : []),
    ].filter(
      ([key]) =>
        options[key] !== false &&
        !(
          key === "languages" &&
          options.languages_part1 === false &&
          options.languages_part2 === false &&
          options.optional_part3 === false &&
          !record.subjects
        ) &&
        !(
          key === "mother_tongue_medium" &&
          options.mother_tongue === false &&
          options.medium_instruction === false
        ) &&
        !(
          key === "identification_marks" &&
          options.identification_mark_1 === false &&
          options.identification_mark_2 === false
        ),
    );
    return `<article class="tc-certificate tc-bulk-print-page ${outputHeader === "letterhead" ? "tc-letterhead" : ""}" style="--tc-letterhead-space:${outputClearance}mm" data-watermark="${watermark}"><div class="tc-cert-border">${headerHtml(layout)}<p class="tc-cert-kicker">${e(watermark === "CANCELLED" ? "CANCELLED CERTIFICATE" : watermark === "DRAFT" ? (record.unsaved_changes ? "DRAFT - UNSAVED CHANGES" : "DRAFT - NOT ISSUED") : copy + " Transfer Certificate")}</p><h2>Transfer Certificate</h2><div class="tc-cert-meta"><span>Certificate ID: <strong>${e(record.certificate_id || "Draft")}</strong></span><span>Issue Date: <strong>${e(record.issue_date || "-")}</strong></span></div><table class="tc-cert-table"><tbody>${rows.map(([, label, text], i) => `<tr><td class="tc-row-no">${i + 1}</td><td>${e(label)}</td><td>${e(text || "-")}</td></tr>`).join("")}</tbody></table><p class="tc-cert-note">${e(options.note_text === false ? "" : record.note_text || record.remarks || "Issued as per institute records.")}</p><div class="tc-sign-row"><div><span>${e(options.checked_by === false ? "" : record.checked_by || "Checked by")}</span></div><div><span>${e(options.principal_label === false ? "" : record.principal_label || "Signature and seal of Principal")}</span></div></div></div></article>`;
  }
  function render() {
    const holder = document.createElement("div");
    holder.innerHTML = certificateHtml(currentRecord(), true);
    const cert = holder.firstElementChild,
      target = $("tc-print-area");
    target.innerHTML = cert.innerHTML;
    target.dataset.watermark = cert.dataset.watermark;
    target.classList.toggle("tc-letterhead", header === "letterhead");
    target.style.setProperty("--tc-letterhead-space", `${clearance}mm`);
    update();
    schedulePreview();
  }
  const fieldIds = {
    stud_id: "tc-stud-id",
    academic_year: "tc-academic-year",
    class_left: "tc-class-left",
    date_of_leaving: "tc-date-leaving",
    tc_application_date: "tc-application-date",
    issue_date: "tc-issue-date",
    reason_for_leaving: "tc-reason",
    conduct: "tc-conduct",
    duplicate_reason: "tc-duplicate-reason",
    original_certificate_id: "tc-original-cert-id",
    correction_note: "tc-correction-note",
    date_admission: "tc-opt-date_admission",
    dob: "tc-stud-id",
    status: "tc-status",
    fees_paid: "tc-fees-paid",
  };
  function errors() {
    const data = c.buildPayload();
    const issues = certificateErrors(data, state.selectedStudent || {});
    if (
      state.savedRecord?.status === "issued" &&
      isDirty() &&
      !data.correction_note
    )
      issues.correction_note =
        "Explain the correction to this issued certificate.";
    if (state.savedRecord?.status === "issued" && data.status !== "issued")
      issues.status =
        "Issued certificates must remain issued. Use Cancel TC to cancel.";
    if (
      !value(fields.certId) &&
      !data.is_duplicate &&
      state.issueStatus?.already_issued
    )
      issues.stud_id = `Original ${state.issueStatus.original?.certificate_id || "TC"} is already issued. Open it or issue a duplicate.`;
    if (
      data.status === "issued" &&
      Number(state.issueStatus?.fee_due?.pending) > 0 &&
      Number(state.settings.block_fee_dues) &&
      !data.allow_fee_due
    )
      issues.fees_paid =
        "Pending fees block issuance. Resolve dues or select the explicit override.";
    return issues;
  }
  function focusField(key) {
    const node = $(fieldIds[key] || "tc-stud-id");
    if (!node) return;
    let parent = node.parentElement;
    while (parent) {
      if (parent.tagName === "DETAILS") parent.open = true;
      parent = parent.parentElement;
    }
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.focus();
  }
  function showErrors(issues, focus = false) {
    document
      .querySelectorAll(".tc-field-error")
      .forEach((node) => node.remove());
    document.querySelectorAll("#tc-form [aria-invalid]").forEach((node) => {
      node.removeAttribute("aria-invalid");
      node.removeAttribute("aria-describedby");
    });
    const entries = Object.entries(issues),
      summary = $("tc-validation");
    summary.hidden = !entries.length;
    summary.innerHTML = entries.length
      ? `<strong>Review ${entries.length} item(s) before saving</strong><ul>${entries.map(([key, text]) => `<li><button type="button" data-error-key="${e(key)}">${e(text)}</button></li>`).join("")}</ul>`
      : "";
    for (const [key, text] of entries) {
      const node = $(fieldIds[key] || "tc-stud-id");
      if (!node) continue;
      node.setAttribute("aria-invalid", "true");
      node.setAttribute("aria-describedby", `tc-error-${key}`);
      node.insertAdjacentHTML(
        "afterend",
        `<small class="tc-field-error" id="tc-error-${key}">${e(text)}</small>`,
      );
    }
    summary
      .querySelectorAll("[data-error-key]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          focusField(button.dataset.errorKey),
        ),
      );
    if (focus && entries.length) focusField(entries[0][0]);
  }
  function validate(focus = false) {
    const issues = errors();
    showErrors(issues, focus);
    return !Object.keys(issues).length;
  }
  function update() {
    if (!$("tc-checklist")) return;
    const row = currentRecord(),
      dirty = isDirty(),
      hasStudent = Boolean(value(fields.studId));
    const status =
      row.status === "cancelled"
        ? "Cancelled"
        : row.status === "draft" || !value(fields.certId)
          ? "Draft"
          : Number(row.is_duplicate)
            ? "Duplicate"
            : "Issued";
    $("tc-save-state").textContent = dirty
      ? "Unsaved changes"
      : "No unsaved changes";
    const summary = $("tc-student-summary"),
      key = [row.stud_id, status, row.stud_name, parents()].join("|");
    if (summary.dataset.key !== key) {
      summary.dataset.key = key;
      summary.innerHTML = hasStudent
        ? `<div class="tc-avatar"><span>${e((row.stud_name || "S").slice(0, 2))}</span><img alt="Student photo" src="${e(c.API_BASE)}/studentDetailedView/photo/${encodeURIComponent(row.stud_id)}"></div><div><h2>${e(row.stud_name)}</h2><p>Admission ${e(row.admn_no || "-")} | ${e([row.course, row.section].filter(Boolean).join(" / "))} | ID ${e(row.stud_id)}</p><p>${e(parents() || "Parent details unavailable")}</p><a href="editStudent.html?stud_id=${encodeURIComponent(row.stud_id)}" target="_blank" rel="noopener">Review student record</a></div><span class="tc-status-badge ${status.toLowerCase()}">${status}</span>`
        : "<p>Select a student or open a saved certificate to begin.</p>";
      summary.querySelector("img")?.addEventListener("error", (event) => {
        event.target.hidden = true;
      });
    }
    const issues = errors(),
      fee = Number(state.issueStatus?.fee_due?.pending || 0),
      original = state.issueStatus?.original?.certificate_id;
    $("tc-checklist").innerHTML = `<h3>Pre-issue checklist</h3><div>${[
      [hasStudent, "Student selected"],
      [
        hasStudent &&
          !Object.keys(issues).some((key) =>
            [
              "stud_id",
              "academic_year",
              "class_left",
              "date_of_leaving",
              "tc_application_date",
              "issue_date",
              "reason_for_leaving",
              "date_admission",
              "dob",
            ].includes(key),
          ),
        "Required details & dates",
      ],
      [
        !fee || fields.allowFeeDue.checked,
        fee
          ? `Fee due: ${fee}${fields.allowFeeDue.checked ? " (override selected)" : ""}`
          : "No pending fees reported",
      ],
      [
        !original ||
          original === value(fields.certId) ||
          value(fields.duplicate) === "true",
        original ? `Original: ${original}` : "No existing original",
      ],
      [
        !issues.duplicate_reason && !issues.correction_note,
        "Duplicate / correction reason",
      ],
    ]
      .map(
        ([ready, text]) =>
          `<span class="${ready ? "ready" : "needs-review"}">${ready ? "OK" : "Review"}: ${e(text)}</span>`,
      )
      .join("")}</div>`;
    document
      .querySelectorAll("[data-step]")
      .forEach((button) =>
        button.classList.toggle(
          "is-current",
          button.dataset.step ===
            (!hasStudent
              ? "select"
              : Object.keys(issues).length || dirty
                ? "review"
                : "output"),
        ),
      );
    const cancelled = state.savedRecord?.status === "cancelled";
    document
      .querySelectorAll(
        "#tc-form input,#tc-form textarea,#tc-form select,#tc-save-btn",
      )
      .forEach((node) => {
        node.disabled = cancelled || Boolean(state.saving);
      });
    if (state.savedRecord) fields.duplicate.disabled = true;
    const originalOption = $("tc-print-copy-type").querySelector(
      "option[value=original]",
    );
    originalOption.disabled = Boolean(Number(row.is_duplicate));
    if (originalOption.disabled && $("tc-print-copy-type").value === "original")
      $("tc-print-copy-type").value = "auto";
    $("tc-cancel-btn").disabled = !state.savedRecord || cancelled;
    document.querySelector(
      '.tc-sticky-actions button[type="submit"]',
    ).disabled = cancelled || Boolean(state.saving);
    $("tc-output-summary").textContent =
      `${header === "app" ? "App Header" : `Letterhead | ${clearance} mm clearance`} | A4`;
    if (!$("tc-validation").hidden) showErrors(issues);
  }
  function renderDefaults() {
    $("tc-default-controls").innerHTML =
      `<h3>School defaults for new certificates</h3><p>Existing issued records keep their saved values.</p><div>${defaultsKeys.map((key) => `<label>${e(key.replaceAll("_", " "))}<input id="tc-default-${key}" maxlength="1000" value="${e(state.settings.defaults?.[key] || "")}"></label>`).join("")}</div>`;
  }
  const getDefaults = () =>
    Object.fromEntries(
      defaultsKeys.map((key) => [key, value($(`tc-default-${key}`))]),
    );
  function applyDefaults() {
    for (const key of defaultsKeys) {
      const text = state.settings.defaults?.[key];
      if (text) {
        if (key === "conduct") setValue(fields.conduct, text);
        else setOptionalValue(key, text);
      }
    }
  }
  async function loadHistory(id) {
    try {
      const result = await apiClient.get(
        `/transfer-certificate/${encodeURIComponent(id)}/history`,
      );
      if (value(fields.certId) !== id) return;
      $("tc-history-list").innerHTML = result.history?.length
        ? result.history
            .map(
              (item) =>
                `<details><summary>${e(item.action)} | ${e(item.changed_by || "-")} | ${e(String(item.changed_at || ""))}</summary><p>${e(item.reason || "No reason recorded")}</p><dl>${Object.entries(
                  item.changes || {},
                )
                  .map(
                    ([key, change]) =>
                      `<dt>${e(key.replaceAll("_", " "))}</dt><dd>${e(String(change.before ?? "-"))} &rarr; ${e(String(change.after ?? "-"))}</dd>`,
                  )
                  .join("")}</dl></details>`,
            )
            .join("")
        : "<p>No changes recorded yet. Earlier certificates receive a baseline when first corrected.</p>";
    } catch (error) {
      $("tc-history-list").textContent =
        error.message || "History is unavailable.";
    }
  }
  function bulkExtras() {
    return {
      included_student_ids: state.bulkStudents.map((student) =>
        String(student.Stud_ID),
      ),
      excluded_student_ids: [...excluded],
      duplicate_reason: value($("tc-bulk-duplicate-reason")),
    };
  }
  function bulkIssues(student) {
    const p = c.buildBulkPayload(),
      data = {
        ...p,
        stud_id: String(student.Stud_ID),
        class_left: p.class_left || student.Course,
        date_of_leaving: p.date_of_leaving || student.Date_Of_Leaving || "",
        is_duplicate: Boolean(student.tc_issued && p.allow_duplicates),
        original_certificate_id: student.tc_certificate_id,
      };
    const issues = Object.values(certificateErrors(data, student));
    if (student.tc_issued && !p.allow_duplicates)
      issues.push("Original already issued");
    if (
      Number(student.fee_due?.pending) > 0 &&
      Number(state.settings.block_fee_dues) &&
      !p.allow_fee_due
    )
      issues.push("Pending fees block issuance");
    return issues;
  }
  function bulkEligibleCount() {
    return state.bulkStudents.filter(
      (student) =>
        !excluded.has(String(student.Stud_ID)) && !bulkIssues(student).length,
    ).length;
  }
  function renderBulkReview() {
    const host = $("tc-bulk-review");
    if (!state.bulkStudents.length) {
      host.innerHTML = "";
      return;
    }
    const rows = state.bulkStudents.map((student) => ({
      student,
      issues: bulkIssues(student),
      excluded: excluded.has(String(student.Stud_ID)),
    }));
    host.innerHTML = `<h3>Review students before generation</h3><p>${rows.filter((row) => !row.excluded && !row.issues.length).length} eligible | ${rows.filter((row) => row.excluded).length} excluded | ${rows.filter((row) => !row.excluded && row.issues.length).length} need attention. Server checks run again at issuance.</p><p>Uncheck students to exclude them. Only students loaded in this review will be generated; filter by section for additional students.</p><div class="tc-bulk-review-list">${rows.map(({ student, issues, excluded: skip }) => `<label class="tc-bulk-review-row"><input type="checkbox" data-bulk-student="${e(student.Stud_ID)}" ${skip ? "" : "checked"}><span><strong>${e(student.Stud_Name)} | ${e(student.AdmnNo || "No admission number")}</strong><small>${e([student.Course, student.Section].filter(Boolean).join(" / "))}</small></span><span>${e(skip ? "Excluded" : issues.length ? issues.join("; ") : "Ready to issue")}</span></label>`).join("")}</div>`;
    host.querySelectorAll("[data-bulk-student]").forEach((node) =>
      node.addEventListener("change", () => {
        if (node.checked) excluded.delete(node.dataset.bulkStudent);
        else excluded.add(node.dataset.bulkStudent);
        renderBulkReview();
      }),
    );
  }
  function preparePrint(
    bulk = document.body.classList.contains("tc-print-bulk"),
  ) {
    $("tc-print-root")?.remove();
    const root = document.createElement("div");
    root.id = "tc-print-root";
    root.className = "tc-output-root";
    const records = bulk ? state.bulkRecords : [currentRecord()];
    root.innerHTML = records
      .map(
        (record) =>
          `<section class="tc-paper">${certificateHtml(record, !bulk)}</section>`,
      )
      .join("");
    document.body.append(root);
    root.querySelectorAll(".tc-paper").forEach((page) => {
      const cert = page.firstElementChild;
      const style = getComputedStyle(page);
      const available = Math.min(
        (276 * 96) / 25.4,
        page.clientHeight -
          parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom),
      );
      const border = cert.querySelector(".tc-cert-border"),
        reserved = header === "letterhead" ? (clearance * 96) / 25.4 : 0;
      if (reserved) border.style.paddingTop = "0px";
      fitTcPrintBox({
        available,
        reserved,
        naturalHeight: cert.getBoundingClientRect().height,
        apply: (fit) => {
          cert.style.zoom = String(fit);
          if (reserved) border.style.paddingTop = `${reserved / fit}px`;
        },
        measure: () => cert.getBoundingClientRect().height,
      });
    });
    return root;
  }
  function schedulePreview() {
    if (!initialized || printActive) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refreshPreview);
  }
  function refreshPreview() {
    if (printActive) return;
    const root = preparePrint(outputBulk && $("tc-output-dialog").open);
    const pages = [...root.querySelectorAll(".tc-paper")];
    const selectedPage = pages[Math.min(previewIndex, pages.length - 1)];
    const cert = selectedPage?.querySelector(".tc-certificate");
    const font =
      10 *
      Math.min(
        ...pages.map((page) => Number(page.firstElementChild.style.zoom || 1)),
      );
    const text = `Fits one A4 page${outputBulk ? " per certificate" : ""} | Approx. ${font.toFixed(1)} pt text${font < 8 ? ". Text is small: shorten notes or reduce optional fields." : ""}`;
    $("tc-readability").textContent = text;
    $("tc-readability").classList.toggle("tc-small-text", font < 8);
    $("tc-print-fit").textContent = text;
    if ($("tc-output-dialog").open && cert) {
      const preview = $("tc-a4-preview"),
        viewport = preview.parentElement;
      preview.innerHTML = selectedPage.outerHTML;
      const scale = Math.min(
        1,
        Math.max(200, viewport.clientWidth - 32) / ((190 * 96) / 25.4),
        Math.max(300, window.innerHeight - 160) / ((276 * 96) / 25.4),
      );
      preview.style.transform = `scale(${scale})`;
      preview.style.transformOrigin = "top left";
      preview.style.width = "190mm";
      viewport.style.height = `${((276 * 96) / 25.4) * scale + 32}px`;
    }
    root.remove();
  }
  async function openOutput(bulk = false) {
    if (bulk && !state.bulkRecords.length)
      return showToast("Generate certificates first.", "error");
    await refreshSchoolBranding();
    outputBulk = bulk;
    previewIndex = 0;
    $("tc-preview-student-wrap").hidden = !bulk;
    $("tc-preview-student").innerHTML = bulk
      ? state.bulkRecords
          .map(
            (record, index) =>
              `<option value="${index}">${index + 1}. ${e(record.stud_name || record.certificate_id)}</option>`,
          )
          .join("")
      : "";
    const dialog = $("tc-output-dialog");
    if (!dialog.open) dialog.showModal();
    $("tc-output-title").textContent = bulk
      ? `A4 Batch Preview | ${state.bulkRecords.length} certificates`
      : "A4 Preview & Print";
    $("tc-print-copy-type").disabled = bulk;
    $("tc-confirm-print").textContent = bulk ? "Print batch" : "Print TC";
    render();
    refreshPreview();
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  async function buildPdf(records = null) {
    const layout = { header, clearance, showLogo };
    const rows = records || [currentRecord()];
    await refreshSchoolBranding();
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import("html2canvas"),
      import("jspdf"),
    ]);
    if (document.fonts?.ready) await document.fonts.ready;
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    if (!rows.length) throw new Error("No certificates to export.");
    const root = document.createElement("div");
    root.className = "tc-output-root tc-pdf-render";
    document.body.append(root);
    try {
      for (const [index, row] of rows.entries()) {
        root.innerHTML = certificateHtml(row, !records, layout);
        const reserved = layout.header === "letterhead" ? layout.clearance : 0;
        if (reserved)
          root.querySelector(".tc-cert-border").style.paddingTop = "0px";
        const canvas = await html2canvas(root.firstElementChild, {
          scale: 2,
          useCORS: true,
          backgroundColor: "#fff",
          logging: false,
        });
        if (index) pdf.addPage();
        const ratio = Math.min(
            190 / canvas.width,
            (277 - reserved) / canvas.height,
          ),
          width = canvas.width * ratio,
          height = canvas.height * ratio;
        pdf.addImage(
          canvas.toDataURL("image/jpeg", 0.95),
          "JPEG",
          (210 - width) / 2,
          10 + reserved,
          width,
          height,
        );
      }
      return {
        blob: pdf.output("blob"),
        filename: records
          ? `TC_Batch_${new Date().toISOString().slice(0, 10)}.pdf`
          : tcFilename(value(fields.certId), value(fields.studName)),
      };
    } finally {
      root.remove();
    }
  }
  async function download(records = null) {
    const button = $(records ? "tc-bulk-download" : "tc-download-btn");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const bundle = await buildPdf(records);
      downloadBlob(bundle.blob, bundle.filename);
    } catch (error) {
      showToast(error.message || "PDF failed.", "error");
    } finally {
      button.disabled = false;
    }
  }
  async function share() {
    if (!value(fields.certId) || isDirty())
      return showToast("Save your TC changes before sharing.", "error");
    shareBundle = null;
    const generation = ++shareGeneration,
      dialog = $("tc-share-dialog");
    $("tc-share-send").disabled = true;
    $("tc-share-download").disabled = true;
    $("tc-share-file").textContent = tcFilename(
      value(fields.certId),
      value(fields.studName),
    );
    $("tc-share-layout").textContent =
      `${header === "app" ? "App Header" : "Letterhead"} | One A4 page | ${copyLabel(currentRecord(), true)}`;
    $("tc-share-message").value =
      `Transfer Certificate ${value(fields.certId)} for ${value(fields.studName)}.`;
    $("tc-share-recipient").value = value(fields.collectedMobile)
      ? "collector"
      : "choose";
    $("tc-share-phone").value = value(fields.collectedMobile);
    $("tc-share-phone").disabled = !value(fields.collectedMobile);
    $("tc-share-help").textContent = "Preparing PDF attachment...";
    dialog.showModal();
    try {
      const settings = await apiClient
        .get("/admin/integrations/whatsapp")
        .catch(() => null);
      if (settings?.data?.allow_pdf === false)
        throw new Error("PDF sharing is disabled in WhatsApp setup.");
      const bundle = await buildPdf();
      if (generation !== shareGeneration || !dialog.open) return;
      shareBundle = bundle;
      $("tc-share-send").disabled = false;
      $("tc-share-download").disabled = false;
      $("tc-share-help").textContent =
        "PDF ready. Share through your device share sheet, or download and attach it to a WhatsApp draft. You choose the recipient and send the message.";
    } catch (error) {
      $("tc-share-help").textContent = error.message;
    }
  }
  async function sendShare() {
    if (!shareBundle) return;
    const recipient = value($("tc-share-recipient")),
      phone = normalizeWhatsAppPhone(value($("tc-share-phone"))),
      text = value($("tc-share-message"));
    if (recipient !== "choose" && !phone)
      return showToast(
        "Enter a valid WhatsApp number including country code.",
        "error",
      );
    const file = new File([shareBundle.blob], shareBundle.filename, {
      type: "application/pdf",
    });
    if (
      recipient === "choose" &&
      navigator.canShare?.({ files: [file] }) &&
      navigator.share
    ) {
      try {
        await navigator.share({
          title: shareBundle.filename,
          text,
          files: [file],
        });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    downloadBlob(shareBundle.blob, shareBundle.filename);
    window.open(
      `https://wa.me/${recipient === "choose" ? "" : phone}?text=${encodeURIComponent(text + "\n\nPlease attach the downloaded TC PDF.")}`,
      "_blank",
      "noopener",
    );
    $("tc-share-help").textContent =
      "PDF downloaded. Attach it in WhatsApp before sending. If the draft did not open, allow popups or open WhatsApp and attach the file manually.";
  }
  function persistPreferences() {
    try {
      localStorage.setItem(
        prefKey,
        JSON.stringify({ header, clearance, showLogo }),
      );
    } catch {
      showToast(
        "Print settings are active, but this browser could not remember them.",
        "warning",
      );
    }
    document.querySelectorAll(".tc-header-choice").forEach((node) => {
      node.value = header;
    });
    render();
  }
  async function init() {
    await refreshSchoolBranding();
    initialized = true;
    try {
      const saved = JSON.parse(localStorage.getItem(prefKey) || "{}");
      header = saved.header === "letterhead" ? "letterhead" : "app";
      clearance = Math.min(70, Math.max(0, Number(saved.clearance ?? 35) || 0));
      showLogo = saved.showLogo !== false;
    } catch {}
    $("tc-print-controls").append(
      document.querySelector("#tc-tab-issue .tc-print-mode"),
    );
    $("tc-letterhead-space").value = clearance;
    document.querySelectorAll(".tc-header-choice").forEach((node) => {
      node.value = header;
      node.addEventListener("change", () => {
        header = node.value;
        persistPreferences();
      });
    });
    $("tc-show-logo").checked = showLogo;
    $("tc-show-logo").addEventListener("change", (event) => {
      showLogo = event.target.checked;
      persistPreferences();
    });
    const groups = {
      "Academic details": [
        "college_name_place",
        "dob_words",
        "mother_tongue",
        "medium_instruction",
        "languages_part1",
        "languages_part2",
        "optional_part3",
        "date_admission",
        "first_admitted_class_year",
        "qualified_study_next_class",
        "eligible_university_course",
        "scholarship",
        "scholarship_details",
        "concession",
        "concession_details",
      ],
      "Parent & identification details": [
        "parent_guardian_mother_name",
        "nationality_religion",
        "caste_category",
        "identification_mark_1",
        "identification_mark_2",
      ],
      "Notes & signatures": [
        "checked_by",
        "principal_label",
        "note_text",
        "certificate_type",
      ],
    };
    const host = $("tc-optional-fields");
    for (const [title, keys] of Object.entries(groups)) {
      const details = document.createElement("details");
      details.className = "tc-field-group";
      const summary = document.createElement("summary");
      summary.textContent = title;
      details.append(summary);
      const grid = document.createElement("div");
      grid.className = "tc-optional-grid";
      details.append(grid);
      for (const key of keys)
        if (optionalFields[key])
          grid.append(optionalFields[key].closest("label"));
      host.append(details);
    }
    const limits = {
      college_name_place: 255,
      parent_guardian_mother_name: 255,
      nationality_religion: 255,
      caste_category: 120,
      dob_words: 255,
      mother_tongue: 120,
      medium_instruction: 120,
      checked_by: 120,
      principal_label: 180,
    };
    for (const [key, node] of Object.entries(optionalFields))
      if (node.tagName === "INPUT") node.maxLength = limits[key] || 255;
    optionalFields.certificate_type.readOnly = true;
    optionalFields.certificate_type.placeholder =
      "Derived from the saved copy type";
    optionalFields.date_admission.type = "date";
    const dobButton = document.createElement("button");
    dobButton.type = "button";
    dobButton.textContent = "Generate DOB in words";
    optionalFields.dob_words.after(dobButton);
    dobButton.addEventListener("click", () => {
      setOptionalValue("dob_words", dobInWords(state.selectedStudent?.DOB));
      render();
    });
    $("tc-form").addEventListener("input", render);
    $("tc-form").addEventListener("change", render);
    for (const id of ["tc-father-name", "tc-mother-name", "tc-guardian-name"])
      $(id).addEventListener("input", () => {
        setOptionalValue("parent_guardian_mother_name", parents());
        render();
      });
    $("tc-letterhead-space").addEventListener("input", (event) => {
      clearance = Math.min(70, Math.max(0, Number(event.target.value) || 0));
      persistPreferences();
    });
    $("tc-preview-student").addEventListener("change", (event) => {
      previewIndex = Number(event.target.value) || 0;
      refreshPreview();
    });
    $("tc-open-preview").addEventListener("click", () => openOutput());
    $("tc-sticky-preview").addEventListener("click", () => openOutput());
    $("tc-whatsapp-btn").addEventListener("click", share);
    $("tc-sticky-share").addEventListener("click", share);
    document
      .querySelectorAll("[data-close-dialog]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          button.closest("dialog").close(),
        ),
      );
    $("tc-confirm-print").addEventListener("click", async (event) => {
      event.target.disabled = true;
      try {
        $("tc-output-dialog").close();
        if (outputBulk) await c.executeBulkPrint();
        else {
          await c.logCurrentPrint();
          window.print();
        }
      } catch (error) {
        showToast(error.message || "Print failed.", "error");
      } finally {
        event.target.disabled = false;
      }
    });
    $("tc-dialog-download").addEventListener("click", () =>
      download(outputBulk ? state.bulkRecords : null),
    );
    $("tc-share-send").addEventListener("click", sendShare);
    $("tc-share-download").addEventListener("click", () => {
      if (shareBundle) downloadBlob(shareBundle.blob, shareBundle.filename);
    });
    $("tc-share-preview").addEventListener("click", () => {
      $("tc-share-dialog").close();
      openOutput();
    });
    $("tc-share-dialog").addEventListener("close", () => {
      shareGeneration++;
      shareBundle = null;
    });
    $("tc-share-recipient").addEventListener("change", (event) => {
      $("tc-share-phone").value =
        event.target.value === "collector" ? value(fields.collectedMobile) : "";
      $("tc-share-phone").disabled = event.target.value === "choose";
    });
    $("tc-bulk-form").addEventListener("input", renderBulkReview);
    $("tc-bulk-form").addEventListener("change", renderBulkReview);
    for (const id of ["tc-bulk-course", "tc-bulk-section"])
      $(id).addEventListener("change", () => {
        excluded.clear();
        renderBulkReview();
      });
    document.querySelectorAll("[data-step]").forEach((button) =>
      button.addEventListener("click", () => {
        c.switchTcTab("issue");
        if (button.dataset.step === "select") $("tc-student-search").focus();
        else if (button.dataset.step === "review") {
          validate(true);
          $("tc-checklist").scrollIntoView({ behavior: "smooth" });
        } else openOutput();
      }),
    );
    window.addEventListener("beforeunload", (event) => {
      if (isDirty()) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    window.addEventListener("beforeprint", () => {
      printActive = true;
      cancelAnimationFrame(frame);
      preparePrint();
    });
    window.addEventListener("afterprint", () => {
      printActive = false;
      $("tc-print-root")?.remove();
      document.body.classList.remove("tc-print-bulk");
    });
    new ResizeObserver(() => {
      if ($("tc-output-dialog").open) schedulePreview();
    }).observe(document.querySelector(".tc-a4-viewport"));
  }
  return {
    extraPayload,
    fillParents,
    isDirty,
    confirmDiscard,
    markClean,
    render,
    update,
    validate,
    showErrors,
    certificateHtml,
    renderDefaults,
    getDefaults,
    applyDefaults,
    loadHistory,
    bulkExtras,
    clearExclusions: () => excluded.clear(),
    renderBulkReview,
    bulkEligibleCount,
    openOutput,
    buildPdf,
    download,
    downloadBlob,
    init,
  };
}
