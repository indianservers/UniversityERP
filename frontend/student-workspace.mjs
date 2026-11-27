import { recentStudentActivity } from "./student-recent-activity.mjs";
import { installReferenceComponents } from "./student-workspace-reference.mjs";
import { profileAvailability } from "./student-360-domain.mjs";
import { apiClient, API_BASE, showToast, getSessionUserCached } from "./common/common.js";
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (v) =>
  v == null
    ? "Not available"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(v);
const initials = (n) =>
  String(n || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("");
export function setupStudentWorkspace() {
  const $ = (s) => document.querySelector(s),
    main = $("#main-dashboard"),
    shell = $(".sv-shell");
  document.body.classList.add("student-workspace");
  const nav = document.createElement("aside");
  nav.className = "sw-navigation";
  nav.innerHTML = `<a class="sw-brand" href="index.html"><i class="ph-fill ph-book-open"></i><span>BestSchool<small>by Indian Servers</small></span></a><div class="sw-campus"><i class="ph ph-map-pin"></i><span id="sw-campus-name">School workspace</span></div><nav>${[
    ["house", "Overview", "index.html"],
    ["users", "Students", "StudentDetailedView.html"],
    ["calendar-check", "Attendance", "StudentAttendance.html"],
    ["graduation-cap", "Academics", "StudentPerformance.html"],
    ["coins", "Fees & Finance", "FeePayment.html"],
    ["chat-circle-dots", "Communication", "MegaCommunication.html"],
    ["files", "Documents", "GoogleDriveDocuments.html"],
    ["chart-bar", "Reports", "FeeReports.html"],
  ]
    .map(
      ([i, t, h]) =>
        `<a href="${h}" class="${t === "Students" ? "selected" : ""}"><i class="ph ph-${i}"></i>${t}</a>`,
    )
    .join(
      "",
    )}</nav><div class="sw-account"><i class="ph ph-user-circle"></i><span>Administrator<small>Student workspace</small></span></div>`;
  document.body.prepend(nav);
  const schoolBrand = document.querySelector(".cw-school-brand");
  if (schoolBrand) {
    schoolBrand.hidden = true;
    nav.append(schoolBrand);
    new MutationObserver(() => {
      const name = document.getElementById("cw-school-name")?.textContent;
      if (name) document.getElementById("sw-campus-name").textContent = name;
    }).observe(schoolBrand, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }
  const top = $(".erp-page-topbar");
  top.innerHTML = `<div class="sw-crumb"><a href="StudentDetailedView.html">Students</a><span>/</span><strong id="sw-crumb-name">Directory</strong></div><button class="sw-command" type="button"><i class="ph ph-magnifying-glass"></i> Search or use command <span>⌘ K</span></button><span class="sw-admin">AD</span>`;
  $(".erp-page-purpose").innerHTML =
    '<div><h1>Find every student. Know their story.</h1><p>Search, filter and open a complete student profile.</p></div><span class="sw-year">Academic year <strong id="sw-year">—</strong></span>';
  shell.insertAdjacentHTML(
    "beforebegin",
    '<div class="sw-profile-toolbar"><button id="sw-back" type="button">← Back to students</button><span class="sw-year">Academic year <strong id="sw-profile-year">—</strong></span></div>',
  );
  const tabs = $(".neo-tabs");
  tabs.insertAdjacentHTML(
    "afterbegin",
    '<button class="tab-link" data-tab="tab-overview">Overview</button>',
  );
  tabs.insertAdjacentHTML(
    "beforeend",
    '<button class="tab-link" data-tab="tab-connect">Parent Connect</button><button class="tab-link" data-tab="tab-documents">Documents</button>',
  );
  main.insertAdjacentHTML(
    "beforeend",
    '<div class="tab-content" id="tab-overview"><div class="sw-overview"><div class="sw-overview-left"><section class="sw-card"><div class="sw-card-title"><h3>Academic progress</h3><button data-sw-tab="tab-marks">View exams →</button></div><div id="sw-progress"></div></section><section class="sw-card"><h3>Recent activity</h3><div id="sw-activity"></div></section></div><div class="sw-overview-right"><section class="sw-card"><h3>Student snapshot</h3><div id="sw-snapshot"></div></section><section class="sw-card"><h3>Parent & guardian</h3><div id="sw-parents"></div></section><section class="sw-meeting"><i class="ph ph-calendar-blank"></i><div><h3>Parent meeting brief</h3><p id="sw-brief">Review recorded attendance, results and communication before your meeting.</p><details id="sw-meeting-editor"><summary>Save meeting notes</summary><form id="sw-meeting-form"><label>Meeting date<input name="meeting_date" type="date" required></label><label>Teacher / staff member<input name="teacher" maxlength="180" required></label><label>Title<input name="title" value="Parent meeting" maxlength="180" required></label><label>Notes shared with parents<textarea name="parent_summary" rows="4" maxlength="8000" required></textarea></label><label>Internal staff notes<textarea name="internal_notes" rows="2" maxlength="8000"></textarea></label><label>Next review<input name="next_review" type="date"></label><button type="submit">Save notes</button><p id="sw-meeting-status" role="status" aria-live="polite"></p></form></details></div></section><div class="sw-overview-links"><button data-sw-tab="tab-documents">Documents →</button><button data-sw-tab="tab-connect">Communication history →</button></div></div></div></div><div class="tab-content" id="tab-connect"></div><div class="tab-content" id="tab-documents"></div>',
  );
  $("#tab-connect").append($(".student-bottom-panels"));
  $("#ai-parent-message").removeAttribute("readonly");
  const actions = $(".profile-hero-actions");
  actions.insertAdjacentHTML(
    "afterbegin",
    '<button class="btn btn-secondary" data-sw-tab="tab-connect"><i class="ph ph-chat-circle"></i> Message parent</button><button class="btn btn-secondary" id="sw-export"><i class="ph ph-file-pdf"></i> Export PDF</button>',
  );
  $(".hero-copy").insertAdjacentHTML(
    "beforeend",
    '<span class="sw-status" id="sw-status"></span>',
  );
  const completion = $("#profile-completeness-card");
  completion.tabIndex = 0;
  completion.setAttribute("role", "button");
  completion.setAttribute("aria-label", "Review missing profile fields");
  completion.onclick = () => tab("tab-personal");
  completion.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      tab("tab-personal");
    }
  };
  $(".student-intel-card.accent").hidden = true;
  $(".student-intelligence-grid").insertAdjacentHTML(
    "beforeend",
    '<article class="student-intel-card"><span>Student records</span><strong id="sw-record-state">Available</strong><small>Review health and discipline tabs</small></article>',
  );
  const directory = document.createElement("section");
  directory.id = "sw-directory";
  directory.innerHTML = `<div class="sw-summary"><div><i class="ph ph-users"></i><span>Search results<strong id="sw-count">—</strong></span></div><div><i class="ph ph-graduation-cap"></i><span>Classes in results<strong id="sw-classes">—</strong></span></div><div><i class="ph ph-address-book"></i><span>Parent contacts<strong id="sw-contacts">—</strong></span></div><div><i class="ph ph-calendar"></i><span>Academic year<strong id="sw-summary-year">—</strong></span></div></div><div class="sw-directory-layout"><div><div class="sw-filters"><label class="sw-search"><i class="ph ph-magnifying-glass"></i><input id="sw-query" placeholder="Search name, admission ID, parent or mobile…" aria-label="Search students"><button id="sw-clear-query" aria-label="Clear search">×</button></label><select id="sw-class" aria-label="Class"><option value="">All classes</option></select><select id="sw-section" aria-label="Section"><option value="">All sections</option></select><select id="sw-filter-status" aria-label="Student status"><option value="active">Active students</option><option value="inactive">Inactive students</option><option value="all">All statuses</option></select><button id="sw-more">More filters</button></div><div id="sw-chips"></div><section class="sw-card sw-table-card" data-grid-headers="off" data-table-tools="off"><div class="sw-card-title"><h2>Student directory <small id="sw-result-count"></small></h2><button id="sw-csv"><i class="ph ph-download-simple"></i> Export</button></div><div class="sw-table-scroll"><table><thead><tr><th><button id="sw-sort">Student ↕</button></th><th>Admission ID</th><th>Class</th><th>Parent & contact</th><th>Attendance</th><th>Fee balance</th><th></th></tr></thead><tbody id="sw-rows"></tbody></table></div><footer class="sw-pagination"><span id="sw-range"></span><div><button id="sw-prev" aria-label="Previous page">‹</button><span id="sw-page"></span><button id="sw-next" aria-label="Next page">›</button></div></footer></section></div><aside class="sw-card sw-preview" id="sw-preview"><div class="sw-empty"><i class="ph ph-student"></i><h3>Select a student</h3><p>Choose a row to preview their profile.</p></div></aside></div>`;
  shell.prepend(directory);
  let draftDirty = false;
  $("#ai-parent-message").addEventListener("input", () => (draftDirty = true));
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy draft";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText($("#ai-parent-message").value);
      showToast("Draft copied");
    } catch {
      showToast("Unable to copy draft", "warning");
    }
  };
  $(".message-output-wrap").append(copy);
  let rows = [],
    filtered = [],
    selected = null,
    page = 1,
    sort = 1,
    generation = 0,
    previewGeneration = 0,
    scroll = 0,
    openProfile = null,
    searchTimer;
  const cache = new Map(),
    examCache = new Map();
  const isDirect = new URLSearchParams(location.search).has("stud_id");
  document.body.classList.toggle("sw-detail", isDirect);
  function tab(id) {
    document.querySelectorAll(".tab-link").forEach((n) => {
      n.classList.toggle("active", n.dataset.tab === id);
      n.setAttribute("aria-selected", String(n.dataset.tab === id));
    });
    document
      .querySelectorAll(".tab-content")
      .forEach((n) => n.classList.toggle("active", n.id === id));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sw-tab]");
    if (b) tab(b.dataset.swTab);
  });
  tabs.setAttribute("role", "tablist");
  tabs.querySelectorAll("button").forEach((b) => {
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", b.dataset.tab);
    b.addEventListener("click", () => tab(b.dataset.tab));
    b.addEventListener("keydown", (e) => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const all = [...tabs.querySelectorAll(".tab-link")].filter(
          (n) => !n.closest("details") || n.closest("details").open,
        ),
        i = all.indexOf(b),
        next =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? all.length - 1
              : (i + (e.key === "ArrowRight" ? 1 : -1) + all.length) %
                all.length;
      all[next].focus();
      all[next].click();
    });
  });
  $("#sw-back").onclick = () => {
    document.body.classList.remove("sw-detail");
    $("#sw-crumb-name").textContent = "Directory";
    history.replaceState(null, "", location.pathname);
    window.scrollTo(0, scroll);
  };
  for (const [id, delta] of [
    ["btn-prev-student", -1],
    ["btn-next-student", 1],
  ])
    $("#" + id).addEventListener(
      "click",
      (e) => {
        e.stopImmediatePropagation();
        const i = filtered.findIndex(
          (r) => String(r.Stud_ID) === String(selected?.Stud_ID),
        );
        const target = filtered[i + delta];
        if (target) {
          selected = target;
          open(target);
        }
      },
      true,
    );
  document.querySelector(".student-alerts-panel").onclick = (e) => {
    const t = e.target.textContent;
    if (t.includes("Fee pending")) tab("tab-finance");
    else if (t.includes("Attendance")) tab("tab-attendance");
    else if (t.includes("Missing documents")) tab("tab-personal");
  };
  $("#sw-export").onclick = () => $("#btn-export-student-profile").click();
  $("#sw-more").onclick = () => {
    const d = $(".b3-secondary-search");
    d.open = !d.open;
    d.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const fmt = (v) => (v == null ? "Not available" : esc(v));
  function updateYear() {
    const year = $("#page-academic-year").textContent;
    ["sw-year", "sw-profile-year", "sw-summary-year"].forEach(
      (id) => ($("#" + id).textContent = year),
    );
  }
  new MutationObserver(updateYear).observe($("#page-academic-year"), {
    childList: true,
    subtree: true,
  });
  updateYear();
  function avatar(name, id, large = false) {
    return `<span class="sw-avatar${large ? " large" : ""}"><span>${esc(initials(name))}</span><img src="${API_BASE}/studentDetailedView/photo/${encodeURIComponent(id)}" alt="" loading="lazy"></span>`;
  }
  document.addEventListener(
    "error",
    (event) => {
      if (event.target.matches?.(".sw-avatar img")) event.target.hidden = true;
    },
    true,
  );
  function options() {
    for (const [id, key, label] of [
      ["sw-class", "Course", "All classes"],
      ["sw-section", "Section", "All sections"],
    ]) {
      const el = $("#" + id),
        v = el.value;
      el.innerHTML =
        `<option value="">${label}</option>` +
        [...new Set(rows.map((r) => r[key]).filter(Boolean))]
          .sort()
          .map((x) => `<option value="${esc(x)}">${esc(x)}</option>`)
          .join("");
      el.value = v;
    }
  }
  function render() {
    const c = $("#sw-class").value,
      s = $("#sw-section").value;
    filtered = rows
      .filter((r) => (!c || r.Course === c) && (!s || r.Section === s))
      .sort(
        (a, b) => sort * String(a.Stud_Name).localeCompare(String(b.Stud_Name)),
      );
    page = Math.max(1, Math.min(page, Math.ceil(filtered.length / 8) || 1));
    $("#sw-count").textContent = filtered.length;
    $("#sw-classes").textContent = new Set(filtered.map((r) => r.Course)).size;
    $("#sw-contacts").textContent = filtered.filter(
      (r) => r.MobileNumber || r.Mobile,
    ).length;
    $("#sw-result-count").textContent = `${filtered.length} students`;
    $("#sw-range").textContent = filtered.length
      ? `Showing ${(page - 1) * 8 + 1} – ${Math.min(page * 8, filtered.length)} of ${filtered.length} students`
      : "No students found";
    $("#sw-page").textContent = page;
    $("#sw-prev").disabled = page === 1;
    $("#sw-next").disabled = page * 8 >= filtered.length;
    $("#sw-chips").innerHTML =
      [c && ["sw-class", c], s && ["sw-section", s]]
        .filter(Boolean)
        .map(
          ([id, v]) => `<button data-clear-filter="${id}">${esc(v)} ×</button>`,
        )
        .join("") +
      (c || s ? '<button id="sw-reset-filters">Clear filters</button>' : "");
    $("#sw-chips")
      .querySelectorAll("[data-clear-filter]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            $("#" + b.dataset.clearFilter).value = "";
            page = 1;
            render();
          }),
      );
    if ($("#sw-reset-filters"))
      $("#sw-reset-filters").onclick = () => {
        $("#sw-class").value = "";
        $("#sw-section").value = "";
        render();
      };
    $("#sw-rows").innerHTML =
      filtered
        .slice((page - 1) * 8, page * 8)
        .map((r) => {
          const p = cache.get(String(r.Stud_ID)),
            a = p?.attendance,
            f = p?.fees_summary;
          return `<tr data-id="${esc(r.Stud_ID)}" tabindex="0" aria-selected="${selected?.Stud_ID === r.Stud_ID}" class="${selected?.Stud_ID === r.Stud_ID ? "selected" : ""}"><td><div class="sw-student-cell">${avatar(r.Stud_Name, r.Stud_ID)}<div><strong>${esc(r.Stud_Name)}</strong><small>${r.Deactive ? "Inactive" : "Active"}</small></div></div></td><td>${esc(r.AdmnNo || r.Stud_ID)}</td><td>${esc(r.Course || "—")} – ${esc(r.Section || "—")}</td><td><strong>${esc(r.Father_Name || r.Mother_Name || "Not available")}</strong><small>${esc(r.MobileNumber || r.Mobile || "No contact recorded")}</small></td><td>${p && profileAvailability(p).attendanceKnown ? fmt(a.percentage) + "%" : "—"}</td><td>${p && profileAvailability(p).feesKnown ? money(f.balance) : "—"}</td><td><button class="sw-open-row" aria-label="Open ${esc(r.Stud_Name)} profile">→</button></td></tr>`;
        })
        .join("") ||
      '<tr><td colspan="7" class="sw-empty">No matching students. Try a broader search.</td></tr>';
    document.dispatchEvent(
      new CustomEvent("workspace:directory-rendered", {
        detail: { rows: filtered, cache, page, selected },
      }),
    );
    $("#sw-rows")
      .querySelectorAll("tr[data-id]")
      .forEach((tr) => {
        tr.onclick = (e) => {
          const r = rows.find((r) => String(r.Stud_ID) === tr.dataset.id);
          if (e.target.closest(".sw-open-row")) {
            selected = r;
            open(r);
          } else preview(r);
        };
        tr.onkeydown = (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            preview(rows.find((r) => String(r.Stud_ID) === tr.dataset.id));
          }
        };
      });
  }
  async function open(r) {
    if (!r) return;
    if (
      draftDirty &&
      !confirm("Discard your edited parent message and switch students?")
    )
      return;
    draftDirty = false;
    scroll = window.scrollY;
    document.body.classList.add("sw-detail");
    tab("tab-overview");
    history.replaceState(
      null,
      "",
      `${location.pathname}?stud_id=${encodeURIComponent(r.Stud_ID)}`,
    );
    if (openProfile) await openProfile(r.Stud_ID);
    else
      document.dispatchEvent(
        new CustomEvent("workspace:open", { detail: r.Stud_ID }),
      );
    window.scrollTo(0, 0);
  }
  async function preview(r) {
    selected = r;
    const g = ++previewGeneration;
    render();
    $("#sw-preview").innerHTML =
      '<div class="sw-empty">Loading student preview…</div>';
    try {
      let data = cache.get(String(r.Stud_ID));
      if (!data) {
        const res = await apiClient.get(
          "/studentDetailedView/profile/" + encodeURIComponent(r.Stud_ID),
        );
        data = res.data;
        if (res.status !== "success" || !data)
          throw Error("Unable to load preview");
        cache.set(String(r.Stud_ID), data);
      }
      if (g !== previewGeneration) return;
      const p = data.personal || r;
      $("#sw-preview").innerHTML =
        `<div class="sw-preview-identity">${avatar(p.Stud_Name, r.Stud_ID, true)}<div><h2>${esc(p.Stud_Name)}</h2><p>Class ${esc(p.Course || "—")} – ${esc(p.Section || "—")}</p><span class="sw-status">${p.Deactive ? "Inactive" : "Active"}</span><small>Admission ID: ${esc(p.AdmnNo || r.Stud_ID)}</small></div></div><div class="sw-preview-metrics"><div>Attendance<strong>${profileAvailability(data).attendanceKnown ? fmt(data.attendance.percentage) + "%" : "—"}</strong></div><div>Exam average<strong id="sw-preview-average">—</strong></div><div>Outstanding<strong>${money(profileAvailability(data).feesKnown ? data.fees_summary?.balance : null)}</strong></div></div><h3>Recent activity</h3><div class="sw-preview-activity">${activity(data)}</div><h3>Parent / Guardian</h3><p><strong>${esc(p.Father_Name || p.Mother_Name || "Not available")}</strong></p><p>${esc(p.MobileNumber || "No phone recorded")}</p><p>${esc(p.EmailId || "No email recorded")}</p><div class="sw-preview-actions"><button class="sw-primary" id="sw-open">Open full profile →</button><button id="sw-message">Message parent</button></div>`;
      if (examCache.has(String(r.Stud_ID)))
        $("#sw-preview-average").textContent = examCache.get(String(r.Stud_ID));
      else if (p.Course && p.Section) {
        apiClient
          .get(
            `/marks/student-all-exams?course=${encodeURIComponent(p.Course)}&section=${encodeURIComponent(p.Section)}&stud_id=${encodeURIComponent(r.Stud_ID)}&academic_year=${encodeURIComponent($("#page-academic-year").textContent)}`,
          )
          .then((result) => {
            const exams = (result.data || []).filter(
              (x) =>
                x.percentage != null &&
                Number(x.total_max) > 0 &&
                Number.isFinite(Number(x.percentage)),
            );
            const value = exams.length
              ? (
                  exams.reduce((n, x) => n + Number(x.percentage), 0) /
                  exams.length
                ).toFixed(1) + "%"
              : "—";
            examCache.set(String(r.Stud_ID), value);
            if (g === previewGeneration && $("#sw-preview-average"))
              $("#sw-preview-average").textContent = value;
          })
          .catch(() => {});
      }
      $("#sw-open").onclick = () => open(r);
      $("#sw-message").onclick = async () => {
        await open(r);
        tab("tab-connect");
      };
      render();
    } catch (e) {
      if (g === previewGeneration) {
        $("#sw-preview").innerHTML =
          '<div class="sw-empty">Preview could not be loaded.<button id="sw-retry-preview">Retry</button></div>';
        $("#sw-retry-preview").onclick = () => preview(r);
      }
    }
  }
  let meetingStudent = '', meetingSaving = false;
  document.addEventListener('student:loading', () => {
    meetingStudent = '';
    document.querySelectorAll('.sw-saved-meeting').forEach(note => note.remove());
    $('#sw-meeting-form').reset();
    $('#sw-meeting-status').textContent = '';
    $('#sw-meeting-editor').open = false;
  });
  $('#sw-meeting-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!meetingStudent || meetingSaving) return;
    const form = event.currentTarget, student = meetingStudent;
    const values = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button');
    meetingSaving = true; button.disabled = true;
    $('#sw-meeting-status').textContent = 'Saving…';
    try {
      await apiClient.post('/student-support/records', {
        ...values, stud_id: student, kind: 'meeting', status: 'completed',
        next_review: values.next_review || null,
      });
      cache.delete(String(student));
      if (meetingStudent === student) {
        const note = document.createElement('p');
        note.className = 'sw-saved-meeting';
        note.style.whiteSpace = 'pre-wrap';
        note.textContent = `${values.meeting_date} · ${values.title}\n${values.parent_summary}`;
        $('#sw-meeting-editor').before(note);
        form.elements.parent_summary.value = '';
        form.elements.internal_notes.value = '';
        $('#sw-meeting-status').textContent = 'Meeting notes saved and shared with parents.';
      }
    } catch (error) {
      if (meetingStudent === student) $('#sw-meeting-status').textContent = error.message || 'Unable to save. Your notes are preserved; please retry.';
    } finally { meetingSaving = false; button.disabled = false; }
  });
  function activity(data) {
    const records = recentStudentActivity(data);
    return records.length ? records.map(m => `<div class="sw-timeline-item"><span class="sw-timeline-dot"></span><div><strong>${esc(m.title)}</strong><small>${esc(m.detail)} · ${esc(m.when || 'Date not recorded')}</small></div></div>`).join('') : '<p class="sw-muted">No recent activity recorded.</p>';
  }
  async function search() {
    const g = ++generation;
    $("#sw-rows").innerHTML =
      '<tr><td colspan="7" class="sw-empty">Searching students…</td></tr>';
    try {
      const q = $("#sw-query").value.trim();
      const res = await apiClient.post("/search/students", {
        Query: q,
        Student_Status: $("#sw-filter-status").value,
      });
      if (g !== generation) return;
      rows = res.data || [];
      if (
        selected &&
        !rows.some((r) => String(r.Stud_ID) === String(selected.Stud_ID))
      ) {
        selected = null;
        previewGeneration++;
        $("#sw-preview").innerHTML =
          '<div class="sw-empty"><h3>Select a student</h3><p>Choose a result to preview their profile.</p></div>';
      }
      page = 1;
      options();
      render();
      if (!selected && rows.length) preview(rows[0]);
    } catch (e) {
      if (g !== generation) return;
      $("#sw-rows").innerHTML =
        '<tr><td colspan="7" class="sw-empty">Search failed. <button id="sw-retry-search">Retry</button></td></tr>';
      $("#sw-retry-search").onclick = search;
    }
  }
  $("#sw-query").oninput = () => {
    generation++;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 300);
  };
  $("#sw-query").onkeydown = (e) => {
    if (e.key === "Enter") {
      clearTimeout(searchTimer);
      search();
    }
  };
  $("#sw-clear-query").onclick = () => {
    $("#sw-query").value = "";
    search();
  };
  $("#sw-filter-status").onchange = () => {
    selected = null;
    search();
  };
  $("#sw-class").onchange = $("#sw-section").onchange = () => {
    page = 1;
    render();
  };
  $("#sw-prev").onclick = () => {
    page--;
    render();
  };
  $("#sw-next").onclick = () => {
    page++;
    render();
  };
  $("#sw-sort").onclick = () => {
    sort *= -1;
    render();
  };
  $("#sw-csv").onclick = () => {
    const text = [
      ["Student", "Admission", "Class", "Section", "Parent", "Contact"],
      ...filtered.map((r) => [
        r.Stud_Name,
        r.AdmnNo,
        r.Course,
        r.Section,
        r.Father_Name,
        r.MobileNumber,
      ]),
    ]
      .map((row) =>
        row
          .map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "students.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $(".sw-command").onclick = () => {
    $("#sw-back").click();
    $("#sw-query").focus();
  };
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      $(".sw-command").click();
    }
  });
  document.addEventListener("student:loading", () => {
    $("#sw-crumb-name").textContent = "Loading student…";
    document
      .querySelector(".sw-profile-toolbar")
      .classList.remove("sw-load-error");
  });
  document.addEventListener("student:error", (e) => {
    const bar = document.querySelector(".sw-profile-toolbar");
    bar.classList.add("sw-load-error");
    $("#sw-crumb-name").textContent = "Unable to load student";
    let retry = $("#sw-retry-profile");
    if (!retry) {
      retry = document.createElement("button");
      retry.id = "sw-retry-profile";
      retry.textContent = "Retry loading profile";
      bar.append(retry);
    }
    retry.onclick = e.detail.retry;
  });
  document.addEventListener("students:results", (e) => {
    openProfile = e.detail.open;
    rows = e.detail.rows;
    options();
    render();
  });
  document.addEventListener("student:profile", (e) => {
    const { id, data } = e.detail,
      p = data.personal || {};
    $("#sw-retry-profile")?.remove();
    cache.set(String(id), data);
    $("#sw-crumb-name").textContent = p.Stud_Name || "Student";
    $("#sw-status").textContent = p.Deactive ? "Inactive" : "Active";
    $("#sw-record-state").textContent = "Review records";
    $("#stud-photo").onerror = function () {
      this.onerror = null;
      this.src =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" rx="16" fill="#eee6fb"/><text x="75" y="88" text-anchor="middle" font-family="Arial" font-size="44" fill="#5730a7">${esc(initials(p.Stud_Name))}</text></svg>`,
        );
    };
    $("#sw-snapshot").innerHTML = [
      ["DOB", p.DOB || p.Dob],
      ["Blood group", p.BloodGroup],
      ["Medium", p.Medium],
      ["Mother tongue", p.Mother_Tongue],
      ["Admission", p.Doj || p.DOJ],
    ]
      .map(
        ([k, v]) =>
          `<div class="sw-detail-line"><span>${k}</span><strong>${fmt(v)}</strong></div>`,
      )
      .join("");
    $("#sw-parents").innerHTML = [
      ["Father", p.Father_Name],
      ["Mother", p.Mother_Name],
    ]
      .map(
        ([role, name]) =>
          `<div class="sw-parent"><span class="sw-avatar">${esc(initials(name))}</span><div><strong>${esc(name || "Not available")}</strong><small>${role}</small></div>${p.MobileNumber ? `<a aria-label="Call ${role}" href="tel:${esc(p.MobileNumber)}"><i class="ph ph-phone"></i></a>` : ""}</div>`,
      )
      .join("");
    meetingStudent = String(id);
    const today = new Date();
    $('#sw-meeting-form').elements.meeting_date.value = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    getSessionUserCached().then(user => {
      if (meetingStudent === String(id)) $('#sw-meeting-form').elements.teacher.value = user?.username || '';
    }).catch(() => {});
    selected = rows.find((r) => String(r.Stud_ID) === String(id)) || p;
    const idx = filtered.findIndex((r) => String(r.Stud_ID) === String(id));
    $("#btn-prev-student").disabled = idx <= 0;
    $("#btn-next-student").disabled = idx < 0 || idx >= filtered.length - 1;
    $("#sw-activity").innerHTML = activity(data);
    $("#sw-progress").innerHTML =
      '<div class="sw-chart-empty"><i class="ph ph-chart-line-up"></i><h3>No exam comparison selected</h3><p>Select and analyse available exams to see academic progress.</p><button data-sw-tab="tab-marks">Choose exams →</button></div>';
    if (isDirect && !selected) selected = p;
    tab(
      new URLSearchParams(location.search).get("tab") === "health"
        ? "tab-health"
        : "tab-overview",
    );
  });
  document.addEventListener("student:insights", (e) => {
    const { reports, risk } = e.detail;
    $("#intel-attendance-note").textContent = risk.attendanceKnown
      ? `${e.detail.profile.attendance.present_days ?? "—"} / ${e.detail.profile.attendance.total_days} days · ${e.detail.profile.attendance.academic_year || "current year"}`
      : "No attendance records for this academic year.";
    $("#sw-brief").textContent =
      risk.feesKnown && risk.feeBalance > 0
        ? `${money(risk.feeBalance)} outstanding. Review the fee ledger and recorded academic results before meeting the parent.`
        : "Review attendance, academic results and recorded parent communications.";
    if (!reports.length) return;
    const pts = reports.filter(
      (r) =>
        r.student_percentage != null &&
        Number(r.total_max) > 0 &&
        Number.isFinite(Number(r.student_percentage)),
    );
    if (!pts.length) return;
    const coords = pts.map((r, i) => [
      65 + i * (620 / Math.max(pts.length - 1, 1)),
      190 - Number(r.student_percentage) * 1.5,
    ]);
    $("#sw-progress").innerHTML =
      `<p class="sw-muted">Selected exam results · percentages of available marks</p><svg viewBox="0 0 750 240" role="img" aria-label="Academic progress by selected exam">${[0, 25, 50, 75, 100].map((v) => `<text x="10" y="${194 - v * 1.5}">${v}%</text><line x1="60" x2="710" y1="${190 - v * 1.5}" y2="${190 - v * 1.5}" stroke="#e7e4ef"/>`).join("")}<polygon points="${coords[0][0]},190 ${coords.map((p) => p.join(",")).join(" ")} ${coords.at(-1)[0]},190" fill="#eee7ff"/><polyline points="${coords.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#5425d0" stroke-width="2"/>${coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" fill="#5425d0"/><text x="${x}" y="${y - 12}" text-anchor="middle">${esc(pts[i].student_percentage)}%</text><text x="${x}" y="220" text-anchor="middle">${esc(pts[i].exam)}</text>`).join("")}</svg>`;
    const subjects = pts.at(-1).subjects || [];
    if (subjects.length)
      $("#sw-progress").insertAdjacentHTML(
        "beforeend",
        '<div class="sw-subjects">' +
          subjects
            .filter(
              (s) =>
                s.student_mark != null &&
                Number(s.max_mark) > 0 &&
                Number.isFinite(Number(s.student_mark)),
            )
            .slice(0, 6)
            .map((s) => {
              const v = Math.max(
                0,
                Math.min(
                  100,
                  (Number(s.student_mark) / Number(s.max_mark)) * 100,
                ),
              );
              return `<div><strong>${esc(s.name)}</strong><span>${v.toFixed(0)}%</span><progress max="100" value="${v}" aria-label="${esc(s.name)} percentage"></progress></div>`;
            })
            .join("") +
          "</div>",
      );
  });
  installReferenceComponents({ tab, cache, avatar });
  tab("tab-overview");
  search();
}
