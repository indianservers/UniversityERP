import { installBulkEnhancements } from "./certificate-bulk-enhancements.js";
import "./certificate-bulk-review.css";
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
import {
  filterBatchRows,
  batchPage,
} from "./certificate-bulk-review-domain.js";
export function installBulkReview(api) {
  const { state } = api,
    grid = $("#batch-preview-grid"),
    controls = $("#batch-preview-controls"),
    pager = $("#batch-preview-pagination");
  const ui = {
    view: "overview",
    query: "",
    scope: "all",
    status: "all",
    page: 0,
  };
  let context = "",
    token = 0,
    version = 0,
    metaPromise;
  const cache = new Map(),
    errors = new Map();
  const empty = document.createElement("div");
  empty.className = "batch-empty";
  empty.id = "batch-focus-empty";
  empty.hidden = true;
  empty.innerHTML =
    "<h3>No recipients match these filters</h3><p>Clear the search or change the status / selection filter.</p>";
  $("#focus-preview").before(empty);
  controls.innerHTML =
    '<div id="batch-metrics" class="batch-metrics"></div><div class="batch-review-tools"><input id="batch-local-search" type="search" placeholder="Find in this batch…" aria-label="Find in this batch"><select id="batch-scope" aria-label="Preview recipients"><option value="all">All loaded students</option><option value="selected">Selected students only</option></select><select id="preview-page-picker" aria-label="Certificate page to preview"></select></div><div id="batch-status-tabs" class="batch-status-tabs"></div>';
  const enhancements = installBulkEnhancements(api, {
    ui,
    refresh,
    invalidate() {
      context = "";
      version++;
      token++;
      cache.clear();
      errors.clear();
    },
    rows: getRows,
    filteredRows() {
      return filterBatchRows(getRows(api.model()), ui);
    },
    currentPage() {
      return batchPage(filterBatchRows(getRows(api.model()), ui), ui.page).rows;
    },
  });
  const fieldData = (s) => {
    const data = api.data(s);
    return Object.fromEntries(api.fieldKeys.map((k) => [k, data[k] ?? ""]));
  };
  function prepareContext(doc = api.model()) {
    const key = JSON.stringify({
      source: ui.source,
      pages: doc.pages,
      width: doc.width,
      height: doc.height,
      fieldRules: doc.fieldRules,
      data: fieldData(null),
    });
    if (key !== context) {
      context = key;
      enhancements.updateContext(key);
      version++;
      token++;
      cache.clear();
      errors.clear();
    }
    return doc;
  }
  function getRows(doc) {
    return enhancements.sorted(
      state.students.map((s, index) => ({
        student: s,
        index,
        id: String(s.Stud_ID),
        selected: state.selected.has(String(s.Stud_ID)),
        errors: api.errors(s, doc),
        search: [s.Stud_Name, s.AdmnNo, s.Stud_ID, s.Course, s.Section]
          .filter(Boolean)
          .join(" "),
      })),
    );
  }
  function showView() {
    grid.hidden = ui.view === "focus";
    pager.hidden = ui.view === "focus";
    $("#focus-preview").hidden = ui.view !== "focus";
    $("#preview-view").classList.toggle(
      "batch-overview",
      ui.view === "overview",
    );
    document.querySelectorAll(".batch-view-toggle [data-bulk]").forEach((b) => {
      const active = b.dataset.bulk === ui.view;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    for (const action of ["export-selected", "print-selected"]) {
      const b = $(`[data-action="${action}"]`);
      if (b) b.disabled = !state.selected.size;
    }
  }
  function refresh() {
    if (state.tab !== "preview" || !state.current) return;
    const doc = prepareContext(),
      rows = getRows(doc),
      scoped = filterBatchRows(rows, { ...ui, status: "all" }),
      filtered = filterBatchRows(rows, ui),
      selected = rows.filter((r) => r.selected),
      ready = selected.filter((r) => !r.errors.length).length;
    $("#batch-metrics").innerHTML = [
      [rows.length, "Loaded"],
      [selected.length, "Selected"],
      [ready, "Ready to issue"],
      [selected.length - ready, "Need review"],
    ]
      .map(
        ([n, label]) => `<div><strong>${n}</strong><span>${label}</span></div>`,
      )
      .join("");
    $("#batch-status-tabs").innerHTML = [
      ["all", "All", scoped.length],
      ["ready", "Ready", scoped.filter((r) => !r.errors.length).length],
      ["review", "Needs review", scoped.filter((r) => r.errors.length).length],
    ]
      .map(
        ([key, label, count]) =>
          `<button data-bulk-status="${key}" class="${ui.status === key ? "active" : ""}" aria-pressed="${ui.status === key}">${label}<span>${count}</span></button>`,
      )
      .join("");
    const previewDoc = enhancements.previewDocument(
      doc,
      rows.find((r) => r.index === state.recipient),
    );
    state.previewPage = Math.min(
      state.previewPage || 0,
      previewDoc.pages.length - 1,
    );
    $("#preview-page-picker").innerHTML = previewDoc.pages
      .map(
        (_, i) =>
          `<option value="${i}" ${i === state.previewPage ? "selected" : ""}>Certificate page ${i + 1} / ${previewDoc.pages.length}</option>`,
      )
      .join("");
    const current = rows.find((r) => r.index === state.recipient),
      position = filtered.findIndex((r) => r.index === state.recipient);
    $("#recipient-position").textContent = filtered.length
      ? `${position < 0 ? "–" : position + 1} of ${filtered.length}`
      : "No matching recipients";
    $('[data-action="previous-student"]').disabled =
      !filtered.length || position <= 0;
    $('[data-action="next-student"]').disabled =
      !filtered.length || position === filtered.length - 1;
    $("#focus-preview-caption").innerHTML = current
      ? `<div><strong>${esc(current.student.Stud_Name)}</strong><small>${esc(current.student.AdmnNo || current.id)} · ${esc([current.student.Course, current.student.Section].filter(Boolean).join(" / "))}</small></div><a href="editStudent.html?stud_id=${encodeURIComponent(current.id)}" target="_blank" rel="noopener">Edit student ↗</a>${current.errors.length ? `<div class="batch-focus-errors"><strong>Check before issuing</strong><ul>${current.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}`
      : "<p>Load a class to begin reviewing.</p>";
    showView();
    enhancements.updateFocus(doc, current);
    enhancements.refresh(doc, rows);
    empty.hidden =
      ui.view !== "focus" || filtered.length > 0 || !state.students.length;
    if (ui.view === "focus" && !filtered.length && state.students.length)
      $("#focus-preview").hidden = true;
    if (ui.view !== "focus") renderGrid(doc, filtered);
    else token++;
  }
  async function renderGrid(doc, rows) {
    const run = ++token,
      scopeVersion = version,
      page = batchPage(rows, ui.page),
      pageIndex = state.previewPage || 0;
    ui.page = page.page;
    const focus = document.activeElement?.dataset.bulkStudent,
      scrollTop = grid.scrollTop;
    if (!page.total) {
      grid.innerHTML = `<div class="batch-empty"><i class="ph ph-users-three"></i><h3>${state.students.length ? "No recipients match these filters" : "Preview the whole class in one place"}</h3><p>${state.students.length ? "Change the search, selection, or status filter." : "Choose a class and section, then click Load class & preview. Loaded students are selected automatically for review."}</p></div>`;
      pager.innerHTML = "";
      return;
    }
    grid.classList.toggle("is-table", ui.view === "table");
    grid.innerHTML =
      ui.view === "table"
        ? enhancements.tableMarkup(doc, page.rows)
        : page.rows
            .map(
              (r) =>
                `<article class="batch-preview-card ${r.selected ? "selected" : ""}" data-bulk-card="${esc(r.id)}"><div class="batch-card-top"><label><input type="checkbox" data-bulk-student="${esc(r.id)}" aria-label="Select ${esc(r.student.Stud_Name)}" ${r.selected ? "checked" : ""}>Select</label><span class="batch-card-status ${r.errors.length ? "review" : "ready"}">${r.errors.length ? "Needs review" : "Ready"}</span></div><button class="batch-thumbnail" data-bulk-focus="${r.index}" aria-label="Open large preview for ${esc(r.student.Stud_Name)}"><span class="batch-image-slot">Rendering certificate…</span></button><div class="batch-card-caption"><strong>${esc(r.student.Stud_Name)}</strong><small>${esc(r.student.AdmnNo || r.id)} · ${esc([r.student.Course, r.student.Section].filter(Boolean).join(" / "))}</small>${r.errors.length ? `<details><summary>${r.errors.length} issue${r.errors.length === 1 ? "" : "s"} to review</summary><ul>${r.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></details>` : ""}<button data-bulk-focus="${r.index}" class="batch-open-focus">Review full size ↗</button></div></article>`,
            )
            .join("");
    grid.scrollTop = scrollTop;
    if (focus)
      grid
        .querySelector(`[data-bulk-student="${CSS.escape(focus)}"]`)
        ?.focus({ preventScroll: true });
    pager.innerHTML = `<button data-bulk="page-prev" ${page.page === 0 ? "disabled" : ""} aria-label="Previous preview page">←</button><span>${page.page * 12 + 1}–${page.page * 12 + page.rows.length} of ${page.total} recipients</span><button data-bulk="page-next" ${page.page === page.pages - 1 ? "disabled" : ""} aria-label="Next preview page">→</button><small id="bulk-preview-progress" role="status">Rendering previews…</small>`;
    if (ui.view === "table") {
      await Promise.all(
        page.rows.map((row) => enhancements.hydrateTable(row, doc)),
      );
      return;
    }
    enhancements.enhanceCards(doc, page.rows);
    grid.setAttribute("aria-busy", "true");
    let next = 0,
      done = 0,
      errorsChanged = false;
    async function worker() {
      while (next < page.rows.length && run === token) {
        const row = page.rows[next++],
          key =
            row.id +
            "|" +
            pageIndex +
            "|" +
            JSON.stringify(fieldData(row.student));
        let pending = cache.get(key);
        if (!pending) {
          pending = enhancements
            .render(row, doc, pageIndex)
            .then((image) => ({ image }))
            .catch((error) => ({ error: error.message || String(error) }));
          cache.set(key, pending);
          while (cache.size > 72) cache.delete(cache.keys().next().value);
        }
        const result = await pending;
        if (run !== token || scopeVersion !== version) return;
        const previous = errors.get(row.id);
        if (result.error)
          errors.set(row.id, "Preview unavailable: " + result.error);
        else errors.delete(row.id);
        errorsChanged ||= previous !== errors.get(row.id);
        const slot = grid.querySelector(
          `[data-bulk-card="${CSS.escape(row.id)}"] .batch-image-slot`,
        );
        if (slot) {
          slot.innerHTML = "";
          if (result.image) {
            const img = document.createElement("img");
            img.src = result.image;
            img.alt = "Certificate preview for " + row.student.Stud_Name;
            slot.append(img);
          } else {
            slot.textContent = "Preview could not be loaded. " + result.error;
            const retry = document.createElement("button");
            retry.dataset.bulkRetry = row.id;
            retry.textContent = "Retry preview";
            slot.append(retry);
          }
        }
        done++;
        if ($("#bulk-preview-progress"))
          $("#bulk-preview-progress").textContent =
            `${done} of ${page.rows.length} previews ready`;
      }
    }
    await Promise.all([worker(), worker()]);
    if (run === token) {
      grid.setAttribute("aria-busy", "false");
      enhancements.enhanceCards(doc, page.rows);
      if (errorsChanged && ui.source === "draft") api.validationChanged();
    }
  }
  async function focus(index) {
    ui.view = "focus";
    showView();
    await api.focus(index);
  }
  async function navigate(delta) {
    const rows = filterBatchRows(getRows(api.model()), ui);
    if (!rows.length) return;
    const at = rows.findIndex((r) => r.index === state.recipient);
    await focus(
      rows[Math.max(0, Math.min(rows.length - 1, (at < 0 ? 0 : at) + delta))]
        .index,
    );
  }
  function filterChanged() {
    ui.page = 0;
    const rows = filterBatchRows(getRows(api.model()), ui);
    if (
      ui.view === "focus" &&
      rows.length &&
      !rows.some((r) => r.index === state.recipient)
    )
      focus(rows[0].index);
    else refresh();
  }
  async function activate() {
    return enhancements.activate();
  }
  document.addEventListener("click", async (event) => {
    try {
      const f = event.target.closest("[data-bulk-focus]"),
        s = event.target.closest("[data-bulk-status]"),
        b = event.target.closest("[data-bulk]"),
        retry = event.target.closest("[data-bulk-retry]");
      if (f) {
        await focus(Number(f.dataset.bulkFocus));
        return;
      }
      if (s) {
        ui.status = s.dataset.bulkStatus;
        filterChanged();
        return;
      }
      if (retry) {
        cache.clear();
        errors.delete(retry.dataset.bulkRetry);
        api.validationChanged();
        return;
      }
      if (!b) return;
      switch (b.dataset.bulk) {
        case "table":
        case "overview":
        case "focus":
          ui.view = b.dataset.bulk;
          refresh();
          break;
        case "select-all":
          api.setSelection(state.students.map((s) => String(s.Stud_ID)));
          break;
        case "select-ready": {
          const doc = api.model();
          api.setSelection(
            state.students
              .filter((s) => !api.errors(s, doc).length)
              .map((s) => String(s.Stud_ID)),
          );
          break;
        }
        case "clear":
          api.setSelection([]);
          break;
        case "page-prev":
          ui.page--;
          refresh();
          break;
        case "page-next":
          ui.page++;
          grid.scrollTop = 0;
          refresh();
          break;
      }
    } catch (error) {
      api.toast(error.message);
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "batch-local-search") {
      ui.query = event.target.value;
      filterChanged();
    }
  });
  document.addEventListener("change", async (event) => {
    const el = event.target;
    if (el.dataset.bulkStudent) {
      const ids = new Set(state.selected);
      if (el.checked) ids.add(el.dataset.bulkStudent);
      else ids.delete(el.dataset.bulkStudent);
      api.setSelection([...ids]);
    }
    if (el.id === "batch-scope") {
      ui.scope = el.value;
      filterChanged();
    }
    if (el.id === "preview-page-picker") {
      state.previewPage = Number(el.value);
      await api.contextChanged();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      event.target.id === "student-search" &&
      !$('[data-action="load-students"]').disabled
    ) {
      event.preventDefault();
      api.load();
    }
  });
  return {
    showReview() {
      ui.status = "review";
      ui.scope = "selected";
      ui.view = "overview";
      ui.page = 0;
      ui.query = "";
      $("#batch-local-search").value = "";
      $("#batch-scope").value = "selected";
      refresh();
    },
    prepareContext,
    refresh,
    activate,
    navigate,
    focus,
    errorFor: (id) =>
      ui.source === "draft" ? errors.get(String(id)) || "" : "",
    recordSelection: enhancements.recordSelection,
    dirty: enhancements.dirty,
    outputEntries: enhancements.outputEntries,
    resolveEntry: enhancements.entryFor,
    onFocused: enhancements.onFocused,
    onIssued: enhancements.onIssued,
    orderedStudents: () =>
      enhancements.sorted(
        state.students.map((student, index) => ({
          student,
          index,
          id: String(student.Stud_ID),
        })),
      ),
    onLoaded(reset = true) {
      if (reset) {
        ui.page = 0;
        ui.view = "overview";
        ui.query = "";
        ui.status = "all";
        ui.scope = "all";
        $("#batch-local-search").value = "";
        $("#batch-scope").value = "all";
      }
      enhancements.onLoaded(reset);
    },
  };
}
