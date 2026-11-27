// Canonical academic profile mappings used by registration, edit and Profile 360.
export const steps = [
  "Basic Details",
  "Education",
  "Specialization & Skills",
  "Certifications",
  "Publications",
  "Experience",
  "Emergency Contacts",
  "Review & Save",
];
export const basicTabs = [
  "Personal & Professional",
  "Contact Information",
  "Professional Details",
  "Additional Information",
];
const f = (
  key,
  label,
  type = "text",
  options = null,
  required = false,
  max = 80,
) => ({ key, label, type, options, required, max });
export const basicGroups = [
  [
    [
      "Personal Information",
      [
        f("faculty_id", "Faculty ID", "text", null, true, 45),
        f("a.title", "Title / Prefix", "select", [
          "",
          "Dr.",
          "Prof.",
          "Mr.",
          "Mrs.",
          "Ms.",
        ]),
        f("first_name", "First Name", "text", null, true, 45),
        f("last_name", "Last Name", "text", null, false, 45),
        f("a.middle_name", "Middle Name"),
        f("a.display_name", "Display Name"),
        f("dob", "Date of Birth", "date"),
        f("gender", "Gender", "select", [
          "",
          "Female",
          "Male",
          "Other",
          "Prefer not to say",
        ]),
        f("blood_group", "Blood Group", "select", [
          "",
          "O+",
          "O−",
          "A+",
          "A−",
          "B+",
          "B−",
          "AB+",
          "AB−",
        ]),
        f("a.nationality", "Nationality"),
        f("marital_status", "Marital Status", "select", [
          "",
          "Single",
          "Married",
          "Other",
        ]),
      ],
    ],
    [
      "Professional Information",
      [
        f("department", "Department", "department", null, true, 45),
        f("designation", "Designation", "designation", null, true, 45),
        f(
          "teaching_nonteaching",
          "Faculty Type",
          "select",
          [
            "",
            "Teaching",
            "Non-Teaching",
            "Visiting",
            "Guest",
            "Adjunct",
            "Contract",
          ],
          true,
        ),
        f("a.staff_category", "Staff Category", "select", [
          "",
          "Regular",
          "Visiting",
          "Guest",
          "Contract",
        ]),
        f("doj", "Date of Joining", "date"),
        f("a.teaching_since", "Teaching Since", "number"),
        f(
          "qualification",
          "Highest Qualification",
          "qualification",
          null,
          false,
          45,
        ),
        f("reporting_to", "Reporting Academic Head"),
        f("active", "Faculty Status", "select", ["Active", "Inactive"]),
      ],
    ],
  ],
  [
    [
      "Contact Information",
      [
        f("mobile_no", "Primary Mobile", "tel", null, true, 45),
        f("alternate_mobile", "Alternate Mobile", "tel", null, false, 45),
        f("email", "Official Email", "email", null, true, 45),
        f("a.personal_email", "Personal Email", "email"),
        f("current_address", "Current Address", "textarea", null, false, 200),
        f(
          "permanent_address",
          "Permanent Address",
          "textarea",
          null,
          false,
          200,
        ),
        f("city", "City", "text", null, false, 60),
        f("a.district", "District"),
        f("state", "State", "text", null, false, 60),
        f("country", "Country", "text", null, false, 60),
        f("pincode", "Postal Code", "text", null, false, 20),
      ],
    ],
  ],
  [
    [
      "Subjects & Academic Assignment",
      [
        f("primary_subject", "Primary Subject", "subject"),
        f("secondary_subject", "Additional Subjects"),
        f(
          "subject_specialization",
          "Specializations (comma separated)",
          "text",
          null,
          false,
          200,
        ),
        f("employment_type", "Engagement Type", "select", [
          "",
          "Permanent",
          "Contract",
          "Part-Time",
          "Visiting",
          "Guest",
          "Adjunct",
        ]),
        f("a.academic_role", "Academic Role"),
        f("a.institutional_code", "Institutional Faculty Code"),
      ],
    ],
  ],
  [
    [
      "Professional Background · Optional",
      [
        f("remarks", "Professional Biography", "textarea", null, false, 200),
        f(
          "a.teaching_philosophy",
          "Teaching Philosophy",
          "textarea",
          null,
          false,
          2000,
        ),
        f("a.languages", "Languages Known"),
        f("a.memberships", "Professional Memberships"),
        f("a.interests", "Academic Interests"),
        f("website", "Personal Website", "url", null, false, 45),
        f("a.linkedin", "LinkedIn Profile", "url"),
        f("a.orcid", "ORCID ID"),
        f("a.scholar", "Google Scholar Profile", "url"),
        f("a.researchgate", "ResearchGate Profile", "url"),
        f(
          "a.additional_remarks",
          "Additional Remarks",
          "textarea",
          null,
          false,
          2000,
        ),
      ],
    ],
  ],
];
export const collections = {
  education_background: {
    step: 1,
    title: "Qualifications",
    required: "qualify_exam",
    fields: [
      f(
        "qualify_exam",
        "Degree / Qualification",
        "qualification",
        null,
        true,
        45,
      ),
      f("specialization", "Specialization"),
      f("board_institute", "University / Institution", "text", null, false, 45),
      f("institution", "College / Institution"),
      f("start_year", "Start Year", "number"),
      f("year_of_passing", "Completion Year", "number", null, false, 45),
      f("class_division", "Grade / CGPA", "text", null, false, 45),
      f("percentage", "Percentage", "number", null, false, 45),
      f("study_mode", "Study Mode", "select", [
        "",
        "Full-Time",
        "Part-Time",
        "Distance",
        "Online",
      ]),
      f("certificate_number", "Certificate Number"),
      f("in_progress", "Qualification in Progress", "checkbox"),
      f("file", "Qualification Certificate", "file"),
    ],
  },
  "a.skills": {
    step: 2,
    title: "Skills",
    required: "name",
    fields: [
      f("name", "Skill Name", "skill", null, true),
      f("category", "Category", "select", [
        "Subject Expertise",
        "Teaching & Mentoring",
        "Research",
        "Curriculum Development",
        "Technical Skills",
        "Laboratory Skills",
        "Software Proficiency",
        "Communication",
        "Languages",
      ]),
      f("level", "Proficiency", "select", [
        "Beginner",
        "Intermediate",
        "Advanced",
        "Expert",
      ]),
      f("years", "Years of Experience", "number"),
      f("notes", "Notes", "textarea", null, false, 500),
    ],
  },
  "a.credentials": {
    step: 3,
    title: "Certifications",
    required: "name",
    fields: [
      f("name", "Certificate Name", "text", null, true, 200),
      f("category", "Category", "select", [
        "Professional Certification",
        "Academic Certificate",
        "Training",
        "Workshop",
        "Conference",
        "Award",
        "Other",
      ]),
      f("issuer", "Issuing Organization"),
      f("credential_id", "Credential ID"),
      f("issue_date", "Issue Date", "date"),
      f("expiry_date", "Expiry Date · Optional", "date"),
      f("url", "Verification URL", "url", null, false, 500),
      f("skills", "Related Skills"),
      f("description", "Description", "textarea", null, false, 2000),
      f("file", "Certificate File", "file"),
    ],
  },
  publications: {
    step: 4,
    title: "Publications",
    required: "title",
    fields: [
      f("title", "Publication Title", "text", null, true, 200),
      f(
        "publication_type",
        "Publication Type",
        "select",
        [
          "Journal Article",
          "Conference Paper",
          "Research Paper",
          "Book",
          "Book Chapter",
          "Patent",
          "Research Project",
          "Conference Presentation",
        ],
        true,
        45,
      ),
      f("authors", "Authors", "text", null, false, 500),
      f("book_title", "Book Title (for a chapter)", "text", null, false, 200),
      f("editors", "Editors", "text", null, false, 300),
      f(
        "publisher_or_journal",
        "Journal / Publisher / Conference",
        "text",
        null,
        false,
        120,
      ),
      f("publication_date", "Publication Date", "date"),
      f("publication_year", "Publication Year", "number", null, false, 20),
      f("doi", "DOI"),
      f("isbn_issn", "ISBN / ISSN", "text", null, false, 45),
      f("volume_pages", "Volume / Issue / Pages"),
      f("indexed_in", "Indexing Information", "text", null, false, 80),
      f("url", "Publication Link", "url", null, false, 500),
      f("keywords", "Keywords", "text", null, false, 500),
      f("abstract", "Abstract", "textarea", null, false, 4000),
      f("remarks", "Remarks", "textarea", null, false, 200),
      f("research_area", "Research Area / Theme", "text", null, false, 200),
      f("funding_agency", "Funding Agency", "text", null, false, 200),
      f("grant_reference", "Grant / Project Reference", "text", null, false, 120),
      f("project_status", "Project Status", "select", ["Proposed", "Active", "Completed", "Closed"], false),
      f("collaborators", "Collaborators", "text", null, false, 500),
      f("grant_amount", "Grant Amount", "text", null, false, 45),
      f("file", "Supporting File", "file"),
    ],
  },
  "a.experience_records": {
    step: 5,
    title: "Professional Experience",
    required: "organization",
    fields: [
      f("organization", "Organization / Institution", "text", null, true),
      f("designation", "Designation", "text", null, true),
      f("department", "Department"),
      f("start_date", "Start Date", "date", null, true),
      f("end_date", "End Date", "date"),
      f("current", "Currently Working", "checkbox"),
      f("engagement", "Engagement Type", "select", [
        "Permanent",
        "Contract",
        "Part-Time",
        "Visiting",
        "Research",
        "Industry",
      ]),
      f("subjects", "Subjects Taught"),
      f("responsibilities", "Responsibilities", "textarea", null, false, 2000),
      f("achievements", "Achievements", "textarea", null, false, 2000),
      f("file", "Experience Certificate", "file"),
    ],
  },
  "a.emergency_contacts": {
    step: 6,
    title: "Emergency Contacts",
    required: "name",
    fields: [
      f("name", "Contact Name", "text", null, true),
      f("relationship", "Relationship", "select", [
        "Spouse",
        "Parent",
        "Sibling",
        "Child",
        "Friend",
        "Other",
      ]),
      f("mobile", "Primary Mobile", "tel", null, true),
      f("alternate_mobile", "Alternate Mobile", "tel"),
      f("address", "Address", "textarea", null, false, 200),
      f("primary", "Primary Emergency Contact", "checkbox"),
      f("remarks", "Remarks", "textarea", null, false, 500),
    ],
  },
};
export const clone = (value) => structuredClone(value);
export const get = (p, path) => path.split(".").reduce((v, k) => v?.[k], p);
export function set(profile, path, value) {
  const keys = path.split(".");
  let node = profile;
  for (let i = 0; i < keys.length - 1; i++) {
    node = node[keys[i]] ??= /^\d+$/.test(keys[i + 1]) ? [] : {};
  }
  node[keys.at(-1)] = value;
}

