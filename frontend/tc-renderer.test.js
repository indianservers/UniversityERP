import test from "node:test";
import assert from "node:assert/strict";
import { createTcWorkflow } from "./tc-workflow-ui.js";
globalThis.location = { host: "tc-test.local" };
const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const workflow = createTcWorkflow({
  schoolProfile: { school_name: "Test School", logo_base64: "iVBORtest" },
  state: {},
  fields: {},
  escapeHtml,
  optionalFields: {},
  optionalChecks: {},
  optionalFieldDefs: [],
});
const record = {
  certificate_id: "TC-QA-1",
  status: "issued",
  stud_name: "Test <script>Student</script>",
  is_duplicate: 0,
  issue_date: "2026-11-05",
  class_left: "X",
  dob: "2010-02-28",
  dob_words: "Custom DOB words",
  subjects: "Maths, English",
  reason_for_leaving: "Course completed",
  attendance: "200 / 210",
  abilities: "Good",
  fees_paid: "YES",
  note_text: "Last note must be included",
  guardian_name: "Guardian",
  print_options: {},
};
test("single and batch renderer preserves full certificate fields and escapes text", () => {
  const html = workflow.certificateHtml(record);
  for (const text of [
    "Custom DOB words",
    "Maths, English",
    "Course completed",
    "200 / 210",
    "Last note must be included",
    "Guardian",
    "Signature and seal of Principal",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes("&lt;script&gt;Student&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("tc-qr"));
  assert.ok(!html.includes("verify certificate"));
});
test("logo precedes school name and layout includes selected clearance", () => {
  const html = workflow.certificateHtml(record, false, {
    header: "app",
    clearance: 45,
    showLogo: true,
  });
  assert.ok(html.indexOf("tc-header-logo") < html.indexOf("Test School"));
  assert.ok(html.includes("--tc-letterhead-space:45mm"));
  assert.ok(
    !workflow
      .certificateHtml(record, false, {
        header: "app",
        showLogo: false,
      })
      .includes("tc-header-logo"),
  );
  assert.ok(
    workflow
      .certificateHtml(record, false, { header: "letterhead", clearance: 45 })
      .includes("tc-letterhead"),
  );
});
test("cancelled draft and duplicate copies are visibly marked", () => {
  assert.ok(
    workflow
      .certificateHtml({ ...record, status: "cancelled" })
      .includes('data-watermark="CANCELLED"'),
  );
  assert.ok(
    workflow
      .certificateHtml({ ...record, status: "draft" })
      .includes("DRAFT - NOT ISSUED"),
  );
  assert.ok(
    workflow
      .certificateHtml({
        ...record,
        is_duplicate: 1,
        original_certificate_id: "TC-ORIGINAL",
      })
      .includes("Duplicate of TC-ORIGINAL"),
  );
});
test("unsaved corrections cannot look like an issued original", () => {
  const html = workflow.certificateHtml({ ...record, unsaved_changes: true });
  assert.ok(html.includes('data-watermark="DRAFT"'));
  assert.ok(html.includes("DRAFT - UNSAVED CHANGES"));
});
test("optional fields are respected in full batch renderer", () => {
  const html = workflow.certificateHtml({
    ...record,
    print_options: { attendance: false, dob_words: false, abilities: false },
  });
  assert.ok(!html.includes("200 / 210"));
  assert.ok(!html.includes("Custom DOB words"));
  assert.ok(!html.includes("Character / abilities"));
});
