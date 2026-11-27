const fs = require("fs"),
  assert = require("node:assert/strict"),
  {
    chromium,
  } = require("C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright");
const base = "http://127.0.0.1:5218",
  prefix = "QA-WIZ-" + Date.now(),
  png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
    "base64",
  );
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1672, height: 941 },
  });
  const errors = [];
  let created = false;
  try {
    const m = JSON.parse(
      fs.readFileSync("artifacts/ten-school-qa/manifest.json"),
    );
    assert(
      (
        await ctx.request.post(base + "/api/auth/login", {
          data: { username: "qa_admin", password: m.password },
        })
      ).ok(),
    );
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addLocatorHandler(
      p.locator("#daily-backup-reminder[open]"),
      async () => {
        await p.getByRole("button", { name: "Remind me next login" }).click();
      },
    );
    p.on("dialog", (d) => d.accept());
    const field = (path) => p.locator(`[data-field="${path}"]`);
    const fill = (path, v) => field(path).fill(v);
    const step = async (n) => {
      await p.locator(`#fr-steps [data-step="${n}"]`).click();
    };
    const add = (key) => p.locator(`[data-add="${key}"]`).click();
    await p.goto(base + "/FacultyRegistration.html");
    await field("first_name").waitFor();
    const rem = p.getByRole("button", { name: "Remind me next login" });
    if (await rem.isVisible()) await rem.click();
    await p.locator('[data-do="continue"]').click();
    assert((await p.locator('[aria-invalid="true"]').count()) > 0);
    await fill("faculty_id", prefix);
    await fill("first_name", "Wizard " + prefix);
    await fill("last_name", "Acceptance");
    await fill("department", "Mathematics");
    await fill("designation", "Assistant Professor");
    await field("teaching_nonteaching").selectOption("Teaching");
    await fill("qualification", "Ph.D.");
    await p.locator('[data-subtab="1"]').click();
    await fill("mobile_no", "988" + String(Date.now()).slice(-7));
    await fill("email", prefix.toLowerCase() + "@example.invalid");
    await fill("current_address", "Hyderabad campus");
    await p.locator("#fr-same-address").check();
    assert.equal(
      await field("permanent_address").inputValue(),
      "Hyderabad campus",
    );
    await p.locator('[data-do="draft"]').click();
    await p.reload();
    await p.locator('[data-do="resume"]').waitFor();
    await p.locator('[data-do="resume"]').click();
    assert.equal(
      await field("email").inputValue(),
      prefix.toLowerCase() + "@example.invalid",
    );
    await p
      .locator("#fr-photo-input")
      .setInputFiles({
        name: "portrait.png",
        mimeType: "image/png",
        buffer: png,
      });
    await p.locator(".fr-photo img").waitFor();
    await step(1);
    await add("education_background");
    await fill("education_background.0.qualify_exam", "Ph.D. Mathematics");
    await fill("education_background.0.board_institute", "Academic University");
    await fill("education_background.0.year_of_passing", "2020");
    await field("education_background.0.study_mode").selectOption("Full-Time");
    await add("education_background");
    await fill("education_background.1.qualify_exam", "MSc Mathematics");
    await fill("education_background.1.year_of_passing", "2016");
    await step(2);
    await fill("subject_specialization", "Algebra, Data Science");
    await add("a.skills");
    await fill("a.skills.0.name", "Research");
    await field("a.skills.0.level").selectOption("Expert");
    await step(3);
    await add("a.credentials");
    await fill("a.credentials.0.name", "Teaching Credential");
    await fill("a.credentials.0.issuer", "Academic Institute");
    await fill("a.credentials.0.issue_date", "2024-01-01");
    await p
      .locator('[data-file="a.credentials.0"]')
      .setInputFiles({
        name: "credential.png",
        mimeType: "image/png",
        buffer: png,
      });
    await step(4);
    await add("publications");
    await fill("publications.0.title", "Shared Academic Profile Research");
    await field("publications.0.publication_type").selectOption(
      "Journal Article",
    );
    await fill("publications.0.publication_year", "2024");
    await fill("publications.0.doi", "10.1000/test");
    await step(5);
    await add("a.experience_records");
    await fill("a.experience_records.0.organization", "University One");
    await fill("a.experience_records.0.designation", "Lecturer");
    await fill("a.experience_records.0.start_date", "2020-01-01");
    await fill("a.experience_records.0.end_date", "2022-01-01");
    await add("a.experience_records");
    await fill("a.experience_records.1.organization", "University Two");
    await fill("a.experience_records.1.designation", "Researcher");
    await fill("a.experience_records.1.start_date", "2021-01-01");
    await fill("a.experience_records.1.end_date", "2023-01-01");
    assert(
      (await p.locator(".fr-section-intro").innerText()).includes(
        "Total experience: 3 years",
      ),
    );
    await step(6);
    await add("a.emergency_contacts");
    await fill("a.emergency_contacts.0.name", "Private Contact");
    await fill("a.emergency_contacts.0.mobile", "9000098765");
    await field("a.emergency_contacts.0.primary").check();
    await step(7);
    console.log("review errors", await p.locator(".fr-errors").count());
    await p.locator('[data-do="finish"]').click();
    await p.waitForTimeout(2000);
    console.log(
      "after save",
      p.url(),
      await p.locator("#fr-message").innerText(),
    );
    await p.waitForURL("**/FacultyProfile360.html?faculty_id=*", {
      timeout: 30000,
    });
    created = true;
    await p.locator("#fr-page-title").waitFor();
    await step(3);
    assert(
      (await p.locator("#fr-content").innerText()).includes(
        "Teaching Credential",
      ),
    );
    assert((await p.locator('a:has-text("View saved document")').count()) > 0);
    let saved = (
      await (
        await ctx.request.get(base + "/api/faculty-hrm/manage/" + prefix)
      ).json()
    ).profile;
    assert.equal(saved.academic_data.skills[0].name, "Research");
    assert.equal(saved.experience, "3");
    assert.equal(saved.education_background.length, 2);
    const ids = saved.education_background.map((r) => r.id),
      pubId = saved.publications[0].id;
    assert(saved.academic_data.credentials[0].document_id);
    assert(saved.academic_data.photo.startsWith("data:image/png"));
    await p.goto(base + "/FacultyRegistration.html?faculty_id=" + prefix);
    await field("first_name").waitFor();
    assert((await field("faculty_id").getAttribute("readonly")) !== null);
    await fill("designation", "Associate Professor");
    await step(7);
    await p.locator('[data-do="finish"]').click();
    await p.waitForURL("**/FacultyProfile360.html?faculty_id=*");
    saved = (
      await (
        await ctx.request.get(base + "/api/faculty-hrm/manage/" + prefix)
      ).json()
    ).profile;
    assert.equal(saved.designation, "Associate Professor");
    assert.deepEqual(
      saved.education_background.map((r) => r.id),
      ids,
    );
    assert.equal(saved.publications[0].id, pubId);
    assert.equal(saved.academic_data.skills.length, 1);
    const stale = {
      ...saved,
      designation: "Stale edit",
      expected_revision: "invalid",
    };
    assert.equal(
      (
        await ctx.request.put(base + "/api/faculty-hrm/manage/" + prefix, {
          data: stale,
        })
      ).status(),
      409,
    );
    assert.equal(
      (
        await ctx.request.post(base + "/api/faculty-hrm/manage", {
          data: saved,
        })
      ).status(),
      400,
    );
    await p.goto(base + "/FacultyRegistration.html?faculty_id=" + prefix);
    await field("first_name").waitFor();
    for (const [width, height, label] of [
      [1672, 941, "desktop"],
      [1280, 900, "laptop"],
      [390, 844, "mobile"],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(150);
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      );
      await p.screenshot({
        path: `artifacts/faculty-redesign/wizard-${label}.png`,
        fullPage: true,
      });
    }
    await p.goto(base + "/FacultyManagement.html");
    await p.locator(".ac-person").first().waitFor();
    await p.locator("#ac-search").fill(prefix);
    await p.locator(".ac-person").first().click();
    await p.locator(".ac-identity").getByText("Associate Professor").waitFor();
    assert((await p.locator(".ac-content").innerText()).includes("Research"));
    assert(
      (await p.locator(".ac-content").innerText()).includes(
        "Teaching Credential",
      ),
    );
    await p.locator('[data-edit="Profile"]').click();
    await p.waitForURL("**/FacultyRegistration.html?faculty_id=*");
    await field("first_name").waitFor();
    assert.equal(
      await field("designation").inputValue(),
      "Associate Professor",
    );
    const anon = await browser.newContext();
    assert(
      [401, 403].includes(
        (
          await anon.request.get(base + "/api/faculty-hrm/manage/" + prefix)
        ).status(),
      ),
    );
    await anon.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS: required validation; draft resume; all eight steps; photo and vault file upload; creation; shared Profile 360; edit persistence; stable row IDs; optimistic conflict; duplicate ID; responsive widths; no browser errors",
    );
    fs.writeFileSync(
      "artifacts/faculty-redesign/wizard-test-result.json",
      JSON.stringify(
        {
          passed: true,
          facultyId: prefix,
          qualificationIds: ids,
          publicationId: pubId,
          errors,
        },
        null,
        2,
      ),
    );
  } finally {
    try {
      require("node:child_process").execFileSync(
        require("node:path").resolve(".venv/Scripts/python.exe"),
        ["scripts/faculty-registration-qa-cleanup.py", prefix],
        { stdio: "pipe" },
      );
    } finally {
      await browser.close();
    }
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
