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
      RollNo: String(29 - i),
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
          student_count: 29,
          course_counts: { X: 26, XI: 3 },
          section_counts: { X: { A: 20, B: 6 }, XI: { C: 3 } },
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
      } else if (p.endsWith("/student-certificates"))
        body = { certificates: [{ certificate_id: "QA-ISSUED" }] };
      else if (p.endsWith("/QA-ISSUED/snapshot"))
        body = {
          certificate: {
            certificate_id: "QA-ISSUED",
            design_document: {
              schema: "certificate-studio",
              version: 1,
              width: 1123,
              height: 794,
              certificateType: "study",
              fieldRules: {},
              pages: [
                {
                  version: "6.0.0",
                  objects: [
                    {
                      type: "Textbox",
                      left: 80,
                      top: 150,
                      width: 800,
                      fontSize: 30,
                      fill: "#1549c3",
                      text: "Issued to {{name}} · {{admission_no}}",
                    },
                  ],
                },
              ],
            },
            merged_data: {
              name: "Frozen Student Name",
              admission_no: "SAVED-101",
              course: "OLD CLASS",
              section: "OLD SECTION",
            },
          },
        };
      else if (p.endsWith("/student-certificates/issue")) issueCalls++;
      await route.fulfill({ json: body });
    });
    await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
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
      ["All sections (26)", "A (20)", "B (6)"],
    );
    await page.locator("#student-section").selectOption("A");
    await page.locator("#student-class").selectOption("XI");
    // A sole valid section may be selected automatically by the shared ERP control.
    assert(["", "C"].includes(await page.locator("#student-section").inputValue()));
    assert.deepEqual(
      await page.locator("#student-section option").allTextContents(),
      ["All sections (3)", "C (3)"],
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
    assert.match(
      await page.locator("#bulk-template-identity").textContent(),
      /Classic/,
    );
    assert(await page.locator("#issue-type").isDisabled());
    await page.locator('[data-bulk="clear"]').click();
    await page.locator('[data-review-action="select-page"]').click();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /12 selected/,
    );
    await page.locator('[data-review-action="undo-selection"]').click();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /0 selected/,
    );
    await page.locator("#select-all").check();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /26 selected/,
    );
    await page.locator('[data-review-action="undo-selection"]').click();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /0 selected/,
    );
    await page.locator('[data-bulk-student="1"]').check();
    await page
      .locator('[data-bulk-student="4"]')
      .click({ modifiers: ["Shift"] });
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /4 selected/,
    );
    await page.locator('[data-bulk="table"]').click();
    assert.equal(
      await page.locator(".bulk-recipient-table tbody tr").count(),
      12,
    );
    await page.locator("#batch-sort").selectOption("admission");
    assert.match(
      await page
        .locator(".bulk-recipient-table tbody tr")
        .first()
        .textContent(),
      /Student 01/,
    );
    await page.locator("#batch-sort").selectOption("roll");
    assert.match(
      await page
        .locator(".bulk-recipient-table tbody tr")
        .first()
        .textContent(),
      /Student 25/,
    );
    await page.locator('[data-bulk="overview"]').click();
    await page.locator("#batch-sort").selectOption("name");
    await page.locator('[data-bulk-focus="1"]').first().click();
    await page.waitForFunction(() =>
      document.querySelector("#certificate-preview").getAttribute("src"),
    );
    await page.locator('[data-review-action="zoom-in"]').click();
    assert.equal(await page.locator("#focus-zoom-label").textContent(), "110%");
    await page.locator('[data-review-action="review-page"]').click();
    assert.match(
      await page.locator("#focus-preview-caption").textContent(),
      /1 \/ 2 pages reviewed/,
    );
    await page.locator("#preview-page-picker").selectOption("1");
    await page.locator('[data-review-action="review-page"]').click();
    assert.match(
      await page.locator("#focus-preview-caption").textContent(),
      /2 \/ 2 pages reviewed/,
    );
    await page.locator('[data-review-action="review-page"]').click();
    await page.locator("#preview-page-picker").selectOption("0");
    await page.locator("#academic-year").fill("2027-28");
    await page.locator("#academic-year").dispatchEvent("change");
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-preview-caption")
        .textContent.includes("0 / 2 pages reviewed"),
    );
    await page.locator("#academic-year").fill("2026-27");
    await page.locator("#academic-year").dispatchEvent("change");
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-preview-caption")
        .textContent.includes("1 / 2 pages reviewed"),
    );
    await page.locator('[data-review-action="inspect"]').click();
    assert.match(
      await page.locator("#field-inspector-body").textContent(),
      /Student record/,
    );
    await page.locator('[data-review-action="close-inspector"]').click();
    await page.locator('[data-action="next-student"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-field-changes")
        .textContent.includes("changed"),
    );
    await page.locator("#student-section").selectOption("B");
    assert(await page.locator("#batch-filter-pending").isVisible());
    assert(await page.locator("#issue-button").isDisabled());
    await page.locator("#student-section").selectOption("A");
    assert(await page.locator("#batch-filter-pending").isHidden());
    await page.locator('[data-bulk="overview"]').click();
    const downloadPromise = page.waitForEvent("download");
    await page.locator('[data-review-download="1"]').click();
    const pdf = await downloadPromise;
    assert.match(pdf.suggestedFilename(), /\.pdf$/);
    const csvPromise = page.waitForEvent("download");
    await page.locator("#missing-data-csv").click();
    assert.match((await csvPromise).suggestedFilename(), /\.csv$/);
    await page.locator("#bulk-preview-source").selectOption("issued");
    await page.locator('[data-bulk-focus="1"]').first().click();
    await page.waitForFunction(() =>
      document
        .querySelector("#focus-preview-caption")
        .textContent.includes("QA-ISSUED"),
    );
    await page.locator('[data-review-action="inspect"]').click();
    assert.match(
      await page.locator("#field-inspector-body").textContent(),
      /Frozen Student Name/,
    );
    assert.match(
      await page.locator("#field-inspector-body").textContent(),
      /Immutable issued snapshot/,
    );
    await page.locator('[data-review-action="close-inspector"]').click();
    assert.equal(await page.locator("#preview-page-picker option").count(), 1);
    await page.locator("#output-color").selectOption("color");
    for (const layout of ["full", "half"]) {
      await page.locator("#output-layout").selectOption(layout);
      const savedPdf = page.waitForEvent("download");
      await page.locator('[data-action="export"]').click();
      await (
        await savedPdf
      ).saveAs(
        "output/pdf/certificate-issued-snapshot-" + layout + "-color.pdf",
      );
    }
    await page.locator("#output-layout").selectOption("full");

    await page.locator("#bulk-preview-source").selectOption("draft");
    await page.locator('[data-bulk="overview"]').click();
    await page.locator('[data-bulk="select-ready"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#bulk-sheet-estimate").dataset.sheets === "40",
    );
    const sheetCount = Number(
      await page.locator("#bulk-sheet-estimate").getAttribute("data-sheets"),
    );
    assert.equal(sheetCount, 40);
    await page.locator("#output-layout").selectOption("two-up");
    await page.waitForFunction(
      () =>
        document.querySelector("#bulk-sheet-estimate").dataset.sheets === "20",
    );
    await page.locator("#output-layout").selectOption("full");
    await page.locator('[data-bulk="select-all"]').click();
    assert.equal(queries[0].include_tc_details, "false");
    assert.match(
      await page.locator('#student-class option[value="X"]').textContent(),
      /26/,
    );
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
    await page.screenshot({
      path: "artifacts/certificate-bulk-enhancements.png",
      fullPage: true,
    });
    await page.locator("#batch-auto-load").check();
    await page.locator("#student-section").selectOption("B");
    await page.waitForFunction(
      () =>
        !document.querySelector("#batch-filter-pending").hidden === false &&
        document
          .querySelector("#batch-load-status")
          .textContent.includes("/ B"),
    );
    assert.equal(queries.at(-1).section, "B");
    assert(
      await page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith("certificate-preview:") &&
            JSON.parse(localStorage[k]).section === "B",
        ),
      ),
    );
    await page.reload();
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    await page.waitForFunction(
      () => document.querySelector("#student-section").value === "B",
    );
    assert.equal(await page.locator("#student-class").inputValue(), "X");
    assert(await page.locator("#batch-auto-load").isChecked());
    await page.locator('[data-review-action="reset-filters"]').click();
    assert.equal(await page.locator("#student-class").inputValue(), "");
    assert.equal(await page.locator("#student-section").inputValue(), "");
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
