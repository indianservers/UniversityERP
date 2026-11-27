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
      if (p.endsWith("/QA-ISSUED/snapshot"))
        await new Promise((resolve) => setTimeout(resolve, 450));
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
      () => document.querySelector("#student-class").options.length === 4,
    );
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll(".batch-image-slot img").length === 12,
    );
    await page.locator('[data-bulk="table"]').click();
    await page.locator("#bulk-preview-source").selectOption("issued");
    await page.locator("#bulk-preview-source").selectOption("draft");
    await page.waitForTimeout(900);
    assert.doesNotMatch(
      await page.locator(".bulk-recipient-table").textContent(),
      /Frozen Student Name|ISSUED/,
      "Late snapshot responses must not replace the draft table",
    );
    await page.reload();
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    await page.waitForFunction(
      () => document.querySelector("#student-class").options.length === 4,
    );
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll(".batch-image-slot img").length === 12,
    );
    await page.locator('[data-bulk="table"]').click();
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.locator("#bulk-preview-source").selectOption("issued");
    await page.locator('[data-review-download="1"]').click();
    await page.locator("#bulk-preview-source").selectOption("draft");
    await page.waitForFunction(() =>
      document
        .querySelector("#toast")
        .textContent.includes("Start the export again"),
    );
    assert.equal(
      downloads,
      0,
      "A source change must cancel the pending export",
    );
    await page.route("**/api/student-certificates?**", (route) =>
      route.fulfill({ json: { certificates: [] } }),
    );
    await page.reload();
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    await page.waitForFunction(
      () => document.querySelector("#student-class").options.length === 4,
    );
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll(".batch-image-slot img").length === 12,
    );
    await page.locator("#bulk-preview-source").selectOption("issued");
    await page.locator('[data-bulk-focus="1"]').first().click();
    await page.waitForFunction(() =>
      document
        .querySelector("#preview-render-status")
        .textContent.includes("No issued snapshot"),
    );
    assert.equal(
      await page.locator("#certificate-preview").getAttribute("src"),
      null,
      "Missing snapshots must never fall back to a draft image",
    );
    await page.locator('[data-action="export"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#toast")
        .textContent.includes("No issued snapshot"),
    );
    assert.equal(downloads, 0);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({ result: "passed", lateSnapshotIsolation: true }),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
