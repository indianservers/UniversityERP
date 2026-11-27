import {installSharingUsability} from './attendance-sharing-usability.mjs';
import { mountLiveSmsStatus, smsReviewSummary, smsTrackingHref } from "./common/sms-ui.js";
import {
  apiClient,
  getSchoolProfileCached,
  showToast,
} from "./common/common.js";
import {
  defaultAlert,
  tokens,
  phone,
  merge,
  uniqueStudents,
  recipientsFor,
  summaryMessage,
} from "./attendance-sharing-domain.mjs";
const $ = (id) => document.getElementById(id),
  esc = (value) =>
    String(value ?? "").replace(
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
const includes = [
  "School Name",
  "Attendance Date",
  "Class and Section",
  "Total Students",
  "Present Count",
  "Full-Day Absent Count",
  "Partial Absent Count",
  "Attendance Percentage",
  "Student-wise Absentees List",
  "Admission Numbers",
  "Absent Period Numbers",
  "School Contact Number",
  "Custom Remarks",
];
const state = {
  workflow: "summary",
  languageDrafts: { en: defaultAlert, te: "", hi: "" },
  rows: [],
  parents: [],
  parentsByStudent: new Map(),
  contactCache: new Map(),
  contacts: [],
  history: [],
  templates: [],
  schoolName: "Institute ERP",
  schoolContact: "",
  year: "",
  selected: new Set(),
  drafts: { summary: "", alerts: defaultAlert },
  edited: { summary: false, alerts: false },
  page: 0,
  loading: false,
  busy: false,
  request: 0,
  review: [],
  submitted: new Set(),
  canSend: false,
  ready: false,
};
const context = () => ({
  schoolName: state.schoolName,
  schoolContact: state.schoolContact,
  date: new Date($("date").value + "T00:00:00").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }),
  remarks: $("remarks").value,
});
const types = () =>
  new Set(
    [...document.querySelectorAll("#contact-types input:checked")].map(
      (e) => e.value,
    ),
  );
const contacts = (s) => {
  const selectedTypes = types();
  const key = String(s.Stud_ID) + "|" + [...selectedTypes].sort().join(",");
  if (!state.contactCache.has(key))
    state.contactCache.set(
      key,
      recipientsFor(
        s,
        state.parentsByStudent.get(String(s.Stud_ID)) || [],
        selectedTypes,
      ),
    );
  return state.contactCache.get(key);
};
const absentees = () =>
  state.rows.filter((s) => ["absent", "partial"].includes(s.status));
const previouslyNotified = (s, mobile) =>
  state.history.some(
    (h) =>
      h.source_ref === $("date").value &&
      h.stud_id === String(s.Stud_ID) &&
      phone(h.mobile_number) === phone(mobile) &&
      !["failed", "draft"].includes(h.status),
  );
