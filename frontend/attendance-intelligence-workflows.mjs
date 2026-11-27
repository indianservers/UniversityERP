/** Persistent workflows use the same scoped, authenticated attendance service. */
export function installWorkflows({
  state,
  api,
  esc,
  num,
  pct,
  card,
  empty,
  chart,
  showDialog,
  load,
  render,
}) {
  const $ = (s) => document.querySelector(s);
  const base = "/student-attendance/intelligence";
  let auditSequence = 0,
    detailSequence = 0;
  const periods = [
    "I",
    "II",
    "III",
    "IV",
    "V",
    "VI",
    "VII",
    "VIII",
    "IX",
    "X",
    "XI",
    "XII",
  ];
  const scope = (student) => ({
    academic_year: state.applied.academic_year,
    course: student.Course,
    section: student.Section,
    student_id: student.id,
  });
  const params = () => {
    const result = new URLSearchParams();
    for (const key of [
      "academic_year",
      "course",
      "section",
      "from_date",
      "to_date",
    ])
      if (state.applied[key]) result.set(key, state.applied[key]);
    if (state.applied.month) {
      const month = state.snapshot.months.find(
        (m) => Number(m.month) === Number(state.applied.month),
      );
      if (month) {
        const first = month.key + "-01",
          last =
            month.key +
            "-" +
            new Date(
              Number(month.key.slice(0, 4)),
              Number(month.key.slice(5)),
              0,
            ).getDate();
        result.set(
          "from_date",
          result.get("from_date") && result.get("from_date") > first
            ? result.get("from_date")
            : first,
        );
        result.set(
          "to_date",
          result.get("to_date") && result.get("to_date") < last
            ? result.get("to_date")
            : last,
        );
      }
    }
    return result;
  };
  const error = (cause) => {
    let element = $("#dialog-error");
    if (!element) {
      element = document.createElement("p");
      element.id = "dialog-error";
      element.setAttribute("role", "alert");
      $("#detail-content").prepend(element);
    }
    element.textContent = cause.message || String(cause);
  };
  async function mutate(button, action) {
    button.disabled = true;
    try {
      await action();
    } catch (cause) {
      error(cause);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  function badge(value) {
    const span = document.createElement("span");
    span.className =
      "badge " +
      ({
        Critical: "critical",
        "At risk": "watchlist",
        Watchlist: "watchlist",
        Regular: "regular",
        completed: "regular",
        pending: "watchlist",
        approved: "regular",
        rejected: "critical",
      }[value] || "neutral");
    span.textContent = value || "—";
    return span;
  }
  function followupForm(student) {
    detailSequence++;
    showDialog(
      `<h2>Add follow-up · ${esc(student.name)}</h2><form id="followup-form" class="workflow-form"><label>Status<select name="status">${["pending", "monitoring", "counselling", "completed"].map((s) => `<option>${s}</option>`).join("")}</select></label><label>Responsible staff username<input name="assigned_to" maxlength="50" placeholder="Optional authorized account"></label><label>Due date<input type="date" name="due_date"></label><label class="full">Note<textarea name="note" required minlength="3" maxlength="4000" rows="4"></textarea></label><p class="full">This adds a permanent follow-up entry. No parent message is sent.</p><button type="submit" class="primary">Save follow-up</button></form>`,
    );
    $("#followup-form").onsubmit = (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target));
      mutate(event.submitter, async () => {
        await api.post(base + "/followups", {
          ...scope(student),
          ...data,
          due_date: data.due_date || null,
        });
        $("#detail").close();
        await load();
      });
    };
  }
  function correctionForm(student) {
    detailSequence++;
    if (!student.saved.length) {
      showDialog(
        "<h2>Correction unavailable</h2><p>No explicitly saved period configurations in this scope.</p>",
      );
      return;
    }
    showDialog(
      `<h2>Request attendance correction</h2><p>${esc(student.name)} · ${esc(student.Course)} / ${esc(student.Section)}</p><form id="correction-form" class="workflow-form"><label class="full">Saved attendance date<select name="on_date" id="correction-date">${student.saved
        .slice()
        .sort((a, b) => b.On_Date.localeCompare(a.On_Date))
        .map((d) => `<option>${esc(d.On_Date)}</option>`)
        .join(
          "",
        )}</select></label><fieldset class="full"><legend>Mark absent periods after correction</legend><div id="correction-periods" class="period-picker"></div></fieldset><label class="full">Reason / evidence<textarea name="reason" required minlength="3" maxlength="4000" rows="3"></textarea></label><p class="full">Unchecked configured periods are present. A different administrator must review your request before attendance changes.</p><button type="submit" class="primary">Submit correction request</button></form>`,
    );
    const populate = () => {
      const day = student.saved.find(
          (d) => d.On_Date === $("#correction-date").value,
        ),
        missed =
          student.details.find((d) => d.date === day.On_Date)?.absent_periods ||
          [];
      $("#correction-periods").innerHTML = periods
        .slice(0, Number(day.Hours))
        .map(
          (p) =>
            `<label><input type="checkbox" name="absent_periods" value="${p}" ${missed.includes(p) ? "checked" : ""}>${p}</label>`,
        )
        .join("");
    };
    populate();
    $("#correction-date").onchange = populate;
    $("#correction-form").onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.target);
      mutate(event.submitter, async () => {
        await api.post(base + "/corrections", {
          ...scope(student),
          on_date: data.get("on_date"),
          absent_periods: data.getAll("absent_periods"),
          reason: data.get("reason"),
        });
        showDialog(
          '<h2>Correction request recorded</h2><p>The request is pending independent review. Original attendance is unchanged until approval.</p><button id="show-audit">View audit</button>',
        );
        $("#show-audit").onclick = () => {
          $("#detail").close();
          state.tab = "audit";
          render();
        };
      });
    };
  }
  async function studentActions(student) {
    const token = ++detailSequence,
      content = $("#detail-content");
    const actions = document.createElement("div");
    actions.className = "detail-actions";
    actions.innerHTML =
      '<button class="primary" id="add-followup">Add follow-up</button>' +
      (state.model.period
        ? '<button id="request-correction">Request correction</button>'
        : "");
    content.querySelector("h3")?.before(actions);
    $("#add-followup").onclick = () => followupForm(student);
    if ($("#request-correction"))
      $("#request-correction").onclick = () => correctionForm(student);
    const history = document.createElement("section");
    history.innerHTML =
      '<h3>Follow-up history</h3><div id="followup-history" aria-live="polite">Loading recorded notes…</div>';
    content.append(history);
    async function historyPage(beforeId = null) {
      try {
        const query = new URLSearchParams(scope(student));
        if (beforeId) query.set("before_id", beforeId);
        const result = await api.get(base + "/followups?" + query);
        if (
          token !== detailSequence ||
          !$("#detail").open ||
          !$("#followup-history")
        )
          return;
        const markup = result.data?.length
          ? result.data
              .map(
                (note) =>
                  `<article class="history-note"><strong>${esc(note.status)} · ${esc(note.actor)}</strong><time>${esc(note.created_at)}</time><p>${esc(note.note)}</p>${note.assigned_to ? `<small>Assigned to ${esc(note.assigned_to)}${note.due_date ? " · Due " + esc(note.due_date) : ""}</small>` : ""}</article>`,
              )
              .join("")
          : empty("No follow-ups recorded yet.");
        if (beforeId) {
          $("#older-followups")?.remove();
          $("#followup-history").insertAdjacentHTML("beforeend", markup);
        } else $("#followup-history").innerHTML = markup;
        if (result.next_before_id) {
          const button = document.createElement("button");
          button.id = "older-followups";
          button.textContent = "Load older follow-ups";
          button.onclick = () => {
            button.disabled = true;
            historyPage(result.next_before_id);
          };
          $("#followup-history").append(button);
        }
      } catch (cause) {
        if (token === detailSequence && $("#followup-history")) {
          $("#older-followups")?.remove();
          const button = document.createElement("button");
          button.textContent = "Retry follow-up history";
          button.onclick = () => historyPage();
          $("#followup-history").append(button);
        }
      }
    }
    await historyPage();
  }
  function recordSummary(value) {
    if (!value) return "—";
    try {
      const record = JSON.parse(value);
      if (Array.isArray(record))
        return record.length
          ? record.join(", ")
          : "None (all configured periods present)";
      if (record.student_periods)
        return `${Object.values(record.student_periods).filter((p) => p.length).length} students with absence marks${record.hours ? " · " + record.hours + " periods" : ""}`;
      if (record.periods)
        return record.periods.length
          ? "Expected: " + record.periods.join(", ")
          : "Non-working / cancelled";
      if (record.status) return "Follow-up: " + record.status;
      if (record.regular != null)
        return `Risk policy: ${record.regular} / ${record.watch} / ${record.critical}%`;
      return "Recorded configuration";
    } catch {
      return String(value);
    }
  }
  function recordEvidence(value) {
    if (!value) return "<p>No previous record supplied.</p>";
    try {
      const record = JSON.parse(value);
      if (record.student_periods)
        return `<table class="details-table"><tr><th>Student ID</th><th>Absent periods</th></tr>${Object.entries(
          record.student_periods,
        )
          .map(
            ([id, marks]) =>
              `<tr><td>${esc(id)}</td><td>${esc(marks.length ? marks.join(", ") : "None")}</td></tr>`,
          )
          .join("")}</table>`;
      return "<p>" + esc(recordSummary(value)) + "</p>";
    } catch {
      return "<p>" + esc(value) + "</p>";
    }
  }
  function reviewDialog(row, canReview) {
    showDialog(
      `<h2>Correction #${num(row.id)}</h2><p>${esc(row.student_id)} · ${esc(row.course)} ${esc(row.section)} · ${esc(row.on_date)}</p><p><strong>Previously absent:</strong> ${esc(row.before_json)}</p><p><strong>Requested absent:</strong> ${esc(row.after_json)}</p><p>${esc(row.reason)}</p><p>Requested by ${esc(row.requested_by)} · ${esc(row.status)}</p>${row.status === "pending" && canReview ? `<form id="review-form" class="workflow-form"><label class="full">Decision<select name="decision"><option value="approved">Approve and apply attendance correction</option><option value="rejected">Reject and preserve attendance</option></select></label><label class="full">Review evidence / note<textarea required name="note" minlength="3" maxlength="4000" rows="3"></textarea></label><label class="full confirm"><input type="checkbox" required> I reviewed the evidence and confirm this decision.</label><button type="submit" class="primary">Confirm review decision</button></form>` : `<p>${esc(row.review_note || "Awaiting an independent administrator review.")}</p>`}`,
    );
    if ($("#review-form"))
      $("#review-form").onsubmit = (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.target));
        mutate(event.submitter, async () => {
          await api.post(base + `/corrections/${row.id}/review`, data);
          $("#detail").close();
          await load();
        });
      };
  }
  async function renderAudit() {
    const token = ++auditSequence,
      request = state.request;
    $("#view").innerHTML =
      '<div class="loading" aria-label="Loading audit"></div>';
    try {
      const query = params();
      query.set("page", state.auditPage);
      query.set("limit", 50);
      query.set("status", state.auditStatus || "");
      const result = await api.get(base + "/audit?" + query);
      if (
        token !== auditSequence ||
        request !== state.request ||
        state.tab !== "audit"
      )
        return;
      const counts = result.counts || {},
        coverage = state.snapshot.coverage,
        totalCorrections = Object.values(counts).reduce(
          (n, v) => n + Number(v),
          0,
        );
      $("#kpis").innerHTML = [
        [
          "Recorded Attendance Units",
          state.model.working,
          "shield-check",
          "#00adbb",
        ],
        ["Correction Requests", totalCorrections, "note-pencil", "#8855ee"],
        ["Pending", counts.pending || 0, "users", "#008bff"],
        [
          "Missing Submissions",
          coverage ? coverage.missing.length : null,
          "warning",
          "#fa476e",
        ],
        ["Approved", counts.approved || 0, "seal-check", "#00ad66"],
        ["Rejected", counts.rejected || 0, "x-circle", "#fa476e"],
      ]
        .map(
          ([title, value, icon, tint]) =>
            `<div class="kpi" style="--tint:${tint}"><i class="ph ph-${icon}"></i><div>${title}<strong>${num(value)}</strong><small>Selected attendance scope</small></div></div>`,
        )
        .join("");
      $("#view").innerHTML = `<div class="layout audit-summary">${card(
        "Recent Attendance Changes",
        result.data?.length
          ? result.data
              .slice(0, 4)
              .map(
                (row) =>
                  `<div class="timeline-item"><span class="timeline-dot"></span><div><strong>${esc(row.action.replaceAll("_", " "))}</strong><small>${esc(row.course)} ${esc(row.section)} · ${esc(row.student_id || "Class record")}</small></div><small>${esc(row.actor)}<br>${esc(row.created_at)}</small></div>`,
              )
              .join("")
          : empty("No workflow events in this scope."),
      )}${card("Correction Requests", '<div class="chart"><canvas id="requests" role="img" aria-label="Correction requests"></canvas></div>')}${card(
        "Teacher & Staff Activity Timeline",
        result.legacy_activity?.length
          ? result.legacy_activity
              .slice(0, 4)
              .map(
                (row) =>
                  `<div class="timeline-item"><i class="ph ph-calendar-check"></i><div><strong>${esc(row.actor)}</strong><small>Saved ${esc(row.course)} · ${esc(row.section)} · ${esc(row.on_date)}</small></div><small>${esc(row.acted_at)}</small></div>`,
              )
              .join("")
          : empty("No class saves recorded in this scope."),
      )}</div><div class="submission-strip"><i class="ph ph-stack"></i><strong>Class–Period Submission Status</strong>${coverage?.expected ? `<span>${coverage.submitted} / ${coverage.expected} configured past periods</span><div class="bar-track"><span style="width:${coverage.percent}%"></span></div><b>${pct(coverage.percent)}</b>` : "<span>No explicit past expectations configured. Unknown coverage is not reported as zero.</span>"}<button id="missing-details">View missing</button></div>${card("Attendance Audit & Corrections", `<div class="tools"><select id="audit-mode" aria-label="Audit view"><option value="events">Workflow audit events</option><option value="corrections">Correction requests</option></select><select id="audit-status" aria-label="Correction status"><option value="">All statuses</option>${["pending", "approved", "rejected"].map((s) => `<option>${s}</option>`).join("")}</select><input id="audit-search" type="search" placeholder="Search this audit page" aria-label="Search audit events"><button id="audit-prev" ${state.auditPage <= 1 ? "disabled" : ""}>Previous</button><span>Page ${state.auditPage}</span><button id="audit-next">Next</button></div><div id="audit-grid" class="grid ag-theme-quartz"></div><p class="grid-hint">Workflow events preserve reasons and before/after values. Legacy class-save activity is shown separately above.</p>`)}`;
      chart(
        "requests",
        "doughnut",
        ["Pending", "Approved", "Rejected"],
        [counts.pending || 0, counts.approved || 0, counts.rejected || 0],
        ["#ffce3e", "#00bd79", "#ff526f"],
      );
      $("#audit-mode").value = state.auditMode || "events";
      $("#audit-status").value = state.auditStatus || "";
      $("#audit-mode").onchange = (event) => {
        state.auditMode = event.target.value;
        state.auditPage = 1;
        state.grid?.destroy();
        state.grid = null;
        renderAudit();
      };
      $("#audit-status").onchange = (event) => {
        state.auditStatus = event.target.value;
        state.auditMode = "corrections";
        state.auditPage = 1;
        state.grid?.destroy();
        state.grid = null;
        renderAudit();
      };
      const corrections = state.auditMode === "corrections";
      state.rows = corrections ? result.corrections : result.data;
      const columns = corrections
        ? [
            { field: "requested_at", headerName: "Requested at" },
            { field: "student_id", headerName: "Student" },
            { field: "course", headerName: "Class" },
            { field: "section", headerName: "Section" },
            { field: "on_date", headerName: "Attendance date" },
            {
              field: "before_json",
              headerName: "Previous absent periods",
              valueFormatter: (p) => recordSummary(p.value),
            },
            {
              field: "after_json",
              headerName: "Requested absent periods",
              valueFormatter: (p) => recordSummary(p.value),
            },
            { field: "reason", headerName: "Reason" },
            { field: "requested_by", headerName: "Requested by" },
            {
              field: "status",
              headerName: "Status",
              cellRenderer: (p) => badge(p.value),
            },
            { field: "reviewed_by", headerName: "Reviewed by" },
            { field: "review_note", headerName: "Review note" },
            {
              headerName: "Actions",
              colId: "actions",
              filter: false,
              sortable: false,
              cellRenderer: (p) => {
                const button = document.createElement("button");
                button.textContent =
                  p.data.status === "pending" && result.can_review
                    ? "Review"
                    : "View";
                button.onclick = () => reviewDialog(p.data, result.can_review);
                return button;
              },
            },
          ]
        : [
            "created_at",
            "action",
            "course",
            "section",
            "on_date",
            "student_id",
            "actor",
            "before_json",
            "after_json",
            "reason",
          ].map((field) => ({
            field,
            headerName:
              field === "before_json"
                ? "Previous record"
                : field === "after_json"
                  ? "Updated record"
                  : field.replaceAll("_", " "),
            ...(["before_json", "after_json"].includes(field)
              ? { valueFormatter: (p) => recordSummary(p.value) }
              : {}),
          }));
      if (!corrections)
        columns.push({
          headerName: "Evidence",
          filter: false,
          sortable: false,
          cellRenderer: (p) => {
            const button = document.createElement("button");
            button.textContent = "View evidence";
            button.onclick = () =>
              showDialog(
                `<h2>${esc(p.data.action.replaceAll("_", " "))}</h2><p>${esc(p.data.actor)} · ${esc(p.data.on_date || p.data.created_at)}</p><p>${esc(p.data.reason)}</p><h3>Previous attendance</h3>${recordEvidence(p.data.before_json)}<h3>Updated attendance</h3>${recordEvidence(p.data.after_json)}`,
              );
            return button;
          },
        });
      const { createGrid } = await import("ag-grid-community");
      if (token !== auditSequence || state.tab !== "audit" || !$("#audit-grid"))
        return;
      state.grid = createGrid($("#audit-grid"), {
        theme: "legacy",
        rowData: state.rows,
        columnDefs: columns,
        defaultColDef: {
          sortable: true,
          resizable: true,
          filter: true,
          minWidth: 140,
          flex: 1,
        },
        pagination: true,
        paginationPageSize: 25,
        paginationPageSizeSelector: [25, 50, 100],
      });
      $("#audit-search").oninput = (event) =>
        state.grid.setGridOption("quickFilterText", event.target.value);
      $("#audit-prev").onclick = () => {
        state.auditPage--;
        state.grid?.destroy();
        state.grid = null;
        renderAudit();
      };
      $("#audit-next").disabled =
        state.auditPage * 50 >=
        (corrections ? result.correction_count : result.total_count);
      $("#audit-next").onclick = () => {
        state.auditPage++;
        state.grid?.destroy();
        state.grid = null;
        renderAudit();
      };
      $("#missing-details").onclick = () =>
        showDialog(
          `<h2>Missing configured submissions</h2><p>Only explicit past class/date expectations are included. Empty masks represent holidays or cancelled days.</p>${coverage?.missing.length ? `<table class="details-table"><tr><th>Class</th><th>Date</th><th>Missing periods</th></tr>${coverage.missing.map((row) => `<tr><td>${esc(row.course)} ${esc(row.section)}</td><td>${esc(row.date)}</td><td>${esc(row.periods.join(", "))}</td></tr>`).join("")}</table>` : empty("No missing past expectations recorded.")}`,
        );
    } catch (cause) {
      if (token !== auditSequence || state.tab !== "audit") return;
      $("#view").innerHTML = card(
        "Audit unavailable",
        `<p>${esc(cause.message)}</p><button id="audit-retry">Retry audit</button>`,
      );
      $("#audit-retry").onclick = renderAudit;
    }
  }
  function policyForm() {
    $("#admin-body").innerHTML =
      `<form id="policy-form" class="workflow-form">${[
        ["regular", "Regular"],
        ["watch", "Watchlist"],
        ["critical", "Critical"],
      ]
        .map(
          ([key, label]) =>
            `<label>${label} ≥ %<input name="${key}" type="number" min="0" max="100" step=".01" required value="${state.thresholds[key]}"></label>`,
        )
        .join(
          "",
        )}<p class="full">These thresholds apply across the institution. Require Regular > Watchlist > Critical.</p><button type="submit" class="primary">Save institution policy</button></form>`;
    $("#policy-form").onsubmit = (event) => {
      event.preventDefault();
      const values = Object.fromEntries(
        [...new FormData(event.target)].map(([k, v]) => [k, Number(v)]),
      );
      mutate(event.submitter, async () => {
        state.thresholds = await api.put(base + "/settings", {
          ...values,
          version: state.thresholds.version,
        });
        $("#detail").close();
        await load();
      });
    };
  }
  async function accessForm() {
    const year = state.applied.academic_year;
    $("#admin-body").innerHTML =
      `<form id="access-form" class="workflow-form"><label>Faculty username<input name="username" maxlength="50" required></label><label>Class<select name="course" id="access-course" required>${(state.meta.courses || []).map((c) => `<option>${esc(c)}</option>`).join("")}</select></label><label>Section<select name="section" id="access-section"></select></label><label>Action<select name="enabled"><option value="true">Grant access</option><option value="false">Revoke access</option></select></label><button type="submit" class="primary">Update class access</button></form><h3>Existing grants · ${esc(year)}</h3><div id="grant-list">Loading…</div>`;
    const populate = () => {
      $("#access-section").innerHTML = (
        state.meta.sections?.[$("#access-course").value] || [""]
      )
        .map((s) => `<option>${esc(s)}</option>`)
        .join("");
    };
    populate();
    $("#access-course").onchange = populate;
    $("#access-form").onsubmit = (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target));
      mutate(event.submitter, async () => {
        await api.put(base + "/scopes", {
          ...data,
          academic_year: year,
          enabled: data.enabled === "true",
        });
        await accessForm();
      });
    };
    try {
      const result = await api.get(
        base + "/scopes?academic_year=" + encodeURIComponent(year),
      );
      if ($("#grant-list"))
        $("#grant-list").innerHTML = result.data.length
          ? `<table class="details-table"><tr><th>Faculty</th><th>Class</th><th>Section</th></tr>${result.data.map((row) => `<tr><td>${esc(row.username)}</td><td>${esc(row.course)}</td><td>${esc(row.section)}</td></tr>`).join("")}</table>`
          : empty(
              "No faculty grants. Administrators retain institution-wide access.",
            );
    } catch (cause) {
      error(cause);
    }
  }
  function calendarForm() {
    $("#admin-body").innerHTML =
      `<form id="calendar-form" class="workflow-form"><label>Class<select name="course" id="calendar-course" required>${(state.meta.courses || []).map((c) => `<option>${esc(c)}</option>`).join("")}</select></label><label>Section<select name="section" id="calendar-section"></select></label><label>Date<input name="on_date" type="date" required></label><fieldset class="full"><legend>Expected conducted periods</legend><div class="period-picker">${periods.map((p) => `<label><input type="checkbox" name="periods" value="${p}">${p}</label>`).join("")}</div></fieldset><label class="full">Reason / timetable evidence<textarea name="reason" required minlength="3" maxlength="500" rows="3"></textarea></label><p class="full">Leave all periods unchecked to exclude a holiday or cancelled day. Unchecked periods are excluded from the analytical denominator for this date. This changes expectations, not attendance marks.</p><label class="full confirm"><input type="checkbox" required> I confirm this class/date expectation is authoritative.</label><button type="submit" class="primary">Save class/date expectation</button></form><h3>Recorded class/date expectations</h3><div class="table-scroll"><table class="details-table"><tr><th>Class</th><th>Date</th><th>Periods</th><th>Reason</th></tr>${(state.snapshot.calendar || []).map((row) => `<tr><td>${esc(row.course)} ${esc(row.section)}</td><td>${esc(row.on_date)}</td><td>${esc(row.periods_json)}</td><td>${esc(row.reason)}</td></tr>`).join("")}</table></div>`;
    const populate = () => {
      $("#calendar-section").innerHTML = (
        state.meta.sections?.[$("#calendar-course").value] || [""]
      )
        .map((s) => `<option>${esc(s)}</option>`)
        .join("");
    };
    populate();
    $("#calendar-course").onchange = populate;
    $("#calendar-form").onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.target);
      mutate(event.submitter, async () => {
        await api.put(base + "/calendar", {
          academic_year: state.applied.academic_year,
          course: data.get("course"),
          section: data.get("section"),
          on_date: data.get("on_date"),
          periods: data.getAll("periods"),
          reason: data.get("reason"),
        });
        $("#detail").close();
        await load();
      });
    };
  }
  function administration() {
    showDialog(
      '<h2>Attendance Intelligence Administration</h2><p>Configure risk policy, staff class access and explicit calendar expectations. Every change is audited.</p><div class="admin-tabs"><button id="manage-policy">Risk thresholds</button><button id="manage-access">Staff class access</button><button id="manage-calendar">Class/date calendar</button></div><div id="admin-body"></div>',
    );
    $("#manage-policy").onclick = policyForm;
    $("#manage-access").onclick = accessForm;
    $("#manage-calendar").onclick = calendarForm;
    policyForm();
  }
  async function setup() {
    showDialog(
      '<h2>Initialize attendance workflows</h2><p>Create additive settings, class access, follow-up, calendar and correction-history storage in this institution. Historical attendance is unchanged. Production safe mode requires the company maintenance migration.</p><button id="confirm-setup" class="primary">Initialize workflow storage</button>',
    );
    return new Promise((resolve) => {
      $("#confirm-setup").onclick = (event) =>
        mutate(event.target, async () => {
          await api.post(base + "/setup", {});
          $("#detail").close();
          resolve(true);
        });
    });
  }
  return {
    studentActions,
    renderAudit,
    administration,
    setup,
    badge,
    cancel() {
      auditSequence++;
      detailSequence++;
    },
  };
}
