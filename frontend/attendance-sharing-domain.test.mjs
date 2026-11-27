import assert from "node:assert/strict";
import test from "node:test";
import {
  phone,
  merge,
  uniqueStudents,
  recipientsFor,
  summaryMessage,
  defaultAlert,
} from "./attendance-sharing-domain.mjs";
const child = {
  Stud_ID: "1",
  Stud_Name: "One",
  Course: "Class 1",
  Section: "A",
  AdmnNo: "100",
  status: "partial",
  is_working_day: true,
  absent_periods: ["II", "IV"],
  MobileNumber: "9876543210",
};
test("phone normalization rejects invalid numbers and normalizes country codes", () => {
  assert.equal(phone("98765 43210"), "919876543210");
  assert.equal(phone("+91 (98765) 43210"), "919876543210");
  assert.equal(phone("00919876543210"), "919876543210");
  for (const n of ["abc", "123", "+0000000000", "123;9876543210"])
    assert.equal(phone(n), "");
});
test("mail merge preserves actual partial periods and unresolved fields", () => {
  const text = merge(
    defaultAlert,
    child,
    { schoolName: "School", date: "7 November 2026" },
    { name: "Parent One" },
  );
  assert.match(text, /Partial-Day Absent/);
  assert.match(text, /II, IV/);
  assert.doesNotMatch(text, /Full-Day/);
  assert.match(merge("{{Unknown}}", child), /{{Unknown}}/);
  assert.doesNotMatch(text, /{{/);
});
test("shared contact numbers deduplicate per child, inactive and opted-out parents excluded", () => {
  const parent = {
    username: "p",
    assigned_students: ["1", "2"],
    first_name: "Parent",
    mobile1: "9876543210",
    mobile2: "+919876543210",
  };
  assert.equal(
    recipientsFor(child, [parent], new Set(["parent", "student"])).length,
    1,
  );
  assert.equal(
    recipientsFor({ ...child, Stud_ID: "2" }, [parent], new Set(["parent"]))
      .length,
    1,
  );
  assert.equal(
    recipientsFor(child, [{ ...parent, is_active: 0 }], new Set(["parent"]))
      .length,
    0,
  );
  assert.equal(
    recipientsFor(
      child,
      [{ ...parent, whatsapp_opt_out: true }],
      new Set(["parent"]),
    ).length,
    0,
  );
});
test("class aggregation does not double count students or invent attendance on unmarked dates", () => {
  const rows = uniqueStudents([
    child,
    child,
    {
      Stud_ID: "2",
      Stud_Name: "Two",
      Course: "Class 1",
      Section: "A",
      is_working_day: true,
      status: "present",
    },
    {
      Stud_ID: "3",
      Course: "Class 2",
      Section: "A",
      is_working_day: false,
      status: "non_working",
    },
  ]);
  assert.equal(rows.length, 3);
  const text = summaryMessage(
    rows,
    new Set([
      "Total Students",
      "Class and Section",
      "Partial Absent Count",
      "Present Count",
      "Attendance Percentage",
    ]),
    { schoolName: "School", date: "Today" },
  );
  assert.match(text, /Total Students: 2/);
  assert.match(text, /Partial: 1/);
  assert.match(text, /50.00%/);
  assert.match(text, /No saved working-day attendance/);
});
