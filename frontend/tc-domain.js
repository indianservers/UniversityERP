export function normalizeTcDate(raw) {
  const text = String(raw || "")
    .trim()
    .slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const d = new Date(text + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text
    ? text
    : "";
}
const units = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
function numberWords(n) {
  if (n < 20) return units[n];
  if (n < 100)
    return (
      [
        "",
        "",
        "twenty",
        "thirty",
        "forty",
        "fifty",
        "sixty",
        "seventy",
        "eighty",
        "ninety",
      ][Math.floor(n / 10)] + (n % 10 ? "-" + units[n % 10] : "")
    );
  if (n < 1000)
    return (
      units[Math.floor(n / 100)] +
      " hundred" +
      (n % 100 ? " and " + numberWords(n % 100) : "")
    );
  return (
    numberWords(Math.floor(n / 1000)) +
    " thousand" +
    (n % 1000 ? " " + numberWords(n % 1000) : "")
  );
}
export function dobInWords(raw) {
  const date = normalizeTcDate(raw);
  if (!date) return "";
  const [year, month, day] = date.split("-").map(Number);
  const ordinal = [
    "",
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
    "thirteenth",
    "fourteenth",
    "fifteenth",
    "sixteenth",
    "seventeenth",
    "eighteenth",
    "nineteenth",
    "twentieth",
    "twenty-first",
    "twenty-second",
    "twenty-third",
    "twenty-fourth",
    "twenty-fifth",
    "twenty-sixth",
    "twenty-seventh",
    "twenty-eighth",
    "twenty-ninth",
    "thirtieth",
    "thirty-first",
  ][day];
  const text =
    ordinal +
    " " +
    [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ][month - 1] +
    " " +
    numberWords(year);
  return text[0].toUpperCase() + text.slice(1);
}
export function tcFilename(id, name) {
  const safe = (text) =>
    String(text || "")
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}._-]+/gu, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 90);
  return (
    [safe(id) || "TC_Draft", safe(name)].filter(Boolean).join("_") + ".pdf"
  );
}
export function certificateErrors(data, student = {}) {
  const errors = {};
  if (!data.stud_id) errors.stud_id = "Select a student first.";
  if (data.status === "issued") {
    for (const [key, label] of Object.entries({
      academic_year: "Academic year",
      class_left: "Class left",
      date_of_leaving: "Leaving date",
      tc_application_date: "Application date",
      issue_date: "Issue date",
      reason_for_leaving: "Reason for leaving",
      conduct: "Conduct",
    })) {
      if (!String(data[key] || "").trim())
        errors[key] = label + " is required before issuance.";
    }
    if (
      !student.Stud_Name ||
      !student.AdmnNo ||
      !student.Course ||
      !student.DOB ||
      !student.Doj
    )
      errors.stud_id =
        "Student name, admission number, class, DOB and admission date must be completed in the student record.";
  }
  const dates = {
    dob: student.DOB,
    date_admission: data.date_admission || student.Doj,
    date_of_leaving: data.date_of_leaving,
    tc_application_date: data.tc_application_date,
    issue_date: data.issue_date,
  };
  for (const [key, raw] of Object.entries(dates))
    if (raw && !normalizeTcDate(raw))
      errors[key] = "Enter a valid date (YYYY-MM-DD).";
  for (const [early, late, message] of [
    ["dob", "date_admission", "Admission cannot be before birth."],
    [
      "date_admission",
      "date_of_leaving",
      "Leaving cannot be before admission.",
    ],
    ["date_of_leaving", "issue_date", "Issue date cannot be before leaving."],
    [
      "tc_application_date",
      "issue_date",
      "Issue date cannot be before application.",
    ],
  ]) {
    if (
      normalizeTcDate(dates[early]) &&
      normalizeTcDate(dates[late]) &&
      dates[early] > dates[late]
    )
      errors[late] = message;
  }
  if (data.is_duplicate && !data.duplicate_reason?.trim())
    errors.duplicate_reason = "Explain why this duplicate is required.";
  if (data.is_duplicate && !data.original_certificate_id)
    errors.original_certificate_id = "An issued original is required.";
  return errors;
}
export function normalizeWhatsAppPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

export function schoolLogoSource(profile = {}) {
  const raw =
    profile.logo_base64 || profile.LogoBase64 || profile.logoBase64 || "";
  if (raw)
    return raw.startsWith("data:image/")
      ? raw
      : `data:${raw.startsWith("/9j/") ? "image/jpeg" : "image/png"};base64,${raw}`;
  return profile.logo_url || profile.logoUrl || "";
}

// Preserve letterhead clearance while accounting for font reflow after zoom.
export function fitTcPrintBox({
  available,
  reserved,
  naturalHeight,
  apply,
  measure,
}) {
  let fit = Math.min(1, (available - reserved - 5) / naturalHeight);
  for (let attempt = 0; attempt < 5; attempt++) {
    apply(fit);
    const measured = measure();
    if (measured <= available - 2) break;
    fit *= (available - reserved - 5) / (measured - reserved);
  }
  return fit;
}
