export const defaultAlert = `{{SchoolName}}
Student Absence Notification

Dear {{ParentName}},
This is to inform you that {{StudentName}}, studying in {{Class}} - {{Section}}, was absent on {{AttendanceDate}}.

Attendance Status: {{AttendanceStatus}}
Absent Periods: {{AbsentPeriods}}

Kindly contact the school office if you require any clarification.

Regards,
{{SchoolName}}`;
export const tokens = [
  "SchoolName",
  "StudentName",
  "AdmissionNo",
  "Class",
  "Section",
  "AttendanceDate",
  "AttendanceStatus",
  "AbsentPeriods",
  "ParentName",
  "GuardianName",
  "SchoolContact",
];
export function phone(raw, country = "91") {
  let number = String(raw || "")
    .trim()
    .replace(/[\s().-]/g, "");
  if (number.startsWith("00")) number = "+" + number.slice(2);
  if (!number.startsWith("+") && number.length === 10)
    number = country + number;
  return /^\+?[1-9]\d{9,14}$/.test(number) ? number.replace(/^\+/, "") : "";
}
export function merge(template, student, context = {}, contact = {}) {
  const values = {
    SchoolName: context.schoolName,
    StudentName: student.Stud_Name,
    AdmissionNo: student.AdmnNo,
    Class: student.Course,
    Section: student.Section || "All sections",
    AttendanceDate: context.date,
    AttendanceStatus:
      student.status === "absent" ? "Full-Day Absent" : "Partial-Day Absent",
    AbsentPeriods: (student.absent_periods || []).join(", ") || "Not recorded",
    ParentName: contact.name || "Parent",
    GuardianName: contact.name || "Guardian",
    SchoolContact: context.schoolContact,
  };
  return template.replace(/{{\s*([\w]+)\s*}}/g, (original, key) =>
    values[key] ? String(values[key]) : original,
  );
}
export function uniqueStudents(rows) {
  return [...new Map(rows.map((row) => [String(row.Stud_ID), row])).values()];
}
export function recipientsFor(student, parents, types) {
  const rows = [];
  for (const parent of parents) {
    const relationship = String(
      parent.relationship_type || "parent",
    ).toLowerCase();
    if (!types.has("parent") && !types.has(relationship)) continue;
    if (parent.is_active === false || parent.is_active === 0) continue;
    if (
      !(parent.assigned_students || [])
        .map(String)
        .includes(String(student.Stud_ID))
    )
      continue;
    if (
      parent.opt_out === true ||
      parent.communication_opt_out === true ||
      parent.whatsapp_opt_out === true ||
      parent.whatsapp_consent === false
    )
      continue;
    for (const mobile of [parent.mobile1, parent.mobile2])
      if (mobile)
        rows.push({
          name:
            [parent.first_name, parent.last_name].filter(Boolean).join(" ") ||
            "Parent",
          role: relationship,
          username: parent.username,
          mobile,
        });
  }
  if (
    types.has("student") &&
    !student.whatsapp_opt_out &&
    student.whatsapp_consent !== false
  )
    rows.push({
      name: student.Stud_Name,
      role: "student",
      mobile: student.MobileNumber,
    });
  const seen = new Set();
  return rows.filter((row) => {
    const key = phone(row.mobile) || row.mobile;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function summaryMessage(rows, options, context) {
  const lines = [];
  const enabled = (key) => options.has(key);
  if (enabled("School Name")) lines.push(context.schoolName);
  lines.push("Class Attendance Summary");
  if (enabled("Attendance Date")) lines.push("Date: " + context.date);
  const groups = new Map();
  for (const row of uniqueStudents(rows)) {
    const key = [row.Course, row.Section].filter(Boolean).join(" - ");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const [label, students] of groups) {
    const working = students.filter((s) => s.is_working_day);
    const full = working.filter((s) => s.status === "absent");
    const partial = working.filter((s) => s.status === "partial");
    const present = working.filter((s) => s.status === "present");
    lines.push("");
    if (enabled("Class and Section")) lines.push("Class: " + label);
    if (enabled("Total Students"))
      lines.push("Total Students: " + students.length);
    if (!working.length) {
      lines.push("No saved working-day attendance.");
      continue;
    }
    if (enabled("Present Count")) lines.push("Present: " + present.length);
    if (enabled("Full-Day Absent Count"))
      lines.push("Full-Day Absent: " + full.length);
    if (enabled("Partial Absent Count"))
      lines.push("Partial: " + partial.length);
    if (enabled("Attendance Percentage"))
      lines.push(
        "Attendance (fully present): " +
          ((present.length / working.length) * 100).toFixed(2) +
          "%",
      );
    if (enabled("Student-wise Absentees List")) {
      lines.push("Absentees:");
      for (const [i, s] of [...full, ...partial].entries())
        lines.push(
          `${i + 1}. ${s.Stud_Name}${enabled("Admission Numbers") ? " (" + (s.AdmnNo || "—") + ")" : ""} — ${s.status === "absent" ? "Full Day" : "Partial"}${enabled("Absent Period Numbers") ? " (" + (s.absent_periods || []).join(", ") + ")" : ""}`,
        );
    }
  }
  if (enabled("School Contact Number") && context.schoolContact)
    lines.push("School Contact: " + context.schoolContact);
  if (enabled("Custom Remarks") && context.remarks) lines.push(context.remarks);
  return lines.join("\n");
}
