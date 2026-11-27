import { createHallTicketDesign, isHallTicketTemplate, prepareHallTicketObjects } from "./hall-ticket-design.js";
import { installBulkReview } from "./certificate-bulk-review.js";
import { installEditorFeatures } from "./certificate-editor-features.js";
import {
  Canvas,
  StaticCanvas,
  Textbox,
  Rect,
  Circle,
  Line,
  FabricImage,
  Group,
  ActiveSelection,
  FabricObject,
} from "./certificate-fabric.js";
import {
  planSheets,
  grayscaleCanvas,
  buildCertificatePdf,
  openCertificatePrintWindow,
  printCertificateSheets,
  sheetPng,
  layoutLabels,
} from "./certificate-output.js";
import {
  createBuiltinTemplates,
  loadBrandAssets,
  resolveOptionalObjects,
  certificateStyles,
  templateWording,
} from "./certificate-builtins.js";
import {
  apiClient,
  getSchoolProfileCached,
  getSessionUserCached,
} from "./common/common.js";
import {
  fields,
  mergeText,
  validateDocument,
  encodeDocument,
  decodeDocument,
  getIssueReadiness,
} from "./certificate-domain.js";
FabricObject.customProperties = [
  "label",
  "field",
  "binding",
  "optionalField",
  "collapseGroup",
  "layoutRole",
  "bodyBottom",
  "aspectLocked",
  "lockMovementX",
  "lockMovementY",
  "lockScalingX",
  "lockScalingY",
  "lockRotation",
  "hasControls",
];
Object.assign(FabricObject.ownDefaults, {
  cornerColor: "#8848ef",
  borderColor: "#8848ef",
  cornerStyle: "circle",
  transparentCorners: false,
});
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
const types = [
  "Study",
  "Conduct",
  "Transfer",
  "Bonafide",
  "Achievement",
  "Appreciation",
  "Participation",
  "Custom",
  "Hall Ticket",
];
const icons = [
  "graduation-cap",
  "shield-check",
  "arrows-left-right",
  "identification-card",
  "trophy",
  "medal",
  "users",
  "sliders-horizontal",
  "ticket",
];
const canvas = new Canvas("design-canvas", {
  width: 1123,
  height: 794,
  backgroundColor: "#fff",
  preserveObjectStacking: true,
});
const state = {
  tab: "templates",
  tool: "placeholders",
  panel: "style",
  templates: [],
  collection: "all",
  category: "All",
  current: null,
  pages: [],
  page: 0,
  rules: {},
  zoom: 0.65,
  history: [],
  redo: [],
  busy: false,
  dirty: false,
  students: [],
  selected: new Set(),
  recipient: 0,
  issued: new Map(),
  school: {},
  user: null,
  recent: [],
  saving: false,
  issuing: false,
  lastBatch: [],
  previewPage: 0,
  previewRenderId: 0,
  studentLoading: false,
  studentOffset: 0,
  studentTotal: null,
  studentQuery: null,
};
const studio = installEditorFeatures({
  canvas,
  state,
  changed,
  toast,
  model,
  pageSize,
  stash,
  loadPage,
  applyZoom,
  fit,
  action,
  async replaceDocument(document) {
    state.current.doc = document;
    state.current.orientation =
      document.height > document.width ? "portrait" : "landscape";
    state.pages = document.pages;
    state.rules = document.fieldRules || {};
    await loadPage();
    changed();
  },
});
const bulkPreview = installBulkReview({
  state,
  model,
  toast,
  fieldKeys: fields.map(([key]) => key),
  data: studentData,
  errors: recipientErrors,
  async render(doc, student, page, dataOverride) {
    const scene = await renderedPage(
      doc.pages[page],
      dataOverride || studentData(student),
      doc,
    );
    try {
      return scene.toDataURL({ multiplier: 0.5 });
    } finally {
      scene.dispose();
    }
  },
  setSelection(ids) {
    setRecipientSelection(ids);
  },
  async focus(index) {
    state.recipient = index;
    renderRecipients();
    await preview();
  },
  contextChanged: preview,
  validationChanged: renderRecipients,
  load: loadStudents,
  metadata: () =>
    apiClient.get("/transfer-certificate/meta?include_counts=true"),
  templateType: () => typeOf(state.current).toLowerCase(),
  outputOptions,
  export: outputCertificates,
  async snapshot(student) {
    const recent = state.lastBatch.find(
      (e) =>
        e.studentId === String(student.Stud_ID) &&
        e.document.certificateType === typeOf(state.current).toLowerCase(),
    );
    if (recent) return recent;
    const history = await apiClient.get(
      "/student-certificates?stud_id=" +
        encodeURIComponent(student.Stud_ID) +
        "&certificate_type=" +
        encodeURIComponent(typeOf(state.current).toLowerCase()) +
        "&limit=1",
    );
    const record = history.certificates?.[0];
    if (!record)
      throw Error("No issued snapshot for this student and certificate type.");
    const result = await apiClient.get(
      "/student-certificates/" +
        encodeURIComponent(record.certificate_id) +
        "/snapshot",
    );
    const saved = result.certificate;
    if (!saved?.design_document)
      throw Error("This older certificate has no saved design snapshot.");
    return {
      document: saved.design_document,
      data: saved.merged_data,
      label: saved.certificate_id,
      studentId: String(student.Stud_ID),
    };
  },
  async year() {
    const r = await apiClient.get("/admin/currentAcademicYear");
    return r.data?.AcademicYear || r.AcademicYear || "";
  },
});
let timer,
  toastTimer,
  readinessTimer,
  clipboard,
  revision = 0;