const error = (e) => {
  showToast(e.message || "Unable to complete this operation.", "error");
};
const run = (fn) => () => Promise.resolve().then(fn).catch(error);
function currentStudent() {
  return absentees().find(
    (s) => String(s.Stud_ID) === $("preview-student").value.split("|")[0],
  );
}
function currentContact(s) {
  return (
    contacts(s)[Number($("preview-student").value.split("|")[1]) || 0] || {}
  );
}
function message(s = currentStudent(), c) {
  if (state.workflow === "summary")
    return state.edited.summary
      ? state.drafts.summary
      : summaryMessage(
          state.rows,
          new Set(
            [...document.querySelectorAll("#includes input:checked")].map(
              (e) => e.value,
            ),
          ),
          context(),
        );
  return s
    ? merge(state.drafts.alerts, s, context(), c || currentContact(s))
    : "Select an absentee to preview their personalized message.";
}
function switchTab(workflow) {
  state.workflow = workflow;
  document
    .querySelectorAll("[data-workflow]")
    .forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.workflow === workflow)),
    );
  $("sharing-workspace").setAttribute("aria-labelledby", "tab-" + workflow);
  $("summary-settings").hidden = workflow !== "summary";
  $("alert-settings").hidden = workflow !== "alerts";
  $("alert-template-tools").hidden = workflow !== "alerts";
  $("settings-title").textContent =
    workflow === "summary"
      ? "Recipients & Settings"
      : "Absentee Alert Settings";
  $("settings-subtitle").textContent =
    workflow === "summary"
      ? "Select date, class and recipient to share attendance information."
      : "Send personalized absence alerts to parents and students via WhatsApp.";
  $("preview-title").textContent =
    workflow === "summary"
      ? "Message Composition & Preview"
      : "WhatsApp Preview & Personalization";
  $("send").innerHTML =
    '<i class="icon icon-send"></i> ' +
    (workflow === "summary" ? "Send Now" : "Send Alerts");
  $("editor-field").hidden = true;
  render();
}
let sharingUsability;
function render() {
  renderStudents();
  renderPreviewOptions();
  $("message").textContent = message();
  $("send").disabled =
    state.loading || !state.ready || !state.canSend || state.busy;
  $("schedule").disabled = true;
  $("schedule").title =
    "Automatic attendance scheduling is unavailable. Send after attendance is finalized.";
  $("save-template").disabled = !state.canSend;
  sharingUsability?.update();
}
function filtered() {
  const q = $("search").value.toLowerCase(),
    kind = $("absence-filter").value,
    periods = [...$("periods").selectedOptions].map((o) => o.value);
  return absentees().filter(
    (s) =>
      (kind === "all" ||
        s.status === kind ||
        (kind === "period" &&
          (s.absent_periods || []).some((p) => periods.includes(p)))) &&
      [s.Stud_Name, s.AdmnNo].join(" ").toLowerCase().includes(q) &&
      ($("validation-filter").value === "all" ||
        ($("validation-filter").value === "missing"
          ? !contacts(s).some((c) => phone(c.mobile))
          : contacts(s).some((c) => previouslyNotified(s, c.mobile)))),
  ).sort((a,b)=>sharingUsability?.sort(a,b)||0);
}
function renderStudents() {
  const rows = filtered();
  state.page = Math.max(
    0,
    Math.min(state.page, Math.ceil(rows.length / 50) - 1),
  );
  const a = absentees();
  $("stats").innerHTML = [
    ["Total Absentees", a.length],
    ["Full Day", a.filter((s) => s.status === "absent").length],
    ["Partial", a.filter((s) => s.status === "partial").length],
    [
      "Selected to Send",
      a.filter((s) => state.selected.has(String(s.Stud_ID))).length,
    ],
  ]
    .map(([label, n]) => `<div>${label}<strong>${n}</strong></div>`)
    .join("");
  $("students").innerHTML =
    rows
      .slice(state.page * 50, state.page * 50 + 50)
      .map((s) => {
        const cs = contacts(s),
          valid = cs.filter((c) => phone(c.mobile));
        return `<tr><td><input type="checkbox" aria-label="Select ${esc(s.Stud_Name)}" data-student="${esc(s.Stud_ID)}" ${state.selected.has(String(s.Stud_ID)) ? "checked" : ""} ${valid.length ? "" : "disabled"}></td><td>${esc(s.Stud_Name)}</td><td>${esc(s.AdmnNo || "—")}</td><td>${esc(s.Course)} - ${esc(s.Section)}</td><td><span class="badge ${s.status === "partial" ? "partial" : ""}">${s.status === "partial" ? "Partial" : "Full Day"}</span></td><td>${esc((s.absent_periods || []).join(", "))}</td><td>${cs.map((c) => `${esc(c.mobile)}<small>${esc(c.name)} · ${esc(c.role)}</small>`).join("") || "—"}</td><td>${!valid.length ? "Missing / invalid mobile" : cs.some((c) => previouslyNotified(s, c.mobile)) ? "Already notified" : `${valid.length} valid recipient(s)`}</td></tr>`;
      })
      .join("") ||
    '<tr><td colspan="8">No matching absentees. Refresh attendance or adjust your filters.</td></tr>';
  $("page-label").textContent =
    `${rows.length} students · Page ${state.page + 1} of ${Math.max(1, Math.ceil(rows.length / 50))}`;
  $("page-prev").disabled = !state.page;
  $("page-next").disabled = (state.page + 1) * 50 >= rows.length;
}
function renderPreviewOptions() {
  const old = $("preview-student").value;
  $("preview-student").innerHTML = absentees()
    .flatMap((s) => {
      const cs = contacts(s);
      return (cs.length ? cs : [{}]).map(
        (c, i) =>
          `<option value="${esc(s.Stud_ID)}|${i}">${esc(s.Stud_Name)} · ${esc(c.name || "No eligible contact")} ${esc(c.mobile || "")}</option>`,
      );
    })
    .join("");
  if ([...$("preview-student").options].some((o) => o.value === old))
    $("preview-student").value = old;
}
async function load() {
  const seq = ++state.request;
  state.loading = true;
  state.ready = false;
  render();
  $("load-status").textContent = "Loading saved attendance…";
  const scope = document.querySelector("[name=scope]:checked").value;
  const courses =
    scope === "multiple"
      ? [...$("classes").selectedOptions].map((o) => o.value)
      : [scope === "class" ? $("course").value : ""];
  if (!courses.length || (scope === "class" && !courses[0])) {
    state.loading = false;
    $("load-status").textContent = "Select at least one class.";
    render();
    return;
  }
  try {
    const results = await Promise.all(
      courses.map((course) =>
        apiClient.get(
          "/student-attendance/day-students?" +
            new URLSearchParams({
              on_date: $("date").value,
              academic_year: state.year,
              course,
              section: scope === "class" ? $("section").value : "",
              limit: "5000",
            }),
        ),
      ),
    );
    if (seq !== state.request) return;
    if (results.some((r) => (r.students || []).length >= 5000))
      throw Error(
        "This scope exceeds the attendance API limit. Select fewer classes.",
      );
    state.contactCache.clear();
    state.rows = uniqueStudents(results.flatMap((r) => r.students || []));
    state.selected.clear();
    state.page = 0;
    state.ready = true;
    sharingUsability?.loaded();
    $("load-status").textContent =
      `${state.rows.length} students loaded · ${absentees().length} absentees · ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
  } catch (e) {
    if (seq !== state.request) return;
    // Retain prior results for reference; ready remains false so sending is blocked.
    $("load-status").textContent = "Attendance unavailable. " + e.message;
    throw e;
  } finally {
    if (seq === state.request) {
      state.loading = false;
      render();
    }
  }
}
async function refreshHistory() {
  const result = await apiClient.get("/mega-communication/queue?limit=500");
  state.history = (result.rows || []).filter(
    (r) => r.source_type === "attendance" || r.campaign_type === "attendance",
  );
  const rows = state.history;
  $("metrics").innerHTML = [
    [
      "Queued",
      rows.filter((r) => ["waiting", "queued"].includes(r.status)).length,
    ],
    ["Accepted by sender", rows.filter((r) => r.status === "sent").length],
    ["Failed", rows.filter((r) => r.status === "failed").length],
    ["Recipients", new Set(rows.map((r) => r.mobile_number)).size],
  ]
    .map(
      ([label, n]) =>
        `<div class="metric"><small>${label}</small><strong>${n}</strong></div>`,
    )
    .join("");
  $("metrics").title =
    "Latest 500 attendance communication records; delivery/read receipts unavailable.";
  const recent = [
    ...new Map(
      rows
        .filter((r) => r.audience === "faculty")
        .map((r) => [r.mobile_number, r]),
    ).values(),
  ].slice(0, 6);
  $("recent").innerHTML =
    recent
      .map(
        (r, i) =>
          `<button data-recent="${i}"><strong>${esc(r.recipient_name || "Staff")}</strong><small>+${esc(r.mobile_number)}</small></button>`,
      )
      .join("") || "<p>No recent attendance recipients.</p>";
  $("recent")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          $("recipient").value = "+" + phone(recent[i].mobile_number);
          $("authorized").checked = false;
        }),
    );
  renderHistory();
  render();
}
function renderHistory() {
  const q = $("history-search").value.toLowerCase();
  $("history-rows").innerHTML =
    state.history
      .filter((r) =>
        [r.recipient_name, r.rendered_message, r.status, r.mobile_number]
          .join(" ")
          .toLowerCase()
          .includes(q),
      )
      .map(
        (r) =>
          `<article><strong>${esc(r.recipient_name || r.stud_name)} · ${esc(r.status === "sent" ? "Handed to sender" : r.status)}</strong><small>${esc(r.created_at)} · +${esc(r.mobile_number)} · ${esc(r.created_by)}</small><pre>${esc(r.rendered_message)}</pre>${r.error_message ? `<p>${esc(r.error_message)}</p>` : ""}${smsTrackingHref(r.info_note) ? `<a href="${smsTrackingHref(r.info_note)}">Track SMS delivery</a>` : ""}${["failed", "waiting", "queued"].includes(r.status) && phone(r.mobile_number) ? `<button data-process="${r.id}">${r.status === "failed" ? "Review & Retry Failed" : "Review & Process"}</button>` : ""}</article>`,
      )
      .join("") || "<p>No matching attendance communication records.</p>";
}
function buildReview() {
  if (!state.ready || state.loading)
    throw Error("Load attendance successfully before sending.");
  if (!state.canSend)
    throw Error("Administrator permission is required to send.");
  let rows = [],
    invalid = 0,
    duplicates = 0,
    notified = 0;
  const seen = new Set();
  if (state.workflow === "summary") {
    const mobile = phone($("recipient").value, $("country").value);
    if (!mobile) throw Error("Enter a valid recipient with country code.");
    if (!$("authorized").checked)
      throw Error("Confirm the staff recipient is authorized.");
    const chosen = state.contacts.find(
      (c) => String(c.faculty_id) === $("contact").value,
    );
    if (!chosen || phone(chosen.mobile) !== mobile)
      throw Error(
        "Select a matching authorized staff record. Manual summary sending requires server-side staff authorization, which this API does not support.",
      );
    rows = [
      {
        faculty_id: String(chosen.faculty_id),
        recipient_name: chosen.name,
        mobile_number: mobile,
        message: message(),
        recipient_role: "faculty",
      },
    ];
  } else {
    if (!state.drafts.alerts.trim())
      throw Error("Choose a saved translation or enter a translated template.");
    for (const s of absentees().filter((s) =>
      state.selected.has(String(s.Stud_ID)),
    )) {
      for (const c of contacts(s)) {
        const mobile = phone(c.mobile);
        if (!mobile) {
          invalid++;
          continue;
        }
        const key = String(s.Stud_ID) + "|" + mobile;
        if (seen.has(key)) {
          duplicates++;
          continue;
        }
        seen.add(key);
        if (previouslyNotified(s, mobile)) {
          notified++;
          continue;
        }
        rows.push({
          stud_id: String(s.Stud_ID),
          stud_name: s.Stud_Name,
          course: s.Course,
          section: s.Section,
          recipient_name: c.name,
          recipient_role: c.role,
          parent_username: c.username || "",
          mobile_number: mobile,
          message: message(s, c),
        });
      }
    }
  }
  if (rows.some((r) => !r.message.trim() || r.message.length > 4096))
    throw Error(
      "WhatsApp text must contain 1 to 4096 characters. Select fewer classes or reduce message details.",
    );
  if (rows.some((r) => /{{|}}/.test(r.message)))
    throw Error("Resolve all template placeholders before sending.");
  const reviewedCount = rows.length;
  rows = rows.filter((r) => !state.submitted.has(JSON.stringify(r)));
  notified += reviewedCount - rows.length;
  if (!rows.length)
    throw Error(
      "No new valid recipients. Select students and eligible contact types, or review history.",
    );
  if (rows.length > 500)
    throw Error("Select no more than 500 recipient messages per batch.");
  return { rows, invalid, duplicates, notified };
}
function openReview() {
  const review = buildReview();
  state.review = review.rows;
  state.reviewWorkflow = state.workflow;
  state.reviewDate = $("date").value;
  $("review-title").textContent = "Confirm attendance recipients";
  const excluded=absentees().filter(s=>state.selected.has(String(s.Stud_ID))).flatMap(s=>contacts(s).length?contacts(s).filter(c=>!phone(c.mobile)||previouslyNotified(s,c.mobile)).map(c=>`${s.Stud_Name}: ${!phone(c.mobile)?'missing / invalid number':'already notified for this date, child and recipient'}`):[`${s.Stud_Name}: no eligible contact types or permitted contacts`]);
  const renderPreview = (r) => `<article><strong>${esc(r.recipient_name)} · +${esc(r.mobile_number)}</strong><pre>${esc(r.message)}</pre></article>`;
  const rest = review.rows.slice(1);
  $("review-content").innerHTML =
    `<p>${review.rows.length} valid recipients · ${review.invalid} invalid numbers · ${review.duplicates} duplicates · ${review.notified} already notified.</p><p id="attendance-sms-estimate" hidden>${smsReviewSummary(review.rows, Math.max(excluded.length, review.invalid + review.duplicates + review.notified))}</p><label class="check"><input id="finalized" type="checkbox"> I confirm attendance is finalized and these recipients may receive these messages.</label>` +
    renderPreview(review.rows[0]) +
    (rest.length ? `<details><summary>View ${rest.length} more messages</summary>${rest.map(renderPreview).join("")}</details>` : "");
  if(excluded.length){const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent=`${excluded.length} excluded recipient entries`;details.append(summary);excluded.forEach(reason=>{const p=document.createElement('p');p.textContent=reason;details.append(p);});$("review-content").append(details);}
  $("confirm-send").hidden = false;
  $("confirm-send").disabled = false;
  updateSmsReviewChannel();
  openSharingDialog($("review-dialog"));
}
function updateSmsReviewChannel() {
  const sms = $("attendance-send-channel").value === "sms";
  $("attendance-live-phone").hidden = !sms;
  const estimate = $("attendance-sms-estimate");
  if (estimate) estimate.hidden = !sms;
}
async function confirmSend() {
  if (state.busy) return;
  if (!$("finalized")?.checked)
    throw Error("Confirm finalized attendance and recipient permission.");
  state.busy = true;
  $("confirm-send").disabled = true;
  try {
    const faculty = state.reviewWorkflow === "summary";
    const channel = $("attendance-send-channel").value;
    const result = await apiClient.post("/mega-communication/queue", {
      academic_year: state.year,
      campaign_type: "attendance",
      audience: faculty ? "faculty" : "parent",
      channel,
      delivery_channels: [channel],
      message: faculty ? state.review[0].message : state.drafts.alerts,
      status: "waiting",
      workspace_mode: "wa_web_style",
      source_type: "attendance",
      source_ref: state.reviewDate,
      recipients: state.review,
    });
    state.review.forEach((r) => state.submitted.add(JSON.stringify(r)));
    $("review-content").innerHTML =
      "<p>Messages saved in the existing queue. Submitting to the sender…</p>";
    if (!result.queue_ids?.length) {
      $("review-content").innerHTML =
        "<p>These messages are already recorded in the queue. Review Message History before retrying.</p>";
      await refreshHistory();
      return;
    }
    const processed = await apiClient.post(
      "/mega-communication/queue/process",
      { queue_ids: result.queue_ids },
    );
    $("review-content").innerHTML =
      `<p>${Number(processed.sent_count || 0)} handed to sender · ${Number(processed.failed_count || 0)} failed.</p>${channel === "sms" ? '<p><a href="MessageQueue.html">Track delivery in Message Queue</a></p>' : '<p>Check Message History for details.</p>'}`;
    $("confirm-send").hidden = true;
    await refreshHistory();
  } finally {
    state.busy = false;
    render();
  }
}
async function saveTemplate() {
  if (!state.canSend)
    throw Error("Administrator permission is required to save templates.");
  const body = state.workflow === "alerts" ? state.drafts.alerts : message();
  if (!body.trim()) throw Error("Enter a template first.");
  await apiClient.post("/admin/templates/messages", {
    template_name:
      "Attendance " +
      (state.workflow === "alerts" ? "Personalized Alert" : "Staff Summary") +
      " " +
      new Date().toISOString().slice(0, 10),
    channel_type: "whatsapp",
    body_text: body,
    placeholders_text: tokens.map((t) => "{{" + t + "}}").join(", "),
    notes: `Attendance sharing · ${state.workflow === "summary" ? "Staff Summary" : "Personalized Alert"} · language:${$("template-language").value} · provider approval is separate`,
    is_active: true,
  });
  showToast("Template saved.", "success");
}
function share() {
  const text = message();
  if (state.workflow === "alerts" && !currentStudent())
    throw Error("Select a student first.");
  return text;
}
async function init() {
  includes.forEach((label, i) =>
    $("includes").insertAdjacentHTML(
      "beforeend",
      `<label class="check"><input type="checkbox" value="${esc(label)}" ${i < 9 ? "checked" : ""}>${esc(label)}</label>`,
    ),
  );
  $("placeholder").innerHTML = tokens
    .map((t) => `<option value="{{${t}}}">{{${t}}}</option>`)
    .join("");
  $("periods").innerHTML = [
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
  ]
    .map((p) => `<option>${p}</option>`)
    .join("");
  $("date").value = new Date(
    Date.now() - new Date().getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 10);
  const [meta, profile, user] = await Promise.all([
    apiClient.get("/student-attendance/meta"),
    getSchoolProfileCached(),
    apiClient.get("/auth/verify"),
  ]);
  state.canSend = user.role === "admin";
  state.year = meta.academic_year || "";
  state.schoolName =
    profile.school_name ||
    profile.SchoolName ||
    profile.name ||
    document.querySelector(".erp-global-footer")?.dataset.schoolName ||
    "Institute ERP";
  state.schoolContact =
    profile.phone || profile.mobile || profile.school_phone || "";
  $("aas-school-name").textContent = state.schoolName;
  state.meta = meta;
  $("course").innerHTML =
    '<option value="">Select Class</option>' +
    [...new Set(meta.courses || [])]
      .map((c) => `<option>${esc(c)}</option>`)
      .join("");
  $("classes").innerHTML = [...new Set(meta.courses || [])]
    .map((c) => `<option>${esc(c)}</option>`)
    .join("");
  if (!state.canSend)
    $("load-status").textContent =
      "Read-only attendance preview. Administrator role required for sending.";
  await load();
  const results = await Promise.allSettled([
    apiClient.get("/parent/admin/parents"),
    apiClient.get("/mega-communication/contacts/faculty"),
    apiClient.get("/admin/templates/messages"),
    refreshHistory(),
  ]);
  if (results[0].status === "fulfilled")
    state.parents = results[0].value.parents || results[0].value.data || [];
  if (!Array.isArray(state.parents)) state.parents = [];
  state.parentsByStudent.clear();
  for (const parent of state.parents)
    for (const id of parent.assigned_students || []) {
      const key = String(id);
      if (!state.parentsByStudent.has(key)) state.parentsByStudent.set(key, []);
      state.parentsByStudent.get(key).push(parent);
    }
  state.contactCache.clear();
  if (results[1].status === "fulfilled") {
    state.contacts = results[1].value.contacts || [];
    $("contact").innerHTML =
      '<option value="">Select authorized school staff</option>' +
      state.contacts
        .map(
          (c) =>
            `<option value="${esc(c.faculty_id)}">${esc(c.name)} · ${esc(c.designation || "Staff")} · ${esc(c.mobile || "No mobile")}</option>`,
        )
        .join("");
  }
  if (results[2].status === "fulfilled") {
    state.templates = (results[2].value.data || []).filter(
      (t) => t.is_active !== false && t.is_active !== 0,
    );
    $("alert-template").innerHTML += state.templates
      .filter(
        (t) =>
          !t.notes?.includes("Staff Summary") && templateLanguage(t) === "en",
      )
      .map(
        (t) => `<option value="${esc(t.id)}">${esc(t.template_name)}</option>`,
      )
      .join("");
  }
  $("summary-template").innerHTML += state.templates
    .filter((t) => t.notes?.includes("Staff Summary"))
    .map(
      (t) =>
        `<option value="saved-${esc(t.id)}">${esc(t.template_name)}</option>`,
    )
    .join("");
  render();
}
function templateLanguage(template) {
  const explicit = /language:(en|te|hi)/.exec(template.notes || "");
  if (explicit) return explicit[1];
  if (/[\u0c00-\u0c7f]/.test(template.body_text)) return "te";
  if (/[\u0900-\u097f]/.test(template.body_text)) return "hi";
  return "en";
}
function bind() {
  $("template-language").onchange = () => {
    const language = $("template-language").value;
    const saved = state.templates.filter(
      (t) =>
        !t.notes?.includes("Staff Summary") && templateLanguage(t) === language,
    );
    $("alert-template").innerHTML =
      (language === "en"
        ? '<option value="default">Absentee Alert (Personalized)</option>'
        : '<option value="">Select a saved translation</option>') +
      saved
        .map(
          (t) =>
            `<option value="${esc(t.id)}">${esc(t.template_name)}</option>`,
        )
        .join("");
    state.drafts.alerts = state.languageDrafts[language];
    $("editor").value = state.drafts.alerts;
    $("editor-field").hidden = !state.drafts.alerts;
    render();
    if (!state.drafts.alerts)
      $("message").textContent =
        "Select a saved translation or use Edit Template to enter one. No automatic translation will be sent.";
  };

  document.querySelectorAll("[data-workflow]").forEach((b) => {
    b.onclick = () => switchTab(b.dataset.workflow);
    b.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const other = document.querySelector(
          '[data-workflow="' +
            (b.dataset.workflow === "summary" ? "alerts" : "summary") +
            '"]',
        );
        other.focus();
        other.click();
      }
    };
  });
  document.querySelectorAll("[data-close]").forEach(
    (b) =>
      (b.onclick = () => {
        if (!state.busy) b.closest("dialog").close();
      }),
  );
  $("review-dialog").addEventListener("cancel", (e) => {
    if (state.busy) e.preventDefault();
  });
  $("attendance-send-channel").addEventListener("change", updateSmsReviewChannel);
  mountLiveSmsStatus($("attendance-live-phone"));
  updateSmsReviewChannel();
  for (const id of ["refresh", "course", "section", "classes", "date"])
    $(id).addEventListener(
      id === "refresh" ? "click" : "change",
      run(async () => {
        if (id === "course")
          $("section").innerHTML =
            '<option value="">All Sections</option>' +
            ((state.meta.sections || {})[$("course").value] || [])
              .map((s) => `<option>${esc(s)}</option>`)
              .join("");
        await load();
      }),
    );
  document.querySelectorAll("[name=scope]").forEach(
    (e) =>
      (e.onchange = run(async () => {
        $("class-fields").hidden = e.value !== "class";
        $("multi-field").hidden = e.value !== "multiple";
        await load();
      })),
  );
  $("class-search").oninput = () =>
    [...$("classes").options].forEach(
      (o) =>
        (o.hidden = !o.text
          .toLowerCase()
          .includes($("class-search").value.toLowerCase())),
    );
  for (const [id, days] of [
    ["prev-date", -1],
    ["next-date", 1],
  ])
    $(id).onclick = run(async () => {
      const d = new Date($("date").value + "T12:00:00");
      d.setDate(d.getDate() + days);
      $("date").value = new Date(d - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);
      await load();
    });
  document.querySelectorAll("[data-date]").forEach(
    (b) =>
      (b.onclick = run(async () => {
        let d = new Date();
        if (b.dataset.date === "working") {
          const calendar = await apiClient.get(
            "/institute-working-days?year=" + d.getFullYear(),
          );
          const today = new Date(d - d.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10);
          const days = (calendar.days || [])
            .filter((r) => r.status === "working" && r.on_date < today)
            .sort((a, b) => b.on_date.localeCompare(a.on_date));
          if (!days.length)
            throw Error(
              "No earlier working date recorded in this year’s institute calendar.",
            );
          $("date").value = days[0].on_date;
        } else {
          if (b.dataset.date === "yesterday") d.setDate(d.getDate() - 1);
          $("date").value = new Date(d - d.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10);
        }
        await load();
      })),
  );
  $("contact").onchange = () => {
    const c = state.contacts.find(
      (c) => String(c.faculty_id) === $("contact").value,
    );
    $("recipient").value = c?.mobile || "";
    $("authorized").checked = false;
  };
  $("includes").onchange = () => {
    $("message").textContent = message();
  };
  $("remarks").oninput = () => {
    $("message").textContent = message();
  };
  $("summary-template").onchange = () => {
    if ($("summary-template").value.startsWith("saved-")) {
      state.drafts.summary =
        state.templates.find(
          (t) => "saved-" + t.id === $("summary-template").value,
        )?.body_text || "";
      state.edited.summary = true;
      render();
      return;
    }
    state.edited.summary = false;
    const value = $("summary-template").value;
    document.querySelectorAll("#includes input").forEach((i) => {
      if (i.value === "Student-wise Absentees List")
        i.checked = value !== "daily" && value !== "institute";
      if (i.value === "Absent Period Numbers")
        i.checked = value === "period" || value === "detailed";
    });
    render();
  };
  for (const id of [
    "absence-filter",
    "periods",
    "validation-filter",
    "contact-types",
  ])
    $(id).onchange = () => {
      state.page = 0;
      $("period-field").hidden = $("absence-filter").value !== "period";
      render();
    };
  $("search").oninput = () => {
    state.page = 0;
    renderStudents();
  };
  $("students").onchange = (e) => {
    const id = e.target.dataset.student;
    if (!id) return;
    e.target.checked ? state.selected.add(id) : state.selected.delete(id);
    $("preview-student").value = id + "|0";
    render();
  };
  $("select-all").onclick = () => {
    filtered()
      .filter((s) => contacts(s).some((c) => phone(c.mobile)))
      .forEach((s) => state.selected.add(String(s.Stud_ID)));
    render();
  };
  $("deselect-all").onclick = () => {
    state.selected.clear();
    render();
  };
  $("page-prev").onclick = () => {
    state.page--;
    renderStudents();
  };
  $("page-next").onclick = () => {
    state.page++;
    renderStudents();
  };
  $("preview-student").onchange = () => {
    $("message").textContent = message();
  };
  for (const [id, n] of [
    ["student-prev", -1],
    ["student-next", 1],
  ])
    $(id).onclick = () => {
      const s = $("preview-student");
      s.selectedIndex = Math.max(
        0,
        Math.min(s.options.length - 1, s.selectedIndex + n),
      );
      $("message").textContent = message();
    };
  $("edit-template").onclick = () => {
    $("editor-field").hidden = !$("editor-field").hidden;
    $("editor").value =
      state.workflow === "alerts" ? state.drafts.alerts : message();
    if (!$("editor-field").hidden) $("editor").focus();
  };
  $("editor").oninput = () => {
    state.drafts[state.workflow] = $("editor").value;
    if (state.workflow === "alerts")
      state.languageDrafts[$("template-language").value] = $("editor").value;
    state.edited[state.workflow] = true;
    $("message").textContent = message();
  };
  $("reset-template").onclick = () => {
    state.edited[state.workflow] = false;
    if (state.workflow === "alerts")
      state.drafts.alerts =
        $("template-language").value === "en" ? defaultAlert : "";
    $("editor").value =
      state.workflow === "alerts" ? state.drafts.alerts : message();
    render();
  };
  $("insert-token").onclick = () => {
    $("editor-field").hidden = false;
    const editor = $("editor");
    if (state.workflow !== "alerts") return;
    editor.value = state.drafts.alerts;
    editor.setRangeText(
      $("placeholder").value,
      editor.selectionStart,
      editor.selectionEnd,
      "end",
    );
    state.drafts.alerts = editor.value;
    state.edited.alerts = true;
    editor.focus();
    render();
  };
  $("save-template").onclick = run(saveTemplate);
  $("alert-template").onchange = () => {
    state.drafts.alerts =
      state.templates.find((t) => String(t.id) === $("alert-template").value)
        ?.body_text || defaultAlert;
    $("editor").value = state.drafts.alerts;
    render();
  };
  $("send").onclick = run(openReview);
  $("confirm-send").onclick = run(confirmSend);
  $("preview").onclick = () => {
    $("message").scrollIntoView({ behavior: "smooth", block: "center" });
  };
  $("copy").onclick = run(async () => {
    await navigator.clipboard.writeText(share());
    showToast("Message copied.", "success");
  });
  $("native-share").onclick = run(async () => {
    if (navigator.share) await navigator.share({ text: share() });
    else await navigator.clipboard.writeText(share());
  });
  $("whatsapp-share").onclick = run(() => {
    const mobile =
      state.workflow === "summary"
        ? phone($("recipient").value, $("country").value)
        : phone(currentContact(currentStudent() || {}).mobile);
    if (!mobile) throw Error("Select a valid destination first.");
    if (state.workflow === "summary" && !$("authorized").checked)
      throw Error("Confirm this recipient is authorized.");
    if (
      !confirm(
        "Open a WhatsApp draft for +" +
          mobile +
          "? Review the recipient before sending.",
      )
    )
      return;
    window.open(
      "https://wa.me/" + mobile + "?text=" + encodeURIComponent(share()),
      "_blank",
      "noopener,noreferrer",
    );
  });
  $("download").onclick = run(() => {
    const url = URL.createObjectURL(
      new Blob([share()], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "attendance-" + $("date").value + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $("print").onclick = () => window.print();
  $("history-open").onclick = run(async () => {
    await refreshHistory();
    openSharingDialog($("history-dialog"));
  });
  $("history-refresh").onclick = run(refreshHistory);
  $("history-search").oninput = renderHistory;
  $("history-rows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-process]");
    if (!b) return;
    run(async () => {
      const r = state.history.find((r) => String(r.id) === b.dataset.process);
      if (
        !r ||
        !confirm(
          "Submit this message to +" +
            r.mobile_number +
            "?\n" +
            r.rendered_message,
        )
      )
        return;
      b.disabled = true;
      try {
        const result = await apiClient.post(
          "/mega-communication/queue/process",
          { queue_ids: [r.id] },
        );
        showToast(
          `${result.sent_count || 0} accepted; ${result.failed_count || 0} failed.`,
          "info",
        );
        await refreshHistory();
      } finally {
        b.disabled = false;
      }
    })();
  });
}
document.addEventListener("DOMContentLoaded", () => {
  bind();
  sharingUsability=installSharingUsability({state,render,filtered,absentees,contacts,previouslyNotified,message,refreshHistory});
  init().catch((e) => {
    $("load-status").textContent =
      "Unable to initialize attendance sharing. " + e.message;
    error(e);
  });
});

function openSharingDialog(dialog) {
  const trigger = document.activeElement;
  dialog.addEventListener('close', () => { if (trigger?.isConnected) trigger.focus(); }, {once:true});
  dialog.showModal();
}
