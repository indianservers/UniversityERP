import { installWorkflows } from "./attendance-intelligence-workflows.mjs";
import { dashboardViews } from "./attendance-intelligence-views.mjs";
import {
  apiClient,
  getSchoolProfileCached,
  getSessionUserCached,
} from "./common/common.js";
import { styleSchoolBrands } from "./common/school-brand.js";
import {
  buildModel,
  DEFAULT_THRESHOLDS,
  PERIODS,
  matchesPattern,
  safeCsv,
} from "./attendance-intelligence-domain.mjs";
import {
  createGrid,
  AllCommunityModule,
  ModuleRegistry,
} from "ag-grid-community";
ModuleRegistry.registerModules([AllCommunityModule]);
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  num = (v) =>
    v == null
      ? "—"
      : Number(v).toLocaleString("en-IN", { maximumFractionDigits: 1 }),
  pct = (v) => (v == null ? "—" : num(v) + "%"),
  icon = (n) => `<i class="ph ph-${n}" aria-hidden="true"></i>`;
const tabs = [
  ["overview", "Overview", "house"],
  ["intelligence", "Intelligence", "sparkle"],
  ["analysis", "Attendance Analysis", "chart-bar"],
  ["student", "Student Intelligence", "users"],
  ["students", "Students", "student"],
  ["audit", "Attendance Audit", "clipboard-text"],
];
const state = {
  tab: "overview",
  charts: [],
  request: 0,
  model: null,
  snapshot: null,
  grid: null,
  rows: [],
  auditPage: 1,
  thresholds: { ...DEFAULT_THRESHOLDS },
};
const form = $("#filters");
const workflows = installWorkflows({
  state,
  api: apiClient,
  esc,
  num,
  pct,
  card,
  empty,
  chart,
  showDialog,
  load,
  render,
});
state.studentFilters = {};
state.onRender = render;
const views = dashboardViews({
  state,
  esc,
  num,
  pct,
  card,
  empty,
  chart,
  heat,
  bars,
  insights,
  bindEvidence,
});
$("#rail-nav").innerHTML = [
  ["index.html", "Home", "house"],
  ["SearchStudent.html", "Students", "users"],
  ["AttendanceIntelligence.html", "Attendance", "calendar-check"],
  ["MasteringMarks.html", "Academics", "book-open"],
  ["FeeIntelligence.html", "Fees", "coins"],
  ["Statistics.html", "Analytics", "chart-line-up"],
  ["Administration.html", "Settings", "gear"],
]
  .map(
    ([href, title, i]) =>
      `<a href="${href}" ${title === "Attendance" ? 'class="active" aria-current="page"' : ""}>${icon(i)}<span>${title}</span></a>`,
  )
  .join("");
$("#tabs").innerHTML = tabs
  .map(
    ([id, title, i]) =>
      `<button role="tab" id="tab-${id}" aria-controls="view" data-tab="${id}" aria-selected="${id === state.tab}">${icon(i)}${title}</button>`,
  )
  .join("");
