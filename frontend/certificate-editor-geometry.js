export function fitOrientation(document, orientation, fit = true) {
  const doc = structuredClone(document),
    [width, height] = orientation === "portrait" ? [794, 1123] : [1123, 794];
  if (doc.width === width && doc.height === height) return doc;
  if (fit) {
    const old = doc.designSpace || {
      width: doc.width,
      height: doc.height,
      scale: 1,
      x: 0,
      y: 0,
    };
    const scale = Math.min(width / old.width, height / old.height),
      x = (width - old.width * scale) / 2,
      y = (height - old.height * scale) / 2,
      factor = scale / old.scale;
    for (const page of doc.pages)
      for (const object of page.objects || []) {
        object.left = x + (object.left - old.x) * factor;
        object.top = y + (object.top - old.y) * factor;
        object.scaleX = (object.scaleX ?? 1) * factor;
        object.scaleY = (object.scaleY ?? 1) * factor;
        if (Number.isFinite(object.bodyBottom))
          object.bodyBottom = y + (object.bodyBottom - old.y) * factor;
      }
    doc.designSpace = { width: old.width, height: old.height, scale, x, y };
  } else delete doc.designSpace;
  doc.width = width;
  doc.height = height;
  return doc;
}
export function alignBoxes(boxes, action, reference) {
  if (!boxes.length) return [];
  const area = reference || {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    width:
      Math.max(...boxes.map((b) => b.left + b.width)) -
      Math.min(...boxes.map((b) => b.left)),
    height:
      Math.max(...boxes.map((b) => b.top + b.height)) -
      Math.min(...boxes.map((b) => b.top)),
  };
  return boxes.map((b) => ({
    x:
      action === "left"
        ? area.left - b.left
        : action === "center-x"
          ? area.left + area.width / 2 - b.left - b.width / 2
          : action === "right"
            ? area.left + area.width - b.left - b.width
            : 0,
    y:
      action === "top"
        ? area.top - b.top
        : action === "center-y"
          ? area.top + area.height / 2 - b.top - b.height / 2
          : action === "bottom"
            ? area.top + area.height - b.top - b.height
            : 0,
  }));
}
export function distributionOffsets(boxes, axis = "x") {
  const key = axis === "x" ? "left" : "top",
    size = axis === "x" ? "width" : "height",
    order = boxes
      .map((box, index) => ({ box, index }))
      .sort((a, b) => a.box[key] - b.box[key]);
  if (order.length < 3) return boxes.map(() => 0);
  const start = order[0].box[key],
    end = order.at(-1).box[key] + order.at(-1).box[size],
    gap =
      (end - start - order.reduce((sum, { box }) => sum + box[size], 0)) /
      (order.length - 1),
    offsets = boxes.map(() => 0);
  let cursor = start;
  for (const { box, index } of order) {
    offsets[index] = cursor - box[key];
    cursor += box[size] + gap;
  }
  return offsets;
}
export function nearestSnap(box, targets, threshold = 6, grid = 0) {
  let bestX = { distance: threshold + 1, delta: 0, line: null },
    bestY = { distance: threshold + 1, delta: 0, line: null };
  const movingX = [box.left, box.left + box.width / 2, box.left + box.width],
    movingY = [box.top, box.top + box.height / 2, box.top + box.height];
  for (const target of targets) {
    for (const line of [
      target.left,
      target.left + target.width / 2,
      target.left + target.width,
    ])
      for (const moving of movingX) {
        const delta = line - moving;
        if (Math.abs(delta) < bestX.distance)
          bestX = { distance: Math.abs(delta), delta, line };
      }
    for (const line of [
      target.top,
      target.top + target.height / 2,
      target.top + target.height,
    ])
      for (const moving of movingY) {
        const delta = line - moving;
        if (Math.abs(delta) < bestY.distance)
          bestY = { distance: Math.abs(delta), delta, line };
      }
  }
  if (grid) {
    const dx = Math.round(box.left / grid) * grid - box.left,
      dy = Math.round(box.top / grid) * grid - box.top;
    if (bestX.distance > threshold && Math.abs(dx) < bestX.distance)
      bestX = { distance: Math.abs(dx), delta: dx, line: box.left + dx };
    if (bestY.distance > threshold && Math.abs(dy) < bestY.distance)
      bestY = { distance: Math.abs(dy), delta: dy, line: box.top + dy };
  }
  return {
    x: bestX.distance <= threshold ? bestX.delta : 0,
    y: bestY.distance <= threshold ? bestY.delta : 0,
    guideX: bestX.distance <= threshold ? bestX.line : null,
    guideY: bestY.distance <= threshold ? bestY.line : null,
  };
}
export function clampCrop(rect, width, height, ratio = 0) {
  let x = Math.min(Math.max(0, Number(rect.x) || 0), width - 1),
    y = Math.min(Math.max(0, Number(rect.y) || 0), height - 1),
    w = Math.max(1, Math.min(Number(rect.width) || 1, width - x)),
    h = Math.max(1, Math.min(Number(rect.height) || 1, height - y));
  if (ratio > 0) {
    h = w / ratio;
    if (h > height - y) {
      h = height - y;
      w = h * ratio;
    }
  }
  return { x, y, width: w, height: h };
}
export function movedPageIndex(selected, from, to) {
  if (selected === from) return to;
  if (from < selected && selected <= to) return selected - 1;
  if (to <= selected && selected < from) return selected + 1;
  return selected;
}
