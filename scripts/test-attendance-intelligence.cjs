const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const base =
  process.env.ATTENDANCE_INTELLIGENCE_QA_URL || "http://127.0.0.1:8247";
const output = "artifacts/attendance-intelligence";
(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  async function open(
    principal = "admin",
    viewport = { width: 1672, height: 1000 },
  ) {
    const context = await browser.newContext({
      viewport,
      acceptDownloads: true,
    });
    await context.addCookies([
      { name: "qa_principal", value: principal, url: base },
    ]);
    await context.addInitScript(() => {
      localStorage.setItem("erp_offline_sync_enabled", "false");
      localStorage.setItem(
        "erp_important_pages_preloaded_at",
        String(Date.now()),
      );
      localStorage.setItem("erp_offline_sync_last_warmup", String(Date.now()));
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + "/AttendanceIntelligence.html");
    await page.waitForSelector(".kpi", { timeout: 20000 });
    return { context, page };
  }
  try {
    const reset = await fetch(base + "/api/qa/reset", { method: "POST" });
    assert(reset.ok);
    const { context, page } = await open();
    for (const tab of [
      "overview",
      "intelligence",
      "analysis",
      "student",
      "students",
      "audit",
    ]) {
      await page.click(`[data-tab="${tab}"]`);
      await page.waitForTimeout(250);
      await page.waitForSelector(tab === "audit" ? "#audit-grid" : ".card");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: path.join(output, tab + ".png"),
        fullPage: true,
      });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        tab + " desktop overflow",
      );
    }
    await page.click('[data-tab="overview"]');
    await page.locator('[data-kpi="Perfect Attendance"]').click();
    assert.equal(await page.locator("#risk").inputValue(), "perfect");
    assert(
      (
        await page.locator('.ag-cell[col-id="percent"]').allTextContents()
      ).every((value) => value.includes("100%")),
      "perfect KPI evidence",
    );
    await page.locator("#risk").selectOption("");
    await page.waitForTimeout(200);
    await page.click('[data-tab="students"]');
    await page.locator("#search").fill("Student a");
    await page.waitForTimeout(220);
    await page.getByRole("button", { name: "Student a", exact: true }).click();
    await page.waitForSelector("#followup-history");
    assert(
      (await page.locator("#detail-content").innerText()).includes("Absent"),
    );
    await page.click("#add-followup");
    await page
      .locator('[name="note"]')
      .fill("Browser QA note <img src=x onerror=alert(1)>");
    await page
      .locator('#followup-form [name="status"]')
      .selectOption("completed");
    await page
      .getByRole("button", { name: "Save follow-up", exact: true })
      .click();
    await page.waitForSelector("#student-grid");
    await page.getByRole("button", { name: "Student a", exact: true }).click();
    await page.waitForFunction(() =>
      document
        .querySelector("#followup-history")
        ?.textContent.includes("Browser QA note"),
    );
    assert.equal(
      await page.locator("#followup-history img").count(),
      0,
      "follow-up note escaped",
    );
    await page.click("#close");
    await page.click("#administration");
    await page.locator('#policy-form [name="watch"]').fill("89");
    await page.getByRole("button", { name: "Save institution policy" }).click();
    await page.waitForSelector("#student-grid");
    const policy = await context.request.get(
      base +
        "/api/student-attendance/intelligence/snapshot?academic_year=2026-27&analysis_mode=period_wise",
    );
    assert.equal(Number((await policy.json()).thresholds.watch), 89);
    await page.click('[data-tab="audit"]');
    await page.waitForSelector("#audit-grid");
    await page.locator("#audit-mode").selectOption("corrections");
    await page.waitForSelector("#audit-grid");
    await page
      .getByRole("button", { name: "Review", exact: true })
      .first()
      .click();
    await page
      .locator("#review-form textarea")
      .fill("Browser QA verified supporting attendance");
    await page.locator('#review-form input[type="checkbox"]').check();
    await page.getByRole("button", { name: "Confirm review decision" }).click();
    await page.waitForSelector("dialog[open]", { state: "hidden" });
    await page.waitForSelector("#audit-grid");
    const audited = await context.request.get(
      base + "/api/student-attendance/intelligence/audit?academic_year=2026-27",
    );
    assert(
      Number((await audited.json()).counts.approved) >= 1,
      "approval persisted",
    );
    await page.click('[data-tab="students"]');
    await page.locator("#search").fill("Student a");
    await page.waitForTimeout(250);
    const downloadEvent = page.waitForEvent("download");
    await page.click("#export");
    const csv = await downloadEvent;
    assert(csv.suggestedFilename().endsWith(".csv"));
    await csv.saveAs(path.join(output, "filtered.csv"));
    const csvText = fs.readFileSync(path.join(output, "filtered.csv"), "utf8");
    assert(csvText.includes("Student a"));
    assert(!csvText.includes("QA Student 10"));
    await page.locator("#export-format").selectOption("xlsx");
    const workbookEvent = page.waitForEvent("download");
    await page.click("#export");
    const workbook = await workbookEvent;
    assert(workbook.suggestedFilename().endsWith(".xlsx"));
    await workbook.saveAs(path.join(output, "filtered.xlsx"));
    await page.locator("#search").fill("");
    await page.waitForTimeout(200);
    await page.locator('[name="mode"]').selectOption("month_wise");
    await page.locator('#filters button[type="submit"]').click();
    await page.waitForSelector("#student-grid");
    assert.equal(await page.locator("#period").count(), 0);
    await page.locator('[name="mode"]').selectOption("period_wise");
    await page.locator('#filters button[type="submit"]').click();
    await page.waitForSelector("#student-grid");
    await page.locator("#pattern").selectOption("p1p3");
    await page.waitForTimeout(200);
    assert(
      (await page.getByRole("button", { name: /QA Student/ }).count()) > 0,
    );
    await page.click('[data-tab="overview"]');
    await page.click('[data-tab="students"]');
    assert.equal(
      await page.locator("#pattern").inputValue(),
      "p1p3",
      "student filters preserved",
    );
    await page.locator(".advanced-filters summary").click();
    await page.locator('[name="from_date"]').fill("2026-11-01");
    await page.locator('[name="to_date"]').fill("2026-11-09");
    await page.click("#save-filters");
    await page.locator('#filters button[type="submit"]').click();
    await page.waitForSelector("#student-grid");
    assert(
      new URL(page.url()).searchParams.get("from_date") === "2026-11-01",
      "shareable date range",
    );
    await page.locator('[name="from_date"]').fill("2026-11-02");
    await page.click("#load-filters");
    await page.waitForFunction(
      () => document.querySelector('[name="from_date"]').value === "2026-11-01",
    );
    await page.waitForSelector("#student-grid");
    await page.locator(".advanced-filters summary").click();
    const failurePattern = "**/api/student-attendance/intelligence/snapshot?**";
    await page.route(failurePattern, (route) =>
      route.fulfill({
        status: 400,
        json: { detail: "QA simulated service failure" },
      }),
    );
    await page.click("#refresh");
    await page.waitForSelector("#retry");
    await page.unroute(failurePattern);
    await page.click("#retry");
    await page.waitForSelector("#student-grid");
    let delayed = false;
    await page.route(failurePattern, async (route) => {
      if (!delayed) {
        delayed = true;
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 900));
        await route.fulfill({ response });
      } else await route.continue();
    });
    await page.click("#refresh");
    await page.locator('[name="course"]').selectOption("IX");
    await page.locator('#filters button[type="submit"]').click();
    await page.waitForFunction(() =>
      document.querySelector("#scope").textContent.includes("IX"),
    );
    await page.waitForTimeout(1000);
    assert(
      (await page.locator("#scope").innerText()).includes("IX"),
      "stale response cannot replace new scope",
    );
    await page.unroute(failurePattern);
    await page.locator('[name="course"]').selectOption("");
    await page.locator('#filters button[type="submit"]').click();
    await page.waitForSelector("#student-grid");
    await page.click("#theme");
    assert(
      await page
        .locator("body")
        .evaluate((el) => el.classList.contains("ai-dark")),
    );
    const contrast = await page.evaluate(() => {
      const rgb = (value) =>
        value
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
      const luminance = (value) => {
        const [r, g, b] = rgb(value);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const foreground = luminance(
          getComputedStyle(document.querySelector(".kpi strong")).color,
        ),
        background = luminance(
          getComputedStyle(document.querySelector(".card")).backgroundColor,
        );
      return (
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05)
      );
    });
    assert(contrast >= 4.5, "dark KPI/card text contrast");
    await page.screenshot({
      path: path.join(output, "dark-students.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of [
      "overview",
      "intelligence",
      "analysis",
      "student",
      "students",
      "audit",
    ]) {
      await page.locator(`[data-tab="${tab}"]`).click();
      await page.waitForTimeout(200);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        tab + " mobile overflow",
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: path.join(output, "mobile-" + tab + ".png"),
        fullPage: true,
      });
    }
    await context.close();
    const teacher = await open("teacher");
    await teacher.page.click('[data-tab="students"]');
    assert.equal(
      await teacher.page.locator("#administration").isVisible(),
      false,
    );
    assert.equal(
      await teacher.page
        .locator('[name="course"] option')
        .filter({ hasText: "IX" })
        .count(),
      0,
    );
    const denied = await teacher.context.request.get(
      base +
        "/api/student-attendance/intelligence/snapshot?academic_year=2026-27&course=IX&section=B",
    );
    assert.equal(denied.status(), 403);
    await teacher.page.locator("#search").fill("Student a");
    await teacher.page.waitForTimeout(220);
    await teacher.page
      .getByRole("button", { name: "Student a", exact: true })
      .click();
    await teacher.page.click("#request-correction");
    const firstPeriod = teacher.page
      .locator("#correction-periods input")
      .first();
    await firstPeriod.setChecked(!(await firstPeriod.isChecked()));
    await teacher.page
      .locator("#correction-form textarea")
      .fill("Teacher browser QA correction evidence");
    await teacher.page
      .getByRole("button", { name: "Submit correction request" })
      .click();
    await teacher.page.waitForSelector("#show-audit");
    await teacher.context.close();
    const other = await open("other");
    assert(
      (await other.page.locator("#status").innerText()).includes(
        "No usable saved attendance",
      ),
    );
    await other.context.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS: six desktop/mobile tabs, real MySQL follow-up/correction approval, settings, faculty scopes, escaped notes, CSV/XLSX, mode switching, filters, dark theme, no page exceptions.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
