import "./certificate-editor-features.css";
import { StaticCanvas, ActiveSelection } from "./certificate-fabric.js";
import interact from "interactjs";
import {
  fitOrientation,
  alignBoxes,
  distributionOffsets,
  nearestSnap,
  clampCrop,
  movedPageIndex,
} from "./certificate-editor-geometry.js";
const MM = 96 / 25.4;
const $ = (s) => document.querySelector(s);
const button = (name, label, icon = "") =>
  `<button data-studio="${name}" title="${label}">${icon ? `<i class="ph ph-${icon}"></i>` : label}</button>`;
export function installEditorFeatures(api) {
  const { canvas, state, changed, toast } = api,
    scroll = $("#canvas-scroll"),
    frame = $("#canvas-frame");
  const stage = document.createElement("div");
  stage.className = "studio-stage";
  scroll.insertBefore(stage, frame);
  stage.append(frame);
  let centerRequested = true;
  const settings = {
    grid: false,
    margins: true,
    snap: true,
    spacing: 5,
    margin: 10,
    hand: false,
    space: false,
  };
  let guides = {},
    format = null,
    objectClipboard = [],
    pageToken = 0,
    pageTimer,
    dragPage,
    pan = null,
    cropTarget = null,
    cropState = null;
  const toolbar = document.createElement("div");
  toolbar.className = "design-tools";
  toolbar.innerHTML = `<div class="orientation-buttons" role="group" aria-label="Certificate orientation"><button data-studio="portrait" aria-label="Vertical portrait certificate">▯ Vertical</button><button data-studio="landscape" aria-label="Horizontal landscape certificate">▭ Horizontal</button></div><select id="resize-behavior" aria-label="Orientation resize behavior"><option value="fit">Fit entire design</option><option value="keep">Keep object sizes</option></select><span class="divider"></span>${button("select", "Selection tool (V)", "cursor")}${button("hand", "Hand tool (H / hold Space)", "hand")}<label><input id="studio-grid" type="checkbox">Grid</label><select id="studio-grid-size" aria-label="Grid spacing"><option value="5">5 mm</option><option value="10">10 mm</option><option value="2">2 mm</option></select><label><input id="studio-margins" type="checkbox" checked>Margins</label><select id="studio-margin-size" aria-label="Safe margin size"><option value="10">10 mm</option><option value="5">5 mm</option><option value="15">15 mm</option></select><label><input id="studio-snap" type="checkbox" checked>Snap</label><span class="app-spacer"></span>${button("copy-style", "Copy style (Ctrl+Alt+C)", "paint-brush")}${button("paste-style", "Paste style (Ctrl+Alt+V)", "paint-roller")}${button("pages", "Page thumbnails", "stack")}${button("fit-width", "Fit width", "arrows-out-line-horizontal")}`;
  $(".formatbar").after(toolbar);
  const overlay = document.createElement("canvas");
  overlay.className = "editor-guide-overlay";
  overlay.setAttribute("aria-hidden", "true");
  frame.append(overlay);
  $(".ruler").textContent = "";
  const horizontal = document.createElement("canvas");
  horizontal.className = "studio-ruler-h";
  horizontal.title = "Horizontal ruler · millimetres";
  $(".ruler").append(horizontal);
  const vertical = document.createElement("canvas");
  vertical.className = "studio-ruler-v";
  vertical.title = "Vertical ruler · millimetres";
  $(".canvas-workspace").append(vertical);
  const strip = document.createElement("div");
  strip.id = "studio-page-strip";
  strip.className = "studio-page-strip";
  strip.hidden = true;
  $(".canvas-footer").before(strip);
  const menu = document.createElement("div");
  menu.className = "studio-context-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  document.body.append(menu);
  const dialog = document.createElement("dialog");
  dialog.id = "studio-crop-dialog";
  dialog.innerHTML = `<div class="section-heading"><div><h2>Crop image</h2><p class="muted">Drag the crop area or its edges. The original image is retained.</p></div><button data-studio="crop-cancel" aria-label="Close crop">×</button></div><div id="crop-image-wrap"><img id="crop-source" alt="Original image"><div id="crop-selection" tabindex="0" aria-label="Crop region"><span></span></div></div><div class="crop-fields"><label>Aspect ratio<select id="crop-ratio"><option value="0">Freeform</option><option value="1">Square · 1:1</option><option value="1.3333333333">Landscape · 4:3</option><option value="1.7777777778">Wide · 16:9</option><option value="0.75">Portrait · 3:4</option></select></label>${["x", "y", "width", "height"].map((k) => `<label>${k}<input type="number" id="crop-${k}" min="${k === "x" || k === "y" ? 0 : 1}" aria-label="Crop ${k} in source pixels"></label>`).join("")}</div><div class="property-actions">${button("crop-reset", "Reset crop")}${button("crop-cancel", "Cancel")}<button data-studio="crop-apply" class="primary">Apply crop</button></div>`;
  document.body.append(dialog);
  dialog.addEventListener("close", () => {
    cropTarget = null;
    cropState = null;
  });
  function selected() {
    return canvas.getActiveObjects();
  }
  function selectObjects(objects) {
    canvas.discardActiveObject();
    if (objects.length === 1) canvas.setActiveObject(objects[0]);
    else if (objects.length)
      canvas.setActiveObject(new ActiveSelection(objects, { canvas }));
    canvas.requestRenderAll();
  }
  function refreshView() {
    if (state.tab !== "editor") return;
    const [w, h] = api.pageSize(),
      z = state.zoom,
      dpr = devicePixelRatio || 1;
    stage.style.width = w * z + scroll.clientWidth + "px";
    stage.style.height = h * z + scroll.clientHeight + "px";
    frame.style.left = scroll.clientWidth / 2 + "px";
    frame.style.top = scroll.clientHeight / 2 + "px";
    if (centerRequested) {
      scroll.scrollLeft = (w * z) / 2;
      scroll.scrollTop = (h * z) / 2;
      centerRequested = false;
    }
    overlay.width = Math.round(w * z * dpr);
    overlay.height = Math.round(h * z * dpr);
    overlay.style.width = w * z + "px";
    overlay.style.height = h * z + "px";
    const ctx = overlay.getContext("2d");
    ctx.scale(dpr * z, dpr * z);
    ctx.lineWidth = 1 / z;
    if (settings.grid) {
      ctx.strokeStyle = "#9caaca45";
      ctx.beginPath();
      for (let x = settings.spacing * MM; x < w; x += settings.spacing * MM) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = settings.spacing * MM; y < h; y += settings.spacing * MM) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }
    if (settings.margins) {
      const m = settings.margin * MM;
      ctx.setLineDash([5 / z, 4 / z]);
      ctx.strokeStyle = "#b471bc99";
      ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = "#d128d8";
    ctx.lineWidth = 1.4 / z;
    for (const [key, value] of Object.entries(guides)) {
      if (value === null) continue;
      ctx.beginPath();
      if (key === "x") {
        ctx.moveTo(value, 0);
        ctx.lineTo(value, h);
      } else {
        ctx.moveTo(0, value);
        ctx.lineTo(w, value);
      }
      ctx.stroke();
    }
    drawRulers(w, h, z, dpr);
    toolbar
      .querySelectorAll('[data-studio="portrait"],[data-studio="landscape"]')
      .forEach((b) => {
        const active = b.dataset.studio === state.current?.orientation;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
  }
  function drawRulers(w, h, z, dpr) {
    const bar = $(".ruler").getBoundingClientRect(),
      bounds = canvas.upperCanvasEl.getBoundingClientRect(),
      workspace = $(".canvas-workspace").getBoundingClientRect();
    function draw(target, length, origin, limit) {
      target.width = Math.max(1, Math.round(length * dpr));
      target.height = 22 * dpr;
      target.style.width = length + "px";
      target.style.height = "22px";
      const c = target.getContext("2d");
      c.scale(dpr, dpr);
      c.fillStyle = "#f7f8fc";
      c.fillRect(0, 0, length, 22);
      c.strokeStyle = "#a7b0c5";
      c.fillStyle = "#6f7890";
      c.font = "8px Inter,Arial";
      for (let mm = 0; mm <= limit / MM; mm++) {
        const p = origin + mm * MM * z;
        if (p < 0 || p > length) continue;
        c.beginPath();
        c.moveTo(p, 22);
        c.lineTo(p, mm % 10 === 0 ? 7 : mm % 5 === 0 ? 13 : 18);
        c.stroke();
        if (mm % 10 === 0) c.fillText(String(mm), p + 2, 9);
      }
    }
    draw(horizontal, bar.width, bounds.left - bar.left, w);
    draw(
      vertical,
      Math.max(1, scroll.clientHeight),
      bounds.top - workspace.top - 27,
      h,
    );
    vertical.style.transform = "rotate(90deg)";
    vertical.style.transformOrigin = "0 0";
    vertical.style.left = "22px";
    vertical.style.top = "27px";
  }
  function zoomAt(value, clientX, clientY) {
    const before = canvas.upperCanvasEl.getBoundingClientRect(),
      x = (clientX - before.left) / state.zoom,
      y = (clientY - before.top) / state.zoom;
    state.zoom = Math.max(0.15, Math.min(3, value));
    api.applyZoom();
    const after = canvas.upperCanvasEl.getBoundingClientRect();
    scroll.scrollLeft += after.left + x * state.zoom - clientX;
    scroll.scrollTop += after.top + y * state.zoom - clientY;
    refreshView();
  }
  function setHand(value) {
    settings.hand = value;
    canvas.selection = !value;
    canvas.skipTargetFind = value;
    canvas.defaultCursor = value ? "grab" : "default";
    canvas.hoverCursor = value ? "grab" : "move";
    scroll.classList.toggle("studio-hand", value);
    toolbar
      .querySelector('[data-studio="hand"]')
      .classList.toggle("active", value);
    toolbar
      .querySelector('[data-studio="select"]')
      .classList.toggle("active", !value);
  }
  async function changeOrientation(orientation) {
    if (!state.current) return;
    if (state.current.orientation === orientation) return;
    const indices = selected().map((o) => canvas.getObjects().indexOf(o));
    const doc = fitOrientation(
      api.model(),
      orientation,
      $("#resize-behavior").value === "fit",
    );
    await api.replaceDocument(doc);
    selectObjects(indices.map((i) => canvas.getObjects()[i]).filter(Boolean));
    refreshView();
    schedulePages();
    toast(
      (orientation === "portrait"
        ? "Vertical / portrait"
        : "Horizontal / landscape") + " A4 design ready",
    );
  }
  function refreshMeasurements() {
    const o = canvas.getActiveObject();
    if (!o) return;
    for (const [id, value] of [
      ["studio-object-width", o.getScaledWidth() / MM],
      ["studio-object-height", o.getScaledHeight() / MM],
    ]) {
      const input = $("#" + id);
      if (input && document.activeElement !== input)
        input.value = value.toFixed(1);
    }
  }
  function selectionTools() {
    const target = $("#properties-content");
    if (state.panel !== "style" || !selected().length) return;
    target.querySelector(".studio-selection-tools")?.remove();
    const o = canvas.getActiveObject();
    canvas.uniformScaling = o.aspectLocked !== false;
    const block = document.createElement("section");
    block.className = "studio-selection-tools";
    block.innerHTML = `<h3>Exact size & flip</h3><div class="prop-grid"><label>Width (mm)<input id="studio-object-width" type="number" min="1" step=".1" value="${(o.getScaledWidth() / MM).toFixed(1)}"></label><label>Height (mm)<input id="studio-object-height" type="number" min="1" step=".1" value="${(o.getScaledHeight() / MM).toFixed(1)}"></label></div><label class="check-row"><input id="studio-aspect" type="checkbox" ${o.aspectLocked !== false ? "checked" : ""}>Lock aspect ratio</label><div class="property-actions">${button("flip-x", "Flip horizontally", "flip-horizontal")}${button("flip-y", "Flip vertically", "flip-vertical")}</div><h3>Align & distribute</h3><select id="studio-align-reference" aria-label="Alignment reference"><option value="${selected().length > 1 ? "selection" : "page"}">${selected().length > 1 ? "Selection bounds" : "Page"}</option><option value="${selected().length > 1 ? "page" : "selection"}">${selected().length > 1 ? "Page" : "Selection bounds"}</option></select><div class="studio-align-buttons">${[
      ["left", "Align left", "align-left"],
      ["center-x", "Align horizontal centers", "align-center-horizontal"],
      ["right", "Align right", "align-right"],
      ["top", "Align top", "align-top"],
      ["center-y", "Align vertical centers", "align-center-vertical"],
      ["bottom", "Align bottom", "align-bottom"],
    ]
      .map(([key, label, icon]) => button("align-" + key, label, icon))
      .join(
        "",
      )}</div><div class="property-actions">${button("distribute-x", "Distribute horizontally")}${button("distribute-y", "Distribute vertically")}${button("copy-style", "Copy style")}${button("paste-style", "Paste style")}</div>`;
    target.append(block);
  }
  async function arrange(name) {
    const objects = [...selected()];
    if (!objects.length) {
      toast("Select one or more objects first.");
      return;
    }
    const reference = $("#studio-align-reference")?.value;
    canvas.discardActiveObject();
    const boxes = objects.map((o) => o.getBoundingRect());
    if (name.startsWith("align-")) {
      const delta = alignBoxes(
        boxes,
        name.slice(6),
        reference === "page"
          ? {
              left: 0,
              top: 0,
              width: api.model().width,
              height: api.model().height,
            }
          : null,
      );
      objects.forEach((o, i) => {
        o.set({ left: o.left + delta[i].x, top: o.top + delta[i].y });
        o.setCoords();
      });
    } else {
      if (objects.length < 3) {
        selectObjects(objects);
        toast("Select at least three objects to distribute.");
        return;
      }
      const horizontal = name === "distribute-x",
        delta = distributionOffsets(boxes, horizontal ? "x" : "y");
      objects.forEach((o, i) => {
        o.set(
          horizontal ? "left" : "top",
          o[horizontal ? "left" : "top"] + delta[i],
        );
        o.setCoords();
      });
    }
    selectObjects(objects);
    changed();
    refreshView();
  }
  const formatKeys = [
    "fontFamily",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "underline",
    "textAlign",
    "lineHeight",
    "charSpacing",
    "fill",
    "stroke",
    "strokeWidth",
    "opacity",
    "rx",
    "ry",
  ];
  function copyStyle() {
    const o = selected()[0];
    if (!o) {
      toast("Select a source object first.");
      return;
    }
    format = {};
    for (const key of formatKeys)
      if (
        o[key] !== undefined &&
        (typeof o[key] !== "object" || o[key] === null)
      )
        format[key] = o[key];
    toast("Style copied. Select a target and paste style.");
  }
  function pasteStyle() {
    if (!format) {
      toast("Copy a style first.");
      return;
    }
    if (!selected().length) {
      toast("Select the target objects first.");
      return;
    }
    for (const o of selected()) {
      const values = { ...format };
      if (o.text === undefined)
        for (const key of formatKeys.filter(
          (k) =>
            k.startsWith("font") ||
            ["underline", "textAlign", "lineHeight", "charSpacing"].includes(k),
        ))
          delete values[key];
      o.set(values);
      o.setCoords();
    }
    canvas.requestRenderAll();
    changed();
  }
  async function copyObjects() {
    const objects = [...selected()];
    if (!objects.length) return;
    canvas.discardActiveObject();
    objectClipboard = await Promise.all(objects.map((o) => o.clone()));
    selectObjects(objects);
    toast(`${objects.length} object(s) copied`);
  }
  async function pasteObjects() {
    if (!objectClipboard.length) {
      toast("Copy objects from the canvas first.");
      return;
    }
    const copies = await Promise.all(objectClipboard.map((o) => o.clone()));
    copies.forEach((o) => {
      o.set({ left: o.left + 20, top: o.top + 20 });
      canvas.add(o);
      o.setCoords();
    });
    selectObjects(copies);
    changed();
  }
  async function renderPages() {
    if (strip.hidden || !state.current) return;
    const token = ++pageToken,
      doc = api.model(),
      markup = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const c = new StaticCanvas(null, {
        width: doc.width,
        height: doc.height,
      });
      try {
        await c.loadFromJSON(doc.pages[i]);
        if (token !== pageToken) return;
        const image = c.toDataURL({
          multiplier: Math.min(120 / doc.width, 76 / doc.height),
        });
        markup.push(
          `<button class="page-thumbnail ${i === state.page ? "active" : ""}" data-studio-page="${i}" draggable="true" aria-label="Go to page ${i + 1}" aria-current="${i === state.page}"><img src="${image}" alt="Page ${i + 1}"><span>${i + 1}</span></button>`,
        );
      } finally {
        c.dispose();
      }
    }
    if (token === pageToken)
      strip.innerHTML =
        markup.join("") +
        `<div class="page-strip-actions">${button("page-left", "Move current page left", "arrow-left")}${button("page-right", "Move current page right", "arrow-right")}</div>`;
  }
  function schedulePages() {
    clearTimeout(pageTimer);
    pageTimer = setTimeout(
      () => renderPages().catch((e) => toast(e.message)),
      220,
    );
  }
  async function movePage(from, to) {
    if (to < 0 || to >= state.pages.length || from === to) return;
    api.stash();
    const [page] = state.pages.splice(from, 1);
    state.pages.splice(to, 0, page);
    state.page = movedPageIndex(state.page, from, to);
    await api.loadPage();
    changed();
    schedulePages();
  }
  async function showCrop() {
    const object = canvas.getActiveObject();
    if (object?.type !== "image") {
      toast("Select an image to crop.");
      return;
    }
    cropTarget = object;
    const element = object.getElement(),
      width = element.naturalWidth || element.width,
      height = element.naturalHeight || element.height;
    cropState = {
      width,
      height,
      rect: {
        x: object.cropX || 0,
        y: object.cropY || 0,
        width: object.width,
        height: object.height,
      },
      displayWidth: object.getScaledWidth(),
    };
    $("#crop-ratio").value = "0";
    const image = $("#crop-source");
    image.src = element.src;
    await image.decode();
    const scale = Math.min(
      520 / width,
      310 / height,
      (innerWidth - 60) / width,
    );
    $("#crop-image-wrap").style.width = width * scale + "px";
    $("#crop-image-wrap").style.height = height * scale + "px";
    cropState.scale = scale;
    updateCrop(cropState.rect);
    dialog.showModal();
  }
  function updateCrop(rect) {
    if (!cropState) return;
    cropState.rect = clampCrop(
      rect,
      cropState.width,
      cropState.height,
      Number($("#crop-ratio").value),
    );
    const r = cropState.rect,
      z = cropState.scale;
    Object.assign($("#crop-selection").style, {
      left: r.x * z + "px",
      top: r.y * z + "px",
      width: r.width * z + "px",
      height: r.height * z + "px",
    });
    for (const key of ["x", "y", "width", "height"])
      $("#crop-" + key).value = Math.round(r[key]);
  }
  interact("#crop-selection")
    .draggable({
      listeners: {
        move(event) {
          if (!cropState) return;
          const r = cropState.rect,
            z = cropState.scale;
          updateCrop({
            ...r,
            x: Math.max(
              0,
              Math.min(cropState.width - r.width, r.x + event.dx / z),
            ),
            y: Math.max(
              0,
              Math.min(cropState.height - r.height, r.y + event.dy / z),
            ),
          });
        },
      },
    })
    .resizable({
      edges: { left: true, right: true, top: true, bottom: true },
      listeners: {
        move(event) {
          if (!cropState) return;
          const r = cropState.rect,
            z = cropState.scale;
          updateCrop({
            x: r.x + event.deltaRect.left / z,
            y: r.y + event.deltaRect.top / z,
            width: event.rect.width / z,
            height: event.rect.height / z,
          });
        },
      },
    });
  async function run(name) {
    try {
      if (["portrait", "landscape"].includes(name)) {
        await changeOrientation(name);
        return;
      }
      if (name === "select" || name === "hand") {
        setHand(name === "hand");
        return;
      }
      if (name === "fit-width") {
        state.zoom = Math.max(
          0.15,
          Math.min(3, (scroll.clientWidth - 45) / api.pageSize()[0]),
        );
        api.applyZoom();
        return;
      }
      if (name === "pages") {
        strip.hidden = !strip.hidden;
        schedulePages();
        api.fit();
        return;
      }
      if (name.startsWith("align-") || name.startsWith("distribute-")) {
        await arrange(name);
        return;
      }
      if (name === "copy-style") {
        copyStyle();
        return;
      }
      if (name === "paste-style") {
        pasteStyle();
        return;
      }
      if (name === "copy-objects") {
        await copyObjects();
        return;
      }
      if (name === "paste-objects") {
        await pasteObjects();
        return;
      }
      if (name === "flip-x" || name === "flip-y") {
        for (const o of selected()) {
          o.set(
            name === "flip-x" ? "flipX" : "flipY",
            !o[name === "flip-x" ? "flipX" : "flipY"],
          );
          o.setCoords();
        }
        canvas.requestRenderAll();
        changed();
        return;
      }
      if (name === "hide") {
        for (const o of selected()) o.set("visible", false);
        canvas.discardActiveObject();
        canvas.requestRenderAll();
        changed();
        return;
      }
      if (name === "select-all") {
        selectObjects(
          canvas.getObjects().filter((o) => o.visible && !o.lockMovementX),
        );
        return;
      }
      if (name === "crop") {
        await showCrop();
        return;
      }
      if (name === "crop-cancel") {
        dialog.close();
        cropTarget = null;
        cropState = null;
        return;
      }
      if (name === "crop-reset") {
        if (cropState) {
          $("#crop-ratio").value = "0";
          updateCrop({
            x: 0,
            y: 0,
            width: cropState.width,
            height: cropState.height,
          });
        }
        return;
      }
      if (name === "crop-apply") {
        if (cropTarget && cropState) {
          const r = cropState.rect,
            scale = cropState.displayWidth / r.width;
          cropTarget.set({
            cropX: r.x,
            cropY: r.y,
            width: r.width,
            height: r.height,
            scaleX: scale,
            scaleY: scale,
          });
          cropTarget.setCoords();
          canvas.requestRenderAll();
          changed();
        }
        dialog.close();
        cropState = null;
        cropTarget = null;
        return;
      }
      if (name === "page-left" || name === "page-right") {
        await movePage(
          state.page,
          state.page + (name === "page-left" ? -1 : 1),
        );
        return;
      }
      await api.action(name);
    } catch (error) {
      toast(error.message);
    }
  }
  function closeMenu() {
    menu.hidden = true;
  }
  canvas.upperCanvasEl.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    const target = canvas.findTarget(event);
    if (target && !selected().includes(target)) canvas.setActiveObject(target);
    canvas.requestRenderAll();
    menu.innerHTML = `${button("copy-objects", "Copy objects")}${button("paste-objects", "Paste objects")}${button("duplicate", "Duplicate")}${button("group", "Group")}${button("ungroup", "Ungroup")}${button("copy-style", "Copy style")}${button("paste-style", "Paste style")}${button("front", "Bring to front")}${button("back", "Send to back")}${button("lock", "Lock / unlock")}${button("hide", "Hide selection")}${button("delete", "Delete")}${button("select-all", "Select all unlocked objects")}`;
    menu
      .querySelectorAll("button")
      .forEach((b) => b.setAttribute("role", "menuitem"));
    menu.hidden = false;
    menu.style.left =
      Math.max(5, Math.min(event.clientX, innerWidth - 220)) + "px";
    menu.style.top =
      Math.max(
        5,
        Math.min(event.clientY, innerHeight - menu.offsetHeight - 5),
      ) + "px";
    menu.querySelector("button")?.focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!menu.contains(event.target)) closeMenu();
  });
  document.addEventListener("click", async (event) => {
    const control = event.target.closest("[data-studio]"),
      thumb = event.target.closest("[data-studio-page]");
    if (control) {
      await run(control.dataset.studio);
      closeMenu();
    }
    if (thumb) {
      api.stash();
      state.page = Number(thumb.dataset.studioPage);
      await api.loadPage();
      schedulePages();
    }
  });
  document.addEventListener("change", (event) => {
    const el = event.target;
    if (el.id === "studio-grid") settings.grid = el.checked;
    if (el.id === "studio-margins") settings.margins = el.checked;
    if (el.id === "studio-snap") settings.snap = el.checked;
    if (el.id === "studio-grid-size") settings.spacing = Number(el.value);
    if (el.id === "studio-margin-size") settings.margin = Number(el.value);
    if (el.id.startsWith("studio-")) refreshView();
    if (["studio-object-width", "studio-object-height"].includes(el.id)) {
      const o = canvas.getActiveObject();
      if (!o) return;
      const value = Number(el.value) * MM;
      if (!Number.isFinite(value) || value < MM || value > 10000) {
        toast("Enter a size between 1 and 2645 mm.");
        return;
      }
      const horizontal = el.id.endsWith("width"),
        factor =
          value / (horizontal ? o.getScaledWidth() : o.getScaledHeight()),
        locked = $("#studio-aspect").checked;
      o.aspectLocked = locked;
      o.set(
        horizontal ? "scaleX" : "scaleY",
        o[horizontal ? "scaleX" : "scaleY"] * factor,
      );
      if (locked)
        o.set(
          horizontal ? "scaleY" : "scaleX",
          o[horizontal ? "scaleY" : "scaleX"] * factor,
        );
      o.setCoords();
      canvas.requestRenderAll();
      changed(false);
      $("#studio-object-width").value = (o.getScaledWidth() / MM).toFixed(1);
      $("#studio-object-height").value = (o.getScaledHeight() / MM).toFixed(1);
    }
    if (el.id === "studio-aspect") {
      const o = canvas.getActiveObject();
      if (o) {
        o.aspectLocked = el.checked;
        canvas.uniformScaling = el.checked;
        changed(false);
      }
    }
    if (el.id.startsWith("crop-") && cropState) {
      const rect = { ...cropState.rect };
      if (el.id !== "crop-ratio") rect[el.id.slice(5)] = Number(el.value);
      updateCrop(rect);
    }
  });
  document.addEventListener("dragstart", (event) => {
    const thumb = event.target.closest("[data-studio-page]");
    if (thumb) {
      dragPage = Number(thumb.dataset.studioPage);
      event.dataTransfer.setData(
        "application/x-certificate-page",
        String(dragPage),
      );
    }
  });
  strip.addEventListener("dragover", (event) => event.preventDefault());
  strip.addEventListener("drop", async (event) => {
    event.preventDefault();
    const thumb = event.target.closest("[data-studio-page]");
    if (thumb && dragPage !== undefined)
      await movePage(dragPage, Number(thumb.dataset.studioPage));
    dragPage = undefined;
  });
  canvas.on("object:moving", ({ target, e }) => {
    if (!settings.snap || e?.altKey || target.lockMovementX) {
      guides = {};
      refreshView();
      return;
    }
    target.setCoords();
    const selectedObjects = selected(),
      [w, h] = api.pageSize(),
      targets = [
        { left: 0, top: 0, width: w, height: h },
        ...canvas
          .getObjects()
          .filter(
            (o) => o !== target && o.visible && !selectedObjects.includes(o),
          )
          .map((o) => o.getBoundingRect()),
      ],
      delta = nearestSnap(
        target.getBoundingRect(),
        targets,
        6 / state.zoom,
        settings.grid ? settings.spacing * MM : 0,
      );
    target.set({ left: target.left + delta.x, top: target.top + delta.y });
    target.setCoords();
    guides = { x: delta.guideX, y: delta.guideY };
    refreshView();
  });
  canvas.on("mouse:up", () => {
    guides = {};
    refreshView();
  });
  scroll.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      zoomAt(state.zoom * 0.999 ** event.deltaY, event.clientX, event.clientY);
    },
    { capture: true, passive: false },
  );
  scroll.addEventListener(
    "pointerdown",
    (event) => {
      if (!(settings.hand || settings.space || event.button === 1)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pan = {
        x: event.clientX,
        y: event.clientY,
        left: scroll.scrollLeft,
        top: scroll.scrollTop,
      };
      scroll.setPointerCapture(event.pointerId);
      scroll.classList.add("studio-panning");
    },
    true,
  );
  scroll.addEventListener("pointermove", (event) => {
    if (!pan) return;
    event.preventDefault();
    scroll.scrollLeft = pan.left - (event.clientX - pan.x);
    scroll.scrollTop = pan.top - (event.clientY - pan.y);
  });
  const endPan = () => {
    pan = null;
    scroll.classList.remove("studio-panning");
  };
  scroll.addEventListener("pointerup", endPan);
  scroll.addEventListener("pointercancel", endPan);
  scroll.addEventListener("scroll", refreshView, { passive: true });
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        !menu.hidden &&
        ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
      ) {
        const items = [...menu.querySelectorAll("button")],
          index = items.indexOf(document.activeElement),
          next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? items.length - 1
                : (index +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    items.length) %
                  items.length;
        items[next]?.focus();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const typing =
        event.target.closest("input,textarea,select,[contenteditable=true]") ||
        canvas.getActiveObject()?.isEditing;
      if (event.key === "Escape") {
        closeMenu();
        return;
      }
      if (typing || state.tab !== "editor" || dialog.open) return;
      const mod = event.ctrlKey || event.metaKey,
        key = event.key.toLowerCase();
      let handled = true;
      if (event.code === "Space") {
        settings.space = true;
        scroll.classList.add("studio-hand");
      } else if (!mod && key === "h") setHand(true);
      else if (!mod && key === "v") setHand(false);
      else if (mod && event.altKey && key === "c") copyStyle();
      else if (mod && event.altKey && key === "v") pasteStyle();
      else if (mod && key === "a") run("select-all");
      else if (mod && key === "c") run("copy-objects");
      else if (mod && key === "v") run("paste-objects");
      else if (mod && ["+", "=", "-"].includes(key)) {
        const rect = scroll.getBoundingClientRect();
        zoomAt(
          state.zoom + (key === "-" ? -0.1 : 0.1),
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
      } else if (event.altKey && event.key === "PageUp") run("page-left");
      else if (event.altKey && event.key === "PageDown") run("page-right");
      else handled = false;
      if (handled) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  document.addEventListener("keyup", (event) => {
    if (event.code === "Space") {
      settings.space = false;
      if (!settings.hand) scroll.classList.remove("studio-hand");
    }
  });
  window.addEventListener("blur", () => {
    settings.space = false;
    endPan();
  });
  new ResizeObserver(() => refreshView()).observe(scroll);
  setHand(false);
  return {
    refreshMeasurements,
    centerView() {
      centerRequested = true;
      refreshView();
    },
    refreshView,
    selectionTools,
    schedulePages,
    changeOrientation,
    async handleAction(name) {
      if (name === "crop") {
        await showCrop();
        return true;
      }
      if (name === "zoom-in" || name === "zoom-out") {
        const r = scroll.getBoundingClientRect();
        zoomAt(
          state.zoom + (name === "zoom-in" ? 0.1 : -0.1),
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        return true;
      }
      return false;
    },
  };
}
