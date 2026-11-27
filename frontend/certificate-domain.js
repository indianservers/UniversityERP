export const fields = [
  ...Array.from({length:20},(_,i)=>['subject','date','start','end'].map(key=>[`${key}_${String.fromCharCode(97+i)}`,`Timetable row ${i+1} ${key}`])).flat(),
  ["student_id", "Student ID"],
  ["exam_name", "Examination name"],
  ["hall_ticket_number", "Hall ticket number"],
  ["seat_number", "Seat number"],
  ["exam_center", "Examination centre"],
  ["exam_timetable", "Examination timetable"],
  ["instructions", "Hall ticket instructions"],
  ["student_photo", "Student photo (image field)"],
  ["school_logo", "Institution logo (image field)"],
  ["qr_code", "Hall ticket QR code (image field)"],
  ["name", "Student name"],
  ["father_name", "Father name"],
  ["mother_name", "Mother name"],
  ["admission_no", "Admission number"],
  ["roll_no", "Roll number"],
  ["date_of_birth", "Date of birth"],
  ["date_of_joining", "Date of joining"],
  ["date_of_leaving", "Date of leaving"],
  ["course", "Class / course"],
  ["section", "Section"],
  ["academic_year", "Academic year"],
  ["school_name", "School name"],
  ["issue_date", "Issue date"],
  ["mobile", "Mobile number"],
  ["signatory", "Authorized signatory"],
  ["certificate_number", "Certificate number"],
  ["certificate_no", "Certificate number (alias)"],
  ["school_address", "School address"],
  ["school_phone", "School contact"],
  ["school_email", "School email"],
  ["school_website", "School website"],
  ["affiliation_no", "Affiliation number"],
  ["principal_name", "Principal name"],
  ["principal_designation", "Signatory designation"],
  ["place_of_issue", "Place of issue"],
  ["purpose", "Certificate purpose"],
  ["conduct", "Recorded / selected conduct"],
  ["reason_for_leaving", "Reason for leaving"],
  ["last_class_studied", "Last class studied"],
];
export function mergeText(text, data, rules = {}) {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (token, key) => {
    const rule = rules[key] || {};
    let value = String(data[key] ?? "");
    if (!value)
      return rule.required === false ? String(rule.fallback || "") : token;
    if (rule.dateFormat && /^\d{4}-\d{2}-\d{2}/.test(value)) {
      const date = new Date(value.slice(0, 10) + "T12:00:00");
      if (!Number.isNaN(date.getTime()))
        value = new Intl.DateTimeFormat(
          "en-GB",
          rule.dateFormat === "long"
            ? { day: "numeric", month: "long", year: "numeric" }
            : { day: "2-digit", month: "2-digit", year: "numeric" },
        ).format(date);
    }
    if (rule.textCase === "upper") value = value.toUpperCase();
    if (rule.textCase === "lower") value = value.toLowerCase();
    return value;
  });
}
export function validateDocument(doc, data) {
  const errors = new Set();
  function visit(objects) {
    for (const o of objects || []) {
      if (o.visible === false) continue;
      if (
        data &&
        o.optionalField &&
        o.optionalField
          .split(",")
          .some((key) => !String(data[key] ?? "").trim())
      )
        continue;
      if (typeof o.text === "string") {
        for (const [, key] of o.text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
          if (!fields.some((f) => f[0] === key))
            errors.add("Unknown placeholder: " + key);
          else if (
            data &&
            !String(data[key] ?? "").trim() &&
            !["certificate_number", "certificate_no"].includes(key) &&
            doc.fieldRules?.[key]?.required !== false
          )
            errors.add(
              "Missing " + (fields.find((f) => f[0] === key)?.[1] || key),
            );
        }
      }
      if (o.objects) visit(o.objects);
    }
  }
  for (const p of doc.pages || []) visit(p.objects);
  if (data && doc.linkedBranding && !data.school_name)
    errors.add("Missing school name · complete school settings");
  return [...errors];
}
export function encodeDocument(doc, svg) {
  return (
    "<!--CERTIFICATE_STUDIO_V1:" +
    btoa(unescape(encodeURIComponent(JSON.stringify(doc)))) +
    "-->" +
    svg
  );
}
export function decodeDocument(html = "") {
  const match = html.match(/^<!--CERTIFICATE_STUDIO_V1:([A-Za-z0-9+/=]+)-->/);
  if (!match) return null;
  try {
    const doc = JSON.parse(decodeURIComponent(escape(atob(match[1]))));
    return doc.schema === "certificate-studio" &&
      doc.version === 1 &&
      Array.isArray(doc.pages)
      ? doc
      : null;
  } catch {
    return null;
  }
}

export function getIssueReadiness({
  loaded = 0,
  selected = 0,
  ready = 0,
  issuing = false,
  loading = false,
  skipIncomplete = true,
  canIssue = true,
}) {
  const skipped = selected - ready;
  if (issuing)
    return {
      enabled: false,
      code: "issuing",
      message: "Certificates are being generated. Please wait.",
    };
  if (!canIssue)
    return {
      enabled: false,
      code: "permission",
      message: "Your account does not have permission to issue certificates.",
    };
  if (loading)
    return {
      enabled: false,
      code: "loading",
      message: "Loading students and checking the selected records…",
    };
  if (!loaded)
    return {
      enabled: false,
      code: "empty",
      message:
        "Load a class and section to choose recipients before generating certificates.",
    };
  if (!selected)
    return {
      enabled: false,
      code: "unselected",
      message: "No students selected. Select at least one recipient.",
    };
  if (!ready)
    return {
      enabled: false,
      code: "incomplete",
      message: `None of the ${selected} selected student${selected === 1 ? " is" : "s are"} ready. Complete the required issue details or correct the records below.`,
    };
  if (skipped && !skipIncomplete)
    return {
      enabled: false,
      code: "blocked",
      message: `${ready} ready, ${skipped} incomplete. Fix the incomplete records, select only ready students, or enable Skip incomplete records.`,
    };
  return {
    enabled: true,
    code: "ready",
    message: skipped
      ? `${ready} ready to generate. ${skipped} incomplete selected record${skipped === 1 ? "" : "s"} will be skipped.`
      : `All ${ready} selected certificate${ready === 1 ? " is" : "s are"} ready to generate.`,
  };
}
