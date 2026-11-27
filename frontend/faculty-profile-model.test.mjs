import test from "node:test";
import assert from "node:assert/strict";
import {
  hydrate,
  payload,
  experienceYears,
  validate,
  completion,
  set,
} from "./faculty-profile-model.mjs";
test("experience merges overlapping intervals", () => {
  assert.equal(
    experienceYears([
      { start_date: "2020-01-01", end_date: "2022-01-01" },
      { start_date: "2021-01-01", end_date: "2023-01-01" },
    ]),
    3,
  );
  assert.equal(
    experienceYears(
      [{ start_date: "2020-01-01", current: true }],
      "2022-01-01",
    ),
    2,
  );
});
test("canonical mappings retain unrelated fields, academic metadata and row IDs", () => {
  const p = hydrate({
    faculty_id: "A",
    bank_account_no: "preserve",
    books_published: "existing",
    education_background: [
      {
        id: "stable",
        qualify_exam: "MSc",
        board_institute: "AU",
        year_of_passing: "2020",
      },
    ],
    publications: [],
    academic_data: {
      education_details: { "MSc|AU|2020": { study_mode: "Online" } },
    },
  });
  assert.equal(p.education_background[0].study_mode, "Online");
  p.a.skills = [{ name: "Teaching" }];
  const out = payload(p);
  assert.equal(out.education_background[0].id, "stable");
  assert.equal(out.bank_account_no, "preserve");
  assert.equal(out.books_published, "existing");
  assert.equal(hydrate(out).a.skills[0].name, "Teaching");
});
test("required, DOI, duplicate skill, experience and contact validation", () => {
  const p = hydrate();
  assert(validate(p).some((e) => e.path === "faculty_id"));
  p.a.skills = [{ name: "Python" }, { name: "python" }];
  assert(validate(p).some((e) => e.step === 2));
  p.publications = [{ title: "Test", publication_type: "Book", doi: "bad" }];
  assert(validate(p).some((e) => e.path.endsWith(".doi")));
  p.a.experience_records = [
    {
      organization: "AU",
      designation: "Teacher",
      start_date: "2024-01-01",
      end_date: "2020-01-01",
    },
  ];
  assert(validate(p).some((e) => e.step === 5));
});
test("publications are optional for completion and nested updates preserve siblings", () => {
  const p = hydrate({
    faculty_id: "A",
    first_name: "Teacher",
    department: "Math",
    designation: "Prof",
    teaching_nonteaching: "Teaching",
    mobile_no: "9000012345",
    email: "a@example.com",
  });
  set(p, "a.title", "Dr.");
  set(p, "a.middle_name", "R");
  assert.equal(p.a.title, "Dr.");
  p.education_background = [{ qualify_exam: "MSc" }];
  p.a.skills = [{ name: "Teaching" }];
  p.a.credentials = [{ name: "Credential" }];
  p.a.experience_records = [
    {
      organization: "AU",
      designation: "Teacher",
      start_date: "2020-01-01",
      end_date: "2022-01-01",
    },
  ];
  p.a.emergency_contacts = [{ name: "Contact", mobile: "9000012346" }];
  assert.equal(completion(p), 100);
});

test("highest qualification excludes studies still in progress", () => {
  const profile = hydrate({
    education_background: [
      { qualify_exam: "Ph.D.", in_progress: true },
      { qualify_exam: "M.Sc.", year_of_passing: "2020" },
    ],
  });
  assert.equal(payload(profile).qualification, "M.Sc.");
});
