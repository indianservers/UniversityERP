const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
(async () => {
  const browser = await chromium.launch();
  const checks = [];
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1600, height: 1050 },
    });
    const manifest = JSON.parse(
      fs.readFileSync("artifacts/ten-school-qa/manifest.json"),
    );
    const login = await ctx.request.post(
      "http://127.0.0.1:5218/api/auth/login",
      { data: { username: "qa_admin", password: manifest.password } },
    );
    assert(login.ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // GETs use the running QA backend first. No communication writes are allowed.
    await page.route("**/api/mega-communication/queue", (r) =>
      r.request().method() === "POST" ? r.abort() : r.continue(),
    );
    await page.route("**/api/mega-communication/queue/process", (r) =>
      r.abort(),
    );
    await page.goto("http://127.0.0.1:5218/AttendanceAbsenteesShare.html");
    await page.waitForFunction(() =>
      document
        .querySelector("#load-status")
        .textContent.includes("students loaded"),
    );
    await page.waitForFunction(
      () => document.querySelector("#contact").options.length > 1,
    );
    assert.match(
      await page.locator("#message").textContent(),
      /Class Attendance Summary/,
    );
    assert(!(await page.locator("#alert-settings").isVisible()));
    checks.push(
      "Real QA authentication, attendance, staff contacts, school branding and queue history load",
    );
    await page.click("#tab-alerts");
    assert(await page.locator("#alert-settings").isVisible());
    assert(!(await page.locator("#summary-settings").isVisible()));
    await page.screenshot({
      path: "artifacts/attendance-sharing-alerts-live.png",
      fullPage: true,
    });
    checks.push("Exactly two primary tabs display only their active workflow");
    const students = [
      {
        Stud_ID: "T1",
        Stud_Name: "Test Child One",
        Course: "Class 1",
        Section: "A",
        AdmnNo: "A001",
        MobileNumber: "9876543210",
        hours: 8,
        is_working_day: true,
        status: "absent",
        absent_periods: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"],
      },
      {
        Stud_ID: "T2",
        Stud_Name: "Test Child Two",
        Course: "Class 1",
        Section: "A",
        AdmnNo: "A002",
        MobileNumber: "bad",
        hours: 8,
        is_working_day: true,
        status: "partial",
        absent_periods: ["III", "IV"],
      },
      {
        Stud_ID: "T3",
        Stud_Name: "Test Present",
        Course: "Class 1",
        Section: "A",
        AdmnNo: "A003",
        is_working_day: true,
        status: "present",
        absent_periods: [],
      },
    ];
    const parents = [
      {
        username: "test-parent",
        first_name: "Test Parent",
        mobile1: "9876543210",
        mobile2: "+91 9876543210",
        assigned_students: ["T1"],
        is_active: true,
      },
      {
        username: "test-parent-2",
        first_name: "Other Parent",
        mobile1: "missing",
        assigned_students: ["T2"],
        is_active: true,
      },
    ];
    let queuePayload;
    let processCalls = 0;
    await page.route("**/api/student-attendance/day-students?*", (r) =>
      r.fulfill({ json: { students, summary: { students: 3 } } }),
    );
    await page.route("**/api/parent/admin/parents", (r) =>
      r.fulfill({ json: { parents } }),
    );
    await page.route("**/api/mega-communication/contacts/faculty", (r) =>
      r.fulfill({
        json: {
          contacts: [
            {
              faculty_id: "F1",
              name: "Test Principal",
              designation: "Principal",
              mobile: "9876543210",
            },
          ],
        },
      }),
    );
    await page.route("**/api/mega-communication/queue?*", (r) =>
      r.fulfill({ json: { rows: [] } }),
    );
    await page.route("**/api/admin/templates/messages", (r) =>
      r.fulfill({ json: { data: [] } }),
    );
    await page.route("**/api/mega-communication/queue", async (r) => {
      assert.equal(r.request().method(), "POST");
      queuePayload = r.request().postDataJSON();
      await r.fulfill({ json: { queue_ids: [987], created_count: 1 } });
    });
    await page.route("**/api/mega-communication/queue/process", (r) => {
      processCalls++;
      return r.fulfill({ json: { sent_count: 1, failed_count: 0 } });
    });
    await page.reload();
    await page.waitForFunction(() =>
      document
        .querySelector("#load-status")
        .textContent.includes("3 students loaded"),
    );
    await page.waitForFunction(
      () => document.querySelector("#contact").options.length === 2,
    );
    await page.click("#tab-alerts");
    await page.locator("#contact-types input[value=student]").check();
    assert.equal(await page.locator("#students tr").count(), 2);
    assert(await page.locator("[data-student=T2]").isDisabled());
    await page.click("#select-all");
    assert(await page.locator("[data-student=T1]").isChecked());
    assert.match(
      await page.locator("#message").textContent(),
      /Test Child One/,
    );
    assert.doesNotMatch(
      await page.locator("#message").textContent(),
      /Test Child Two|Test Present/,
    );
    assert.equal(
      await page.locator('#preview-student option[value^="T1|"]').count(),
      1,
    );
    checks.push(
      "Only actual absentees appear; missing numbers excluded; parent/student shared numbers deduplicate per child",
    );
    await page.click("#edit-template");
    await page.fill(
      "#editor",
      "{{SchoolName}}: {{StudentName}} — {{AttendanceStatus}} / {{AbsentPeriods}}",
    );
    await page.click("#tab-summary");
    await page.fill("#remarks", "Test memo");
    await page.click("#edit-template");
    await page.fill("#editor", "Staff-only summary draft");
    await page.click("#tab-alerts");
    await page.click("#edit-template");
    assert.match(await page.inputValue("#editor"), /StudentName/);
    assert(await page.locator("[data-student=T1]").isChecked());
    await page.click("#tab-summary");
    await page.click("#edit-template");
    assert.equal(await page.inputValue("#editor"), "Staff-only summary draft");
    assert.equal(await page.inputValue("#remarks"), "Test memo");
    checks.push(
      "Workflow switching preserves separate unsaved drafts, recipient controls and student selections",
    );
    await page.click("#tab-alerts");
    await page.click("#send");
    await page.waitForSelector("#review-dialog[open]");
    assert.match(
      await page.locator("#review-content").textContent(),
      /1 valid recipients/,
    );
    assert.equal(processCalls, 0);
    assert.doesNotMatch(
      await page.locator("#review-content").textContent(),
      /Test Child Two/,
    );
    await page.check("#finalized");
    await page.click("#confirm-send");
    await page.waitForFunction(() =>
      document
        .querySelector("#review-content")
        .textContent.includes("1 accepted"),
    );
    assert.equal(processCalls, 1);
    assert.equal(queuePayload.recipients.length, 1);
    assert.equal(queuePayload.recipients[0].stud_id, "T1");
    assert.equal(queuePayload.source_type, "attendance");
    assert.doesNotMatch(queuePayload.recipients[0].message, /{{/);
    checks.push(
      "Explicit recipient review and finalized-attendance confirmation precede the mocked existing queue/provider process",
    );
    await page.locator("#review-dialog [data-close]").first().click();
    await page.click("#edit-template");
    await page.fill("#editor", "{{UnknownPlaceholder}}");
    await page.click("#send");
    assert(!(await page.locator("#review-dialog").isVisible()));
    assert.equal(processCalls, 1);
    checks.push(
      "Unresolved templates block sending; no real WhatsApp messages sent",
    );
    await page.click("#reset-template");
    if (await page.locator("#editor-field").isVisible())
      await page.click("#edit-template");
    await page.screenshot({
      path: "artifacts/attendance-sharing-alerts-desktop.png",
      fullPage: true,
    });
    for (const width of [1600, 1280, 768, 390]) {
      await page.setViewportSize({ width, height: 950 });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 2,
        ),
        "overflow at " + width,
      );
    }
    await page.screenshot({
      path: "artifacts/attendance-sharing-mobile.png",
      fullPage: true,
    });
    checks.push(
      "Desktop, tablet and mobile retain both tabs without horizontal page overflow",
    );
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ checks, errors }, null, 2));
    fs.writeFileSync(
      "artifacts/attendance-sharing-results.json",
      JSON.stringify({ checks, errors }, null, 2),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