function toast(s) {
  $("#toast").textContent = s;
  $("#toast").style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").style.display = "none"), 4500);
}
function btn(a, s, i = "") {
  return `<button data-action="${a}">${i ? `<i class="ph ph-${i}"></i>` : ""}${s}</button>`;
}
function schoolName() {
  return (
    state.school.school_name ||
    state.school.SchoolName ||
    state.school.name ||
    "YOUR SCHOOL NAME"
  );
}
function pageSize() {
  return state.current?.orientation === "portrait" ? [794, 1123] : [1123, 794];
}
function stash() {
  if (state.current) state.pages[state.page] = cleanPage(canvas.toObject());
}
function setRecipientSelection(ids) {
  bulkPreview.recordSelection([...state.selected], ids);
  state.selected = new Set(ids);
  renderRecipients();
}
function model() {
  stash();
  return {
    ...state.current?.doc,
    certificateType: typeOf(state.current).toLowerCase(),
    schema: "certificate-studio",
    version: 1,
    pages: structuredClone(state.pages),
    activePage: state.page,
    fieldRules: structuredClone(state.rules),
    width: pageSize()[0],
    height: pageSize()[1],
    legacyBody:
      state.current?.doc?.legacyBody ||
      (!state.current?.doc ? state.current?.body_html : undefined),
  };
}
function addText(text, opts = {}) {
  const o = new Textbox(text, {
    left: 100,
    top: 330,
    width: 920,
    fontFamily: "Georgia",
    fontSize: 25,
    fill: "#14254d",
    textAlign: "center",
    lineHeight: 1.6,
    ...opts,
  });
  canvas.add(o);
  return o;
}
function wording(type) {
  return templateWording[type] || templateWording.Study;
}
function typeOf(t) {
  if (isHallTicketTemplate(t)) return "Hall Ticket";
  return (
    types.find((x) =>
      t.certificate_type?.toLowerCase().startsWith(x.toLowerCase()),
    ) || "Custom"
  );
}
function renderLibrary() {
  $("#categories").innerHTML = ["All", ...types]
    .map(
      (x, i) =>
        `<button data-category="${x}" class="${state.category === x ? "active" : ""}"><i class="ph ph-${i ? icons[i - 1] : "squares-four"}"></i>${x === "All" ? "All templates" : x}</button>`,
    )
    .join("");
  const styleFilter = $("#style-filter")?.value || "";
  const q = $("#template-search").value.toLowerCase(),
    orientation = $("#orientation-filter").value;
  const shown = state.templates.filter((t) => {
    const col = state.collection;
    return (
      (!styleFilter || t.style === styleFilter) &&
      (state.category === "All" || typeOf(t) === state.category) &&
      (!orientation || t.orientation === orientation) &&
      t.template_name.toLowerCase().includes(q) &&
      (col === "trash"
        ? t.trash
        : col === "archived"
          ? t.archived
          : !t.trash && !t.archived) &&
      (col !== "favorites" || t.favorite) &&
      (col !== "mine" || !t.builtin) &&
      (col !== "library" || t.builtin) &&
      (col !== "recent" || state.recent.includes(t.key))
    );
  });
  $("#template-count").textContent = `${shown.length} templates`;
  $("#template-grid").innerHTML = shown.length
    ? shown
        .map(
          (t) =>
            `<article class="template-card"><div class="thumbnail" data-open="${t.key}" tabindex="0" role="button" aria-label="Edit ${esc(t.template_name)}"><span class="status-pill ${t.is_active ? "" : "draft"}">${t.is_active ? "Active" : "Draft"}</span>${t.thumb ? `<img src="${t.thumb}" alt="${esc(t.template_name)} design">` : '<div class="blank-thumbnail"><i class="ph ph-file-plus"></i><strong>Blank Canvas</strong><span>A fresh start for your next idea.</span></div>'}</div><div class="card-info"><div class="card-name"><h2>${esc(t.template_name)}</h2><button data-card="favorite" data-key="${t.key}" title="Toggle favorite" style="color:${t.favorite ? "#8344de" : "inherit"}"><i class="ph ph-heart"></i></button><button data-card="menu" data-key="${t.key}" title="Template actions"><i class="ph ph-dots-three-vertical"></i></button></div><div class="card-meta"><i class="ph ph-file"></i> A4 · ${t.orientation === "portrait" ? "Portrait" : "Landscape"}</div><div class="card-meta"><i class="ph ph-${t.builtin ? "sparkle" : "clock"}"></i> ${t.builtin ? "Built-in · " + esc(t.style || "") : t.id ? "School-customized copy" : "Unsaved design"}${t.is_default ? " · Default" : ""}</div><div class="card-actions"><button class="primary" data-open="${t.key}"><i class="ph ph-play"></i> Use template</button><button data-card="preview" data-key="${t.key}" title="Preview design"><i class="ph ph-eye"></i>Preview</button></div><div class="card-menu" id="menu-${t.key}" hidden>${["duplicate", "default", ...(t.builtin ? [] : ["rename", "archive", "trash", "restore", "delete"])].map((a) => `<button data-card="${a}" data-key="${t.key}">${a === "duplicate" ? "Duplicate & customize" : a === "default" ? "Set as default" : a[0].toUpperCase() + a.slice(1)}</button>`).join("")}</div></div></article>`,
        )
        .join("")
    : '<div class="empty-state">No templates here yet. Choose a different filter or create a template.</div>';
}
async function openTemplate(t) {
  if (state.current?.key === t.key) {
    await switchTab("editor");
    return;
  }
  if (state.dirty) {
    await save();
    if (state.dirty) {
      toast("Save failed. Export your design before opening another template.");
      return;
    }
  }
  t = structuredClone(t);
  state.current = t;
  if (t.doc?.linkedBranding !== false) t.doc = refreshBranding(t.doc);
  state.pages = structuredClone(t.doc?.pages || []);
  state.rules = structuredClone(t.doc?.fieldRules || {});
  state.page = 0;
  if (!state.pages.length) {
    const div = new DOMParser().parseFromString(
      t.body_html || "",
      "text/html",
    ).body;
    state.busy = true;
    canvas.clear();
    canvas.backgroundColor = "#fff";
    addText(div.textContent || "Double-click to write your certificate", {
      top: 220,
      width: 900,
      fontSize: 24,
    });
    state.pages = [canvas.toObject()];
    state.busy = false;
  }
  state.page = Math.max(
    0,
    Math.min(t.doc?.activePage ?? 0, state.pages.length - 1),
  );
  $("#document-name").value = t.template_name;
  state.history = [];
  state.redo = [];
  await loadPage();
  state.history = [JSON.stringify(model())];
  state.recent = [t.key, ...state.recent.filter((x) => x !== t.key)].slice(
    0,
    20,
  );
  await switchTab("editor");
  fit();
  $("#save-state").textContent = t.id
    ? "Saved to school"
    : t.builtin
      ? "Library template"
      : "Unsaved design";
}
async function loadPage() {
  state.busy = true;
  await canvas.loadFromJSON(state.pages[state.page]);
  const [w, h] = pageSize();
  canvas.setDimensions({ width: w, height: h });
  highlightFields();
  canvas.requestRenderAll();
  state.busy = false;
  $("#page-select").innerHTML = state.pages
    .map(
      (_, i) =>
        `<option value="${i}" ${state.page === i ? "selected" : ""}>Page ${i + 1} / ${state.pages.length}</option>`,
    )
    .join("");
  renderProperties();
  fit();
  studio.centerView();
  studio.schedulePages();
}
function applyZoom() {
  const [w, h] = pageSize();
  canvas.setDimensions({ width: w * state.zoom, height: h * state.zoom });
  canvas.setZoom(state.zoom);
  $("#zoom-label").textContent = Math.round(state.zoom * 100) + "%";
  studio.refreshView();
}
function fit() {
  if (state.tab !== "editor") return;
  const a = $("#canvas-scroll"),
    [w, h] = pageSize();
  state.zoom = Math.max(
    0.15,
    Math.min((a.clientWidth - 45) / w, (a.clientHeight - 45) / h, 1),
  );
  applyZoom();
}
function recoveryKey() {
  return `certificate-studio:${location.host}:${state.school.school_name || state.school.name || "school"}:${state.user?.username || "anonymous"}`;
}
function changed(refreshProperties = true) {
  if (state.busy || !state.current) return;
  revision++;
  state.dirty = true;
  stash();
  const json = JSON.stringify(model());
  if (state.history.at(-1) !== json) state.history.push(json);
  if (state.history.length > 70) state.history.shift();
  state.redo = [];
  $("#save-state").textContent = "Unsaved changes";
  try {
    sessionStorage.setItem(
      recoveryKey(),
      JSON.stringify({ template: state.current, doc: model() }),
    );
  } catch {
    toast("Recovery storage is full. Save or export your design.");
  }
  clearTimeout(timer);
  timer = setTimeout(save, 1600);
  if (refreshProperties !== false) renderProperties();
  studio.schedulePages();
}
async function thumbnail(doc) {
  const c = new StaticCanvas(null, { width: doc.width, height: doc.height });
  await c.loadFromJSON(doc.pages[0]);
  const url = c.toDataURL({ multiplier: 0.35 });
  c.dispose();
  return url;
}
async function save() {
  if (!state.current || state.saving) return;
  clearTimeout(timer);
  state.saving = true;
  const rev = revision,
    t = state.current;
  $("#save-state").textContent = "Saving…";
  try {
    const doc = model(),
      sheet = await renderedPage(doc.pages[0], null);
    const svg = sheet
      .toSVG()
      .replace(/[^\x00-\x7F]/gu, (c) => "&#" + c.codePointAt(0) + ";");
    sheet.dispose();
    const payload = {
      template_name: $("#document-name").value.trim() || "Untitled certificate",
      certificate_type: t.certificate_type,
      page_size: "A4",
      orientation: t.orientation,
      body_html: encodeDocument(doc, svg),
      placeholders_text: fields.map((f) => "{{" + f[0] + "}}").join(", "),
      header_note: t.header_note || "",
      footer_note: t.footer_note || "",
      is_active: t.is_active ?? true,
      expected_revision: t.revision || null,
    };
    const wasBuiltin = t.builtin;
    const r =
      t.id && !t.builtin
        ? await apiClient.put(`/admin/templates/certificates/${t.id}`, payload)
        : await apiClient.post("/admin/templates/certificates", payload);
    Object.assign(t, r.data, {
      doc,
      builtin: false,
      key: "saved-" + r.data.id,
    });
    const savedIndex = state.templates.findIndex(
      (x) => !x.builtin && x.id === t.id,
    );
    if (savedIndex < 0) state.templates.push(t);
    else state.templates[savedIndex] = t;
    t.thumb = await thumbnail(doc);
    if (revision === rev) {
      state.dirty = false;
      sessionStorage.removeItem(recoveryKey());
      $("#save-state").textContent = "Saved to school";
    } else timer = setTimeout(save, 1000);
  } catch (e) {
    $("#save-state").textContent = "Save failed · retry";
    toast(e.message || "Unable to save. Recovery copy kept in this session.");
  } finally {
    state.saving = false;
  }
}
async function undo(redo = false) {
  if (redo) {
    const item = state.redo.pop();
    if (!item) return;
    state.history.push(item);
  } else {
    if (state.history.length < 2) return;
    state.redo.push(state.history.pop());
  }
  const d = JSON.parse(state.history.at(-1));
  state.current.doc = d;
  state.pages = d.pages;
  state.rules = d.fieldRules || {};
  state.current.orientation = d.height > d.width ? "portrait" : "landscape";
  state.page = Math.min(d.activePage ?? state.page, d.pages.length - 1);
  await loadPage();
  state.dirty = true;
  revision++;
  $("#save-state").textContent = "Unsaved changes";
  clearTimeout(timer);
  timer = setTimeout(save, 1600);
}
async function switchTab(tab) {
  if (tab !== "templates" && !state.current) {
    if (state.templates[0]) await openTemplate(state.templates[0]);
    else return;
  }
  stash();
  state.tab = tab;
  for (const x of ["templates", "editor", "data", "preview"])
    $(`#${x}-view`).hidden = x !== tab;
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "templates") renderLibrary();
  if (tab === "editor") {
    renderTools();
    setTimeout(applyZoom, 0);
  }
  if (tab === "data") renderData();
  if (tab === "preview") {
    $("#issue-type").value = typeOf(state.current);
    $("#conduct-label").hidden = !["Conduct", "Transfer"].includes(
      typeOf(state.current),
    );
    $("#reason-label").hidden = typeOf(state.current) !== "Transfer";
    bulkPreview.activate();
    await preview();
  }
}
function renderTools() {
  const tools = [
    ["templates", "squares-four", "Templates"],
    ["text", "text-t", "Text"],
    ["elements", "shapes", "Elements"],
    ["uploads", "upload-simple", "Uploads"],
    ["placeholders", "brackets-curly", "Fields"],
    ["brand", "palette", "Brand kit"],
  ];
  $("#tool-rail").innerHTML = tools
    .map(
      ([id, icon, label]) =>
        `<button data-tool="${id}" class="${state.tool === id ? "active" : ""}" title="${label}"><i class="ph ph-${icon}"></i>${label}</button>`,
    )
    .join("");
  const tokens = fields
    .map(
      ([key, label]) =>
        `<button class="field-token" data-field="${key}" title="Insert ${label}" draggable="true"><code>{{${key}}}</code><i class="ph ph-plus-circle"></i></button>`,
    )
    .join("");
  $("#tool-panel").innerHTML =
    state.tool === "placeholders"
      ? `<h2>Placeholders</h2><p>Click a field to insert at the text caret, or add it to the canvas.</p><input id="tool-field-search" aria-label="Find placeholder" placeholder="Search fields…"><h3>Student & school fields</h3><div id="tool-fields">${tokens}</div>`
      : state.tool === "text"
        ? `<h2>Add text</h2><p>Double-click any text to edit it directly on your certificate.</p>${btn("heading", "Add a heading", "text-h")}${btn("subheading", "Add a subheading")}${btn("paragraph", "Add body text")}<h3>Quick actions</h3>${btn("group", "Group selection")}${btn("ungroup", "Ungroup selection")}`
        : state.tool === "elements"
          ? `<h2>Elements</h2><p>Simple details. Beautiful documents.</p>${btn("rectangle", "Rectangle", "rectangle")}${btn("circle", "Circle", "circle")}${btn("line", "Divider line", "minus")}${btn("frame", "Decorative frame", "corners-out")}${btn("watermark", "Text watermark", "drop")}`
          : state.tool === "uploads"
            ? `<h2>Uploads</h2><p>PNG, JPEG or WebP · up to 5 MB. Transparency is preserved.</p>${btn("upload", "Upload image", "upload-simple")}<p>Drag an image onto the canvas. Images keep their aspect ratio.</p>${btn("crop", "Crop selected image")}${btn("replace", "Replace selected image")}`
            : state.tool === "brand"
              ? `<h2>School brand kit</h2><p>${esc(schoolName())}</p>${btn("school-name", "Insert school name", "bank")}${btn("upload", "Add logo / seal / signature", "image")}<a class="brand-link" href="SetUpSchoolDetails.html">Manage school identity ↗</a>`
              : `<h2>Your templates</h2><p>Choose another design in the template library.</p>${btn("library", "Open template library", "squares-four")}${btn("export-design", "Export editable design", "download-simple")}`;
}
function renderProperties() {
  renderBaseProperties();
  studio.selectionTools();
}
function renderBaseProperties() {
  const o = canvas.getActiveObject(),
    target = $("#properties-content");
  document
    .querySelectorAll("[data-panel]")
    .forEach((b) =>
      b.classList.toggle("active", b.dataset.panel === state.panel),
    );
  if (state.panel === "layers") {
    target.innerHTML =
      "<h3>OBJECTS · " +
      canvas.getObjects().length +
      "</h3>" +
      [...canvas.getObjects()]
        .reverse()
        .map((obj, i) => {
          const index = canvas.getObjects().length - 1 - i;
          return `<div class="layer-row ${canvas.getActiveObjects().includes(obj) ? "selected" : ""}" draggable="true" data-layer="${index}"><i class="ph ph-${obj.text ? "text-t" : obj.type === "image" ? "image" : "shapes"}"></i><span data-select-layer="${index}" title="Double-click to rename">${esc(obj.label || obj.text?.slice(0, 30) || obj.type)}</span><button data-layer-toggle="visible" data-index="${index}" title="Show/hide"><i class="ph ph-${obj.visible ? "eye" : "eye-slash"}"></i></button><button data-layer-toggle="lock" data-index="${index}" title="Lock/unlock"><i class="ph ph-${obj.lockMovementX ? "lock" : "lock-open"}"></i></button></div>`;
        })
        .join("");
    return;
  }
  if (state.panel === "page") {
    target.innerHTML = `<h3>Paper & orientation</h3><p class="muted">A4 · 297 × 210 mm</p><select id="page-orientation"><option value="landscape" ${state.current?.orientation === "landscape" ? "selected" : ""}>Horizontal · landscape</option><option value="portrait" ${state.current?.orientation === "portrait" ? "selected" : ""}>Vertical · portrait</option></select><h3>Page background</h3><input type="color" id="page-background" value="${typeof canvas.backgroundColor === "string" ? canvas.backgroundColor : "#ffffff"}"><h3>Branding</h3><label class="check-row"><input type="checkbox" id="linked-branding" ${state.current?.doc?.linkedBranding !== false ? "checked" : ""}> Link to main school settings</label><p class="muted">Disable to explicitly override school branding in this copy.</p><h3>Document</h3><label class="check-row"><input type="checkbox" id="template-active" ${state.current?.is_active ? "checked" : ""}> Active template</label><p class="muted">Each page is exported at its physical A4 dimensions.</p>`;
    return;
  }
  if (!o) {
    target.innerHTML =
      '<h3>Make it yours</h3><p class="muted">Select an element to adjust its style and position. Hold Shift to select multiple objects.</p><h3>Keyboard shortcuts</h3><p class="muted">Ctrl Z · Undo<br>Ctrl Shift Z · Redo<br>Ctrl D · Duplicate<br>Arrow keys · Move<br>Shift + arrows · Move by 10 px<br>Delete · Remove</p>';
    return;
  }
  target.innerHTML = `<h3>Size & position</h3><div class="prop-grid">${[
    ["left", "X", o.left],
    ["top", "Y", o.top],
    ["angle", "Rotation", o.angle],
    ["opacity", "Opacity", o.opacity],
  ]
    .map(
      ([key, label, value]) =>
        `<label>${label}<input data-prop="${key}" type="number" step="${key === "opacity" ? ".1" : "1"}" ${key === "opacity" ? 'min="0" max="1"' : ""} value="${Math.round(value * 100) / 100}"></label>`,
    )
    .join("")}</div><h3>Selection</h3><div class="property-actions">${[
    ["center-x", "Center horizontally"],
    ["center-y", "Center vertically"],
    ["forward", "Bring forward"],
    ["backward", "Send backward"],
    ["front", "Bring to front"],
    ["back", "Send to back"],
    ["lock", "Lock / unlock"],
    ["group", "Group"],
    ["ungroup", "Ungroup"],
    ["duplicate", "Duplicate"],
    ["delete", "Delete"],
  ]
    .map(([a, s]) => btn(a, s))
    .join(
      "",
    )}</div>${o.text !== undefined ? `<h3>Text layout</h3><div class="prop-grid"><label>Line spacing<input data-prop="lineHeight" type="number" min=".7" step=".1" value="${o.lineHeight}"></label><label>Letter spacing<input data-prop="charSpacing" type="number" value="${o.charSpacing}"></label><label>Text box width<input data-prop="width" type="number" min="20" value="${Math.round(o.width)}"></label></div>${btn("fit-text", "Fit text inside page")}` : ""}${o.type === "image" ? `<h3>Image</h3>${btn("crop", "Crop image")}${btn("replace", "Replace image")}` : ""}`;
  if (o.fontSize) $("#font-size").value = o.fontSize;
  if (o.fontFamily) $("#font-family").value = o.fontFamily;
}
function insertField(key) {
  const token = "{{" + key + "}}",
    o = canvas.getActiveObject();
  if (o?.isEditing) {
    o.insertChars(token, undefined, o.selectionStart, o.selectionEnd);
    o.setCoords();
    canvas.requestRenderAll();
    changed();
  } else if (o?.text !== undefined) {
    o.set("text", o.text + token);
    canvas.requestRenderAll();
    changed();
  } else {
    canvas.setActiveObject(
      addText(token, {
        left: 350,
        top: 340,
        width: 400,
        label: fields.find((f) => f[0] === key)?.[1],
        field: key,
      }),
    );
    changed();
  }
}
function renderData() {
  const q = $("#field-search").value.toLowerCase();
  $("#field-library").innerHTML = fields
    .filter(([key, label]) => (key + label).toLowerCase().includes(q))
    .map(
      ([key, label]) =>
        `<button data-field="${key}"><span>${label}</span><code>{{${key}}}</code></button><div class="field-rules"><label><input data-field-required="${key}" type="checkbox" ${state.rules[key]?.required === false ? "" : "checked"}> Required</label><input data-field-fallback="${key}" placeholder="Optional fallback" aria-label="${label} fallback" value="${esc(state.rules[key]?.fallback || "")}"><select data-field-case="${key}" aria-label="${label} text case"><option value="">Original case</option><option value="upper" ${state.rules[key]?.textCase === "upper" ? "selected" : ""}>UPPERCASE</option><option value="lower" ${state.rules[key]?.textCase === "lower" ? "selected" : ""}>lowercase</option></select>${key.startsWith("date_") || key === "issue_date" ? `<select data-field-date="${key}" aria-label="Date format"><option value="">Original date</option><option value="long" ${state.rules[key]?.dateFormat === "long" ? "selected" : ""}>05 November 2026</option><option value="short" ${state.rules[key]?.dateFormat === "short" ? "selected" : ""}>05/11/2026</option></select>` : ""}</div>`,
    )
    .join("");
  const errors = validateDocument(model(), null);
  $("#field-validation").innerHTML = errors.length
    ? errors
        .map((e) => `<p class="validation-box warning">${esc(e)}</p>`)
        .join("")
    : '<p class="validation-box">All placeholders are recognized.</p>';
}
function studentData(s) {
  return {
    ...(isHallTicketTemplate(state.current || {}) ? {
      student_id:s?.Stud_ID || '', exam_name:'Examination (design preview)',hall_ticket_number:'PREVIEW',seat_number:'001',
      exam_center:'Exam centre (design preview)', exam_timetable:'Subject  |  Examination date  |  Start – End',instructions:'',student_photo:s?.photo_base64 || '',qr_code:'preview',
    } : {}),
    ...state.brand,
    name: s?.Stud_Name || "",
    father_name: s?.Father_Name || "",
    mother_name: s?.Mother_Name || "",
    admission_no: s?.AdmnNo || "",
    roll_no: s?.RollNo || s?.Roll_No || "",
    course: s?.Course || "",
    last_class_studied: s?.Course || "",
    section: s?.Section || "",
    date_of_birth: s?.DOB || s?.Date_Of_Birth || "",
    date_of_joining: s?.Doj || s?.Date_Of_Joining || "",
    date_of_leaving: s?.Date_Of_Leaving || "",
    academic_year: $("#academic-year").value,
    school_name: state.brand?.school_name || "",
    issue_date: $("#issue-date").value,
    signatory: $("#signatory").value,
    mobile: s?.Mobile || "",
    conduct: $("#conduct").value || s?.Conduct || "",
    purpose: $("#purpose").value,
    reason_for_leaving: $("#reason-for-leaving").value,
    place_of_issue:
      $("#place-of-issue").value || state.brand?.place_of_issue || "",
    certificate_no: "Assigned on issue",
    certificate_number: "Assigned on issue",
  };
}
function walk(objects, fn) {
  for (const o of objects) {
    fn(o);
    if (o.objects) walk(o.objects, fn);
  }
}
async function renderedPage(page, data, documentOverride) {
  const doc = documentOverride || model(),
    c = new StaticCanvas(null, { width: doc.width, height: doc.height }),
    json = structuredClone(page);
  if (data && isHallTicketTemplate(doc)) {
    json.objects = await prepareHallTicketObjects(json.objects, data, doc);
  } else if (data) {
    json.objects = resolveOptionalObjects(json.objects || [], data);
    walk(json.objects || [], (o) => {
      if (typeof o.text === "string")
        o.text = mergeText(o.text, data, doc.fieldRules);
    });
  }
  await document.fonts.ready;
  try {
    await c.loadFromJSON(json);
    if (data) layoutMergedCanvas(c, doc);
    c.renderAll();
    return c;
  } catch (error) {
    c.dispose();
    throw error;
  }
}
async function preview() {
  if (!state.current) return;
  const token = ++state.previewRenderId,
    doc = model(),
    s = state.students[state.recipient];
  bulkPreview.prepareContext(doc);
  const image = $("#certificate-preview");
  image.removeAttribute("src");
  $("#preview-render-status").textContent = "Loading certificate…";
  try {
    const entry = await bulkPreview.resolveEntry(s, doc);
    state.previewPage = Math.min(
      state.previewPage,
      entry.document.pages.length - 1,
    );
    const scene = await renderedPage(
      entry.document.pages[state.previewPage],
      entry.data,
      entry.document,
    );
    try {
      if (token !== state.previewRenderId) return;
      bulkPreview.onFocused(s, entry);
      image.src = scene.toDataURL({ multiplier: 1 });
      image.alt = s
        ? "Certificate preview for " + s.Stud_Name
        : "Certificate template preview";
      $("#preview-render-status").textContent = "";
    } finally {
      scene.dispose();
    }
  } catch (error) {
    if (token === state.previewRenderId) {
      $("#preview-render-status").textContent =
        "Preview unavailable: " + error.message;
    }
  }
  if (token === state.previewRenderId) renderRecipients();
}
function recipientErrors(student, doc = model()) {
  const renderError = bulkPreview?.errorFor(student.Stud_ID);
  return [
    ...validateDocument(doc, studentData(student)),
    ...(renderError ? [renderError] : []),
  ];
}
function readyStudents(doc = model()) {
  return state.students.filter(
    (s) =>
      state.selected.has(String(s.Stud_ID)) && !recipientErrors(s, doc).length,
  );
}
function renderRecipients() {
  const doc = model();
  bulkPreview.prepareContext(doc);
  const focused = document.activeElement?.closest("#recipient-list")
    ? document.activeElement.dataset.student
    : null;
  $("#recipient-list").innerHTML = state.students.length
    ? bulkPreview
        .orderedStudents()
        .map(({ student: s, index: i }) => {
          const errors = recipientErrors(s, doc);
          return `<label class="recipient-row ${i === state.recipient ? "active" : ""}" data-recipient="${i}"><input type="checkbox" data-student="${esc(s.Stud_ID)}" ${state.selected.has(String(s.Stud_ID)) ? "checked" : ""}><span><strong>${esc(s.Stud_Name)}</strong><small>${esc(s.AdmnNo || s.Stud_ID)} · ${esc(s.Course)} ${esc(s.Section)}</small><small style="color:${errors.length ? "#ba7c24" : "#348253"}">${errors.length ? esc(errors[0]) : "Ready to issue"}</small></span></label>`;
        })
        .join("")
    : '<p class="muted">Choose a class and load students to begin.</p>';
  if (focused)
    $("#recipient-list")
      .querySelector(`[data-student="${CSS.escape(focused)}"]`)
      ?.focus({ preventScroll: true });
  const selected = state.selected.size,
    ready = readyStudents(doc).length;
  $("#validation-summary").innerHTML =
    `<div class="validation-box ${selected > ready ? "warning" : ""}">${selected} selected · ${ready} ready · ${selected - ready} need review</div>`;
  const readiness = getIssueReadiness({
    loaded: state.students.length,
    selected,
    ready,
    issuing: state.issuing,
    loading: state.studentLoading,
    skipIncomplete: $("#skip-incomplete").checked,
    canIssue: !state.user?.role || state.user.role === "admin",
  });
  $("#issue-button").textContent = state.issuing
    ? "Generating…"
    : `Generate ${ready} certificate${ready === 1 ? "" : "s"}`;
  $("#issue-button").disabled = !readiness.enabled || bulkPreview.dirty();
  $("#issue-button").title = readiness.message;
  if (isHallTicketTemplate(state.current || {})) {
    $('#issue-button').textContent='Save & generate in Hall Tickets';
    $('#issue-button').disabled=state.saving;
    $('#issue-button').title='Hall ticket numbering, timetable and batches are managed in Hall Tickets.';
  }
  renderIssueReadiness(readiness, doc);
  $("#select-all").checked =
    !!state.students.length && selected === state.students.length;
  $("#select-all").indeterminate =
    selected > 0 && selected < state.students.length;
  bulkPreview.refresh();
}
function renderIssueReadiness(readiness, doc) {
  const target = $("#issue-readiness"),
    counts = new Map();
  for (const student of state.students) {
    if (!state.selected.has(String(student.Stud_ID))) continue;
    for (const error of recipientErrors(student, doc))
      counts.set(error, (counts.get(error) || 0) + 1);
  }
  target.classList.toggle("is-ready", readiness.enabled);
  target.dataset.code = readiness.code;
  const fieldFor = {
    academic_year: "academic-year",
    issue_date: "issue-date",
    signatory: "signatory",
    conduct: "conduct",
    reason_for_leaving: "reason-for-leaving",
    purpose: "purpose",
    place_of_issue: "place-of-issue",
  };
  let actions = "";
  if (readiness.code === "empty")
    actions = '<button data-issue-fix="load">Load class & preview</button>';
  if (readiness.code === "unselected")
    actions =
      '<button data-issue-fix="select-all">Select loaded students</button>';
  const errors = [...counts];
  if (["incomplete", "blocked"].includes(readiness.code)) {
    for (const [key, id] of Object.entries(fieldFor)) {
      const label = fields.find((f) => f[0] === key)?.[1];
      if (counts.has("Missing " + label)) {
        actions += `<button data-issue-field="${id}">Set ${esc(label.toLowerCase())}</button>`;
        break;
      }
    }
    if (errors.some(([error]) => error.toLowerCase().includes("school name")))
      actions +=
        '<a href="SetUpSchoolDetails.html">Complete school settings ↗</a>';
    if (
      errors.some(
        ([error]) =>
          error.startsWith("Unknown placeholder") ||
          error.startsWith("Preview unavailable"),
      )
    )
      actions += '<button data-issue-fix="design">Check template</button>';
    actions +=
      '<button data-issue-fix="review">Review incomplete records</button>';
    if (readiness.code === "blocked")
      actions +=
        '<button data-issue-fix="keep-ready">Select only ready students</button>';
  }
  target.innerHTML = `<p>${esc(readiness.message)}</p>${
    ["incomplete", "blocked"].includes(readiness.code)
      ? "<ul>" +
        errors
          .slice(0, 5)
          .map(
            ([error, count]) =>
              `<li>${esc(error)} <span>(${count} recipient${count === 1 ? "" : "s"})</span></li>`,
          )
          .join("") +
        "</ul>"
      : ""
  }${actions ? '<div class="issue-fix-actions">' + actions + "</div>" : ""}`;
}
async function loadStudents(append = false) {
  if (state.studentLoading) return;
  state.studentLoading = true;
  const button = $('[data-action="load-students"]'),
    more = $("#load-more-students");
  button.disabled = true;
  more.disabled = true;
  button.textContent = "Loading…";
  try {
    const query =
        append && state.studentQuery
          ? state.studentQuery
          : {
              q: $("#student-search").value,
              course: $("#student-class").value,
              section: $("#student-section").value,
            },
      offset = append ? state.studentOffset : 0;
    const params = new URLSearchParams({
      ...query,
      limit: "200",
      offset: String(offset),
      include_tc_details: "false",
    });
    const result = await apiClient.get(
        "/transfer-certificate/students?" + params,
      ),
      rows = result.students || [];
    if (!append) {
      state.students = [];
      state.selected = new Set();
      state.recipient = 0;
    }
    const seen = new Set(state.students.map((s) => String(s.Stud_ID)));
    for (const student of rows)
      if (!seen.has(String(student.Stud_ID))) {
        state.students.push(student);
        state.selected.add(String(student.Stud_ID));
        seen.add(String(student.Stud_ID));
      }
    state.studentQuery = query;
    state.studentOffset = offset + rows.length;
    state.studentTotal = Number.isFinite(result.total) ? result.total : null;
    more.hidden = !(result.has_more ?? rows.length === 200);
    $("#batch-load-status").textContent =
      `${state.students.length}${state.studentTotal !== null ? " of " + state.studentTotal : ""} students loaded${query.course ? " · Class " + query.course : ""}${query.section ? " / " + query.section : ""}.`;
    await preview();
    bulkPreview.onLoaded(!append);
    toast(`${state.students.length} students loaded and selected for preview`);
  } catch (error) {
    toast(error.message || "Student records unavailable");
  } finally {
    state.studentLoading = false;
    button.disabled = false;
    more.disabled = false;
    button.textContent = "Load class & preview";
    if (state.current && state.tab === "preview") renderRecipients();
  }
}
function issuanceKey(key) {
  const storage = recoveryKey() + ":issue:" + key;
  let id = sessionStorage.getItem(storage);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(storage, id);
  }
  return id;
}
function download(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
function outputOptions() {
  return {
    layout: $("#output-layout").value,
    orientation: $("#output-orientation").value,
    color: $("#output-color").value,
    margin: Number($("#output-margin").value),
  };
}
function validateOutputScene(scene, doc) {
  for (const object of scene.getObjects()) {
    if (!object.visible) continue;
    const box = object.getBoundingRect();
    if (
      box.left < -1.1 ||
      box.top < -1.1 ||
      box.left + box.width > doc.width + 1.1 ||
      box.top + box.height > doc.height + 1.1
    )
      throw Error(
        `Element “${object.label || object.text?.slice(0, 40) || object.type}” extends beyond the certificate page. Move or resize it in the editor before printing.`,
      );
  }
}
async function renderOutputFrames(entries, options) {
  const frames = [];
  for (const entry of entries) {
    const doc = entry.document || model();
    for (let i = 0; i < doc.pages.length; i++) {
      const c = await renderedPage(doc.pages[i], entry.data, doc);
      try {
        validateOutputScene(c, doc);
        const source = c.toCanvasElement(300 / 96),
          raster = options.color === "bw" ? grayscaleCanvas(source) : source;
        frames.push({
          image: raster.toDataURL("image/png"),
          width: doc.width,
          height: doc.height,
          label: (entry.label || "Certificate") + " · page " + (i + 1),
        });
      } finally {
        c.dispose();
      }
    }
  }
  return frames;
}
async function outputCertificates(
  entries,
  { filename = "certificates", asPrint = false, forcePdf = false } = {},
) {
  if (!entries.length) throw Error("Select at least one certificate.");
  // Open synchronously in the click handler, before font/image rendering, to retain popup permission.
  const printWindow = asPrint ? openCertificatePrintWindow() : null,
    options = outputOptions();
  try {
    const frames = await renderOutputFrames(entries, options),
      sheets = planSheets(frames, options);
    if (asPrint) {
      await printCertificateSheets(printWindow, sheets, { title: filename });
      return sheets.length;
    }
    if (!forcePdf && $("#export-format").value === "png") {
      for (let i = 0; i < sheets.length; i++)
        download(await sheetPng(sheets[i]), filename + "-" + (i + 1) + ".png");
    } else buildCertificatePdf(sheets, filename).save(filename + ".pdf");
    return sheets.length;
  } catch (error) {
    if (printWindow && !printWindow.closed) {
      printWindow.document.body.textContent =
        "Certificate printing failed: " + error.message;
    }
    throw error;
  }
}
async function exportFor(
  data,
  filename = "certificate",
  asPrint = false,
  documentOverride,
) {
  return outputCertificates(
    [{ data, document: documentOverride || model(), label: filename }],
    { filename, asPrint },
  );
}
function selectedPreviewEntries() {
  const selected = state.students.filter((s) =>
    state.selected.has(String(s.Stud_ID)),
  );
  if (!selected.length)
    throw Error(
      "Select students before exporting or printing a batch preview.",
    );
  const doc = model(),
    entries = selected.map((s) => ({
      document: doc,
      data: studentData(s),
      label: s.Stud_Name + " · PREVIEW",
    })),
    valid = entries.filter(
      (entry) => !validateDocument(doc, entry.data).length,
    );
  if (valid.length !== entries.length && !$("#skip-incomplete").checked)
    throw Error(
      "Some selected records are incomplete. Fix their data or enable Skip incomplete records.",
    );
  if (!valid.length)
    throw Error(
      "No complete recipients are selected. Check the validation summary.",
    );
  if (valid.length < entries.length)
    toast(
      `${entries.length - valid.length} incomplete recipient(s) skipped in preview output.`,
    );
  return valid;
}
async function issue() {
  if (isHallTicketTemplate(state.current || {})) { await save(); if (!state.dirty && state.current?.id) location.href="HallTickets.html"; return; }
  if (state.issuing) return;
  if (bulkPreview.dirty())
    throw Error("Filters changed. Reload students before issuing.");
  $("#issue-type").value = typeOf(state.current);
  if (typeOf(state.current) === "Transfer") {
    location.href = "TransferCertificate.html";
    return;
  }
  const selected = state.students.filter((s) =>
      state.selected.has(String(s.Stud_ID)),
    ),
    ready = readyStudents();
  if (selected.length !== ready.length && !$("#skip-incomplete").checked) {
    toast("Fix incomplete records or enable “Skip incomplete records”.");
    return;
  }
  if (!ready.length) return;
  state.issuing = true;
  state.lastBatch = [];
  renderRecipients();
  $("#export-batch").disabled = $("#print-batch").disabled = true;
  // Freeze the design and input values for this run. Changes made while issuing belong to the next run.
  const design = model(),
    input = ready.map((s) => ({
      student: structuredClone(s),
      data: studentData(s),
    })),
    type = $("#issue-type").value.toLowerCase(),
    templateKey = state.current.key,
    templateId = state.current.id || state.current.sourceId || null;
  let done = 0,
    failed = 0;
  const failures = [];
  try {
    for (const { student: s, data } of input) {
      try {
        const key = s.Stud_ID + ":" + templateKey;
        let record = state.issued.get(key);
        if (!record) {
          for (const page of design.pages) {
            const scene = await renderedPage(page, data, design);
            try {
              validateOutputScene(scene, design);
            } finally {
              scene.dispose();
            }
          }
          record = await apiClient.post("/student-certificates/issue", {
            stud_id: String(s.Stud_ID),
            certificate_type: type,
            academic_year: data.academic_year,
            remarks: "Issued using " + state.current.template_name,
            issued_to: s.Stud_Name,
            template_id: templateId,
            design_document: design,
            issue_date: data.issue_date,
            signatory: data.signatory,
            conduct: data.conduct,
            reason: data.reason_for_leaving,
            purpose: data.purpose,
            place_of_issue: data.place_of_issue,
            request_id: issuanceKey(key),
          });
          state.issued.set(key, record);
        }
        const merged = record.merged_data || {
          ...data,
          certificate_number: record.certificate_id,
          certificate_no: record.certificate_id,
        };
        state.lastBatch.push({
          studentId: String(s.Stud_ID),
          document: record.design_document || design,
          data: merged,
          label: record.certificate_id,
        });
        done++;
      } catch (error) {
        failed++;
        failures.push(
          s.Stud_Name + ": " + (error.message || "Issuance failed"),
        );
      }
      $("#issue-progress").textContent =
        `${done} generated · ${failed} failed · ${selected.length - ready.length} skipped. ${done + failed}/${ready.length} processed.`;
    }
    if (state.lastBatch.length) {
      $("#export-batch").disabled = $("#print-batch").disabled = false;
      try {
        const sheets = await outputCertificates(state.lastBatch, {
          filename: "issued-certificates",
          forcePdf: true,
        });
        $("#issue-progress").textContent +=
          ` Combined PDF: ${sheets} A4 sheet${sheets === 1 ? "" : "s"}.`;
      } catch (error) {
        $("#issue-progress").textContent +=
          " PDF export failed: " +
          error.message +
          ". Use Download generated PDF to retry; issued records are retained.";
      }
    }
    if (failures.length) {
      const details = document.createElement("p");
      details.textContent =
        failures.join(" · ") +
        " Retry Generate to reuse completed records and retry failures.";
      $("#issue-progress").append(details);
    }
  } finally {
    state.issuing = false;
    bulkPreview.onIssued();
    renderRecipients();
  }
}
function style(key, value) {
  for (const o of canvas.getActiveObjects()) {
    if (o.isEditing && o.selectionStart !== o.selectionEnd)
      o.setSelectionStyles({ [key]: value });
    else o.set(key, value);
    o.setCoords();
  }
  canvas.requestRenderAll();
  changed(false);
  studio.refreshMeasurements();
}
async function action(name) {
  if (await studio.handleAction(name)) return;
  const o = canvas.getActiveObject(),
    selected = canvas.getActiveObjects();
  switch (name) {
    case "new": {
      if (state.category === "Hall Ticket") { await newHallTicketDesign(); break; }
      const t = {
        key: "new-" + crypto.randomUUID(),
        template_name: "Untitled certificate",
        certificate_type: "custom_certificate",
        orientation: "landscape",
        is_active: false,
        doc: {
          schema: "certificate-studio",
          version: 1,
          width: 1123,
          height: 794,
          pages: [{ objects: [], background: "#fff" }],
        },
      };
      state.templates.push(t);
      await openTemplate(t);
      break;
    }
    case "save":
      await save();
      break;
    case "undo":
      await undo();
      break;
    case "redo":
      await undo(true);
      break;
    case "library":
      await switchTab("templates");
      break;
    case "heading":
      canvas.setActiveObject(
        addText("Add your heading", {
          fontSize: 42,
          top: 180,
          fontWeight: "bold",
        }),
      );
      changed();
      break;
    case "subheading":
      canvas.setActiveObject(
        addText("Add a subheading", { fontSize: 29, top: 260 }),
      );
      changed();
      break;
    case "paragraph":
      canvas.setActiveObject(
        addText("Double-click to edit your text.", { fontSize: 22, top: 370 }),
      );
      changed();
      break;
    case "rectangle": {
      const r = new Rect({
        left: 300,
        top: 300,
        width: 250,
        height: 100,
        fill: "#e8dcfb",
        rx: 5,
        ry: 5,
      });
      canvas.add(r);
      canvas.setActiveObject(r);
      changed();
      break;
    }
    case "circle": {
      const c = new Circle({
        left: 400,
        top: 300,
        radius: 65,
        fill: "#e8dcfb",
      });
      canvas.add(c);
      canvas.setActiveObject(c);
      changed();
      break;
    }
    case "line":
      canvas.add(
        new Line([200, 400, 900, 400], { stroke: "#c69c42", strokeWidth: 2 }),
      );
      changed();
      break;
    case "frame": {
      const [w, h] = pageSize();
      canvas.add(
        new Rect({
          left: 25,
          top: 25,
          width: w - 50,
          height: h - 50,
          fill: "transparent",
          stroke: "#c69c42",
          strokeWidth: 3,
        }),
      );
      changed();
      break;
    }
    case "watermark":
      canvas.setActiveObject(
        addText("{{school_name}}", {
          angle: -25,
          opacity: 0.12,
          fontSize: 65,
          left: 100,
          top: 300,
        }),
      );
      changed();
      break;
    case "school-name":
      insertField("school_name");
      break;
    case "upload":
      $("#asset-upload").dataset.replace = "";
      $("#asset-upload").click();
      break;
    case "replace":
      if (o?.type !== "image") {
        toast("Select an image first.");
        break;
      }
      $("#asset-upload").dataset.replace = "yes";
      $("#asset-upload").click();
      break;
    case "crop":
      if (o?.type !== "image") {
        toast("Select an image first.");
        break;
      }
      {
        const value = prompt("Crop each edge by percentage (0–40)", "10");
        if (value === null) break;
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount < 0 || amount > 40) break;
        const x = (o.width * amount) / 100,
          y = (o.height * amount) / 100;
        o.set({
          cropX: (o.cropX || 0) + x,
          cropY: (o.cropY || 0) + y,
          width: o.width - 2 * x,
          height: o.height - 2 * y,
        });
        o.setCoords();
        canvas.requestRenderAll();
        changed();
        break;
      }
    case "bold":
      style("fontWeight", o?.fontWeight === "bold" ? "normal" : "bold");
      break;
    case "italic":
      style("fontStyle", o?.fontStyle === "italic" ? "normal" : "italic");
      break;
    case "underline":
      style("underline", !o?.underline);
      break;
    case "align-left":
    case "align-center":
    case "align-right":
      style("textAlign", name.split("-")[1]);
      break;
    case "delete":
      canvas.remove(...selected);
      canvas.discardActiveObject();
      changed();
      break;
    case "duplicate":
      if (o) {
        const copy = await o.clone();
        copy.set({ left: o.left + 20, top: o.top + 20 });
        if (copy.type === "activeselection") {
          canvas.discardActiveObject();
          copy.forEachObject((x) => canvas.add(x));
          copy.canvas = canvas;
        } else canvas.add(copy);
        canvas.setActiveObject(copy);
        changed();
      }
      break;
    case "group":
      if (selected.length > 1) {
        canvas.discardActiveObject();
        canvas.remove(...selected);
        const g = new Group(selected);
        canvas.add(g);
        canvas.setActiveObject(g);
        changed();
      }
      break;
    case "ungroup":
      if (o?.type === "group") {
        const items = o.removeAll();
        canvas.remove(o);
        canvas.add(...items);
        canvas.setActiveObject(new ActiveSelection(items, { canvas }));
        changed();
      }
      break;
    case "center-x":
    case "center-y":
      if (o) {
        const axis = name === "center-x" ? "left" : "top",
          value =
            name === "center-x"
              ? (pageSize()[0] - o.getScaledWidth()) / 2
              : (pageSize()[1] - o.getScaledHeight()) / 2;
        o.set(axis, value);
        o.setCoords();
        canvas.requestRenderAll();
        changed();
      }
      break;
    case "forward":
    case "backward":
    case "front":
    case "back":
      if (o) {
        canvas[
          {
            forward: "bringObjectForward",
            backward: "sendObjectBackwards",
            front: "bringObjectToFront",
            back: "sendObjectToBack",
          }[name]
        ](o);
        canvas.requestRenderAll();
        changed();
      }
      break;
    case "lock": {
      if (selected.length) {
        const locked = !selected.every((item) => item.lockMovementX);
        for (const item of [
          ...selected,
          ...(o?.type === "activeselection" ? [o] : []),
        ])
          item.set({
            lockMovementX: locked,
            lockMovementY: locked,
            lockScalingX: locked,
            lockScalingY: locked,
            lockRotation: locked,
            hasControls: !locked,
          });
        canvas.requestRenderAll();
        changed();
      }
      break;
    }
    case "fit-text":
      if (o?.text) {
        let size = o.fontSize;
        while (o.getScaledHeight() > pageSize()[1] - o.top - 65 && size > 12)
          o.set("fontSize", --size);
        canvas.requestRenderAll();
        changed();
      }
      break;
    case "properties":
      if (innerWidth > 850)
        $("#editor-view").classList.toggle("right-collapsed");
      else $("#editor-view").classList.toggle("show-properties");
      break;
    case "history":
      await loadHistory();
      break;
    case "close-history":
      $("#history-dialog").close();
      break;
    case "focus":
      $("#editor-view").classList.toggle("focus-mode");
      setTimeout(applyZoom, 0);
      break;
    case "fit":
      fit();
      studio.centerView();
      break;
    case "zoom-in":
    case "zoom-out":
      state.zoom = Math.max(
        0.15,
        Math.min(2, state.zoom + (name === "zoom-in" ? 0.1 : -0.1)),
      );
      applyZoom();
      break;
    case "add-page":
      stash();
      state.pages.push({ objects: [], background: "#fff" });
      state.page = state.pages.length - 1;
      await loadPage();
      changed();
      break;
    case "duplicate-page":
      stash();
      state.pages.splice(
        state.page + 1,
        0,
        structuredClone(state.pages[state.page]),
      );
      state.page++;
      await loadPage();
      changed();
      break;
    case "delete-page":
      if (state.pages.length === 1) {
        toast("A document needs at least one page.");
        break;
      }
      state.pages.splice(state.page, 1);
      state.page = Math.max(0, state.page - 1);
      await loadPage();
      changed();
      break;
    case "wording":
      $("#wording-proposal").innerHTML =
        `<p>${esc(wording($("#wording-type").value))}</p><button data-action="apply-wording">Add to canvas</button>`;
      break;
    case "apply-wording":
      canvas.setActiveObject(
        addText(wording($("#wording-type").value), { fontSize: 23 }),
      );
      changed();
      $("#wording-proposal").innerHTML = "";
      break;
    case "load-students":
      await loadStudents();
      break;
    case "load-more-students":
      await loadStudents(true);
      break;
    case "previous-student":
    case "next-student":
      await bulkPreview.navigate(name === "next-student" ? 1 : -1);
      break;
    case "export":
    case "print": {
      const student = state.students[state.recipient];
      const entries = student
        ? await bulkPreview.outputEntries(String(student.Stud_ID))
        : [await bulkPreview.resolveEntry(null, model())];
      await outputCertificates(entries, {
        filename: "certificate-preview",
        asPrint: name === "print",
      });
      break;
    }
    case "export-selected":
    case "print-selected":
      await outputCertificates(await bulkPreview.outputEntries(), {
        filename: "selected-certificate-previews",
        asPrint: name === "print-selected",
        forcePdf: true,
      });
      break;
    case "export-batch":
    case "print-batch":
      await outputCertificates(state.lastBatch, {
        filename: "issued-certificates",
        asPrint: name === "print-batch",
        forcePdf: true,
      });
      break;
    case "issue":
      await issue();
      break;
    case "export-design": {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(model())], { type: "application/json" }),
      );
      download(url, "certificate-design.json");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;
    }
    case "import":
      $("#design-import").click();
      break;
  }
}
canvas.on("object:modified", changed);
canvas.on("text:changed", () => {
  highlightFields();
  changed();
});
for (const event of [
  "selection:created",
  "selection:updated",
  "selection:cleared",
])
  canvas.on(event, renderProperties);