const fields = () => Object.fromEntries(new FormData(form));
function card(title, content, wide = false, i = "chart-bar") {
  return `<article class="card ${wide ? "wide" : ""}"><h2>${icon(i)}${title}</h2>${content}</article>`;
}
function chartCard(title, id, wide = false) {
  return card(
    title,
    `<div class="chart"><canvas id="${id}" aria-label="${esc(title)}" role="img"></canvas></div>`,
    wide,
  );
}
function empty(message) {
  return `<div class="empty">${esc(message)}</div>`;
}
function destroy() {
  workflows.cancel();
  state.grid?.destroy();
  state.grid = null;
  state.charts.forEach((c) => c.destroy());
  state.charts = [];
}
function chart(id, type, labels, values, colors) {
  const node = $("#" + id);
  if (!node) return;
  if (
    !values.some((v) => v != null) ||
    (type === "doughnut" && !values.some((v) => v > 0))
  ) {
    node.parentElement.innerHTML = empty(
      "No recorded observations in this scope.",
    );
    return;
  }
  const color = colors || "#0785ff";
  const c = new Chart(node, {
    plugins: [
      {
        id: "attendanceCenter",
        afterDraw(instance) {
          if (type !== "doughnut") return;
          const arc = instance.getDatasetMeta(0).data[0];
          if (!arc) return;
          const context = instance.ctx,
            total = values.reduce((n, v) => n + Number(v || 0), 0);
          const label =
            id === "distribution" || id === "classBands"
              ? pct(state.model.percent)
              : num(total);
          context.save();
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillStyle = document.body.classList.contains("ai-dark")
            ? "#e5edff"
            : "#10214a";
          context.font =
            "750 " +
            Math.min(26, arc.innerRadius * 0.45) +
            "px Inter, sans-serif";
          context.fillText(label, arc.x, arc.y - 7);
          context.font = "11px Inter, sans-serif";
          context.fillText(
            id === "requests"
              ? "Requests"
              : id === "distribution" || id === "classBands"
                ? "Attendance"
                : "Students",
            arc.x,
            arc.y + 15,
          );
          context.restore();
        },
      },
    ],
    type,
    data: {
      labels,
      datasets: [
        {
          label: "Attendance %",
          data: values,
          borderColor: type === "line" ? color : undefined,
          backgroundColor: type === "line" ? "#0785ff30" : colors || "#18a3ff",
          fill: type === "line",
          tension: 0.3,
          borderWidth: type === "doughnut" ? 0 : 2,
        },
      ],
    },
    options: {
      responsive: true,
      animation: false,
      maintainAspectRatio: false,
      color: document.body.classList.contains("ai-dark")
        ? "#d4e5ff"
        : "#183969",
      cutout: type === "doughnut" ? "76%" : undefined,
      plugins: {
        legend: { display: type === "doughnut", position: "right" },
        tooltip: {
          callbacks: {
            label: (c) =>
              `${c.label}: ${num(c.raw)}${type === "doughnut" ? " recorded units" : "%"}`,
          },
        },
      },
      scales:
        type === "doughnut"
          ? {}
          : {
              y: {
                beginAtZero: type !== "line",
                min:
                  type === "line"
                    ? Math.max(
                        0,
                        Math.floor(
                          Math.min(...values.filter((v) => v != null)) / 5,
                        ) *
                          5 -
                          5,
                      )
                    : 0,
                max: 100,
                ticks: {
                  callback: (v) => v + "%",
                  color: document.body.classList.contains("ai-dark")
                    ? "#b0c5e6"
                    : "#637797",
                },
                grid: {
                  color: document.body.classList.contains("ai-dark")
                    ? "#ffffff18"
                    : "#183b7314",
                },
              },
              x: {
                ticks: {
                  color: document.body.classList.contains("ai-dark")
                    ? "#b0c5e6"
                    : "#637797",
                },
                grid: { display: false },
              },
            },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const i = elements[0].index;
        if (id === "trend") {
          form.elements.month.value =
            state.model.months.find((month) => month.label === labels[i])
              ?.month || "";
          load();
        } else if (id === "periods") {
          state.tab = "student";
          state.studentFilters.period = state.model.periods[i].label;
          render();
        } else if (["riskChart", "studentRisk"].includes(id)) {
          state.tab = "students";
          state.studentFilters = {
            risk: ["Regular", "Watchlist", "At risk", "critical"][i],
          };
          render();
        }
      },
    },
  });
  state.charts.push(c);
  node.setAttribute(
    "aria-label",
    labels.map((l, i) => `${l}: ${num(values[i])}`).join(", "),
  );
}
function showDialog(html) {
  $("#detail-content").innerHTML = html;
  if (!$("#detail").open) $("#detail").showModal();
}
$("#close").onclick = () => $("#detail").close();
$("#detail").addEventListener("click", (e) => {
  if (e.target === $("#detail")) $("#detail").close();
});
function policy() {
  showDialog(
    `<h2>Attendance calculation policy</h2><p>Period attendance uses saved class/date configurations only. Within a saved configuration, unchecked periods are present according to the existing absence-only register. Missing submissions are excluded. Recorded admission/leaving dates and explicit calendar masks exclude ineligible opportunities.</p><p>Day totals use the monthly register: saved present days ÷ saved working days. Unsaved monthly cells are excluded. Individual dates cannot be reconstructed. Date ranges must cover full months in this mode.</p><p>Risk bands are institution policy: Regular ≥ ${state.thresholds.regular}%; Watchlist ≥ ${state.thresholds.watch}%; At risk ≥ ${state.thresholds.critical}%; Critical below ${state.thresholds.critical}%.</p><p>Repeated absence means the same period was missed on at least two recorded dates. Deterioration compares equal counts of recent recorded dates, weighted by eligible periods. A decline of 5 percentage points triggers review. Consecutive misses refer to recorded opportunities, not unsaved dates.</p><p>Submission coverage uses explicitly configured past class/date expectations only. Historical class transfers, leave weighting, arrival times and absence reasons are unknown. Corrections require independent administrator review and preserve before/after audit evidence.</p>${state.snapshot?.data_quality?.length ? "<h3>Source quality notes</h3><ul>" + state.snapshot.data_quality.map((note) => "<li>" + esc(note) + "</li>").join("") + "</ul>" : ""}`,
  );
}
$("#policy").onclick = policy;
function kpis() {
  const m = state.model,
    units = m.period ? "periods" : "days";
  $("#kpis").classList.remove("student-kpis");
  if (state.tab === "students" || state.tab === "student") {
    views.studentMetrics();
    return;
  }
  const list = [
    [
      "Overall Attendance",
      pct(m.percent),
      "Recorded present / recorded eligible",
      "users",
      "#00ad66",
    ],
    [
      "Recorded " + (m.period ? "Periods" : "Days"),
      num(m.working),
      "Student attendance opportunities",
      "stack",
      "#008bff",
    ],
    [
      "At-risk Students",
      num(m.atRisk.length),
      "Below " + m.thresholds.watch + "% of eligible students",
      "shield-warning",
      "#fa476e",
    ],
    [
      "Perfect Attendance",
      num(m.perfect.length),
      "No recorded absences",
      "medal",
      "#f0a000",
    ],
    [
      "Missed " + (m.period ? "Periods" : "Days"),
      num(m.absent),
      "Recorded absent " + units,
      "clock",
      "#8855ee",
    ],
    [
      "Eligible Students",
      num(m.eligible.length),
      "Students with a nonzero denominator",
      "trend-up",
      "#00a66a",
    ],
  ];
  $("#kpis").innerHTML = list
    .map(
      ([title, value, sub, i, tint]) =>
        `<button class="kpi" style="--tint:${tint}" data-kpi="${esc(title)}" title="${esc(sub)}">${icon(i)}<div>${title}<strong>${value}</strong><small>${sub}</small></div></button>`,
    )
    .join("");
  $("#kpis")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          state.tab = "students";
          state.studentFilters = {
            risk:
              b.dataset.kpi === "At-risk Students"
                ? "attention"
                : b.dataset.kpi === "Perfect Attendance"
                  ? "perfect"
                  : b.dataset.kpi.startsWith("Missed")
                    ? "missed"
                    : "eligible",
          };
          render();
        }),
    );
}
function bars(rows) {
  return `<div class="bars">${rows.map((g, i) => `<button class="bar" data-class="${state.model.classes.indexOf(g)}"><span>${esc(g.course)} · ${esc(g.section)}</span><span class="bar-track"><span style="width:${g.percent ?? 0}%"></span></span><b>${pct(g.percent)}</b></button>`).join("")}</div>`;
}
function insights() {
  const m = state.model;
  return `<button class="insight danger" data-evidence="attention"><i class="ph ph-warning"></i><span><strong>${num(m.atRisk.length)} students need attention</strong>Attendance below ${m.thresholds.watch}%. Review supporting students.</span><i class="ph ph-caret-right"></i></button><button class="insight" data-evidence="critical"><i class="ph ph-calendar-check"></i><span><strong>${num(m.critical.length)} critical attendance cases</strong>Below ${m.thresholds.critical}% in the selected scope.</span><i class="ph ph-caret-right"></i></button><button class="insight positive" data-evidence="repeat"><i class="ph ph-trend-up"></i><span><strong>${m.period ? num(m.repeated.length) + " repeated-period patterns" : "Monthly day totals"}</strong>${m.period ? "Potential concerns from recorded dates; not proof of misconduct." : "Daily patterns require date-level records."}</span><i class="ph ph-caret-right"></i></button><button class="insight" data-evidence="deteriorating"><i class="ph ph-target"></i><span><strong>${num(m.deteriorating.length)} deteriorating cases</strong>Review equal counts of recent recorded dates.</span><i class="ph ph-caret-right"></i></button><button class="primary evidence-cta" data-evidence="attention">View Detailed Intelligence →</button>`;
}
function heat() {
  const m = state.model,
    cs = [...new Set(m.classes.map((g) => g.course))],
    ss = [...new Set(m.classes.map((g) => g.section))];
  return `<div style="overflow:auto"><table class="heat"><thead><tr><th>Class</th>${ss.map((s) => `<th>${esc(s)}</th>`).join("")}</tr></thead><tbody>${cs
    .map(
      (c) =>
        `<tr><th>${esc(c)}</th>${ss
          .map((s) => {
            const index = m.classes.findIndex(
                (g) => g.course === c && g.section === s,
              ),
              g = m.classes[index];
            return `<td>${g ? `<button data-class="${index}" style="background:${g.percent == null ? "#e7edf5" : g.percent >= m.thresholds.regular ? "#a4edc0" : g.percent >= m.thresholds.watch ? "#e1efb8" : g.percent >= m.thresholds.critical ? "#ffe5a0" : "#ffb8b9"}">${pct(g.percent)}</button>` : "—"}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("")}</tbody></table></div>`;
}
function render() {
  destroy();
  $("#tabs")
    .querySelectorAll("button")
    .forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.tab === state.tab));
      b.tabIndex = b.dataset.tab === state.tab ? 0 : -1;
    });
  $("#view").setAttribute("aria-labelledby", "tab-" + state.tab);
  const url = new URL(location);
  url.searchParams.set("tab", state.tab);
  for (const [key, value] of Object.entries(state.applied || {})) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  history.replaceState(null, "", url);
  if (!state.model) return;
  kpis();
  const m = state.model;
  if (state.tab === "audit") {
    renderAudit();
    return;
  }
  if (state.tab === "students" || state.tab === "student") {
    renderStudents();
    return;
  }
  views.renderDashboard();
}
function bindEvidence() {
  $("#view")
    .querySelectorAll("[data-student]")
    .forEach((b) => (b.onclick = () => studentDetail(b.dataset.student)));
  $("#view")
    .querySelectorAll("[data-class]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const g = state.model.classes[Number(b.dataset.class)];
          form.elements.course.value = g.course;
          sections();
          form.elements.section.value = g.section;
          state.tab = "students";
          load();
        }),
    );
  $("#view")
    .querySelectorAll("[data-evidence]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          state.tab = "student";
          state.studentFilters = {};
          if (["repeat", "deteriorating"].includes(b.dataset.evidence))
            state.studentFilters.pattern = b.dataset.evidence;
          else state.studentFilters.risk = b.dataset.evidence;
          render();
        }),
    );
}
function renderStudents() {
  const m = state.model;
  $("#view").innerHTML =
    (state.tab === "student" ? views.studentIntro() : "") +
    card(
      state.tab === "student"
        ? "Student Intelligence · Early Warning Workspace"
        : "Student Attendance Records",
      `<div class="tools"><input id="search" type="search" placeholder="Search name, student ID, class…" aria-label="Search students"><select id="risk" aria-label="Risk"><option value="">All risks</option><option value="attention">Needs attention</option><option value="critical">Critical</option><option value="perfect">Perfect attendance</option><option value="missed">With missed attendance</option><option value="eligible">Recorded students</option>${["Regular", "Watchlist", "At risk"].map((r) => `<option>${r}</option>`).join("")}</select><select id="intervention" aria-label="Intervention"><option value="">All interventions</option>${["Not started", "pending", "monitoring", "counselling", "completed"].map((value) => `<option>${value}</option>`).join("")}</select>${m.period ? `<select id="period" aria-label="Missed period"><option value="">Any missed period</option>${PERIODS.map((p) => `<option>${p}</option>`).join("")}</select><select id="pattern" aria-label="Absence pattern"><option value="">Any pattern</option><option value="repeat">Repeated misses (2+ dates)</option><option value="p1p3">Present P1, absent P3</option><option value="deteriorating">Deteriorating (5+ pp)</option></select><label>Absence date<input id="absence-date" type="date"></label>` : ""}<button id="selected-export">Export selected</button><button id="columns">Columns</button></div><div id="column-picker" hidden></div><p>Click a student to inspect source records. Add recorded follow-ups and request corrections from student details.</p><div id="student-grid" class="grid ag-theme-quartz"></div>`,
    );
  for (const id of [
    "search",
    "risk",
    "intervention",
    "period",
    "pattern",
    "absence-date",
  ]) {
    const el = $("#" + id);
    if (el) {
      el.value =
        state.studentFilters[id === "absence-date" ? "date" : id] || "";
      el.addEventListener(id === "search" ? "input" : "change", () => {
        state.studentFilters[id === "absence-date" ? "date" : id] = el.value;
        clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(
          () => {
            if ($("#student-grid")) renderStudentGrid();
          },
          id === "search" ? 180 : 0,
        );
      });
    }
  }
  $("#selected-export").onclick = () =>
    download(state.grid?.getSelectedRows() || []);
  $("#columns").onclick = () => {
    const panel = $("#column-picker");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      panel.innerHTML = state.grid
        .getColumns()
        .map(
          (c) =>
            `<label><input type="checkbox" data-col="${esc(c.getColId())}" ${c.isVisible() ? "checked" : ""}>${esc(c.getColDef().headerName || c.getColId())}</label>`,
        )
        .join("");
      panel
        .querySelectorAll("input")
        .forEach(
          (el) =>
            (el.onchange = () =>
              state.grid.setColumnsVisible([el.dataset.col], el.checked)),
        );
    }
  };
  renderStudentGrid();
  if (state.tab === "student") views.studentCharts();
}
function renderStudentGrid() {
  const m = state.model;
  if (!m || !$("#student-grid")) return;
  const q = $("#search")?.value.toLowerCase() || "",
    r = $("#risk")?.value || "";
  const rows = m.students.filter(
    (s) =>
      (!q ||
        [s.name, s.id, s.AdmnNo, s.Course, s.Section].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(q),
        )) &&
      (!r ||
        (r === "attention" &&
          s.percent != null &&
          s.percent < m.thresholds.watch) ||
        (r === "critical" && s.risk === "Critical") ||
        (r === "perfect" && s.working > 0 && s.absent === 0) ||
        (r === "missed" && s.absent > 0) ||
        (r === "eligible" && s.working > 0) ||
        r === s.risk) &&
      (!$("#intervention")?.value ||
        s.interventionStatus === $("#intervention").value) &&
      matchesPattern(s, {
        period: $("#period")?.value,
        pattern: $("#pattern")?.value,
        date: $("#absence-date")?.value,
      }),
  );
  rows.sort(
    (a, b) =>
      (a.percent == null) - (b.percent == null) ||
      String(a.name).localeCompare(String(b.name)),
  );
  state.rows = rows;
  if (state.grid) {
    state.grid.setGridOption("rowData", rows);
    return;
  }
  state.grid = createGrid($("#student-grid"), {
    theme: "legacy",
    rowData: rows,
    columnDefs: [
      {
        field: "name",
        headerName: "Student",
        minWidth: 180,
        cellRenderer: (p) => {
          const b = document.createElement("button");
          b.textContent = p.value || p.data.id;
          b.onclick = () => studentDetail(p.data.id);
          return b;
        },
      },
      { field: "AdmnNo", headerName: "Admission no.", hide: true },
      { field: "id", headerName: "Student ID", hide: true },
      {
        field: "Course",
        headerName: "Class & Section",
        minWidth: 115,
        valueGetter: (p) => `${p.data.Course} · ${p.data.Section}`,
      },
      { field: "Section", headerName: "Section", minWidth: 85, hide: true },
      {
        field: "percent",
        headerName: "Attendance %",
        minWidth: 160,
        valueFormatter: (p) => pct(p.value),
        cellRenderer: (p) => {
          const element = document.createElement("div");
          element.className = "attendance-cell";
          const track = document.createElement("span");
          track.className = "mini-track";
          const fill = document.createElement("span");
          fill.style.width = (p.value ?? 0) + "%";
          fill.style.background =
            p.value == null
              ? "#b6c5df"
              : p.value >= m.thresholds.watch
                ? "#16bc78"
                : p.value >= m.thresholds.critical
                  ? "#ffbf3e"
                  : "#ff6579";
          track.append(fill);
          element.append(track, document.createTextNode(pct(p.value)));
          return element;
        },
      },
      {
        field: "working",
        headerName: m.period ? "Recorded periods" : "Recorded days",
      },
      { field: "present", headerName: "Present", hide: true },
      { field: "absent", headerName: "Missed" },
      {
        field: "maxConsecutive",
        headerName: "Consecutive missed periods",
        hide: !m.period,
      },
      { field: "last", headerName: "Last saved class date" },
      {
        field: "risk",
        headerName: "Risk",
        cellRenderer: (p) => workflows.badge(p.value),
      },
      {
        field: "interventionStatus",
        headerName: "Intervention",
        cellRenderer: (p) => workflows.badge(p.value),
      },
    ],
    defaultColDef: {
      sortable: true,
      resizable: true,
      filter: true,
      floatingFilter: true,
      minWidth: 115,
      flex: 1,
    },
    rowSelection: { mode: "multiRow" },
    pagination: true,
    paginationPageSize: 25,
    paginationPageSizeSelector: [25, 50, 100],
    getRowId: (p) => JSON.stringify([p.data.id, p.data.Course, p.data.Section]),
    overlayNoRowsTemplate: "No recorded students match these filters.",
  });
}
function studentDetail(id) {
  const s = state.model.students.find((s) => s.id === id);
  if (!s) return;
  showDialog(
    `<h2>${esc(s.name)}</h2><p>${esc(s.id)} · ${esc(s.Course)} / ${esc(s.Section)}</p><h3>${pct(s.percent)} attendance · ${esc(s.risk)}</h3><p>${num(s.present)} present / ${num(s.working)} recorded eligible units · ${num(s.absent)} missed.</p>${
      state.model.period
        ? `<h3>Saved period matrix</h3><div style="overflow:auto"><table class="details-table"><thead><tr><th>Date</th>${PERIODS.slice(
            0,
            Math.max(0, ...s.saved.map((d) => Number(d.Hours))),
          )
            .map((p) => `<th>${p}</th>`)
            .join("")}</tr></thead><tbody>${s.saved
            .slice()
            .sort((a, b) => b.On_Date.localeCompare(a.On_Date))
            .map(
              (d) =>
                `<tr><th>${esc(d.On_Date)}</th>${PERIODS.slice(
                  0,
                  Math.max(0, ...s.saved.map((d) => Number(d.Hours))),
                )
                  .map(
                    (p, i) =>
                      `<td>${!(d.eligible_periods || PERIODS.slice(0, Number(d.Hours))).includes(p) ? "—" : s.details.find((v) => v.date === d.On_Date)?.absent_periods?.includes(p) ? "Absent" : "Present"}</td>`,
                  )
                  .join("")}</tr>`,
            )
            .join("")}</tbody></table></div>`
        : `<h3>Monthly day totals</h3><table class="details-table"><tr><th>Month</th><th>Present</th><th>Working</th></tr>${Object.entries(
            s.months || {},
          )
            .filter(
              ([key]) =>
                !state.applied.month ||
                Number(key.slice(5)) === Number(state.applied.month),
            )
            .map(
              ([k, v]) =>
                `<tr><td>${esc(k)}</td><td>${v.recorded === false ? "Unrecorded" : num(v.present)}</td><td>${num(v.working)}</td></tr>`,
            )
            .join("")}</table>`
    }<p>Teacher history, leave reasons and parent communication are not available in this source. Follow-ups and corrections below use audited workflows.</p><a href="AttendanceAnalysis.html">Open attendance workspace →</a>`,
  );
  const subjectMap =
    state.snapshot.subject_labels?.find(
      (row) => row.course === s.Course && row.section === s.Section,
    )?.periods || {};
  const subjects = Object.entries(subjectMap).filter(
    ([period, name]) => name && name !== period,
  );
  if (subjects.length) {
    const section = document.createElement("section");
    section.innerHTML =
      '<h3>Current subject labels</h3><p>Current configuration only; historical subject assignments are not implied.</p><table class="details-table"><tr><th>Period</th><th>Subject</th></tr>' +
      subjects
        .map(
          ([period, name]) =>
            "<tr><td>" + esc(period) + "</td><td>" + esc(name) + "</td></tr>",
        )
        .join("") +
      "</table>";
    $("#detail-content").append(section);
  }
  workflows.studentActions(s);
}
async function renderAudit() {
  return workflows.renderAudit();
}
async function download(rows) {
  if (!rows.length) {
    $("#status").textContent = "No rows selected or available for export.";
    return;
  }
  const safe = rows.map((s) =>
    state.tab === "audit"
      ? Object.fromEntries(
          Object.entries(s).filter(([key]) => key !== "fingerprint"),
        )
      : {
          student: s.name,
          id: s.id,
          class: s.Course,
          section: s.Section,
          attendance: s.percent,
          recorded: s.working,
          present: s.present,
          absent: s.absent,
          risk: s.risk,
        },
  );
  if ($("#export-format").value === "xlsx") {
    try {
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(
        safe.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([k, v]) => [
              k,
              typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" + v : v,
            ]),
          ),
        ),
      );
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Attendance");
      XLSX.writeFile(book, "attendance-" + state.tab + ".xlsx");
    } catch (error) {
      $("#status").textContent = "Excel export failed: " + error.message;
    }
    return;
  }
  const blob = new Blob(["\ufeff" + safeCsv(safe)], {
      type: "text/csv;charset=utf-8;",
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "attendance-" + state.tab + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("#export").onclick = () => {
  const rows = [];
  if (state.grid)
    state.grid.forEachNodeAfterFilterAndSort((n) => rows.push(n.data));
  download(state.grid ? rows : state.model?.students || []);
};
function sections() {
  const current = form.elements.course.value;
  form.elements.section.innerHTML =
    '<option value="">All sections</option>' +
    [
      ...new Set(
        (current
          ? state.meta.sections?.[current] || []
          : Object.values(state.meta.sections || {}).flat()
        ).map((s) =>
          typeof s === "string" ? s : s.Section || s.section || "",
        ),
      ),
    ]
      .filter(Boolean)
      .map((s) => `<option>${esc(s)}</option>`)
      .join("");
}
form.elements.course.onchange = sections;
async function load() {
  const request = ++state.request;
  destroy();
  state.model = null;
  $("#view").innerHTML =
    '<div class="loading" aria-label="Loading attendance"></div>';
  $("#kpis").innerHTML = "";
  $("#status").textContent = "";
  const f = fields();
  if (f.from_date && f.to_date && f.from_date > f.to_date) {
    $("#view").innerHTML = empty("Choose a start date before the end date.");
    return;
  }
  state.applied = f;
  const params = new URLSearchParams({
    academic_year: f.academic_year,
    analysis_mode: f.mode,
    start_month: 6,
  });
  for (const k of ["course", "section", "month", "from_date", "to_date"])
    if (f[k]) params.set(k, f[k]);
  try {
    const result = await apiClient.get(
      "/student-attendance/intelligence/snapshot?" + params,
    );
    if (request !== state.request) return;
    state.snapshot = result;
    state.thresholds = result.thresholds || state.thresholds;
    state.model = buildModel(result, f, state.thresholds);
    state.auditPage = 1;
    $("#scope").textContent =
      `${f.academic_year} · ${f.course || "All classes"} · ${f.section || "All sections"} · ${result.attendance_mode === "period_wise" ? "Saved period register" : "Monthly day totals"} · Updated ${new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`;
    $("#status").textContent = !state.model.working
      ? "No usable saved attendance in this scope."
      : "";
    $("#policy").textContent =
      "Calculation policy" +
      (result.data_quality?.length
        ? " · " +
          result.data_quality.length +
          " note" +
          (result.data_quality.length === 1 ? "" : "s")
        : "");
    render();
  } catch (e) {
    if (request !== state.request) return;
    $("#view").innerHTML = card(
      "Attendance unavailable",
      `<p>${esc(e.message || "Unable to load attendance")}</p><button id="retry">Retry</button>`,
    );
    $("#retry").onclick = load;
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  load();
};
$("#refresh").onclick = load;
$("#reset").onclick = () => {
  form.reset();
  form.elements.academic_year.value = state.defaultYear;
  form.elements.mode.value = state.meta.attendance_mode || "period_wise";
  sections();
  load();
};
$("#theme").onclick = () => {
  const dark = document.body.classList.toggle("ai-dark");
  document.body.classList.toggle("theme-light", !dark);
  document.body.classList.toggle("home-dark-mode", dark);
  render();
};
$("#tabs").onclick = (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) {
    state.tab = b.dataset.tab;
    render();
  }
};
$("#tabs").onkeydown = (e) => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  let i = tabs.findIndex((t) => t[0] === state.tab);
  i =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? tabs.length - 1
        : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  state.tab = tabs[i][0];
  render();
  $("#tab-" + state.tab).focus();
};
function restoreFilters(values) {
  for (const key of [
    "academic_year",
    "mode",
    "course",
    "month",
    "from_date",
    "to_date",
  ])
    if (values[key] != null) form.elements[key].value = values[key];
  sections();
  if (values.section != null) form.elements.section.value = values.section;
}
const preferenceKey = () =>
  `attendance-intelligence:${location.host}:${state.user?.tenant_id || state.user?.school_id || ""}:${state.user?.username || ""}:filters`;
$("#save-filters").onclick = () => {
  try {
    localStorage.setItem(preferenceKey(), JSON.stringify(fields()));
    $("#status").textContent = "Filters saved for this account on this device.";
  } catch {
    $("#status").textContent = "Browser storage is unavailable.";
  }
};
$("#load-filters").onclick = async () => {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey()) || "null");
    if (saved) {
      await loadMeta(saved.academic_year);
      restoreFilters(saved);
      load();
    } else $("#status").textContent = "No saved filters for this account.";
  } catch (error) {
    $("#status").textContent = "Unable to restore filters: " + error.message;
  }
};
$("#administration").onclick = () => workflows.administration();
async function loadMeta(year = "") {
  const metaSequence = (state.metaSequence || 0) + 1;
  state.metaSequence = metaSequence;
  const meta = await apiClient.get(
    "/student-attendance/intelligence/meta" +
      (year ? "?academic_year=" + encodeURIComponent(year) : ""),
  );
  if (metaSequence !== state.metaSequence) return state.meta;
  state.meta = meta;
  form.elements.course.innerHTML =
    '<option value="">All classes</option>' +
    (meta.courses || []).map((c) => `<option>${esc(c)}</option>`).join("");
  sections();
  return meta;
}
form.elements.academic_year.onchange = async () => {
  try {
    await loadMeta(form.elements.academic_year.value);
  } catch (error) {
    $("#status").textContent = error.message;
  }
};
async function init() {
  try {
    const [meta, profile, user] = await Promise.all([
      loadMeta(),
      getSchoolProfileCached(),
      getSessionUserCached(),
    ]);
    state.user = user || {};
    state.defaultYear = meta.academic_year;
    state.thresholds = meta.thresholds || state.thresholds;
    styleSchoolBrands(profile);
    $("#administration").hidden = !meta.can_administer;
    form.elements.academic_year.innerHTML = [
      ...new Set([meta.academic_year, ...(meta.academic_years || [])]),
    ]
      .filter(Boolean)
      .map((y) => `<option>${esc(y)}</option>`)
      .join("");
    form.elements.month.innerHTML =
      '<option value="">Whole session</option>' +
      Array.from(
        { length: 12 },
        (_, i) =>
          `<option value="${i + 1}">${new Date(2020, i, 1).toLocaleString("en", { month: "long" })}</option>`,
      ).join("");
    form.elements.mode.value = meta.attendance_mode || "period_wise";
    const params = new URL(location).searchParams;
    if (tabs.some((t) => t[0] === params.get("tab")))
      state.tab = params.get("tab");
    const requested = Object.fromEntries(params);
    if (
      requested.academic_year &&
      requested.academic_year !== meta.academic_year
    )
      await loadMeta(requested.academic_year);
    restoreFilters(requested);
    if (!meta.workflow_ready) {
      $("#view").innerHTML = card(
        "Attendance workflow setup",
        `<p>${meta.can_administer ? "Initialize additive workflow storage before using this dashboard. Existing attendance remains in its current tables." : "Ask an administrator to initialize workflows and grant your class access."}</p>${meta.can_administer ? '<button id="setup" class="primary">Initialize attendance workflows</button>' : ""}`,
      );
      $("#administration").hidden = true;
      if ($("#setup"))
        $("#setup").onclick = async () => {
          if (await workflows.setup()) await init();
        };
      return;
    }
    await load();
  } catch (error) {
    $("#status").textContent =
      "Unable to load attendance configuration: " + error.message;
    $("#view").innerHTML =
      '<button id="init-retry">Retry configuration</button>';
    $("#init-retry").onclick = init;
  }
}
init();
