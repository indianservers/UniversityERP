import { fields, mergeText } from "./certificate-domain.js";
import { planSheets } from "./certificate-output.js";
export function sortBatchRows(rows, sort = "name") {
  const value = (r) =>
    sort === "admission"
      ? r.student.AdmnNo
      : sort === "roll"
        ? (r.student.RollNo ?? r.student.Roll_No ?? r.student.roll_no)
        : r.student.Stud_Name;
  return [...rows].sort((a, b) => {
    const av = String(value(a) ?? "").trim(),
      bv = String(value(b) ?? "").trim();
    if (!av && bv) return 1;
    if (av && !bv) return -1;
    return (
      av.localeCompare(bv, undefined, { numeric: true, sensitivity: "base" }) ||
      String(a.student.Stud_Name || "").localeCompare(
        String(b.student.Stud_Name || ""),
      ) ||
      String(a.id).localeCompare(String(b.id), undefined, { numeric: true })
    );
  });
}
export function rangeSelection(ids, selected, anchor, current, checked) {
  const result = new Set(selected),
    a = ids.indexOf(anchor),
    b = ids.indexOf(current);
  for (const id of a < 0 || b < 0
    ? [current]
    : ids.slice(Math.min(a, b), Math.max(a, b) + 1))
    if (checked) result.add(id);
    else result.delete(id);
  return [...result];
}
export function fingerprint(value) {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ value.charCodeAt(i);
  }
  return (
    (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36) + "-" + value.length
  );
}
export function csvText(headers, rows) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]|^[\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return (
    "\ufeff" +
    [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") +
    "\r\n"
  );
}
export function estimateSheetCount(documents, options) {
  return planSheets(
    documents.flatMap((doc) =>
      doc.pages.map(() => ({ width: doc.width, height: doc.height })),
    ),
    options,
  ).length;
}
export function documentFields(doc) {
  const used = new Set();
  function visit(objects) {
    for (const object of objects || []) {
      for (const match of String(object.text || "").matchAll(
        /\{\{\s*([^{}]+?)\s*\}\}/g,
      ))
        used.add(match[1]);
      if (object.binding && fields.some(([key]) => key === object.binding))
        used.add(object.binding);
      if (object.objects) visit(object.objects);
    }
  }
  for (const page of doc.pages) visit(page.objects);
  return [...used];
}
const studentSources = {
  name: ["Stud_Name"],
  admission_no: ["AdmnNo"],
  roll_no: ["RollNo", "Roll_No", "roll_no"],
  father_name: ["Father_Name"],
  mother_name: ["Mother_Name"],
  date_of_birth: ["DOB", "Date_Of_Birth"],
  date_of_joining: ["Doj", "Date_Of_Joining"],
  date_of_leaving: ["Date_Of_Leaving"],
  course: ["Course"],
  last_class_studied: ["Course"],
  section: ["Section"],
  mobile: ["Mobile"],
};
const settingSources = {
  academic_year: "Issue settings → academic year",
  issue_date: "Issue settings → issue date",
  signatory: "Issue settings → authorized signatory",
  purpose: "Issue settings → purpose",
  reason_for_leaving: "Issue settings → reason for leaving",
  conduct:
    "Issue settings → explicitly selected conduct / recorded student conduct",
  place_of_issue: "Issue settings → place of issue",
  certificate_no: "Issuance service → certificate number",
  certificate_number: "Issuance service → certificate number",
};
export function fieldInspection(doc, data, student = {}, issued = false) {
  return documentFields(doc).map((key) => {
    const keys = studentSources[key],
      source = issued
        ? "Immutable issued snapshot → " + key
        : keys
          ? "Student record → " +
            (keys.find(
              (k) => student[k] !== undefined && student[k] !== null,
            ) || keys[0])
          : settingSources[key] || "Main school settings → " + key;
    return {
      key,
      label: fields.find((f) => f[0] === key)?.[1] || key,
      source,
      raw: String(data[key] ?? ""),
      display: mergeText("{{" + key + "}}", data, doc.fieldRules),
    };
  });
}
export function changedFields(previous, current, keys) {
  if (!previous) return [];
  return keys
    .filter((key) => String(previous[key] ?? "") !== String(current[key] ?? ""))
    .map((key) => ({
      key,
      label: fields.find((f) => f[0] === key)?.[1] || key,
      before: String(previous[key] ?? ""),
      after: String(current[key] ?? ""),
    }));
}
export function scopedPreferenceKey(user, school, origin) {
  return user?.username
    ? "certificate-preview:" +
        origin +
        ":" +
        (user.school_id ||
          school.id ||
          school.school_name ||
          school.name ||
          "school") +
        ":" +
        user.username
    : null;
}
