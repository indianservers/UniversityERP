const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const assert = require("node:assert/strict");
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
      errors = [],
      queries = [];
    let issueCalls = 0;
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.stack);
    });
    const students = Array.from({ length: 29 }, (_, i) => ({
      Stud_ID: String(i),
      Stud_Name: "Sample Student " + String(i).padStart(2, "0"),
      AdmnNo: i % 5 === 0 ? "" : "QA" + i,
      Course: "X",
      Section: "A",
      Father_Name: "Sample Parent",
    }));
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url()),
        p = url.pathname;
      let body = { status: "success" };
      if (p.endsWith("/auth/verify"))
        body = { username: "bulk-qa", role: "admin" };
      else if (p.endsWith("/school/info"))
        body = { name: "Sample Bulk Review School" };
      else if (p.endsWith("/admin/school-profile"))
        body = { data: { school_name: "Sample Bulk Review School" } };
      else if (p.endsWith("/admin/templates/certificates")) body = { data: [] };
      else if (p.endsWith("/transfer-certificate/meta"))
        body = {
          courses: ["X", "XI", "XII"],
          sections: { X: ["A", "B"], XI: ["C"] },
        };
      else if (p.endsWith("/admin/currentAcademicYear"))
        body = { data: { AcademicYear: "2026-27" } };
      else if (p.endsWith("/transfer-certificate/students")) {
        queries.push(Object.fromEntries(url.searchParams));
        const offset = Number(url.searchParams.get("offset"));
        body = {
          students: offset ? students.slice(26) : students.slice(0, 26),
          total: 29,
          offset,
          has_more: offset === 0,
        };
      } else if (p.endsWith("/student-certificates/issue")) issueCalls++;
      await route.fulfill({ json: body });
    });
    await page.goto((process.env.REGRESSION_FRONTEND||"http://127.0.0.1:5174")+"/CertificateTemplates.html");
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-action="duplicate-page"]').click();
    await page.locator('[data-panel="page"]').click();
    await page.locator("#page-background").fill("#fff0e0");
    await page.locator("#page-background").dispatchEvent("change");
    await page.locator('[data-tab="preview"]').click();
    await page.waitForFunction(
      () => document.querySelector("#academic-year").value === "2026-27",
    );
    assert.equal(await page.locator("select#student-class option").count(), 4);
    assert.equal(
      await page.locator("select#student-section option").count(),
      4,
    );
    await page.locator("#student-class").selectOption("X");
    assert.deepEqual(
      await page.locator("#student-section option").allTextContents(),
      ["All sections", "A", "B"],
    );
    await page.locator("#student-section").selectOption("A");
    await page.locator("#student-class").selectOption("XI");
    // A sole valid section may be selected automatically by the shared ERP control.
    assert(["", "C"].includes(await page.locator("#student-section").inputValue()));
    assert.deepEqual(
      await page.locator("#student-section option").allTextContents(),
      ["All sections", "C"],
    );
    await page.locator("#student-class").selectOption("XII");
    assert(await page.locator("#student-section").isDisabled());
    await page.locator("#student-class").selectOption("");
    assert(await page.locator("#student-section").isEnabled());
    assert.equal(await page.locator("#student-section option").count(), 4);
    await page.locator("#student-class").selectOption("X");
    await page.locator("#student-section").selectOption("A");
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-action="load-students"]').disabled,
    );
    await page.waitForFunction(
      () => document.querySelectorAll(".batch-image-slot img").length === 12,
    );
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /26 selected · 20 ready · 6 need review/,
    );
    assert.equal(queries[0].include_tc_details, "false");
    assert.equal(queries[0].course, "X");
    assert.equal(queries[0].section, "A");
    assert(
      (await page.locator(".batch-preview-card").first().boundingBox()).height >
        240,
      "Certificate cards are not compressed or clipped",
    );
    await page.screenshot({
      path: "artifacts/certificate-bulk-preview.png",
      fullPage: true,
    });
    await page.locator('[data-bulk="page-next"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#batch-preview-pagination")
        .textContent.includes("13–24"),
    );
    assert.equal(await page.locator(".batch-preview-card").count(), 12);
    await page.locator('[data-bulk="page-prev"]').click();
    await page.locator("#batch-local-search").fill("Student 25");
    assert.equal(await page.locator(".batch-preview-card").count(), 1);
    await page.locator("#batch-local-search").fill("");
    await page.locator('[data-bulk-status="review"]').click();
    assert.equal(await page.locator(".batch-preview-card").count(), 6);
    await page.locator('[data-bulk-focus="0"]').first().click();
    assert(await page.locator("#focus-preview").isVisible());
    assert.match(
      await page.locator("#focus-preview-caption").textContent(),
      /Sample Student 00/,
    );
    assert.match(
      await page.locator("#focus-preview-caption").textContent(),
      /Missing Admission number/,
    );
    await page.locator('[data-action="next-student"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-preview-caption")
        .textContent.includes("Student 05"),
    );
    assert.equal(
      await page.locator("#recipient-position").textContent(),
      "2 of 6",
    );
    await page.locator('[data-bulk="select-ready"]').click();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /20 selected · 20 ready · 0 need review/,
    );
    await page.locator("#batch-scope").selectOption("selected");
    assert(await page.locator("#batch-focus-empty").isVisible());
    await page.locator('[data-bulk-status="ready"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-preview-caption")
        .textContent.includes("Student 01"),
    );
    const old = await page.locator("#certificate-preview").getAttribute("src");
    await page.locator("#preview-page-picker").selectOption("1");
    await page.waitForFunction(
      (src) => document.querySelector("#certificate-preview").src !== src,
      old,
    );
    await page.locator('[data-bulk="overview"]').click();
    await page.locator('[data-bulk="clear"]').click();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /0 selected/,
    );
    assert(await page.locator("#issue-button").isDisabled());
    await page.locator('[data-bulk="select-all"]').click();
    await page.locator("#batch-scope").selectOption("all");
    await page.locator('[data-bulk-status="all"]').click();
    await page.locator('[data-action="load-more-students"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#batch-load-status")
        .textContent.includes("29 of 29"),
    );
    assert.equal(queries[1].offset, "26");
    assert(await page.locator("#load-more-students").isHidden());
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /29 selected · 23 ready · 6 need review/,
    );
    assert.equal(issueCalls, 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: "artifacts/certificate-bulk-preview-mobile.png",
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        result: "passed",
        loaded: 29,
        pages: 2,
        grid: true,
        filters: true,
        selection: true,
        loadMore: true,
        issueCalls,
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
