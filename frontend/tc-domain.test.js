import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTcDate,
  dobInWords,
  certificateErrors,
  tcFilename,
  normalizeWhatsAppPhone,
  schoolLogoSource,
  fitTcPrintBox,
} from "./tc-domain.js";
const student = {
  Stud_Name: "Test Student",
  AdmnNo: "T1",
  Course: "X",
  DOB: "2010-02-28",
  Doj: "2016-06-01",
};
const payload = {
  stud_id: "T1",
  status: "issued",
  academic_year: "2026-2027",
  class_left: "X",
  date_of_leaving: "2026-11-04",
  tc_application_date: "2026-11-04",
  issue_date: "2026-11-05",
  reason_for_leaving: "Course completed",
  conduct: "Good",
};
test("valid issue and incomplete draft rules", () => {
  assert.deepEqual(certificateErrors(payload, student), {});
  assert.deepEqual(
    certificateErrors({ stud_id: "T1", status: "draft" }, {}),
    {},
  );
  assert.ok(
    certificateErrors({ ...payload, reason_for_leaving: "" }, student)
      .reason_for_leaving,
  );
});
test("strict calendar and chronological dates", () => {
  assert.equal(normalizeTcDate("2026-02-30"), "");
  assert.equal(normalizeTcDate("2024-02-29"), "2024-02-29");
  assert.ok(
    certificateErrors({ ...payload, date_of_leaving: "2026-11-06" }, student)
      .issue_date,
  );
  assert.ok(
    certificateErrors({ ...payload, date_admission: "2009-01-01" }, student)
      .date_admission,
  );
  assert.ok(
    certificateErrors(
      { ...payload, tc_application_date: "2026-11-07" },
      student,
    ).issue_date,
  );
});
test("duplicates require original identity and reason", () => {
  const errors = certificateErrors({ ...payload, is_duplicate: true }, student);
  assert.ok(errors.duplicate_reason);
  assert.ok(errors.original_certificate_id);
  assert.deepEqual(
    certificateErrors(
      {
        ...payload,
        is_duplicate: true,
        original_certificate_id: "TC1",
        duplicate_reason: "Lost",
      },
      student,
    ),
    {},
  );
});
test("DOB words use correct ordinals and years", () => {
  assert.equal(
    dobInWords("2010-02-28"),
    "Twenty-eighth February two thousand ten",
  );
  assert.equal(dobInWords("2000-01-01"), "First January two thousand");
  assert.equal(dobInWords("2026-02-30"), "");
});
test("safe readable filenames and international recipients", () => {
  assert.equal(tcFilename("TC/2026/1", "A Student"), "TC_2026_1_A_Student.pdf");
  assert.equal(normalizeWhatsAppPhone("+91 98765 43210"), "919876543210");
  assert.equal(normalizeWhatsAppPhone("123"), "");
});

test("logo is resolved exclusively from main school settings", () => {
  assert.equal(
    schoolLogoSource({ logo_base64: "/9j/test" }),
    "data:image/jpeg;base64,/9j/test",
  );
  assert.equal(
    schoolLogoSource({ LogoBase64: "iVBORtest" }),
    "data:image/png;base64,iVBORtest",
  );
  assert.equal(
    schoolLogoSource({ logo_url: "data:image/png;base64,settings" }),
    "data:image/png;base64,settings",
  );
  assert.equal(
    schoolLogoSource(
      { logo_url: "/school.png" },
      "data:image/png;base64,old-custom",
    ),
    "/school.png",
  );
  assert.equal(schoolLogoSource({}), "");
});

test("letterhead print fitting rechecks zoom reflow without consuming reserved space", () => {
  let zoom = 1,
    clearance = 0,
    calls = 0;
  const reserved = 170,
    available = 1043,
    naturalHeight = 1000;
  const measure = () => clearance + naturalHeight * zoom + 7;
  fitTcPrintBox({
    available,
    reserved,
    naturalHeight,
    apply: (fit) => {
      zoom = fit;
      clearance = reserved;
      calls++;
    },
    measure,
  });
  assert.ok(calls > 1, "must remeasure the initial overflowing fit");
  assert.ok(
    measure() <= available - 2,
    "entire box stays within printable height",
  );
  assert.equal(clearance, 170, "letterhead space remains fixed");
});
test("short bulk certificates are not enlarged", () => {
  let zoom = 0;
  fitTcPrintBox({
    available: 1043,
    reserved: 170,
    naturalHeight: 500,
    apply: (fit) => {
      zoom = fit;
    },
    measure: () => 500 * zoom + 170,
  });
  assert.equal(zoom, 1);
});