export function educationKey(row) {
  return [row.qualify_exam, row.board_institute, row.year_of_passing].join("|");
}
export function publicationKey(row) {
  return [row.title, row.publication_type, row.publication_year].join("|");
}
export function hydrate(profile = {}) {
  const p = clone(profile);
  p.a = p.academic_data || {};
  delete p.academic_data;
  for (const key of [
    "skills",
    "credentials",
    "experience_records",
    "emergency_contacts",
  ])
    p.a[key] ??= [];
  if (!p.a.emergency_contacts.length && p.emergency_contact_name)
    p.a.emergency_contacts = [
      {
        name: p.emergency_contact_name,
        mobile: p.emergency_contact_no,
        primary: true,
      },
    ];
  p.education_background = (p.education_background || []).map((r) => ({
    ...p.a.education_details?.[educationKey(r)],
    ...r,
  }));
  p.publications = (p.publications || []).map((r) => ({
    ...p.a.publication_details?.[publicationKey(r)],
    ...r,
  }));
  p.active = p.active !== false;
  p.country ||= "India";
  return p;
}
export function experienceYears(
  rows,
  today = new Date().toISOString().slice(0, 10),
) {
  const ranges = rows
    .filter((r) => r.start_date && (r.current || r.end_date))
    .map((r) => [
      Date.parse(r.start_date),
      Date.parse(r.current ? today : r.end_date),
    ])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a)
    .sort((a, b) => a[0] - b[0]);
  let days = 0,
    last = null;
  for (const [a, b] of ranges) {
    if (!last) last = [a, b];
    else if (a <= last[1]) last[1] = Math.max(last[1], b);
    else {
      days += (last[1] - last[0]) / 86400000;
      last = [a, b];
    }
  }
  if (last) days += (last[1] - last[0]) / 86400000;
  return Math.round((days / 365.25) * 10) / 10;
}
export function highestCompletedQualification(rows) {
  const rank = (name) => {
    const text = String(name || "")
      .replace(/[.\s]/g, "")
      .toLowerCase();
    if (/phd|doctor/.test(text)) return 5;
    if (/mphil/.test(text)) return 4;
    if (/^(mtech|me|msc|ma|mba|med|master)/.test(text)) return 3;
    if (/^(btech|be|bsc|ba|bcom|bed|bachelor)/.test(text)) return 2;
    return 1;
  };
  return (
    rows
      .filter((row) => !row.in_progress && row.qualify_exam)
      .sort(
        (a, b) =>
          rank(b.qualify_exam) - rank(a.qualify_exam) ||
          Number(b.year_of_passing || 0) - Number(a.year_of_passing || 0),
      )[0]?.qualify_exam || ""
  );
}
export function payload(p) {
  const out = clone(p),
    a = out.a;
  delete out.a;
  delete out.certificates;
  delete out.family_nominee;
  delete out.health_profile;
  delete out.timeline;
  a.education_details = Object.fromEntries(
    out.education_background.map((r) => [educationKey(r), r]),
  );
  a.publication_details = Object.fromEntries(
    out.publications.map((r) => [publicationKey(r), r]),
  );
  out.academic_data = a;
  out.qualification ||= highestCompletedQualification(out.education_background);
  if (a.experience_records.length)
    out.experience = String(experienceYears(a.experience_records));
  const primary =
    a.emergency_contacts.find((r) => r.primary) || a.emergency_contacts[0];
  out.emergency_contact_name = primary?.name || null;
  out.emergency_contact_no = primary?.mobile || null;
  const specs = String(out.subject_specialization || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  out.subject_specialization = [...new Set(specs)].join(", ");
  return out;
}
export function validate(p) {
  const errors = [];
  const add = (path, message, step = 0) => errors.push({ path, message, step });
  for (const groups of basicGroups)
    for (const [, fields] of groups)
      for (const f of fields) {
        const v = get(p, f.key);
        if (f.required && !String(v ?? "").trim())
          add(f.key, `${f.label} is required.`);
        if (!v) continue;
        if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
          add(f.key, "Enter a valid email address.");
        if (f.type === "url" && !/^https?:\/\//i.test(v))
          add(f.key, "Use an http:// or https:// URL.");
        if (f.type === "tel" && !validPhone(v, p.country))
          add(
            f.key,
            p.country === "India"
              ? "Use a 10-digit Indian mobile number, optionally with +91."
              : "Use an international phone number with 7–15 digits.",
          );
      }
  const today = new Date().toISOString().slice(0, 10);
  for (const key of ["dob", "doj"])
    if (p[key] && p[key] > today) add(key, "Date cannot be in the future.");
  for (const [key, c] of Object.entries(collections))
    for (const [i, row] of (get(p, key) || []).entries()) {
      for (const f of c.fields) {
        const v = row[f.key],
          path = `${key}.${i}.${f.key}`;
        if (f.required && !String(v ?? "").trim())
          add(path, `${f.label} is required.`, c.step);
        if (f.type === "tel" && v && !validPhone(v, p.country))
          add(path, "Enter a valid phone number.", c.step);
        if (f.type === "url" && v && !/^https?:\/\//i.test(v))
          add(path, "Use an http:// or https:// URL.", c.step);
      }
      if (row.doi && !/^10\.\d{4,9}\/\S+$/i.test(row.doi))
        add(`${key}.${i}.doi`, "Enter a DOI such as 10.1000/example.", c.step);
      if (
        row.start_date &&
        ((!row.current && !row.end_date) ||
          row.start_date > (row.current ? today : row.end_date) ||
          row.start_date > today)
      )
        add(
          `${key}.${i}.start_date`,
          "Choose a valid start and end date.",
          c.step,
        );
      if (row.issue_date && row.expiry_date && row.expiry_date < row.issue_date)
        add(
          `${key}.${i}.expiry_date`,
          "Expiry must follow the issue date.",
          c.step,
        );
      if (
        row.start_year &&
        row.year_of_passing &&
        +row.start_year > +row.year_of_passing
      )
        add(
          `${key}.${i}.year_of_passing`,
          "Completion year must follow start year.",
          c.step,
        );
      if (
        key === "a.skills" &&
        (get(p, key) || []).filter(
          (r) =>
            r.name?.trim().toLowerCase() === row.name?.trim().toLowerCase(),
        ).length > 1
      )
        add(`${key}.${i}.name`, "This skill has already been added.", c.step);
    }
  return errors;
}
export function validPhone(value, country) {
  const n = String(value).replace(/[\s()-]/g, "");
  return country === "India"
    ? /^(?:\+91|91)?[6-9]\d{9}$/.test(n)
    : /^\+?\d{7,15}$/.test(n);
}
export function progress(p) {
  const basic = [
    "faculty_id",
    "first_name",
    "department",
    "designation",
    "teaching_nonteaching",
    "mobile_no",
    "email",
  ];
  const values = [
    basic.filter((k) => p[k]).length / basic.length,
    ...Object.keys(collections).map((k) => ((get(p, k) || []).length ? 1 : 0)),
  ];
  const errors = validate(p);
  return values.map((v, i) => ({
    state: errors.some((e) => e.step === i)
      ? "Needs attention"
      : v === 1
        ? "Completed"
        : v
          ? "In progress"
          : "Not started",
    value: v,
  }));
}
export function completion(p) {
  const weights = [40, 20, 15, 10, 0, 10, 5];
  return Math.round(
    progress(p).reduce(
      (n, v, i) =>
        n + (v.state === "Needs attention" ? 0 : v.value) * weights[i],
      0,
    ),
  );
}
