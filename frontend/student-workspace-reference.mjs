import { recentStudentActivity } from "./student-recent-activity.mjs";
import { apiClient } from "./common/common.js";
import { profileAvailability } from "./student-360-domain.mjs";
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const currency = (v) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(v);
const date = (v) => {
  if (!v) return "Not available";
  const d = new Date(String(v).replace(" ", "T"));
  return Number.isNaN(+d)
    ? String(v)
    : new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(d);
};
export function installReferenceComponents({ tab, cache }) {
  document.body.classList.add("student-reference");
  document.body.id = "student-reference-root";
  // Keep the existing navigation untouched; match the content region of both references.
  $(".sw-directory-layout>div").prepend($(".sw-summary"));
  $(".sw-summary").children[0].querySelector("span").childNodes[0].textContent =
    "Total students";
  const summary = $(".sw-summary");
  summary.children[1].querySelector("i").className = "ph ph-calendar-check";
  summary.children[1].querySelector("span").childNodes[0].textContent =
    "Present today";
  summary.children[2].querySelector("i").className = "ph ph-warning";
  summary.children[2].querySelector("span").childNodes[0].textContent =
    "Needs attention";
  summary.children[3].querySelector("i").className = "ph ph-coins";
  summary.children[3].querySelector("span").childNodes[0].textContent =
    "Pending fees";
  $("#sw-more").innerHTML = '<i class="ph ph-funnel"></i> More filters';
  $(".sw-table-card thead tr").lastElementChild.insertAdjacentHTML(
    "beforebegin",
    '<th class="sw-fee-status-heading">Status</th>',
  );
  $("#sw-sort").textContent = "Student ⌃";
  const tableActions = document.createElement("div");
  tableActions.className = "sw-table-actions";
  tableActions.innerHTML =
    '<div class="sw-view-switch" role="group" aria-label="Directory layout"><button type="button" class="active" aria-pressed="true" data-directory-view="list" aria-label="List view"><i class="ph ph-list-bullets"></i></button><button type="button" aria-pressed="false" data-directory-view="grid" aria-label="Grid view"><i class="ph ph-squares-four"></i></button></div>';
  $("#sw-csv").before(tableActions);
  tableActions.append($("#sw-csv"));
  tableActions.querySelectorAll("[data-directory-view]").forEach(
    (b) =>
      (b.onclick = () => {
        const grid = b.dataset.directoryView === "grid";
        $(".sw-table-card").classList.toggle("sw-grid-view", grid);
        tableActions.querySelectorAll("[data-directory-view]").forEach((x) => {
          x.classList.toggle("active", x === b);
          x.setAttribute("aria-pressed", String(x === b));
        });
      }),
  );
  // Photo, name/status and actions share the same compact header as the reference.
  const title = document.createElement("div");
  title.className = "sw-identity-title";
  $(".hero-copy").prepend(title);
  title.append($("#snap-name"), $("#sw-status"));
  const completion = $("#profile-completeness-card");
  $("#profile-snapshot").append(completion);
  completion.insertAdjacentHTML(
    "afterbegin",
    '<span class="sw-completion-caption">Profile completion</span><strong id="sw-completion-percent">—</strong>',
  );
  completion.insertAdjacentHTML(
    "beforeend",
    '<span class="sw-completion-link">Complete profile →</span>',
  );
  const more = document.createElement("details");
  more.className = "sw-profile-more";
  more.innerHTML =
    '<summary aria-label="More student actions">•••</summary><div><a id="sw-edit-profile">Edit student profile</a><button data-sw-tab="tab-personal">Review missing fields</button></div>';
  $(".profile-hero-actions").append(more);
  const primaryTabs = [
    "tab-overview",
    "tab-personal",
    "tab-attendance",
    "tab-marks",
    "tab-finance",
    "tab-health",
    "tab-discipline",
  ];
  const labels = {
    "tab-personal": "Profile",
    "tab-attendance": "Attendance",
    "tab-finance": "Finance",
    "tab-health": "Health",
  };
  for (const id of primaryTabs) {
    const b = $(`[data-tab="${id}"]`);
    if (labels[id]) b.textContent = labels[id];
    $(".neo-tabs").append(b);
  }
  const moreTabs = document.createElement("details");
  moreTabs.className = "sw-tab-overflow";
  moreTabs.innerHTML =
    '<summary>More <i class="ph ph-caret-down"></i></summary><div></div>';
  for (const b of [...$(".neo-tabs").querySelectorAll(".tab-link")])
    if (!primaryTabs.includes(b.dataset.tab))
      moreTabs.lastElementChild.append(b);
  $(".neo-tabs").append(moreTabs);
  $(".neo-tabs").addEventListener("keydown", (e) => {
    if (e.target.matches("summary") && e.key === "Escape")
      moreTabs.open = false;
  });
  $(".neo-tabs").addEventListener("click", (e) => {
    if (e.target.closest(".tab-link")) moreTabs.open = false;
  });
  const metricIcons = ["calendar-blank", "chart-bar", "coins", "heart"];
  [...$(".student-intelligence-grid").children]
    .filter((n) => !n.hidden)
    .forEach((n, i) =>
      n.insertAdjacentHTML(
        "afterbegin",
        `<i class="ph ph-${metricIcons[i]} sw-insight-icon"></i>`,
      ),
    );
  const wellbeing = $("#sw-record-state").parentElement;
  wellbeing.querySelector("span").textContent = "Student wellbeing";
  $("#sw-record-state").textContent = "Not available";
  const alerts = document.createElement("div");
  alerts.className = "sw-reference-alert";
  alerts.hidden = true;
  $(".student-alerts-panel").append(alerts);
  $(
    ".sw-overview-left>.sw-card:first-child .sw-card-title",
  ).lastElementChild.remove();
  $(".sw-overview-left>.sw-card:first-child .sw-card-title").insertAdjacentHTML(
    "beforeend",
    '<select id="sw-exam-comparison" aria-label="Exam comparison"><option>Choose exams</option></select>',
  );
  $("#sw-exam-comparison").onchange = () => renderChart(lastReports);
  $(".sw-overview-left>.sw-card:first-child .sw-card-title").insertAdjacentHTML(
    "afterend",
    '<p id="sw-progress-change"></p>',
  );
  const pager = $(".sw-pagination>div");
  const firstPage = document.createElement("button"),
    lastPage = document.createElement("button");
  firstPage.textContent = "«";
  lastPage.textContent = "»";
  firstPage.setAttribute("aria-label", "First page");
  lastPage.setAttribute("aria-label", "Last page");
  pager.prepend(firstPage);
  pager.append(lastPage);
  document.addEventListener("workspace:directory-rendered", (e) => {
    const current = e.detail.page,
      pages = Math.max(1, Math.ceil(e.detail.rows.length / 8));
    firstPage.disabled = current === 1;
    lastPage.disabled = current === pages;
    firstPage.onclick = () => {
      for (let i = 1; i < current; i++) $("#sw-prev").click();
    };
    lastPage.onclick = () => {
      for (let i = current; i < pages; i++) $("#sw-next").click();
    };
    pager.querySelectorAll("[data-reference-page]").forEach((n) => n.remove());
    for (
      let i = Math.max(1, current - 2);
      i <= Math.min(pages, current + 3);
      i++
    ) {
      if (i === current) continue;
      const b = document.createElement("button");
      b.dataset.referencePage = String(i);
      b.textContent = String(i);
      b.setAttribute("aria-label", `Page ${i}`);
      b.onclick = () => {
        for (let n = 0; n < Math.abs(i - current); n++)
          $(i > current ? "#sw-next" : "#sw-prev").click();
      };
      if (i < current) $("#sw-page").before(b);
      else $("#sw-next").before(b);
    }
  });
  const inflight = new Map();
  let directoryVersion = 0,
    lastReports = [],
    lastProfile = {};
  function fee(profile) {
    if (!profileAvailability(profile).feesKnown) return null;
    const balance = Math.max(0, Number(profile.fees_summary?.balance || 0));
    const today = new Date();
    const overdue = (profile.fee_structures || []).some((r) => {
      const due = r.Due_Date || r.DueDate || r.due_date;
      const remaining = r.pending ?? r.Pending ?? r.balance ?? r.Balance;
      return due && Number(remaining) > 0 && new Date(due) < today;
    });
    return {
      balance,
      label: balance === 0 ? "Paid" : overdue ? "Overdue" : "Due",
    };
  }
  function decorateRow(tr, profile) {
    if (!tr?.isConnected) return;
    const a = profileAvailability(profile),
      f = fee(profile);
    const cells = tr.cells;
    if (cells.length === 7) {
      const status = document.createElement("td");
      status.className = "sw-fee-status-cell";
      tr.insertBefore(status, cells[6]);
    }
    tr.querySelector(".sw-student-cell small")?.classList.add(
      "sw-student-record-status",
    );
    if (a.attendanceKnown) {
      const percent = Number(profile.attendance.percentage);
      cells[4].innerHTML = `<span>${esc(percent)}%</span><div class="sw-attendance-track"><span style="width:${Math.min(100, Math.max(0, percent))}%;background:${percent < 90 ? "#f4c542" : "#26964f"}"></span></div>`;
    } else cells[4].textContent = "—";
    cells[5].textContent = f ? currency(f.balance) : "—";
    cells[6].innerHTML = f
      ? `<span class="sw-fee-badge ${f.label.toLowerCase()}"><span></span>${f.label}</span>`
      : '<span class="sw-unknown">Not available</span>';
    const contact = cells[3].querySelector("small");
    if (contact && !contact.querySelector("i"))
      contact.insertAdjacentHTML("afterbegin", '<i class="ph ph-phone"></i> ');
  }
  document.addEventListener("workspace:directory-rendered", (e) => {
    const version = ++directoryVersion;
    $("#sw-classes").textContent = "—";
    $("#sw-contacts").textContent = "—";
    $("#sw-summary-year").textContent = "—";
    summary.children[1].title =
      "Today’s attendance is not provided by the directory API.";
    summary.children[2].title =
      "An attention total is not provided by the directory API.";
    const all = e.detail.rows,
      complete =
        all.length > 0 &&
        all.every(
          (r) =>
            cache.has(String(r.Stud_ID)) &&
            profileAvailability(cache.get(String(r.Stud_ID))).feesKnown,
        );
    if (complete)
      $("#sw-summary-year").textContent = currency(
        all.reduce(
          (total, r) =>
            total +
            Math.max(
              0,
              Number(cache.get(String(r.Stud_ID)).fees_summary?.balance || 0),
            ),
          0,
        ),
      );
    for (const tr of $("#sw-rows").querySelectorAll("tr[data-id]")) {
      const id = tr.dataset.id;
      decorateRow(tr, cache.get(id) || {});
      if (cache.has(id)) continue;
      if (!inflight.has(id))
        inflight.set(
          id,
          apiClient
            .get("/studentDetailedView/profile/" + encodeURIComponent(id))
            .then((result) => {
              if (result.status === "success" && result.data)
                cache.set(id, result.data);
              return result.data;
            })
            .catch(() => null)
            .finally(() => inflight.delete(id)),
        );
      inflight.get(id).then((profile) => {
        if (profile && directoryVersion === version) decorateRow(tr, profile);
      });
    }
  });
  // The older year updater also writes this element; it must remain a fee metric.
  new MutationObserver(() => {
    const el = $("#sw-summary-year");
    if (/^\d{4}[-–]\d{4}$/.test(el.textContent)) el.textContent = "—";
  }).observe($("#sw-summary-year"), { childList: true });
  function renderActivity(profile, reports = []) {
    const records = recentStudentActivity(profile, reports);
    const html =
      records
        .sort((a, b) => (Date.parse(b.when) || 0) - (Date.parse(a.when) || 0))
        .slice(0, 6)
        .map(
          (r) =>
            `<div class="sw-reference-activity"><span class="sw-activity-point"></span><span class="sw-activity-icon ${r.kind}"><i class="ph ph-${r.icon}"></i></span><div><strong>${esc(r.title)}</strong><small>${esc(r.detail)}</small></div><time>${r.when ? esc(date(r.when)) : "Date not recorded"}</time></div>`,
        )
        .join("") || '<p class="sw-muted">No recent activity recorded.</p>';
    $("#sw-activity").innerHTML = html;
  }
  function renderChart(reports) {
    const pts = reports.filter(
      (r) =>
        r.student_percentage != null &&
        Number(r.total_max) > 0 &&
        Number.isFinite(Number(r.student_percentage)),
    );
    if (!pts.length) return;
    const select = $("#sw-exam-comparison"),
      old = select.value,
      choices =
        pts.length > 1
          ? pts.slice(1).map((p, i) => ({
              label: `Exam: ${pts[i].exam} → ${p.exam}`,
              index: i,
            }))
          : [{ label: `Exam: ${pts[0].exam}`, index: 0 }];
    select.innerHTML = choices
      .map((c) => `<option value="${c.index}">${esc(c.label)}</option>`)
      .join("");
    if ([...select.options].some((o) => o.value === old)) select.value = old;
    const i = Number(select.value) || 0,
      shown = pts.length > 1 ? [pts[i], pts[i + 1]] : [pts[0]],
      min = Math.max(
        0,
        Math.min(
          50,
          Math.floor(
            Math.min(...shown.map((p) => Number(p.student_percentage))) / 10,
          ) * 10,
        ),
      );
    const delta =
      shown.length > 1
        ? Number(shown[1].student_percentage) -
          Number(shown[0].student_percentage)
        : null;
    $("#sw-progress-change").textContent =
      delta == null
        ? "Recorded exam percentage"
        : `${delta >= 0 ? "+" : ""}${Number(delta.toFixed(1))} percentage points across ${shown.length} exams`;
    $("#sw-progress-change").classList.toggle("negative", delta < 0);
    const y = (v) => 142 - ((v - min) / (100 - min)) * 122;
    const coords = shown.map((p, j) => [
      shown.length === 1 ? 380 : j === 0 ? 124 : 665,
      y(Number(p.student_percentage)),
    ]);
    const ticks = Array.from(
      { length: (100 - min) / 10 + 1 },
      (_, j) => min + j * 10,
    );
    $("#sw-progress").innerHTML =
      `<svg preserveAspectRatio="none" viewBox="0 0 740 180" role="img" aria-label="Academic progress by selected exam"><defs><linearGradient id="sw-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#e7d9ff" stop-opacity=".85"/><stop offset="100%" stop-color="#f6f0ff" stop-opacity=".6"/></linearGradient></defs>${ticks.map((v) => `<text x="38" y="${y(v) + 4}" text-anchor="end">${v}%</text><line x1="50" x2="730" y1="${y(v)}" y2="${y(v)}" stroke="#e3deed"/>`).join("")}<line x1="50" x2="50" y1="20" y2="142" stroke="#c7bfd6"/><polygon points="${coords[0][0]},142 ${coords.map((p) => p.join(",")).join(" ")} ${coords.at(-1)[0]},142" fill="url(#sw-chart-fill)"/><polyline points="${coords.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#4b17c1" stroke-width="2"/>${coords.map(([x, yy], j) => `<rect x="${x - 31}" y="${yy - 37}" width="62" height="27" rx="6" fill="#fff" stroke="#cfc2e8"/><text class="sw-chart-value" x="${x}" y="${yy - 19}" text-anchor="middle">${esc(shown[j].student_percentage)}%</text><circle cx="${x}" cy="${yy}" r="5" fill="#4b11bd"/><text x="${x}" y="160" text-anchor="middle">${esc(shown[j].exam)}</text>`).join("")}</svg><div class="sw-subjects">${(
        shown.at(-1).subjects || []
      )
        .filter(
          (s) =>
            s.student_mark != null &&
            Number(s.max_mark) > 0 &&
            Number.isFinite(Number(s.student_mark)),
        )
        .slice(0, 5)
        .map((s) => {
          const v = Math.max(
            0,
            Math.min(100, (Number(s.student_mark) / Number(s.max_mark)) * 100),
          );
          return `<div><strong>${esc(s.name)}</strong><span>${v.toFixed(0)}%</span><div class="sw-subject-track"><span style="width:${v}%"></span></div></div>`;
        })
        .join("")}</div>`;
  }
  document.addEventListener("student:profile", (e) => {
    moreTabs.open = false;
    lastProfile = e.detail.data;
    lastReports = [];
    const p = lastProfile.personal || {},
      id = e.detail.id;
    $("#snap-course").textContent =
      `Class ${p.Course || "—"}  ·  Section ${p.Section || "—"}${p.RollNo || p.Roll_No ? `  ·  Roll ${p.RollNo || p.Roll_No}` : ""}`;
    $("#snap-roll").textContent =
      `Admission: ${p.AdmnNo || "Not available"}${String(p.AdmnNo) !== String(id) ? ` · ID: ${id}` : ""}`;
    $("#sw-edit-profile").href =
      "editStudent.html?stud_id=" + encodeURIComponent(id);
    $("#sw-completion-percent").textContent =
      $("#profile-completeness-label").textContent.match(/\d+%/)?.[0] || "—";
    $("#sw-snapshot")
      .querySelectorAll(".sw-detail-line")
      .forEach((line) => {
        if (["DOB", "Admission"].includes(line.firstElementChild.textContent)) {
          const val = line.lastElementChild.textContent;
          line.lastElementChild.textContent =
            val === "Not available" ? val : date(val);
        }
      });
    $("#sw-parents")
      .querySelectorAll(".sw-parent")
      .forEach((parent) => {
        parent.querySelector(".sw-avatar").innerHTML =
          '<i class="ph ph-user"></i>';
        parent.insertAdjacentHTML(
          "beforeend",
          '<button class="sw-parent-message" data-sw-tab="tab-connect" aria-label="Message parent"><i class="ph ph-chat-circle"></i></button>',
        );
      });
    const known = lastProfile.data_status?.complaints === "loaded";
    const records = lastProfile.complaints || lastProfile.discipline || [];
    $("#sw-record-state").textContent = known
      ? records.length
        ? `${records.length} recorded`
        : "No concerns"
      : "Not available";
    $("#sw-record-state").classList.toggle(
      "positive",
      known && !records.length,
    );
    wellbeing.querySelector("small").textContent = known
      ? "Based on discipline records"
      : "No wellbeing summary recorded";
    renderActivity(lastProfile);
    $("#sw-progress-change").textContent = "";
  });
  document.addEventListener("student:insights", (e) => {
    lastReports = e.detail.reports;
    const { risk, profile } = e.detail;
    lastProfile = profile;
    $("#intel-fee-score").textContent = risk.feesKnown
      ? currency(risk.feeBalance)
      : "Not available";
    alerts.hidden = !(risk.feesKnown && risk.feeBalance > 0);
    $(".student-alerts-panel").classList.toggle(
      "sw-has-reference-alert",
      !alerts.hidden,
    );
    if (!alerts.hidden) {
      alerts.innerHTML = `<i class="ph ph-warning-circle"></i><strong>Fee follow-up needed</strong><span>${currency(risk.feeBalance)} pending.</span><button data-sw-tab="tab-finance">Review fees →</button>`;
    }
    if (lastReports.length > 1) {
      const delta =
        Number(lastReports.at(-1).student_percentage) -
        Number(lastReports[0].student_percentage);
      $("#intel-marks-note").textContent =
        `${delta >= 0 ? "+" : ""}${Number(delta.toFixed(1))} pts vs previous`;
      $("#intel-marks-note").classList.toggle("positive", delta >= 0);
      $("#sw-brief").textContent =
        `${delta > 0 ? "Improvement in recent exams." : "Review recent exam results."} ${risk.feesKnown && risk.feeBalance > 0 ? "Discuss the fee plan and maintain a revision routine." : "Discuss progress and maintain a revision routine."}`;
    }
    renderChart(lastReports);
    renderActivity(profile, lastReports);
  });
  // Keep every original record alert available in Profile, outside the compact overview banner.
  const recordChecks = document.createElement("section");
  recordChecks.className = "sw-profile-alerts";
  recordChecks.innerHTML = "<h3>Record checks & follow-ups</h3>";
  recordChecks.append($("#student-smart-alerts"));
  $("#tab-personal").prepend(recordChecks);
  const decoratePreview = () => {
    const preview = $("#sw-preview");
    preview.querySelectorAll(".sw-preview-metrics>div").forEach((n, i) => {
      if (!n.querySelector("i"))
        n.insertAdjacentHTML(
          "afterbegin",
          `<i class="ph ph-${["calendar-blank", "chart-bar", "coins"][i]}"></i>`,
        );
    });
    preview.querySelectorAll("h3").forEach((h, i) => {
      if (!h.querySelector("i"))
        h.insertAdjacentHTML(
          "afterbegin",
          `<i class="ph ph-${i === 0 ? "clock" : "users"}"></i> `,
        );
    });
    const ps = preview.querySelectorAll(":scope>p");
    for (const [index, icon] of [
      [1, "phone"],
      [2, "envelope-simple"],
    ])
      if (ps[index] && !ps[index].querySelector("i"))
        ps[index].insertAdjacentHTML(
          "afterbegin",
          `<i class="ph ph-${icon}"></i> `,
        );
    const button = $("#sw-message");
    if (button && !button.querySelector("i"))
      button.insertAdjacentHTML(
        "afterbegin",
        '<i class="ph ph-chat-circle-dots"></i> ',
      );
  };
  new MutationObserver(decoratePreview).observe($("#sw-preview"), {
    childList: true,
    subtree: true,
  });
  // Existing event handlers and all profile sections stay in place.
}
