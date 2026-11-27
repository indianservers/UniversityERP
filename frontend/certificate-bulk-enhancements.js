import {
  sortBatchRows,
  rangeSelection,
  fingerprint,
  csvText,
  estimateSheetCount,
  fieldInspection,
  changedFields,
  scopedPreferenceKey,
} from "./certificate-preview-tools.js";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const action = (name, label) =>
  `<button data-review-action="${name}">${label}</button>`;
export function installBulkEnhancements(api, host) {
  const { state } = api,
    ui = host.ui;
  ui.sort = "name";
  ui.source = "draft";
  let metadata,
    metaPromise,
    preferenceKey,
    autoTimer,
    selectionAnchor = null,
    restoring = false,
    reviewContext = "",
    focusEntry = null,
    lastFocused = null,
    comparison = [],
    estimateToken = 0;
  const history = [],
    reviewed = new Set(),
    snapshots = new Map();
  const identity = document.createElement("div");
  identity.id = "bulk-template-identity";
  $("#batch-metrics").before(identity);
  const filterTools = document.createElement("div");
  filterTools.className = "bulk-filter-options";
  filterTools.innerHTML = `<label class="check-row"><input id="batch-auto-load" type="checkbox">Auto-load after section selection</label>${action("reset-filters", "Reset filters")}`;
  $(".recipient-filters").after(filterTools);
  const pending = document.createElement("div");
  pending.id = "batch-filter-pending";
  pending.className = "batch-filter-pending";
  pending.hidden = true;
  pending.innerHTML = `<strong>Filters changed</strong><span> The preview still shows the last loaded batch.</span>${action("reload", "Reload students")}`;
  filterTools.after(pending);
  $(".batch-review-tools").insertAdjacentHTML(
    "beforeend",
    '<select id="batch-sort" aria-label="Sort recipients"><option value="name">Sort: student name</option><option value="admission">Sort: admission number</option><option value="roll">Sort: roll number</option></select><select id="bulk-preview-source" aria-label="Preview data source"><option value="draft">Draft previews</option><option value="issued">Issued snapshots</option></select>',
  );
  $(".batch-view-toggle").insertAdjacentHTML(
    "beforeend",
    '<button data-bulk="table" aria-pressed="false"><i class="ph ph-table"></i>Table</button>',
  );
  const tools = document.createElement("div");
  tools.className = "bulk-extra-actions";
  tools.innerHTML = `${action("select-page", "Select this preview page")}<button data-review-action="undo-selection" id="undo-batch-selection" disabled>Undo selection</button><button data-review-action="csv" id="missing-data-csv" disabled>Missing-data CSV</button>`;
  $("#batch-status-tabs").after(tools);
  const sourceNote = document.createElement("p");
  sourceNote.id = "bulk-source-note";
  sourceNote.className = "bulk-source-note";
  tools.after(sourceNote);
  const focusTools = document.createElement("div");
  focusTools.id = "focus-preview-tools";
  focusTools.innerHTML = `<div class="focus-zoom-tools">${action("zoom-out", "−")}<span id="focus-zoom-label">100%</span>${action("zoom-in", "+")}${action("zoom-fit", "Fit")}<input id="focus-zoom" type="range" min="50" max="250" value="100" step="10" aria-label="Focus preview zoom"></div>${action("inspect", "Inspect populated fields")}${action("review-page", "Mark this page reviewed")}`;
  $("#focus-preview-caption").after(focusTools);
  const changes = document.createElement("div");
  changes.id = "focus-field-changes";
  focusTools.after(changes);
  const estimate = document.createElement("div");
  estimate.id = "bulk-sheet-estimate";
  estimate.className = "bulk-sheet-estimate";
  $("#batch-preview-actions").before(estimate);
  const inspector = document.createElement("dialog");
  inspector.id = "certificate-field-inspector";
  inspector.innerHTML = `<div class="section-heading"><h2>Populated field sources</h2>${action("close-inspector", "Close")}</div><div id="field-inspector-body"></div>`;
  document.body.append(inspector);
  const studentKeys = [
    "name",
    "admission_no",
    "roll_no",
    "father_name",
    "mother_name",
    "date_of_birth",
    "date_of_joining",
    "date_of_leaving",
    "course",
    "section",
  ];
  const commonData = (s) => {
    const data = api.data(s);
    return Object.fromEntries(api.fieldKeys.map((k) => [k, data[k] ?? ""]));
  };
  function prefs() {
    try {
      return preferenceKey
        ? JSON.parse(localStorage.getItem(preferenceKey) || "{}")
        : {};
    } catch {
      return {};
    }
  }
  function remember() {
    if (!preferenceKey) return;
    try {
      const loaded = state.studentQuery || {
        course: $("#student-class").value,
        section: $("#student-section").value,
      };
      localStorage.setItem(
        preferenceKey,
        JSON.stringify({
          course: loaded.course || "",
          section: loaded.section || "",
          auto: $("#batch-auto-load").checked,
        }),
      );
    } catch {
      api.toast("Browser preferences could not be saved.");
    }
  }
  function dirty() {
    if (!state.studentQuery || !state.students.length) return false;
    return ["q", "course", "section"].some(
      (k) =>
        String(state.studentQuery[k] || "") !==
        String(
          k === "q"
            ? $("#student-search").value
            : k === "course"
              ? $("#student-class").value
              : $("#student-section").value,
        ),
    );
  }
  function updateDirty() {
    pending.hidden = !dirty();
    if (state.tab === "preview") api.validationChanged();
  }
  function autoLoad() {
    clearTimeout(autoTimer);
    if (!$("#batch-auto-load").checked) return;
    autoTimer = setTimeout(() => {
      if (state.studentLoading) {
        autoLoad();
        return;
      }
      api.load().catch((e) => api.toast(e.message));
    }, 180);
  }
  function numberLabel(value, count) {
    return Number.isFinite(count) ? `${value} (${count})` : value;
  }
  function updateSections(restore = "") {
    const course = $("#student-class").value,
      values = course
        ? metadata.sections?.[course] || []
        : Object.values(metadata.sections || {}).flat(),
      sections = [...new Set(values.filter(Boolean).map(String))],
      counts = {};
    for (const [c, map] of Object.entries(metadata.section_counts || {}))
      if (!course || c === course)
        for (const [s, n] of Object.entries(map))
          counts[s] = (counts[s] || 0) + Number(n);
    const total = course
      ? metadata.course_counts?.[course]
      : metadata.student_count;
    $("#student-section").innerHTML =
      `<option value="">${esc(sections.length ? numberLabel("All sections", total) : "No sections configured")}</option>` +
      sections
        .map(
          (s) =>
            `<option value="${esc(s)}">${esc(numberLabel(s, metadata.section_counts ? counts[s] || 0 : undefined))}</option>`,
        )
        .join("");
    $("#student-section").disabled = !sections.length;
    $("#student-section").value = sections.includes(restore) ? restore : "";
  }
  async function activate() {
    if (!metaPromise)
      metaPromise = Promise.allSettled([api.metadata(), api.year()]).then(
        (results) => {
          preferenceKey = scopedPreferenceKey(
            state.user,
            state.school,
            location.origin,
          );
          if (results[0].status === "fulfilled") {
            metadata = results[0].value || {};
            const courses = [
              ...new Set((metadata.courses || []).filter(Boolean).map(String)),
            ];
            $("#student-class").innerHTML =
              `<option value="">${esc(numberLabel("All classes", metadata.student_count))}</option>` +
              courses
                .map(
                  (c) =>
                    `<option value="${esc(c)}">${esc(numberLabel(c, metadata.course_counts ? metadata.course_counts[c] || 0 : undefined))}</option>`,
                )
                .join("");
            $("#student-class").disabled = !courses.length;
            if (!courses.length)
              $("#student-class").options[0].textContent =
                "No classes configured";
            const saved = prefs();
            $("#student-class").value = courses.includes(saved.course)
              ? saved.course
              : "";
            updateSections(saved.section);
            $("#batch-auto-load").checked = !!saved.auto;
          } else {
            $("#student-class").innerHTML =
              '<option value="">Classes unavailable</option>';
            $("#student-section").innerHTML =
              '<option value="">Sections unavailable</option>';
            $("#batch-load-status").textContent =
              "Class options could not be loaded. Reopen Preview & Issue to retry.";
            metaPromise = null;
          }
          const year =
            results[1].status === "fulfilled" ? results[1].value : "";
          if (year && !$("#academic-year").value) {
            $("#academic-year").value = year;
            api.contextChanged();
          }
        },
      );
    return metaPromise;
  }
  function recordSelection(before, after) {
    if (
      restoring ||
      (before.length === after.length &&
        before.every((id) => after.includes(id)))
    )
      return;
    history.push([...before]);
    if (history.length > 25) history.shift();
  }
  function select(ids) {
    api.setSelection(ids);
  }
  function sorted(rows) {
    return sortBatchRows(rows, ui.sort);
  }
  function reviewKey(student, entry) {
    return (
      ui.source +
      "|" +
      student.Stud_ID +
      "|" +
      (entry?.reviewKey ||
        fingerprint(reviewContext + "|" + JSON.stringify(commonData(student))))
    );
  }
  function isReviewed(student, page = state.previewPage || 0, entry) {
    return reviewed.has(reviewKey(student, entry) + "|" + page);
  }
  function storeReviews() {
    if (!preferenceKey) return;
    try {
      sessionStorage.setItem(
        preferenceKey + ":reviews",
        JSON.stringify([...reviewed]),
      );
    } catch {
      api.toast("Review marks could not be saved in this session.");
    }
  }
  function updateContext(value) {
    if (reviewContext !== value) {
      lastFocused = null;
      comparison = [];
    }
    reviewContext = value;
    if (preferenceKey && !reviewed.size) {
      try {
        for (const key of JSON.parse(
          sessionStorage.getItem(preferenceKey + ":reviews") || "[]",
        ))
          reviewed.add(key);
      } catch {}
    }
  }
  async function entryFor(student, doc = api.model()) {
    if (ui.source === "draft")
      return {
        document: doc,
        data: api.data(student),
        label: student?.Stud_Name || "Template preview",
        studentId: String(student?.Stud_ID ?? ""),
        issued: false,
      };
    if (!student) throw Error("Load students to inspect issued snapshots.");
    const key = api.templateType() + "|" + String(student.Stud_ID);
    if (!snapshots.has(key)) {
      const pending = api.snapshot(student).then((entry) => ({
        ...entry,
        issued: true,
        reviewKey: fingerprint(
          JSON.stringify(entry.document) + "|" + JSON.stringify(entry.data),
        ),
      }));
      snapshots.set(key, pending);
      pending.then(
        (entry) => {
          if (snapshots.get(key) === pending) snapshots.set(key, entry);
        },
        () => {
          if (snapshots.get(key) === pending) snapshots.delete(key);
        },
      );
    }
    return snapshots.get(key);
  }
  function knownEntry(student) {
    const entry = snapshots.get(
      api.templateType() + "|" + String(student.Stud_ID),
    );
    return entry && typeof entry.then !== "function" ? entry : null;
  }
  async function render(row, doc, page) {
    const entry = await entryFor(row.student, doc);
    if (page >= entry.document.pages.length)
      throw Error(
        `This snapshot contains ${entry.document.pages.length} page(s). Choose an available page.`,
      );
    return api.render(entry.document, row.student, page, entry.data);
  }
  function onFocused(student, entry) {
    if (!student) return;
    const next = {
      id: String(student.Stud_ID),
      name: student.Stud_Name,
      data: entry.data,
      source: ui.source,
    };
    if (
      lastFocused &&
      lastFocused.id !== next.id &&
      lastFocused.source === next.source
    )
      comparison = changedFields(lastFocused.data, next.data, studentKeys);
    else if (lastFocused?.source !== next.source) comparison = [];
    focusEntry = entry;
    lastFocused = next;
  }
  async function mark(student, page = state.previewPage || 0) {
    const source = ui.source,
      context = reviewContext;
    const entry = await entryFor(student);
    if (source !== ui.source || context !== reviewContext) return;
    if (page < 0 || page >= entry.document.pages.length)
      throw Error("This certificate does not contain that page.");
    const key = reviewKey(student, entry) + "|" + page;
    if (reviewed.has(key)) reviewed.delete(key);
    else reviewed.add(key);
    storeReviews();
    host.refresh();
  }
  async function toggleSnapshot(source) {
    ui.source = source;
    focusEntry = null;
    lastFocused = null;
    comparison = [];
    host.invalidate();
    host.refresh();
    await api.contextChanged();
  }
  function applyZoom(value) {
    const zoom = Math.min(250, Math.max(50, Number(value) || 100));
    $("#focus-zoom").value = zoom;
    $("#focus-zoom-label").textContent = zoom + "%";
    $("#certificate-preview").style.width = zoom + "%";
    $("#certificate-preview").style.maxWidth = "none";
  }
  function templateTypeValid() {
    return api.templateType() === String($("#issue-type").value).toLowerCase();
  }
  async function outputEntries(one) {
    if (dirty())
      throw Error(
        "Filters changed. Reload students before exporting this batch.",
      );
    const source = ui.source,
      context = reviewContext;
    const unchanged = () => {
      if (source !== ui.source || context !== reviewContext || dirty())
        throw Error(
          "Preview source or filters changed. Start the export again.",
        );
    };
    const doc = api.model(),
      rows = sorted(host.rows(doc)).filter((row) =>
        one ? row.id === String(one) : row.selected,
      );
    if (!rows.length) throw Error("Select at least one recipient.");
    const entries = [],
      failures = [];
    for (const row of rows) {
      unchanged();
      try {
        if (source === "draft" && row.errors.length)
          throw Error(row.errors.join("; "));
        const entry = await entryFor(row.student, doc);
        entries.push(entry);
      } catch (error) {
        failures.push(row.student.Stud_Name + ": " + error.message);
      }
    }
    unchanged();
    if (failures.length && (one || !$("#skip-incomplete").checked))
      throw Error(
        "Unavailable or incomplete certificates: " + failures.join(" · "),
      );
    if (!entries.length)
      throw Error(failures[0] || "No certificates are available.");
    if (failures.length)
      api.toast(
        `${failures.length} unavailable / incomplete recipients skipped.`,
      );
    return entries;
  }
  async function downloadOne(id) {
    const entries = await outputEntries(id);
    await api.export(entries, {
      filename: "certificate-" + id,
      forcePdf: true,
    });
  }
  function exportCsv() {
    const rows = sorted(host.rows(api.model())).filter(
      (row) => row.errors.length,
    );
    if (!rows.length) {
      api.toast("No missing-data issues in the loaded records.");
      return;
    }
    const text = csvText(
      [
        "Student ID",
        "Student name",
        "Admission number",
        "Class",
        "Section",
        "Missing or invalid data",
      ],
      rows.map((row) => [
        row.id,
        row.student.Stud_Name,
        row.student.AdmnNo,
        row.student.Course,
        row.student.Section,
        row.errors.join("; "),
      ]),
    );
    downloadText(
      text,
      "certificate-missing-data.csv",
      "text/csv;charset=utf-8",
    );
  }
  function downloadText(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type })),
      link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function inspect(student) {
    const entry = await entryFor(student);
    $("#field-inspector-body").innerHTML =
      `<p>${entry.issued ? "Issued snapshot: values are frozen at issuance." : "Draft: values come from the current student record and issue settings."}</p><div class="field-inspector-scroll"><table><thead><tr><th>Field</th><th>Source</th><th>Stored value</th><th>Displayed value</th></tr></thead><tbody>${fieldInspection(
        entry.document,
        entry.data,
        student,
        entry.issued,
      )
        .map(
          (field) =>
            `<tr><th>${esc(field.label)}<code>{{${esc(field.key)}}}</code></th><td>${esc(field.source)}</td><td>${esc(field.raw || "Not available")}</td><td>${esc(field.display)}</td></tr>`,
        )
        .join("")}</tbody></table></div>`;
    inspector.showModal();
  }
  function reviewSummary(student, doc) {
    const entry = ui.source === "issued" ? knownEntry(student) : null;
    if (ui.source === "issued" && !entry) return "Snapshot not loaded";
    const total = (entry?.document || doc).pages.length;
    let count = 0;
    for (let p = 0; p < total; p++) if (isReviewed(student, p, entry)) count++;
    return `${count} / ${total} pages reviewed`;
  }
  function enhanceCards(doc, rows) {
    for (const row of rows) {
      const card = $(`[data-bulk-card="${CSS.escape(row.id)}"]`);
      if (!card) continue;
      card.querySelector(".bulk-card-extras")?.remove();
      const footer = document.createElement("div");
      footer.className = "bulk-card-extras";
      const entry = ui.source === "issued" ? knownEntry(row.student) : null;
      footer.innerHTML = `${ui.source === "issued" ? '<span class="issued-snapshot-badge">ISSUED SNAPSHOT</span>' : ""}<label><input type="checkbox" data-review-page="${row.index}" ${isReviewed(row.student, state.previewPage || 0, entry) ? "checked" : ""}>Page reviewed</label><small>${reviewSummary(row.student, doc)}</small><button data-review-download="${row.id}">Download this PDF</button>`;
      card.querySelector(".batch-card-caption").append(footer);
    }
  }
  function tableMarkup(doc, rows) {
    return `<div class="bulk-table-scroll"><table class="bulk-recipient-table"><thead><tr><th>Select</th><th>Student / admission</th><th>Roll</th><th>Class</th><th>Current record status</th><th>Reviewed pages</th><th>Actions</th></tr></thead><tbody>${rows.map((row) => `<tr data-review-row="${row.id}"><td><input type="checkbox" data-bulk-student="${row.id}" aria-label="Select ${esc(row.student.Stud_Name)}" ${row.selected ? "checked" : ""}></td><td class="row-student">${esc(row.student.Stud_Name)}<small>${esc(row.student.AdmnNo || "No admission number")}</small></td><td class="row-roll">${esc(row.student.RollNo || row.student.Roll_No || "—")}</td><td class="row-class">${esc([row.student.Course, row.student.Section].filter(Boolean).join(" / "))}</td><td><span class="batch-card-status ${row.errors.length ? "review" : "ready"}">${row.errors.length ? "Needs review" : "Ready"}</span>${row.errors.length ? `<details><summary>${row.errors.length} issue(s)</summary>${row.errors.map((e) => `<p>${esc(e)}</p>`).join("")}</details>` : ""}</td><td class="row-reviewed">${reviewSummary(row.student, doc)}</td><td><button data-bulk-focus="${row.index}">Preview</button><button data-review-download="${row.id}">PDF</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  async function hydrateTable(row, doc) {
    if (ui.source !== "issued") return;
    const source = ui.source,
      context = reviewContext;
    const original = $(`[data-review-row="${row.id}"]`);
    const active = () =>
      source === ui.source &&
      context === reviewContext &&
      original === $(`[data-review-row="${row.id}"]`);
    try {
      const entry = await entryFor(row.student, doc),
        element = $(`[data-review-row="${row.id}"]`);
      if (!element || !active()) return;
      element.querySelector(".row-student").innerHTML =
        `<span class="issued-snapshot-badge">ISSUED</span>${esc(entry.data.name)}<small>${esc(entry.data.admission_no)} · ${esc(entry.label)}</small>`;
      element.querySelector(".row-roll").textContent =
        entry.data.roll_no || "—";
      element.querySelector(".row-class").textContent = [
        entry.data.course,
        entry.data.section,
      ]
        .filter(Boolean)
        .join(" / ");
      element.querySelector(".row-reviewed").textContent = reviewSummary(
        row.student,
        entry.document,
      );
    } catch (error) {
      if (!active()) return;
      const element = $(`[data-review-row="${row.id}"]`);
      if (element)
        element.querySelector(".row-student").textContent = error.message;
    }
  }
  function updateFocus(doc, current) {
    if (!current) return;
    const entry =
      focusEntry && focusEntry.studentId === String(current.student.Stud_ID)
        ? focusEntry
        : null;
    $("#focus-preview-caption").insertAdjacentHTML(
      "beforeend",
      `<small class="bulk-focus-source">${ui.source === "issued" ? "ISSUED SNAPSHOT · " + esc(entry?.label || "Loading saved certificate…") : "DRAFT PREVIEW · live student data"} · ${reviewSummary(current.student, doc)}</small>`,
    );
    $("#focus-field-changes").innerHTML = comparison.length
      ? `<details open><summary>${comparison.length} student value${comparison.length === 1 ? "" : "s"} changed from the previous recipient</summary><div>${comparison.map((field) => `<span class="changed-field"><strong>${esc(field.label)}</strong><del>${esc(field.before || "Not recorded")}</del><ins>${esc(field.after || "Not recorded")}</ins></span>`).join("")}</div></details>`
      : "";
    const currentEntry =
      ui.source === "issued" ? knownEntry(current.student) : null;
    const button = $('[data-review-action="review-page"]');
    button.textContent = isReviewed(
      current.student,
      state.previewPage || 0,
      currentEntry,
    )
      ? "Unmark this page"
      : "Mark this page reviewed";
  }
  let estimateTimer;
  function scheduleEstimate(doc, rows) {
    clearTimeout(estimateTimer);
    delete $("#bulk-sheet-estimate").dataset.sheets;
    $("#bulk-sheet-estimate").textContent = "Calculating A4 sheets…";
    const generation = ++estimateToken;
    estimateTimer = setTimeout(async () => {
      const target = $("#bulk-sheet-estimate"),
        chosen = rows.filter((row) => row.selected);
      if (dirty()) {
        target.textContent =
          "Filters changed — reload students before exporting.";
        return;
      }
      if (!chosen.length) {
        target.textContent =
          "Select recipients to see the expected A4 sheet count.";
        return;
      }
      const docs = [];
      let excluded = 0;
      for (const row of chosen) {
        if (generation !== estimateToken) return;
        try {
          if (ui.source === "draft" && row.errors.length)
            throw Error("Incomplete");
          const entry =
            ui.source === "draft"
              ? { document: doc }
              : await entryFor(row.student, doc);
          docs.push(entry.document);
        } catch {
          excluded++;
        }
        if (ui.source === "issued")
          target.textContent = `Checking issued snapshot pages: ${docs.length + excluded} / ${chosen.length}…`;
      }
      if (generation !== estimateToken) return;
      if (excluded && !$("#skip-incomplete").checked) {
        target.textContent = `${excluded} unavailable / incomplete record(s) must be fixed before export.`;
        return;
      }
      if (!docs.length) {
        target.textContent =
          "No complete certificates are available to export.";
        return;
      }
      const sheets = estimateSheetCount(docs, api.outputOptions());
      target.textContent = `Expected output: ${sheets} A4 sheet${sheets === 1 ? "" : "s"} · ${docs.length} certificate${docs.length === 1 ? "" : "s"} · ${docs.reduce((n, d) => n + d.pages.length, 0)} certificate pages${excluded ? " · " + excluded + " excluded" : ""}.`;
      target.dataset.sheets = String(sheets);
    }, 100);
  }
  function refresh(doc, rows) {
    identity.innerHTML = `<strong>${esc(state.current.template_name)}</strong><span>${esc(state.current.style || doc.style || "Customized")} · ${esc(state.current.orientation)} · ${doc.pages.length} page(s)</span>`;
    pending.hidden = !dirty();
    $("#load-more-students").disabled = state.studentLoading || dirty();
    $("#undo-batch-selection").disabled = !history.length;
    const invalid = rows.filter((row) => row.errors.length).length;
    $("#missing-data-csv").disabled = !invalid;
    $("#missing-data-csv").textContent = `Missing-data CSV (${invalid})`;
    sourceNote.textContent =
      ui.source === "issued"
        ? "Issued snapshots are frozen at issuance. Edits to the template or student record do not change them. Status counts refer to current draft data."
        : "Draft previews use current student records and issue settings. Review marks are tied to this design and its values.";
    for (const name of ["export-selected", "print-selected"]) {
      const b = $(`[data-action="${name}"]`);
      if (b) b.disabled = !state.selected.size || dirty();
    }
    if (ui.source === "issued") $("#issue-button").disabled = true;
    scheduleEstimate(doc, rows);
  }
  function onLoaded(reset) {
    remember();
    if (reset) {
      snapshots.clear();
      history.length = 0;
      selectionAnchor = null;
      lastFocused = null;
      comparison = [];
    }
    host.refresh();
  }
  document.addEventListener(
    "click",
    (event) => {
      const checkbox = event.target.closest(
        "[data-bulk-student],[data-student]",
      );
      if (
        !checkbox ||
        event.target.type !== "checkbox" ||
        !event.target.closest("#preview-view")
      )
        return;
      const id = checkbox.dataset.bulkStudent || checkbox.dataset.student;
      if (event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const ids = host.filteredRows().map((row) => row.id);
        select(
          rangeSelection(
            ids,
            [...state.selected],
            selectionAnchor,
            id,
            checkbox.checked,
          ),
        );
      }
      selectionAnchor = id;
    },
    true,
  );
  document.addEventListener("change", async (event) => {
    const el = event.target;
    try {
      if (el.id === "student-class") {
        updateSections();
        updateDirty();
      }
      if (el.id === "student-section") {
        updateDirty();
        autoLoad();
      }
      if (el.id === "batch-auto-load") {
        remember();
        if (!el.checked) clearTimeout(autoTimer);
      }
      if (el.id === "batch-sort") {
        ui.sort = el.value;
        ui.page = 0;
        api.validationChanged();
      }
      if (el.id === "bulk-preview-source") await toggleSnapshot(el.value);
      if (el.dataset.reviewPage !== undefined) {
        const s = state.students[Number(el.dataset.reviewPage)];
        if (s) await mark(s);
      }
      if (
        [
          "output-layout",
          "output-orientation",
          "output-margin",
          "skip-incomplete",
        ].includes(el.id)
      )
        host.refresh();
    } catch (error) {
      api.toast(error.message);
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "student-search") updateDirty();
    if (event.target.id === "focus-zoom") applyZoom(event.target.value);
  });
  document.addEventListener("click", async (event) => {
    const button = event.target.closest(
      "[data-review-action],[data-review-download]",
    );
    if (!button) return;
    try {
      if (button.dataset.reviewDownload) {
        await downloadOne(button.dataset.reviewDownload);
        return;
      }
      switch (button.dataset.reviewAction) {
        case "reload":
          await api.load();
          break;
        case "reset-filters":
          clearTimeout(autoTimer);
          $("#student-search").value = "";
          $("#student-class").value = "";
          if (metadata) updateSections();
          $("#batch-local-search").value = "";
          $("#batch-scope").value = "all";
          $("#batch-sort").value = "name";
          ui.query = "";
          ui.scope = "all";
          ui.status = "all";
          ui.sort = "name";
          ui.page = 0;
          updateDirty();
          break;
        case "select-page": {
          const ids = new Set(state.selected);
          for (const row of host.currentPage()) ids.add(row.id);
          select([...ids]);
          break;
        }
        case "undo-selection": {
          const previous = history.pop();
          if (previous) {
            restoring = true;
            try {
              select(previous);
            } finally {
              restoring = false;
            }
          }
          break;
        }
        case "csv":
          exportCsv();
          break;
        case "zoom-in":
          applyZoom(Number($("#focus-zoom").value) + 10);
          break;
        case "zoom-out":
          applyZoom(Number($("#focus-zoom").value) - 10);
          break;
        case "zoom-fit":
          applyZoom(100);
          break;
        case "inspect": {
          const s = state.students[state.recipient];
          if (s) await inspect(s);
          else api.toast("Load a student to inspect populated fields.");
          break;
        }
        case "close-inspector":
          inspector.close();
          break;
        case "review-page": {
          const s = state.students[state.recipient];
          if (s) await mark(s);
          break;
        }
      }
    } catch (error) {
      api.toast(error.message);
    }
  });
  return {
    activate,
    refresh,
    sorted,
    dirty,
    recordSelection,
    onLoaded,
    updateContext,
    render,
    onFocused,
    entryFor,
    updateFocus,
    enhanceCards,
    tableMarkup,
    hydrateTable,
    outputEntries,
    previewDocument(doc, current) {
      return ui.source === "issued" &&
        focusEntry &&
        current &&
        focusEntry.studentId === String(current.student.Stud_ID)
        ? focusEntry.document
        : doc;
    },
    onIssued() {
      snapshots.clear();
      host.invalidate();
      host.refresh();
    },
  };
}