let layerDrag;
document.addEventListener("dragstart", (e) => {
  const f = e.target.closest("[data-field]");
  if (f) e.dataTransfer.setData("text/plain", f.dataset.field);
  const l = e.target.closest("[data-layer]");
  if (l) layerDrag = Number(l.dataset.layer);
});
document.addEventListener("dragover", (e) => {
  if (e.target.closest("#canvas-scroll,[data-layer]")) e.preventDefault();
});
document.addEventListener("drop", async (e) => {
  try {
    const l = e.target.closest("[data-layer]");
    if (l && layerDrag !== undefined) {
      e.preventDefault();
      canvas.moveObjectTo(
        canvas.getObjects()[layerDrag],
        Number(l.dataset.layer),
      );
      changed();
      layerDrag = undefined;
      return;
    }
    if (e.target.closest("#canvas-scroll")) {
      e.preventDefault();
      if (e.dataTransfer.files.length)
        await uploadImage(e.dataTransfer.files[0]);
      else {
        const key = e.dataTransfer.getData("text/plain");
        if (fields.some((f) => f[0] === key)) insertField(key);
      }
    }
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("pointerdown", (e) => {
  if (e.target.closest("[data-field],.formatbar button")) e.preventDefault();
});
document.addEventListener("click", async (e) => {
  try {
    const b = e.target.closest("button,[data-open],[data-select-layer]");
    if (b?.dataset.issueField) {
      const input = $("#" + b.dataset.issueField);
      input.scrollIntoView({ block: "center", behavior: "smooth" });
      input.focus({ preventScroll: true });
    }
    if (b?.dataset.issueFix) {
      switch (b.dataset.issueFix) {
        case "load":
          await loadStudents();
          break;
        case "select-all":
          setRecipientSelection(state.students.map((s) => String(s.Stud_ID)));
          break;
        case "keep-ready":
          setRecipientSelection(readyStudents().map((s) => String(s.Stud_ID)));
          break;
        case "review":
          bulkPreview.showReview();
          break;
        case "design":
          await switchTab("data");
          break;
      }
    }
    if (b?.dataset.action) await action(b.dataset.action);
    if (b?.dataset.tab) await switchTab(b.dataset.tab);
    if (b?.dataset.category) {
      state.category = b.dataset.category;
      renderLibrary();
    }
    if (b?.dataset.collection) {
      state.collection = b.dataset.collection;
      document
        .querySelectorAll("[data-collection]")
        .forEach((x) => x.classList.toggle("active", x === b));
      renderLibrary();
    }
    if (b?.dataset.open)
      await openTemplate(state.templates.find((t) => t.key === b.dataset.open));
    if (b?.dataset.tool) {
      const same = state.tool === b.dataset.tool;
      state.tool = b.dataset.tool;
      $("#editor-view").classList.toggle(
        "show-tools",
        !same || !$("#editor-view").classList.contains("show-tools"),
      );
      $("#editor-view").classList.remove("left-collapsed");
      renderTools();
    }
    if (b?.dataset.panel) {
      state.panel = b.dataset.panel;
      renderProperties();
    }
    if (b?.dataset.field) {
      if (state.tab === "data") await switchTab("editor");
      insertField(b.dataset.field);
    }
    if (b?.dataset.selectLayer !== undefined) {
      canvas.setActiveObject(
        canvas.getObjects()[Number(b.dataset.selectLayer)],
      );
      canvas.requestRenderAll();
      renderProperties();
    }
    if (b?.dataset.layerToggle) {
      const o = canvas.getObjects()[Number(b.dataset.index)];
      if (b.dataset.layerToggle === "visible") o.set("visible", !o.visible);
      else
        o.set({
          lockMovementX: !o.lockMovementX,
          lockMovementY: !o.lockMovementX,
          lockScalingX: !o.lockMovementX,
          lockScalingY: !o.lockMovementX,
          lockRotation: !o.lockMovementX,
          hasControls: o.lockMovementX,
        });
      canvas.requestRenderAll();
      changed();
    }
    if (b?.dataset.card) await cardAction(b);
    if (b?.dataset.reprint) {
      const r = await apiClient.get(
        "/student-certificates/" +
          encodeURIComponent(b.dataset.reprint) +
          "/snapshot",
      );
      if (!r.certificate?.design_document)
        throw Error(
          "This legacy record has no saved design snapshot. Use its original issuance workflow.",
        );
      await exportFor(
        r.certificate.merged_data,
        b.dataset.reprint,
        false,
        r.certificate.design_document,
      );
    }
    const recipient = e.target.closest("[data-recipient]");
    if (recipient && e.target.tagName !== "INPUT") {
      e.preventDefault();
      await bulkPreview.focus(Number(recipient.dataset.recipient));
    }
  } catch (err) {
    console.error(err);
    toast(err.message || "This action could not be completed.");
  }
});
async function cardAction(b) {
  const t = state.templates.find((t) => t.key === b.dataset.key);
  switch (b.dataset.card) {
    case "preview":
      await openTemplate(t);
      await switchTab("preview");
      return;
    case "default":
      await setDefaultTemplate(t);
      return;
    case "menu":
      $(`#menu-${t.key}`).hidden = !$(`#menu-${t.key}`).hidden;
      return;
    case "favorite":
      t.favorite = !t.favorite;
      break;
    case "rename": {
      const name = prompt("Template name", t.template_name);
      if (name?.trim()) {
        await openTemplate(t);
        t.template_name = name.trim();
        $("#document-name").value = t.template_name;
        changed();
      }
      break;
    }
    case "duplicate": {
      const copy = {
        ...structuredClone(t),
        id: undefined,
        builtin: false,
        builtin_key: undefined,
        key: "copy-" + crypto.randomUUID(),
        template_name: t.template_name + " — Copy",
      };
      state.templates.push(copy);
      await openTemplate(copy);
      changed();
      break;
    }
    case "archive":
      t.archived = true;
      break;
    case "trash":
      t.trash = true;
      break;
    case "restore":
      t.trash = false;
      t.archived = false;
      break;
    case "delete":
      if (!confirm("Permanently delete this template?")) return;
      if (t.id) await apiClient.delete("/admin/templates/certificates/" + t.id);
      state.templates = state.templates.filter((x) => x !== t);
      break;
  }
  saveLibraryPrefs();
  renderLibrary();
}
document.addEventListener("dblclick", (e) => {
  const l = e.target.closest("[data-select-layer]");
  if (l) {
    const o = canvas.getObjects()[Number(l.dataset.selectLayer)],
      value = prompt("Layer name", o.label || o.type);
    if (value) {
      o.label = value;
      changed();
    }
  }
});
const ISSUE_INPUT_IDS = new Set([
  "academic-year",
  "issue-date",
  "signatory",
  "purpose",
  "reason-for-leaving",
  "place-of-issue",
]);
document.addEventListener("input", (e) => {
  if (
    ISSUE_INPUT_IDS.has(e.target.id) &&
    state.current &&
    state.tab === "preview"
  ) {
    clearTimeout(readinessTimer);
    readinessTimer = setTimeout(() => {
      if (state.tab === "preview") {
        renderRecipients();
        preview().catch((error) => toast(error.message));
      }
    }, 120);
  }
  if (e.target.id === "template-search") renderLibrary();
  if (e.target.id === "field-search") renderData();
  if (e.target.id === "tool-field-search")
    document
      .querySelectorAll("#tool-fields button")
      .forEach(
        (b) =>
          (b.hidden = !b.textContent
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
  if (e.target.id === "document-name" && state.current) {
    state.current.template_name = e.target.value;
    changed();
  }
});
document.addEventListener("change", async (e) => {
  try {
    const el = e.target;
    if (
      [
        "output-layout",
        "output-orientation",
        "output-color",
        "output-margin",
      ].includes(el.id)
    ) {
      $("#output-layout-note").textContent =
        layoutLabels[$("#output-layout").value] +
        " · " +
        ($("#output-color").value === "bw" ? "black & white" : "full color") +
        " · " +
        $("#output-margin").value +
        " mm safe margins. Complete designs fit without stretching.";
      $(".paper-label").textContent =
        layoutLabels[$("#output-layout").value] +
        " · print/PDF settings applied at output";
    }
    for (const [attr, key] of [
      ["fieldRequired", "required"],
      ["fieldFallback", "fallback"],
      ["fieldCase", "textCase"],
      ["fieldDate", "dateFormat"],
    ]) {
      if (el.dataset[attr]) {
        const field = el.dataset[attr];
        state.rules[field] = {
          ...state.rules[field],
          [key]: key === "required" ? el.checked : el.value,
        };
        changed();
      }
    }
    if (["orientation-filter", "style-filter"].includes(el.id)) renderLibrary();
    if (el.id === "linked-branding") {
      state.current.doc.linkedBranding = el.checked;
      changed();
    }
    if (el.id === "font-family") style("fontFamily", el.value);
    if (el.id === "font-size")
      style("fontSize", Math.max(8, Math.min(180, Number(el.value))));
    if (el.id === "fill-color") style("fill", el.value);
    if (el.dataset.prop) style(el.dataset.prop, Number(el.value));
    if (el.id === "page-select") {
      stash();
      state.page = Number(el.value);
      await loadPage();
    }
    if (el.id === "page-orientation") {
      await studio.changeOrientation(el.value);
    }
    if (el.id === "page-background") {
      canvas.backgroundColor = el.value;
      canvas.requestRenderAll();
      changed();
    }
    if (el.id === "template-active") {
      state.current.is_active = el.checked;
      changed();
    }
    if (el.dataset.student) {
      const ids = new Set(state.selected);
      if (el.checked) ids.add(el.dataset.student);
      else ids.delete(el.dataset.student);
      setRecipientSelection([...ids]);
    }
    if (el.id === "select-all") {
      setRecipientSelection(
        el.checked ? state.students.map((s) => String(s.Stud_ID)) : [],
      );
    }
    if (
      [
        "issue-date",
        "academic-year",
        "signatory",
        "skip-incomplete",
        "conduct",
        "purpose",
        "reason-for-leaving",
        "place-of-issue",
      ].includes(el.id)
    ) {
      clearTimeout(readinessTimer);
      renderRecipients();
      if (el.id !== "skip-incomplete") await preview();
    }
    if (el.id === "asset-upload" && el.files[0]) {
      await uploadImage(el.files[0], el.dataset.replace === "yes");
      el.value = "";
    }
    if (el.id === "design-import" && el.files[0]) {
      const file = el.files[0];
      if (file.size > 10 * 1024 * 1024)
        throw Error("Design must be smaller than 10 MB");
      const doc = JSON.parse(await file.text());
      if (
        doc.schema !== "certificate-studio" ||
        !Array.isArray(doc.pages) ||
        !doc.pages.length
      )
        throw Error("Unsupported design file");
      await action("new");
      state.pages = doc.pages;
      state.rules = doc.fieldRules || {};
      state.current.orientation =
        doc.height > doc.width ? "portrait" : "landscape";
      await loadPage();
      changed();
    }
  } catch (err) {
    toast(err.message);
  }
});
async function uploadImage(file, replace = false) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("Choose a PNG, JPEG or WebP under 5 MB. SVG is not accepted.");
  toast("Loading image…");
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("Image could not be read"));
    reader.readAsDataURL(file);
  });
  try {
    const image = await FabricImage.fromURL(url);
    if (image.width * image.height > 24000000)
      throw Error("Image exceeds 24 megapixels");
    const old = replace ? canvas.getActiveObject() : null;
    image.scaleToWidth(Math.min(250, image.width));
    image.set({
      left: old?.left || 100,
      top: old?.top || 100,
      label: file.name,
    });
    if (old) canvas.remove(old);
    canvas.add(image);
    canvas.setActiveObject(image);
    changed();
    toast("Image added");
  } finally {
  }
}
document.addEventListener("keydown", async (e) => {
  const typing =
    e.target.closest("input,textarea,select,[contenteditable=true]") ||
    canvas.getActiveObject()?.isEditing;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    await save();
    return;
  }
  const open = e.target.closest("[data-open]");
  if (open && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    await openTemplate(
      state.templates.find((t) => t.key === open.dataset.open),
    );
    return;
  }
  if (typing || state.tab !== "editor") return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "z") {
    e.preventDefault();
    await undo(e.shiftKey);
    return;
  }
  if (mod && e.key.toLowerCase() === "d") {
    e.preventDefault();
    await action("duplicate");
  }
  if (mod && e.key.toLowerCase() === "g") {
    e.preventDefault();
    await action(e.shiftKey ? "ungroup" : "group");
  }
  if (mod && e.key.toLowerCase() === "c")
    clipboard = await canvas.getActiveObject()?.clone();
  if (mod && e.key.toLowerCase() === "v" && clipboard) {
    e.preventDefault();
    const copy = await clipboard.clone();
    copy.set({ left: copy.left + 20, top: copy.top + 20 });
    canvas.add(copy);
    canvas.setActiveObject(copy);
    changed();
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    await action("delete");
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    for (const o of canvas.getActiveObjects()) {
      if (o.lockMovementX) continue;
      o.set({
        left:
          o.left +
          (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0),
        top:
          o.top +
          (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0),
      });
      o.setCoords();
    }
    canvas.requestRenderAll();
    changed();
  }
});
window.addEventListener("beforeunload", (e) => {
  if (state.dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("resize", () => {
  if (state.tab === "editor") fit();
});
async function loadHistory() {
  const r = await apiClient.get("/student-certificates?limit=100");
  $("#history-list").innerHTML =
    (r.certificates || [])
      .map(
        (c) =>
          `<div class="history-row"><div><strong>${esc(c.stud_name)}</strong><small>${esc(c.certificate_id)} · ${esc(c.certificate_type)} · ${esc(c.status)}</small></div><button data-reprint="${esc(c.certificate_id)}">Download / reprint</button></div>`,
      )
      .join("") || "<p>No issuance records found.</p>";
  $("#history-dialog").showModal();
}
function saveLibraryPrefs() {
  try {
    sessionStorage.setItem(
      recoveryKey() + ":library",
      JSON.stringify(
        state.templates.map((t) => ({
          key: t.key,
          favorite: t.favorite,
          archived: t.archived,
          trash: t.trash,
        })),
      ),
    );
  } catch {}
}
async function init() {
  $("#library-status").textContent =
    "Loading school identity and editable designs…";
  const results = await Promise.allSettled([
    getSessionUserCached(),
    getSchoolProfileCached(true),
    apiClient.get("/admin/school-profile"),
    apiClient.get("/admin/templates/certificates"),
  ]);
  state.user = results[0].status === "fulfilled" ? results[0].value : null;
  state.school = {
    ...(results[1].status === "fulfilled" ? results[1].value : {}),
    ...(results[2].status === "fulfilled"
      ? results[2].value.data || results[2].value
      : {}),
  };
  const assets = await loadBrandAssets(state.school);
  state.brand = assets.brand;
  state.brandFailures = assets.failures;
  await document.fonts.ready;
  state.templates = await createBuiltinTemplates(state.brand);
  $("#school-label").textContent = schoolName();
  $("#brand-identity").innerHTML =
    `${state.brand.logo ? `<img src="${state.brand.logo}" alt="School logo">` : '<i class="ph ph-shield-check"></i>'}<span>${esc(schoolName())}<small class="muted">${state.brand.logo ? "Linked to school settings" : "School initials emblem · logo fallback"}</small></span>`;
  $("#branding-notice").hidden =
    !!state.brand.school_name && !!state.brand.logo && !assets.failures.length;
  $("#branding-notice").textContent = !state.brand.school_name
    ? "School name is missing. Complete school settings ↗"
    : !state.brand.logo
      ? "Logo is missing or unavailable. Designs use an editable initials emblem. Complete school settings ↗"
      : "Some brand assets could not be loaded. Review school settings ↗";
  if (results[3].status === "fulfilled") {
    for (const t of results[3].value.data || []) {
      if (t.is_builtin) {
        const builtin = state.templates.find(
          (x) => x.builtin_key === t.builtin_key,
        );
        if (builtin) {
          builtin.sourceId = t.id;
          builtin.is_default = t.is_default;
        }
        continue;
      }
      t.key = "saved-" + t.id;
      t.doc = decodeDocument(t.body_html);
      t.style = t.doc?.style || "";
      if (t.doc) {
        t.doc = refreshBranding(t.doc);
        try {
          t.thumb = await thumbnail(t.doc);
        } catch {
          t.thumb = "";
        }
      }
      state.templates.push(t);
    }
    $("#library-status").textContent =
      "12 complete editable designs · school-customized copies are preserved.";
  } else
    $("#library-status").textContent =
      "12 built-in designs are available. Saving and issuing require a signed-in backend connection.";
  $("#issue-type").innerHTML = types
    .map((x) => `<option>${x}</option>`)
    .join("");
  $("#issue-date").value = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  $("#signatory").value = state.brand.principal_designation;
  $("#style-filter").innerHTML =
    '<option value="">All styles</option>' +
    certificateStyles.map((x) => `<option>${x}</option>`).join("");
  renderLibrary();
  renderTools();
  if (state.user)
    try {
      const prefs = JSON.parse(
        sessionStorage.getItem(recoveryKey() + ":library") || "[]",
      );
      for (const pref of prefs) {
        const t = state.templates.find((t) => t.key === pref.key);
        if (t) Object.assign(t, pref);
      }
      const recovery = JSON.parse(
        sessionStorage.getItem(recoveryKey()) || "null",
      );
      if (
        recovery &&
        confirm("Restore unsaved certificate work from this session?")
      ) {
        const t = { ...recovery.template, doc: recovery.doc };
        state.templates.push(t);
        await openTemplate(t);
        state.dirty = true;
        $("#save-state").textContent = "Recovered · save to school";
      }
    } catch (e) {
      console.warn("Recovery unavailable", e);
    }
  const hallRoute = new URLSearchParams(location.search);
  if (hallRoute.get('document') === 'hall-ticket') {
    state.category = 'Hall Ticket';
    const existing = state.templates.find(t => String(t.id) === hallRoute.get('template') && isHallTicketTemplate(t));
    if (existing) await openTemplate(existing);
    else if (hallRoute.get('new') === '1') await newHallTicketDesign();
  }
  renderLibrary();
}
init().catch((e) => {
  console.error(e);
  toast("Studio initialization failed: " + e.message);
});
function cleanPage(page) {
  walk(page.objects || [], (o) => {
    if (o.styles) {
      const ranges = Array.isArray(o.styles)
        ? o.styles
        : Object.values(o.styles).flatMap((line) => Object.values(line));
      for (const range of ranges) {
        const style = range.style || range;
        if (style.textBackgroundColor === "#eadbff")
          delete style.textBackgroundColor;
      }
    }
  });
  return page;
}
function highlightFields() {
  const visit = (objects) => {
    for (const o of objects) {
      if (o.getObjects) visit(o.getObjects());
      if (!o.text || !o.setSelectionStyles) continue;
      for (const line of Object.values(o.styles || {}))
        for (const style of Object.values(line))
          if (style.textBackgroundColor === "#eadbff")
            delete style.textBackgroundColor;
      for (const match of o.text.matchAll(/\{\{[^{}]+\}\}/g))
        o.setSelectionStyles(
          { textBackgroundColor: "#eadbff" },
          match.index,
          match.index + match[0].length,
        );
    }
  };
  visit(canvas.getObjects());
  canvas.requestRenderAll();
}
function refreshBranding(document) {
  if (!document || document.linkedBranding === false || !state.brand)
    return document;
  const doc = structuredClone(document),
    reference = state.templates.find(
      (t) => t.builtin && t.doc?.builtinKey === doc.builtinKey,
    )?.doc;
  for (const page of doc.pages) {
    const oldBindings = new Set();
    page.objects = page.objects.flatMap((obj) => {
      if (!obj.binding) return [obj];
      oldBindings.add(obj.binding);
      if (
        ["logo", "signature", "seal", "logo-fallback"].includes(obj.binding)
      ) {
        const newObj = reference?.pages[0].objects.find(
          (x) =>
            x.binding === obj.binding ||
            (obj.binding.startsWith("logo") && x.binding?.startsWith("logo")),
        );
        if (!newObj) return obj.binding === "logo-fallback" ? [obj] : [];
        if (
          obj.type === "Image" &&
          newObj.type === "Image" &&
          obj.src === newObj.src
        )
          return [obj];
        const copy = structuredClone(newObj);
        const boxWidth = obj.width * (obj.scaleX ?? 1),
          boxHeight = obj.height * (obj.scaleY ?? 1),
          scale = Math.min(boxWidth / copy.width, boxHeight / copy.height);
        copy.scaleX = scale;
        copy.scaleY = scale;
        copy.left = obj.left + (boxWidth - copy.width * scale) / 2;
        copy.top = obj.top + (boxHeight - copy.height * scale) / 2;
        copy.angle = obj.angle;
        copy.opacity = obj.opacity;
        copy.flipX = obj.flipX;
        copy.flipY = obj.flipY;
        return [copy];
      }
      const value = state.brand[obj.binding];
      return value ? [{ ...obj, text: value }] : [];
    });
    if (reference) {
      for (const fresh of reference.pages[0].objects) {
        if (
          fresh.binding &&
          !oldBindings.has(fresh.binding) &&
          !page.objects.some(
            (x) =>
              x.binding === fresh.binding ||
              (fresh.binding.startsWith("logo") &&
                x.binding?.startsWith("logo")),
          )
        )
          page.objects.push(structuredClone(fresh));
      }
    }
  }
  return doc;
}
async function setDefaultTemplate(t) {
  if (!t.id && !t.sourceId) {
    toast("Save a school copy before setting it as the default.");
    await openTemplate(t);
    await save();
    t = state.current;
    if (!t.id) return;
  }
  const id = t.id || t.sourceId;
  await apiClient.post("/admin/templates/certificates/" + id + "/default", {});
  for (const x of state.templates)
    if (typeOf(x) === typeOf(t)) x.is_default = false;
  t.is_default = true;
  const saved = state.templates.find((x) => x.id === id || x.sourceId === id);
  if (saved) saved.is_default = true;
  renderLibrary();
  toast(typeOf(t) + " default template updated");
}

function layoutMergedCanvas(c, doc) {
  const objects = c.getObjects(),
    body = objects.find((o) => o.layoutRole === "body"),
    details = objects.filter((o) => o.collapseGroup === "optional-details");
  if (body) {
    const available =
      doc.height -
      220 -
      details.reduce(
        (sum, o) =>
          sum +
          Math.max(
            25 * (o.scaleY || 1),
            o.getScaledHeight() + 6 * (o.scaleY || 1),
          ),
        0,
      );
    while (body.top + body.getScaledHeight() > available && body.fontSize > 14)
      body.set("fontSize", body.fontSize - 1);
    let top = body.top + body.getScaledHeight() + 24 * (body.scaleY || 1);
    for (const row of details) {
      row.set("top", top);
      top += row.getScaledHeight() + 8 * (row.scaleY || 1);
      row.setCoords();
    }
    body.setCoords();
  }
  for (const group of objects.filter((o) => o.layoutRole === "field-row")) {
    const value = group.getObjects().find((o) => o.field);
    if (value) {
      while (value.height > 32 && value.fontSize > 10)
        value.set("fontSize", value.fontSize - 1);
      value.setCoords();
    }
  }
}

async function newHallTicketDesign() {
  const template = {key:'new-'+crypto.randomUUID(),template_name:'Hall Ticket Design',certificate_type:'hall_ticket',orientation:'portrait',is_active:true,doc:createHallTicketDesign()};
  state.templates.push(template); await openTemplate(template);
  $('#save-state').textContent = 'Unsaved hall ticket · save to show in Hall Tickets';
}
