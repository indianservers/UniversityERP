/** Reference-inspired dashboard views; all figures come from the shared model. */
export function dashboardViews({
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
}) {
  const $ = (selector) => document.querySelector(selector);
  const chartCard = (title, id, description = "") =>
    card(
      title,
      `${description ? `<p>${esc(description)}</p>` : ""}<div class="chart"><canvas id="${id}" role="img" aria-label="${esc(title)}"></canvas></div>`,
    );
  const riskChart = (id = "riskChart") => {
    const labels = ["Regular", "Watchlist", "At risk", "Critical"];
    chart(
      id,
      "doughnut",
      labels,
      labels.map(
        (r) => state.model.eligible.filter((s) => s.risk === r).length,
      ),
      ["#00bf7a", "#ffcc3d", "#ff963d", "#ff5069"],
    );
  };
  const trend = () => {
    const months = state.model.months.filter((month) => month.working > 0);
    chart(
      "trend",
      "line",
      months.map((v) => v.label),
      months.map((v) => v.percent),
    );
  };
  const periods = () =>
    chart(
      "periods",
      "bar",
      state.model.periods.map((v) => v.label),
      state.model.periods.map((v) => v.percent),
      state.model.periods.map((p) =>
        state.model.percent - p.percent >= 5 ? "#ff627f" : "#19a3ff",
      ),
    );
  function studentList(rows) {
    return rows.length
      ? rows
          .slice()
          .sort((a, b) => a.percent - b.percent)
          .slice(0, 4)
          .map(
            (student) =>
              `<button class="student-item" data-student="${esc(student.id)}"><span class="student-avatar">${esc(
                student.name
                  ?.split(/\s+/)
                  .map((v) => v[0])
                  .slice(0, 2)
                  .join(""),
              )}</span><span><strong>${esc(student.name)}</strong><small>${esc(student.Course)} · ${esc(student.Section)} · ${pct(student.percent)}</small></span><b class="badge ${student.risk === "Critical" ? "critical" : "watchlist"}">${esc(student.risk)}</b><i class="ph ph-caret-right"></i></button>`,
          )
          .join("")
      : empty("No students require intervention in this scope.");
  }
  function priorities() {
    const m = state.model;
    return `<ol class="priorities"><li><button data-evidence="attention">Follow up with ${m.atRisk.length} at-risk students <b class="badge critical">High</b></button></li><li><button data-evidence="repeat">Review ${m.repeated.length} repeated-period patterns <b class="badge watchlist">Medium</b></button></li><li><button data-evidence="deteriorating">Inspect ${m.deteriorating.length} deteriorating cases <b class="badge watchlist">Medium</b></button></li><li><button data-open-audit>Review submissions and corrections <b class="badge regular">Review</b></button></li></ol>`;
  }
  function periodHeat() {
    const m = state.model;
    if (!m.period) return empty("Period matrices require the period register.");
    return `<div class="table-scroll"><table class="heat"><thead><tr><th>Class</th>${m.periods.map((p) => `<th>${p.label}</th>`).join("")}</tr></thead><tbody>${m.classes
      .map(
        (group, index) =>
          `<tr><th>${esc(group.course + " " + group.section)}</th>${m.periods
            .map((p) => {
              let working = 0,
                absent = 0;
              for (const student of group.students)
                for (const observation of student.observations)
                  if (observation.periods.includes(p.label)) {
                    working++;
                    absent += observation.absent.includes(p.label);
                  }
              const percent = working
                ? ((working - absent) / working) * 100
                : null;
              return `<td><button data-class="${index}" style="background:${percent == null ? "#e7edf5" : percent >= m.thresholds.regular ? "#a4edc0" : percent >= m.thresholds.watch ? "#e1efb8" : percent >= m.thresholds.critical ? "#ffe5a0" : "#ffb8b9"}" title="${working} recorded opportunities">${pct(percent)}</button></td>`;
            })
            .join("")}</tr>`,
      )
      .join("")}</tbody></table></div>`;
  }
  function bind() {
    bindEvidence();
    $("#view")
      .querySelectorAll("[data-open-audit]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            state.tab = "audit";
            state.onRender();
          }),
      );
  }
  function renderDashboard() {
    const m = state.model;
    if (state.tab === "overview") {
      $("#view").innerHTML =
        `<div class="overview-layout">${chartCard("Attendance Trend", "trend", "Monthly attendance · click a month to drill down")}${chartCard("Attendance Distribution", "distribution")}${card("Insights & Recommendations", insights(), false, "sparkle")}${card("Class-wise Attendance", `<div class="card-actions"><button id="class-order">Show lowest first</button></div><div id="class-bars">${bars([...m.classes].sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1)).slice(0, 5))}</div>`, false, "graduation-cap")}${m.period ? chartCard("Period-wise Attendance", "periods") : card("Monthly Day Totals", empty("Individual absence dates are not stored in this source."))}${card("Class & Section Heatmap", heat(), false, "calendar-blank")}</div>`;
      trend();
      chart(
        "distribution",
        "doughnut",
        ["Present", "Absent"],
        [m.present, m.absent],
        ["#00bd79", "#ff526f"],
      );
      if (m.period) periods();
      let lowest = false;
      $("#class-order").onclick = () => {
        lowest = !lowest;
        $("#class-order").textContent = lowest
          ? "Show highest first"
          : "Show lowest first";
        $("#class-bars").innerHTML = bars(
          [...m.classes]
            .sort((a, b) =>
              lowest
                ? (a.percent ?? 101) - (b.percent ?? 101)
                : (b.percent ?? -1) - (a.percent ?? -1),
            )
            .slice(0, 5),
        );
        bind();
      };
    } else if (state.tab === "intelligence") {
      $("#view").innerHTML =
        `<div class="layout intelligence-layout">${chartCard("Attendance Risk Segmentation", "riskChart")}${card("Students Requiring Intervention", studentList(m.atRisk), false, "target")}${card("Insights & Recommended Actions", insights(), false, "robot")}${card("Class & Section Risk Heatmap", heat(), false, "squares-four")}${m.period ? chartCard("Period-wise Anomaly Detection", "periods", "Periods 5+ percentage points below the weighted average are highlighted.") : card("Day Totals", empty("No period anomalies can be derived from monthly day totals."))}${card("Recommended Actions", priorities(), false, "target")}</div>`;
      riskChart();
      if (m.period) periods();
    } else if (state.tab === "analysis") {
      const sections = [...new Set(m.classes.map((g) => g.section))].map(
        (section) => {
          const groups = m.classes.filter((g) => g.section === section),
            working = groups.reduce((n, g) => n + g.working, 0),
            present = groups.reduce((n, g) => n + g.present, 0);
          return {
            label: section,
            percent: working ? (present / working) * 100 : null,
          };
        },
      );
      $("#view").innerHTML =
        `<div class="analysis-layout">${chartCard("Monthly Attendance Trend", "trend")}${chartCard("Class-wise Attendance Distribution", "classBands")}${chartCard("Section-wise Attendance", "sections")}${m.period ? chartCard("Weekday Attendance Pattern", "weekdays") : card("Weekday Attendance", empty("Monthly totals do not contain weekday observations."))}${card("Period-wise Attendance Heatmap", periodHeat(), false, "stack")}${card("Absence Reasons", `<div class="source-empty"><i class="ph ph-note"></i><strong>Reasons are not recorded</strong><p>Medical, leave and personal categories are not inferred from absence marks.</p></div>`)}${card("Late-arrival Pattern", `<div class="source-empty"><i class="ph ph-clock"></i><strong>No arrival-time source</strong><p>Attendance marks contain no trustworthy arrival timestamps.</p></div>`)}${card("Evidence & Calculation Scope", `<p>${esc(state.snapshot.attendance_basis || "Recorded attendance only.")}</p><p>Enrollment dates and explicit calendar exclusions apply to period records. Deterioration compares equal counts of saved dates. Historical transfers remain unknown.</p>`, false, "shield-check")}${card("Insights & Recommendations", priorities(), false, "sparkle")}</div>`;
      trend();
      const bands = [
        "≥ " + m.thresholds.regular + "%",
        m.thresholds.watch + "–" + m.thresholds.regular + "%",
        m.thresholds.critical + "–" + m.thresholds.watch + "%",
        "< " + m.thresholds.critical + "%",
      ];
      const counts = [0, 0, 0, 0];
      m.classes
        .filter((g) => g.percent != null)
        .forEach(
          (g) =>
            counts[
              g.percent >= m.thresholds.regular
                ? 0
                : g.percent >= m.thresholds.watch
                  ? 1
                  : g.percent >= m.thresholds.critical
                    ? 2
                    : 3
            ]++,
        );
      chart("classBands", "doughnut", bands, counts, [
        "#00bf7a",
        "#198fff",
        "#ffcc3d",
        "#ff627f",
      ]);
      chart(
        "sections",
        "bar",
        sections.map((v) => v.label),
        sections.map((v) => v.percent),
      );
      if (m.period)
        chart(
          "weekdays",
          "bar",
          m.weekdays.map((v) => v.label),
          m.weekdays.map((v) => v.percent),
        );
    } else return false;
    bind();
    return true;
  }
  function studentIntro() {
    const m = state.model;
    return `<div class="student-intelligence-layout">${chartCard("Student Risk Segmentation", "studentRisk")}${card("Early-warning Alerts", `<button class="insight" data-evidence="repeat"><strong>${num(m.repeated.length)} repeated-period patterns</strong>Same period missed on two or more recorded dates.</button><button class="insight danger" data-evidence="deteriorating"><strong>${num(m.deteriorating.length)} deteriorating cases</strong>Fall of 5+ percentage points across equal counts of recorded dates.</button>`, false, "warning")}${card("Priority Intervention List", studentList(m.atRisk), false, "target")}</div>`;
  }
  function studentMetrics() {
    const m = state.model,
      items = [
        [
          "Students Needing Attention",
          num(m.atRisk.length),
          `${pct(m.eligible.length ? (m.atRisk.length / m.eligible.length) * 100 : null)} of eligible students`,
          "shield-warning",
          "#f34a70",
          "attention",
        ],
        [
          "Good Attendance",
          num(m.eligible.filter((s) => s.risk === "Regular").length),
          `At least ${m.thresholds.regular}%`,
          "check-circle",
          "#00ae6f",
          "Regular",
        ],
        [
          "Moderate Risk",
          num(
            m.eligible.filter((s) => ["Watchlist", "At risk"].includes(s.risk))
              .length,
          ),
          "Review recorded attendance",
          "warning",
          "#eda30a",
          "attention",
        ],
        [
          "Critical Attendance",
          num(m.critical.length),
          `Below ${m.thresholds.critical}%`,
          "warning-octagon",
          "#f3486c",
          "critical",
        ],
        [
          "Intervention Progress",
          pct(
            m.atRisk.length
              ? (m.completed.length / m.atRisk.length) * 100
              : null,
          ),
          `${m.completed.length} of ${m.atRisk.length} at-risk cases completed`,
          "target",
          "#00accb",
          "attention",
        ],
      ];
    $("#kpis").classList.add("student-kpis");
    $("#kpis").innerHTML = items
      .map(
        ([title, value, sub, icon, tint, action]) =>
          `<button class="kpi" style="--tint:${tint}" data-evidence="${action}"><i class="ph ph-${icon}"></i><div>${title}<strong>${value}</strong><small>${esc(sub)}</small></div></button>`,
      )
      .join("");
    $("#kpis")
      .querySelectorAll("[data-evidence]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            state.tab = "students";
            state.studentFilters = { risk: b.dataset.evidence };
            state.onRender();
          }),
      );
  }
  return {
    renderDashboard,
    studentIntro,
    studentMetrics,
    studentCharts() {
      riskChart("studentRisk");
      bind();
    },
  };
}
