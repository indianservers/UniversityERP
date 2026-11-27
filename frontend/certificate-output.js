import { jsPDF } from "jspdf";

export const A4 = { portrait: [210, 297], landscape: [297, 210] };
export const layoutLabels = {
  full: "Full A4",
  half: "Half A4 · one certificate",
  "two-up": "Two certificates per A4",
  duplicate: "Original + duplicate on A4",
};

// All dimensions here are millimetres. PDF and browser print consume this same plan.
export function planSheets(frames, options = {}) {
  const layout = Object.hasOwn(layoutLabels, options.layout)
    ? options.layout
    : "full";
  const margin = Math.max(0, Math.min(20, Number(options.margin ?? 5)));
  if (!Number.isFinite(margin)) throw new Error("Enter a valid print margin.");
  const sheets = [];
  const orientationFor = (frame) =>
    ["portrait", "landscape"].includes(options.orientation)
      ? options.orientation
      : layout === "full"
        ? frame.width > frame.height
          ? "landscape"
          : "portrait"
        : frame.width > frame.height
          ? "portrait"
          : "landscape";
  function create(frame) {
    const orientation = orientationFor(frame),
      [width, height] = A4[orientation];
    const divided = layout !== "full",
      gap = 4;
    const slots = !divided
      ? [
          {
            x: margin,
            y: margin,
            width: width - 2 * margin,
            height: height - 2 * margin,
          },
        ]
      : orientation === "portrait"
        ? [0, 1].map((i) => ({
            x: margin,
            y: margin + i * ((height - 2 * margin - gap) / 2 + gap),
            width: width - 2 * margin,
            height: height / 2 - margin - gap / 2,
          }))
        : [0, 1].map((i) => ({
            x: margin + i * ((width - 2 * margin - gap) / 2 + gap),
            y: margin,
            width: width / 2 - margin - gap / 2,
            height: height - 2 * margin,
          }));
    const sheet = { width, height, orientation, slots, items: [] };
    sheets.push(sheet);
    return sheet;
  }
  function place(sheet, frame, slotIndex, copyLabel = "") {
    if (!(
      Number.isFinite(frame.width) &&
      Number.isFinite(frame.height) &&
      frame.width > 0 &&
      frame.height > 0
    ))
      throw new Error("Certificate dimensions are invalid.");
    const slot = sheet.slots[slotIndex],
      labelHeight = copyLabel ? 4 : 0;
    const scale = Math.min(
      slot.width / frame.width,
      (slot.height - labelHeight) / frame.height,
    );
    const width = frame.width * scale,
      height = frame.height * scale;
    sheet.items.push({
      frame,
      x: slot.x + (slot.width - width) / 2,
      y: slot.y + labelHeight + (slot.height - labelHeight - height) / 2,
      width,
      height,
      copyLabel,
      labelY: slot.y + 2.5,
    });
  }
  for (const frame of frames) {
    if (layout === "two-up") {
      let sheet = sheets.at(-1);
      if (
        !sheet ||
        sheet.items.length === 2 ||
        sheet.orientation !== orientationFor(frame)
      )
        sheet = create(frame);
      place(sheet, frame, sheet.items.length);
    } else {
      const sheet = create(frame);
      place(sheet, frame, 0, layout === "duplicate" ? "Original" : "");
      if (layout === "duplicate") place(sheet, frame, 1, "Duplicate");
    }
  }
  return sheets;
}

export function grayscaleCanvas(source) {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  const context = copy.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0);
  const pixels = context.getImageData(0, 0, copy.width, copy.height),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(
      0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2],
    );
    data[i] = data[i + 1] = data[i + 2] = gray;
  }
  context.putImageData(pixels, 0, 0);
  return copy;
}

export function buildCertificatePdf(sheets, title = "Certificates") {
  if (!sheets.length) throw new Error("No certificate pages to export.");
  const pdf = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: sheets[0].orientation,
    compress: true,
  });
  pdf.setProperties({
    title,
    subject: "School certificate print output",
    creator: "Certificate Studio",
  });
  sheets.forEach((sheet, index) => {
    if (index) pdf.addPage("a4", sheet.orientation);
    sheet.items.forEach((item) => {
      if (item.copyLabel) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(80);
        pdf.text(item.copyLabel, item.x, item.labelY);
      }
      pdf.addImage(
        item.frame.image,
        "PNG",
        item.x,
        item.y,
        item.width,
        item.height,
        undefined,
        "FAST",
      );
    });
  });
  return pdf;
}

export function openCertificatePrintWindow() {
  const target = window.open("", "_blank", "width=1100,height=850");
  if (!target)
    throw new Error(
      "Print popup was blocked. Allow popups for this school workspace and try again.",
    );
  target.opener = null;
  target.document.title = "Preparing certificates";
  target.document.body.textContent = "Preparing certificate pages…";
  return target;
}

