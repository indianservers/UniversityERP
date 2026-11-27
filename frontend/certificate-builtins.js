import {
  StaticCanvas,
  Textbox,
  Rect,
  Circle,
  Line,
  Group,
  FabricImage,
} from "./certificate-fabric.js";

export const BUILTIN_VERSION = 2;
export const certificateStyles = [
  "Classic Formal",
  "Modern Minimal",
  "Elegant Border",
];
export function normalizeBranding(p = {}) {
  const address =
    [p.address_line1, p.address_line2, p.address_line3]
      .filter(Boolean)
      .join(", ") ||
    p.address ||
    "";
  const contact = p.contact_info || p.phone || "";
  const logo = p.logo_base64
    ? dataImage(p.logo_base64)
    : p.logo_url || (p.LogoBase64 && dataImage(p.LogoBase64)) || "";
  return {
    school_name: p.school_name || p.name || p.SchoolName || "",
    school_address: address,
    school_contact: contact,
    school_phone: p.school_phone || p.phone || contact,
    school_email:
      p.email || (contact.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i) || [])[0] || "",
    school_website: p.website || "",
    affiliation_no: p.affiliation_no || p.affiliation_number || "",
    school_subtitle: p.sub_line || "",
    principal_name: p.principal_name || "",
    principal_designation:
      p.principal_designation || p.signature_center || "Principal",
    logo,
    signature: p.signature_base64
      ? dataImage(p.signature_base64)
      : p.signature_url || "",
    seal: p.seal_base64 ? dataImage(p.seal_base64) : p.seal_url || "",
    place_of_issue: p.place_of_issue || "",
  };
}
function dataImage(value) {
  if (value.startsWith("data:")) return value;
  let mime = value.startsWith("/9j/")
    ? "jpeg"
    : value.startsWith("UklGR")
      ? "webp"
      : "png";
  return `data:image/${mime};base64,${value}`;
}
async function embedImage(src) {
  if (!src) return "";
  if (src.startsWith("data:image/")) return src;
  const response = await fetch(new URL(src, location.origin), {
    credentials: "include",
  });
  if (!response.ok) throw Error("School image unavailable");
  const blob = await response.blob();
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(blob.type) ||
    blob.size > 5 * 1024 * 1024
  )
    throw Error("School image must be PNG, JPEG or WebP under 5 MB");
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
export async function loadBrandAssets(profile) {
  const brand = normalizeBranding(profile);
  const failures = [];
  await Promise.all(
    ["logo", "signature", "seal"].map(async (key) => {
      try {
        brand[key] = await embedImage(brand[key]);
        if (brand[key]) {
          const image = await FabricImage.fromURL(brand[key]);
          image.dispose();
        }
      } catch {
        brand[key] = "";
        failures.push(key);
      }
    }),
  );
  return { brand, failures };
}
function text(c, value, x, y, width, size = 20, options = {}) {
  const o = new Textbox(value, {
    left: x,
    top: y,
    width,
    fontFamily: "Georgia",
    fontSize: size,
    lineHeight: 1.45,
    fill: "#172b4d",
    ...options,
  });
  c.add(o);
  return o;
}
function line(c, x, y, x2, y2, color = "#b8bdc7", width = 1) {
  c.add(
    new Line([x, y, x2, y2], {
      stroke: color,
      strokeWidth: width,
      label: "Editable divider",
    }),
  );
}
function rect(c, x, y, w, h, opts = {}) {
  c.add(
    new Rect({
      left: x,
      top: y,
      width: w,
      height: h,
      fill: "transparent",
      ...opts,
    }),
  );
}
function initials(name) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "S"
  );
}
async function image(c, src, x, y, w, h, binding) {
  if (!src) return;
  const o = await FabricImage.fromURL(src);
  const scale = Math.min(w / o.width, h / o.height);
  o.set({
    left: x + (w - o.width * scale) / 2,
    top: y + (h - o.height * scale) / 2,
    scaleX: scale,
    scaleY: scale,
    label: "School " + binding,
    binding,
  });
  c.add(o);
}
async function logo(c, brand, x, y, size, navy) {
  if (brand.logo) {
    await image(c, brand.logo, x, y, size, size, "logo");
    return;
  }
  const group = new Group(
    [
      new Circle({
        left: 0,
        top: 0,
        radius: size / 2,
        fill: "#f3f1eb",
        stroke: navy,
        strokeWidth: 1.5,
      }),
      new Textbox(initials(brand.school_name), {
        left: 0,
        top: size * 0.33,
        width: size,
        fontFamily: "Georgia",
        fontSize: size * 0.25,
        fontWeight: "bold",
        fill: navy,
        textAlign: "center",
      }),
    ],
    {
      left: x,
      top: y,
      label: "School initials · logo fallback",
      binding: "logo-fallback",
    },
  );
  c.add(group);
}
function bound(c, brand, key, x, y, w, size, opts = {}) {
  const value = brand[key];
  if (!value) return null;
  return text(c, value, x, y, w, size, {
    binding: key,
    label: key.replaceAll("_", " "),
    ...opts,
  });
}
async function header(c, brand, w, style, portrait) {
  const navy = "#172b4d";
  const left = portrait ? 64 : 90;
  let y = portrait ? 67 : 65;
  const isModern = style === "Modern Minimal";
  const logoSize = portrait ? 68 : 77;
  await logo(c, brand, left, y, logoSize, navy);
  const titleX = left + logoSize + 22,
    titleW = w - titleX - left;
  let current = y + 3;
  const name = bound(
    c,
    brand,
    "school_name",
    titleX,
    current,
    titleW,
    portrait ? 25 : 32,
    {
      fontFamily: isModern ? "Inter" : "Georgia",
      fontWeight: "bold",
      lineHeight: 1.14,
    },
  );
  if (!name)
    text(c, "School name not configured", titleX, current, titleW, 23, {
      binding: "school_name",
      label: "School name · settings required",
    });
  current += (name?.height || 31) + 7;
  for (const [key, size] of [
    ["school_subtitle", 11],
    ["school_address", portrait ? 11 : 12],
    ["school_contact", 10],
    ["affiliation_no", 10],
  ]) {
    const row = bound(c, brand, key, titleX, current, titleW, size, {
      fontFamily: "Inter",
      fill: "#606b7e",
      lineHeight: 1.25,
    });
    if (row) current += row.height + 4;
  }
  const bottom = Math.max(y + logoSize, current) + 18;
  line(c, left, bottom, w - left, bottom, isModern ? "#d9e0e9" : "#b7a27a");
  return bottom;
}
function border(c, w, h, style) {
  if (style === "Classic Formal") {
    rect(c, 23, 23, w - 46, h - 46, { stroke: "#172b4d", strokeWidth: 2 });
    rect(c, 30, 30, w - 60, h - 60, { stroke: "#a8afbd", strokeWidth: 0.6 });
  } else if (style === "Modern Minimal") {
    rect(c, 0, 0, 13, h, { fill: "#285d63" });
    rect(c, w - 175, 0, 175, 7, { fill: "#285d63" });
    rect(c, 55, h - 43, 55, 4, { fill: "#285d63" });
  } else {
    rect(c, 18, 18, w - 36, h - 36, { stroke: "#172b4d", strokeWidth: 8 });
    rect(c, 35, 35, w - 70, h - 70, { stroke: "#bd974f", strokeWidth: 2 });
    rect(c, 43, 43, w - 86, h - 86, { stroke: "#bd974f", strokeWidth: 0.6 });
    for (const [x, y, a] of [
      [43, 43, 0],
      [w - 43, h - 43, 180],
    ])
      c.add(
        new Group(
          [
            new Line([0, 0, 100, 0], { stroke: "#bd974f", strokeWidth: 4 }),
            new Line([0, 0, 0, 80], { stroke: "#bd974f", strokeWidth: 4 }),
            new Circle({ left: 12, top: 12, radius: 5, fill: "#bd974f" }),
            new Line([22, 12, 68, 12], { stroke: "#bd974f" }),
            new Line([12, 22, 12, 60], { stroke: "#bd974f" }),
          ],
          { left: x, top: y, angle: a, label: "Editable ornamental corner" },
        ),
      );
  }
}
async function footer(c, brand, w, h, style, portrait) {
  const left = portrait ? 65 : 90,
    y = h - (portrait ? 140 : 155),
    right = w - left - 235;
  line(
    c,
    right,
    y + 60,
    right + 235,
    y + 60,
    style === "Elegant Border" ? "#bd974f" : "#8593a8",
  );
  await image(c, brand.signature, right + 30, y - 3, 175, 56, "signature");
  let top = y + 71;
  if (brand.principal_name) {
    const p = bound(c, brand, "principal_name", right, top, 235, 15, {
      textAlign: "center",
      fontWeight: "bold",
    });
    top += p.height + 3;
  }
  bound(c, brand, "principal_designation", right, top, 235, 14, {
    textAlign: "center",
  });
  if (brand.seal) await image(c, brand.seal, w / 2 - 49, y - 6, 98, 98, "seal");
  else {
    line(c, w / 2 - 45, y + 57, w / 2 + 45, y + 57, "#c9ced7");
    text(c, "School seal", w / 2 - 55, y + 66, 110, 10, {
      fill: "#8b94a4",
      textAlign: "center",
      label: "School seal area",
    });
  }
  text(c, "Issued on {{issue_date}}", left, y + 66, 250, 13, {
    label: "Issue date",
  });
  text(c, "Place: {{place_of_issue}}", left, y + 91, 250, 12, {
    label: "Place of issue",
    optionalField: "place_of_issue",
  });
}
export const templateWording = {
  Study:
    "This is to certify that {{name}}, Admission No. {{admission_no}}, studied at {{school_name}} in {{course}} during the academic year {{academic_year}}.",
  Conduct:
    "This is to certify that {{name}}, Admission No. {{admission_no}}, was a student of {{school_name}} in {{course}} during the academic year {{academic_year}}. The student’s conduct during this period was recorded as {{conduct}}.",
  Bonafide:
    "This is to certify that {{name}}, Admission No. {{admission_no}}, is a bonafide student of {{school_name}}, studying in {{course}} during the academic year {{academic_year}}.",
};
function optionalRows(c, top, left, width, fontSize = 14) {
  let y = top;
  for (const [label, value, key] of [
    ["Parent / guardian", "{{father_name}}", "father_name"],
    ["Parent / guardian", "{{mother_name}}", "mother_name"],
    [
      "Study period",
      "{{date_of_joining}} – {{date_of_leaving}}",
      "date_of_joining,date_of_leaving",
    ],
    ["Purpose", "{{purpose}}", "purpose"],
  ]) {
    text(c, `${label}: ${value}`, left, y, width, fontSize, {
      label,
      optionalField: key,
      collapseGroup: "optional-details",
    });
    y += 27;
  }
}
async function landscape(type, style, brand) {
  const modern = style === "Modern Minimal",
    elegant = style === "Elegant Border",
    w = 1123,
    h = 794,
    c = new StaticCanvas(null, {
      width: w,
      height: h,
      backgroundColor: modern ? "#fff" : "#fffefa",
    });
  border(c, w, h, style);
  const headerBottom = await header(c, brand, w, style, false);
  const left = modern ? 95 : 115;
  const titleY = Math.max(headerBottom + 30, 195);
  const title = type.toUpperCase() + " CERTIFICATE";
  if (elegant) {
    rect(c, 235, titleY - 8, 653, 67, {
      fill: "#172b4d",
      stroke: "#bd974f",
      strokeWidth: 2,
    });
    text(c, title, 245, titleY + 4, 633, 31, {
      fill: "#fff9e9",
      textAlign: "center",
      charSpacing: 90,
      fontWeight: "bold",
      label: "Certificate title",
    });
  } else if (modern) {
    text(c, type.toUpperCase(), left, titleY - 5, 800, 13, {
      fontFamily: "Inter",
      charSpacing: 220,
      fill: "#285d63",
      label: "Certificate category",
    });
    text(c, "Certificate of " + type, left, titleY + 20, 880, 42, {
      fontFamily: "Inter",
      fontWeight: "bold",
      label: "Certificate title",
    });
  } else {
    text(c, title, 100, titleY, 923, 33, {
      textAlign: "center",
      fontWeight: "bold",
      charSpacing: 90,
      label: "Certificate title",
    });
    line(c, 410, titleY + 52, 713, titleY + 52, "#172b4d");
  }
  const metaY = titleY + (modern ? 88 : 82);
  text(c, "Certificate No. {{certificate_no}}", left, metaY, 650, 12, {
    fontFamily: "Inter",
    fill: "#68778b",
    label: "Certificate number",
  });
  const bodyY = metaY + 42;
  const body = text(
    c,
    templateWording[type],
    left,
    bodyY,
    w - left * 2,
    modern ? 23 : 24,
    {
      fontFamily: modern ? "Inter" : "Georgia",
      lineHeight: 1.6,
      textAlign: "left",
      label: "Certificate wording",
      layoutRole: "body",
      bodyBottom: bodyY + 190,
    },
  );
  const detailsY = Math.max(bodyY + body.height + 22, bodyY + 140);
  optionalRows(c, detailsY, left, w - left * 2, 13);
  await footer(c, brand, w, h, style, false);
  return { c, w, h };
}
async function transfer(style, brand) {
  const modern = style === "Modern Minimal",
    elegant = style === "Elegant Border",
    w = 794,
    h = 1123,
    c = new StaticCanvas(null, {
      width: w,
      height: h,
      backgroundColor: modern ? "#fff" : "#fffefa",
    });
  border(c, w, h, style);
  const head = await header(c, brand, w, style, true),
    left = 65;
  const titleY = Math.max(head + 24, 204);
  if (elegant) {
    rect(c, 116, titleY - 7, w - 232, 54, {
      fill: "#172b4d",
      stroke: "#bd974f",
      strokeWidth: 2,
    });
    text(c, "TRANSFER CERTIFICATE", 126, titleY + 3, w - 252, 26, {
      fill: "#fff9e9",
      textAlign: "center",
      fontWeight: "bold",
      label: "Certificate title",
    });
  } else {
    text(
      c,
      "TRANSFER CERTIFICATE",
      left,
      titleY,
      w - left * 2,
      modern ? 29 : 28,
      {
        fontFamily: modern ? "Inter" : "Georgia",
        fontWeight: "bold",
        textAlign: modern ? "left" : "center",
        label: "Certificate title",
      },
    );
    if (!modern) line(c, 250, titleY + 44, 544, titleY + 44, "#172b4d");
  }
  text(c, "TC No. {{certificate_no}}", left, titleY + 70, 430, 12, {
    label: "Transfer certificate number",
  });
  text(c, "Issue date: {{issue_date}}", left + 430, titleY + 70, 235, 12, {
    label: "Issue date",
    textAlign: "right",
  });
  text(
    c,
    "The following particulars are certified from the school records.",
    left,
    titleY + 108,
    w - left * 2,
    14,
    { fontFamily: modern ? "Inter" : "Georgia", label: "Introduction" },
  );
  let y = titleY + 155;
  const rows = [
    ["Admission number", "admission_no"],
    ["Student name", "name"],
    ["Parent / guardian", "father_name", true],
    ["Parent / guardian", "mother_name", true],
    ["Date of birth", "date_of_birth"],
    ["Date of admission", "date_of_joining"],
    ["Last class studied", "last_class_studied"],
    ["Date of leaving", "date_of_leaving"],
    ["Reason for leaving", "reason_for_leaving"],
    ["Conduct", "conduct"],
    ["Academic year", "academic_year"],
    ["Roll number", "roll_no", true],
  ];
  for (let i = 0; i < rows.length; i++) {
    const [label, key, optional] = rows[i];
    const background = new Rect({
      left: 0,
      top: 0,
      width: w - left * 2,
      height: 43,
      fill: modern ? (i % 2 ? "#fff" : "#f1f6f5") : "transparent",
      stroke: modern ? undefined : "#e3e5e9",
      strokeWidth: 0.6,
    });
    const number = new Textbox(String(i + 1).padStart(2, "0"), {
      left: 10,
      top: 13,
      width: 30,
      fontFamily: "Inter",
      fontSize: 10,
      fill: "#8b95a4",
    });
    const labelText = new Textbox(label, {
      left: 47,
      top: 11,
      width: 184,
      fontFamily: modern ? "Inter" : "Georgia",
      fontSize: 13,
      fill: "#46526a",
    });
    const value = new Textbox("{{" + key + "}}", {
      left: 240,
      top: 9,
      width: w - left * 2 - 253,
      fontFamily: modern ? "Inter" : "Georgia",
      fontSize: 15,
      lineHeight: 1.15,
      fill: "#172b4d",
      label: label,
      field: key,
    });
    c.add(
      new Group([background, number, labelText, value], {
        left,
        top: y,
        label,
        optionalField: optional ? key : undefined,
        collapseGroup: "transfer-rows",
        layoutRole: "field-row",
      }),
    );
    y += 43;
  }
  await footer(c, brand, w, h, style, true);
  return { c, w, h };
}
export async function createBuiltinTemplates(brand) {
  const result = [];
  for (const type of ["Study", "Conduct", "Bonafide", "Transfer"])
    for (const style of certificateStyles) {
      const { c, w, h } =
        type === "Transfer"
          ? await transfer(style, brand)
          : await landscape(type, style, brand);
      const slug =
        type.toLowerCase() + "-" + style.toLowerCase().replaceAll(" ", "-");
      const doc = {
        schema: "certificate-studio",
        version: 1,
        builtinKey: slug,
        builtinVersion: BUILTIN_VERSION,
        style,
        linkedBranding: true,
        width: w,
        height: h,
        pages: [c.toObject()],
        fieldRules: {
          father_name: { required: false },
          mother_name: { required: false },
          roll_no: { required: false },
          date_of_joining: {
            required: type === "Transfer",
            dateFormat: "long",
          },
          date_of_leaving: {
            required: type === "Transfer",
            dateFormat: "long",
          },
          date_of_birth: { required: type === "Transfer", dateFormat: "long" },
          purpose: { required: false },
          place_of_issue: { required: false },
          issue_date: { dateFormat: "long" },
        },
      };
      result.push({
        key: "builtin-" + slug,
        builtin_key: slug,
        builtin_version: BUILTIN_VERSION,
        builtin: true,
        template_name: `${type} Certificate — ${style}`,
        certificate_type: type.toLowerCase() + "_certificate",
        style,
        orientation: type === "Transfer" ? "portrait" : "landscape",
        page_size: "A4",
        is_active: true,
        doc,
        svg: c.toSVG(),
        thumb: c.toDataURL({ multiplier: 0.4 }),
      });
      c.dispose();
    }
  return result;
}
export function resolveOptionalObjects(objects, data) {
  let collapse = 0;
  return objects.flatMap((obj) => {
    const keys = obj.optionalField?.split(",") || [];
    const invalidPeriod =
      keys.length === 2 &&
      keys.every((key) => key.startsWith("date_")) &&
      (!Number.isFinite(Date.parse(data[keys[0]])) ||
        !Number.isFinite(Date.parse(data[keys[1]])) ||
        Date.parse(data[keys[0]]) > Date.parse(data[keys[1]]));
    const missing =
      invalidPeriod || keys.some((key) => !String(data[key] ?? "").trim());
    if (missing) {
      if (obj.collapseGroup)
        collapse += (obj.height || 24) * (obj.scaleY || 1) + 4;
      return [];
    }
    const copy = structuredClone(obj);
    if (copy.collapseGroup) copy.top -= collapse;
    if (copy.objects) copy.objects = resolveOptionalObjects(copy.objects, data);
    return [copy];
  });
}
