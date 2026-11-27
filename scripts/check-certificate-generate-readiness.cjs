const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1580, height: 1040 },
      }),
      calls = [],
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const students = [
      {
        Stud_ID: "QA-1",
        Stud_Name: "SAMPLE Student Ready",
        AdmnNo: "QA001",
        Course: "X",
        Section: "A",
        Father_Name: "SAMPLE Parent",
      },
      {
        Stud_ID: "QA-2",
        Stud_Name: "SAMPLE Student Missing Data",
        AdmnNo: "",
        Course: "X",
        Section: "A",
      },
    ];
    await page.route("**/api/**", async (route) => {
      const p = new URL(route.request().url()).pathname;
      let body = { status: "success" };
      if (p.endsWith("/auth/verify"))
        body = { username: "generate-qa", role: "admin" };
      else if (p.endsWith("/school/info"))
        body = { name: "SAMPLE Button Test School" };
      else if (p.endsWith("/admin/school-profile"))
        body = {
          data: {
            school_name: "SAMPLE Button Test School",
            sub_line: "SAMPLE — NOT A VALID CERTIFICATE",
          },
        };
      else if (p.endsWith("/admin/templates/certificates")) body = { data: [] };
      else if (p.endsWith("/transfer-certificate/meta"))
        body = { courses: ["X"], sections: { X: ["A"] } };
      else if (p.endsWith("/transfer-certificate/students"))
        body = { students };
      else if (p.endsWith("/student-certificates/issue")) {
        const payload = route.request().postDataJSON();
        calls.push(payload);
        assert.equal(
          payload.stud_id,
          "QA-1",
          "Incomplete student is never issued",
        );
        body = {
          certificate_id: "SAMPLE-ISSUE-001",
          design_document: payload.design_document,
          merged_data: {
            name: students[0].Stud_Name,
            admission_no: students[0].AdmnNo,
            course: "X",
            section: "A",
            father_name: students[0].Father_Name,
            academic_year: payload.academic_year,
            school_name: "SAMPLE Button Test School",
            issue_date: payload.issue_date,
            certificate_no: "SAMPLE-ISSUE-001",
            certificate_number: "SAMPLE-ISSUE-001",
            purpose: "",
            place_of_issue: "",
          },
        };
      }
      await route.fulfill({ json: body });
    });
    await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    await page.waitForFunction(
      () => document.querySelector("#issue-readiness").dataset.code === "empty",
    );
    assert(await page.locator("#issue-button").isDisabled());
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /Load a class/,
    );
    await page.locator('[data-issue-fix="load"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-action="load-students"]').disabled,
    );
    assert(await page.locator("#issue-button").isDisabled());
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /Missing Academic year/,
    );
    await page.locator('[data-issue-field="academic-year"]').click();
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "academic-year",
    );
    // Reproduction: the field stays focused, so no blur or change event can rescue the counter.
    await page.locator("#academic-year").fill("2026-27");
    await page.waitForFunction(
      () => !document.querySelector("#issue-button").disabled,
    );
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "academic-year",
    );
    assert.equal(
      await page.locator("#issue-button").textContent(),
      "Generate 1 certificate",
    );
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /1 incomplete selected record will be skipped/,
    );
    await page.locator("#skip-incomplete").uncheck();
    assert(await page.locator("#issue-button").isDisabled());
    assert.equal(
      await page.locator("#issue-readiness").getAttribute("data-code"),
      "blocked",
    );
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /1 ready, 1 incomplete/,
    );
    await page.locator('[data-issue-fix="keep-ready"]').click();
    assert(await page.locator("#issue-button").isEnabled());
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /1 selected · 1 ready · 0 need review/,
    );
    const download = page.waitForEvent("download", { timeout: 60000 });
    await page.locator("#issue-button").click();
    const file = await download;
    assert.equal(calls.length, 1);
    assert.equal(calls[0].academic_year, "2026-27");
    assert.equal(
      fs
        .readFileSync(await file.path())
        .subarray(0, 4)
        .toString(),
      "%PDF",
    );
    await page.waitForFunction(
      () => !document.querySelector("#issue-button").disabled,
    );
    assert.match(
      await page.locator("#issue-progress").textContent(),
      /1 generated · 0 failed/,
    );
    await page.locator('[data-bulk="clear"]').click();
    assert(await page.locator("#issue-button").isDisabled());
    assert.equal(
      await page.locator("#issue-readiness").getAttribute("data-code"),
      "unselected",
    );
    await page.locator('[data-issue-fix="select-all"]').click();
    assert.equal(
      await page.locator("#issue-readiness").getAttribute("data-code"),
      "blocked",
    );
    await page.locator("#skip-incomplete").check();
    assert(await page.locator("#issue-button").isEnabled());
    await page.locator("#academic-year").fill("");
    await page.waitForFunction(
      () => document.querySelector("#issue-button").disabled,
    );
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /Missing Academic year/,
    );
    await page.locator("#academic-year").fill("2027-28");
    await page.waitForFunction(
      () => !document.querySelector("#issue-button").disabled,
    );
    await page.locator("#issue-date").fill("");
    await page.waitForFunction(
      () => document.querySelector("#issue-button").disabled,
    );
    assert.match(
      await page.locator("#issue-readiness").textContent(),
      /Missing Issue date/,
    );
    await page.locator("#issue-date").fill("2026-11-05");
    await page.waitForFunction(
      () => !document.querySelector("#issue-button").disabled,
    );
    await page.locator("#issue-button").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "artifacts/certificate-generate-readiness.png",
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        result: "passed",
        liveTypingWithoutBlur: true,
        noStudents: true,
        noSelection: true,
        missingYear: true,
        missingDate: true,
        skipPolicy: true,
        validIssued: 1,
        pdfDownloaded: true,
        errors,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