export async function printCertificateSheets(
  target,
  sheets,
  { title = "Certificates", autoPrint = true } = {},
) {
  if (!target || target.closed)
    throw new Error("The print window was closed. Try printing again.");
  if (!sheets.length) throw new Error("No certificate pages to print.");
  const doc = target.document;
  doc.open();
  doc.write(
    '<!doctype html><html><head><meta charset="utf-8"><title>Certificates</title></head><body></body></html>',
  );
  doc.close();
  doc.title = title;
  const first = sheets[0];
  const style = doc.createElement("style");
  style.textContent = `
    @page {size:${first.width}mm ${first.height}mm;margin:0;}
    * {box-sizing:border-box;} html,body{margin:0;padding:0;background:#e9ecf3;font-family:Arial,sans-serif;}
    body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    .print-tools{position:sticky;top:0;z-index:2;padding:12px 20px;display:flex;gap:12px;align-items:center;background:#172b4d;color:white;font-size:13px;}
    .print-tools button{cursor:pointer;padding:8px 15px;border:0;border-radius:5px;}
    .certificate-sheet{position:relative;margin:16px auto;background:white;box-shadow:0 2px 14px #0002;break-after:page;page-break-after:always;overflow:hidden;}
    .certificate-sheet:last-child{break-after:auto;page-break-after:auto;}
    .certificate-sheet img{position:absolute;display:block;object-fit:contain;}
    .copy-label{position:absolute;font-size:7pt;color:#505050;}
    @media print{html,body{background:white;width:auto;} .print-tools{display:none!important;} .certificate-sheet{margin:0;box-shadow:none;}}
  `;
  doc.head.append(style);
  const toolbar = doc.createElement("div");
  toolbar.className = "print-tools";
  const label = doc.createElement("span");
  label.textContent = `${sheets.length} A4 sheet${sheets.length === 1 ? "" : "s"} · Use A4, 100% / Actual size. Select a color printer for color output.`;
  const print = doc.createElement("button");
  print.textContent = "Print";
  print.onclick = () => {
    target.focus();
    target.print();
  };
  const close = doc.createElement("button");
  close.textContent = "Close";
  close.onclick = () => target.close();
  toolbar.append(label, print, close);
  doc.body.append(toolbar);
  const ready = [];
  sheets.forEach((sheet, index) => {
    const section = doc.createElement("section");
    section.className = "certificate-sheet";
    section.dataset.sheet = String(index + 1);
    section.style.width = sheet.width + "mm";
    section.style.height = sheet.height + "mm";
    // Named page rules allow documents with mixed portrait/landscape sheets.
    const pageName = "certificateSheet" + index;
    section.style.page = pageName;
    style.textContent += `@page ${pageName}{size:${sheet.width}mm ${sheet.height}mm;margin:0;}`;
    for (const item of sheet.items) {
      const image = doc.createElement("img");
      image.src = item.frame.image;
      image.alt = item.frame.label || "Certificate";
      Object.assign(image.style, {
        left: item.x + "mm",
        top: item.y + "mm",
        width: item.width + "mm",
        height: item.height + "mm",
      });
      section.append(image);
      ready.push(image.decode());
      if (item.copyLabel) {
        const copy = doc.createElement("span");
        copy.className = "copy-label";
        copy.textContent = item.copyLabel;
        copy.style.left = item.x + "mm";
        copy.style.top = item.labelY - 2.5 + "mm";
        section.append(copy);
      }
    }
    doc.body.append(section);
  });
  await Promise.all(ready);
  await doc.fonts.ready;
  await new Promise((resolve) =>
    target.requestAnimationFrame(() => target.requestAnimationFrame(resolve)),
  );
  doc.documentElement.dataset.printReady = "true";
  if (autoPrint) {
    target.focus();
    target.print();
  }
}

export async function sheetPng(sheet, dpi = 300) {
  const scale = dpi / 25.4,
    canvas = document.createElement("canvas");
  canvas.width = Math.round(sheet.width * scale);
  canvas.height = Math.round(sheet.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const item of sheet.items) {
    const image = new Image();
    image.src = item.frame.image;
    await image.decode();
    context.drawImage(
      image,
      item.x * scale,
      item.y * scale,
      item.width * scale,
      item.height * scale,
    );
    if (item.copyLabel) {
      context.font = `${(7 * dpi) / 72}px Arial`;
      context.fillStyle = "#505050";
      context.fillText(item.copyLabel, item.x * scale, item.labelY * scale);
    }
  }
  return canvas.toDataURL("image/png");
}
