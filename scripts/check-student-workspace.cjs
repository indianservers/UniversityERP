// Run Vite on 5173 and scripts/serve-student360-qa.py on 5188 first.
// Every record here is synthetic; screenshots are local QA previews.
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1586, height: 992 },
    deviceScaleFactor: 1,
  });
  const waitFor = page.waitForFunction.bind(page);
  page.waitForFunction = (fn, arg, options) =>
    waitFor(fn, arg, { polling: 100, ...options });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGEERROR", e.message);
  });
  const names = [
    "Aarav Sharma",
    "Ananya Rao",
    "Arjun Iyer",
    "Diya Patel",
    "Ishita Reddy",
    "Kabir Das",
    "Meera Nair",
    "Rohan Kumar",
    "Student 360 QA",
    "Missing Data QA",
  ];
  const students = names.map((name, i) => ({
    Stud_ID: i === 9 ? "QAEMPTY" : i === 8 ? "QA360" : "QA" + i,
    Stud_Name: name,
    AdmnNo: "QA2026" + String(i + 1).padStart(3, "0"),
    Course: i < 5 ? "X" : "IX",
    Section: i % 2 ? "B" : "A",
    Father_Name: i === 8 ? "Rajesh Sharma (QA)" : "Parent " + (i + 1),
    MobileNumber: "99999000" + String(i + 1).padStart(2, "0"),
    Deactive: 0,
  }));
  const reports = [70, 78].map((pct, i) => ({
    exam: i ? "Half-yearly" : "Formative 1",
    student_total: pct * 5,
    total_max: 500,
    student_percentage: pct,
    class_average_percentage: 65,
    student_rank: 4,
    class_strength: 42,
    student_grade: "B+",
    subjects: ["Maths", "Science", "English", "Social", "Telugu"].map(
      (name, j) => ({
        name,
        index: j,
        max_mark: 100,
        pass_mark: 35,
        student_mark: pct + (j - 2) * 2,
        class_average_mark: 65,
        status: "Pass",
      }),
    ),
  }));
  await page.addInitScript(() =>
    localStorage.setItem("erp_offline_sync_enabled", "false"),
  );
  let searchFail = false,
    profileFail = false,
    delayId = "",
    querySeen = "",
    assertions = 0;
  const check = (v, m) => {
    assert.ok(v, m);
    assertions++;
  };
  await page.route("**/api/**", async (route) => {
    try {
      const req = route.request(),
        u = new URL(req.url()),
        path = u.pathname;
      if (path === "/api/search/students") {
        if (searchFail)
          return route.fulfill({
            status: 500,
            json: { detail: "Synthetic search failure" },
          });
        const f = req.postDataJSON() || {};
        querySeen = f.Query || "";
        const q = querySeen.toLowerCase();
        let rows = students.filter((r) =>
          Object.values(r).some((v) => String(v).toLowerCase().includes(q)),
        );
        if (f.Student_Status === "inactive") rows = [];
        return route.fulfill({ json: { status: "success", data: rows } });
      }
      if (path === "/api/marks/student-all-exams")
        return route.fulfill({
          json: {
            status: "success",
            data:
              u.searchParams.get("stud_id") === "QAEMPTY"
                ? []
                : reports.map((r) => ({
                    exam: r.exam,
                    total: r.student_total,
                    total_max: r.total_max,
                    percentage: r.student_percentage,
                    grade: r.student_grade,
                  })),
          },
        });
      if (path === "/api/progress-report/generate")
        return route.fulfill({
          json: { status: "success", exam_reports: reports },
        });
      const response = await page.request.get(
        "http://127.0.0.1:5188" + path + u.search,
      );
      let data;
      try {
        data = await response.json();
      } catch {
        return route.fulfill({ response });
      }
      if (path.startsWith("/api/studentDetailedView/profile/")) {
        const id = decodeURIComponent(path.split("/").at(-1));
        if (profileFail)
          return route.fulfill({
            status: 500,
            json: { detail: "Synthetic profile failure" },
          });
        if (id === delayId) await new Promise((r) => setTimeout(r, 300));
        if (id !== "QAEMPTY") {
          Object.assign(
            data.data.personal,
            students.find((s) => s.Stud_ID === id) || students[8],
            {
              DOB: "2010-04-08",
              BloodGroup: "AB+",
              Medium: "English",
              Mother_Tongue: "Telugu",
              Doj: "2026-06-01",
              Mother_Name: "Sunitha Sharma (QA)",
              EmailId: "parent@example.invalid",
            },
          );
          data.data.attendance = {
            total_days: 125,
            present_days: 123,
            absent_days: 2,
            percentage: 98.4,
            academic_year: "2026-2027",
            months: [
              {
                month: "November",
                month_short: "Nov",
                working_days: 125,
                present_days: 123,
                absent_days: 2,
              },
            ],
          };
          data.data.data_status.attendance = "loaded";
        }
      }
      await route.fulfill({ json: data });
    } catch (e) {
      console.log("ROUTE ERROR", e.message);
      if (!page.isClosed()) await route.abort().catch(() => {});
    }
  });
  fs.mkdirSync("output/student-workspace", { recursive: true });
  await page.goto(
    "http://127.0.0.1:5173/StudentDetailedView.html?stud_id=QA360",
  );
  await page.waitForSelector("#profile-snapshot:not(.hidden)");
  await page.waitForTimeout(2000);
  await page.waitForSelector("#sw-progress svg", {
    state: "attached",
    timeout: 5000,
  });
  await page.waitForTimeout(300);
  check(
    (await page.locator("#snap-name").textContent()) === "Student 360 QA",
    "direct link loads target",
  );
  check(
    (await page.locator(".tab-link").count()) === 10,
    "all ten focused tabs",
  );
  check(
    (await page.locator("#sw-progress svg circle").count()) === 2,
    "actual exam reports feed overview",
  );
  check(
    (await page.locator("#intel-attendance-score").textContent()) === "98.4%",
    "attendance correctly labelled and calculated",
  );
  await page.locator("#loader").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => !document.querySelector("#toast-container .toast"),
  );
  await page.screenshot({
    path: "output/student-workspace/profile-desktop.png",
    fullPage: false,
    timeout: 10000,
  });
  const photoBox = await page
    .locator("#profile-snapshot .photo-container")
    .boundingBox();
  check(
    photoBox.width === 160 && photoBox.height === 150,
    "reference photo dimensions",
  );
  const overviewBox = await page
    .locator("#tab-overview .sw-overview")
    .boundingBox();
  check(
    Math.abs(overviewBox.y - (472 + (await page.locator("#app-page-header").boundingBox()).height - 56)) <= 8,
    "reference profile content vertical alignment",
  );
  check(
    (await page.locator("#sw-progress svg rect").count()) === 2,
    "reference chart percentage callouts",
  );
  // PDF checks the DOM supplied to the exporter, including every inactive tab.
  await page.evaluate(() => {
    window.html2pdf = () => ({
      set() {
        return this;
      },
      from(node) {
        window.qaPdfTabs = [...node.querySelectorAll(".tab-content")].map(
          (n) => ({
            id: n.id,
            visible:
              n.classList.contains("active") && n.style.display === "block",
          }),
        );
        return this;
      },
      save() {
        return Promise.resolve();
      },
    });
  });
  await page.locator("#sw-export").click();
  await page.waitForFunction(() => window.qaPdfTabs);
  check(
    await page.evaluate(
      () => qaPdfTabs.length === 10 && qaPdfTabs.every((t) => t.visible),
    ),
    "PDF includes all tabs, including inactive content",
  );
  for (const button of await page.locator(".tab-link").all()) {
    await button.evaluate((b) => {
      const details = b.closest("details");
      if (details) details.open = true;
    });
    await button.click();
    check(
      (await page.locator(".tab-content.active").count()) === 1,
      "one active tab",
    );
  }
  await page.locator(".sw-tab-overflow").evaluate((e) => (e.open = true));
  await page.locator('[data-tab="tab-connect"]').click();
  check(
    await page.locator("#ai-parent-message").isEditable(),
    "editable parent draft",
  );
  for (const lang of ["te", "hi", "en"]) {
    await page.locator(`[data-message-lang="${lang}"]`).click();
    check(
      (await page.locator("#ai-parent-message").inputValue()).length > 20,
      "language draft " + lang,
    );
  }
  await page.locator(".sw-tab-overflow").evaluate((e) => (e.open = true));
  await page.locator('[data-tab="tab-documents"]').click();
  check(
    (await page.locator("#tab-documents").textContent())
      .toLowerCase()
      .includes("drive"),
    "Drive integration retained",
  );
  await page.locator("#sw-back").click();
  check(
    !(await page
      .locator("body")
      .evaluate((e) => e.classList.contains("sw-detail"))),
    "back opens directory",
  );
  check(
    (await page.locator("#sw-rows tr[data-id]").count()) === 8,
    "eight rows per page",
  );
  await page.locator("#sw-next").click();
  check((await page.locator("#sw-page").textContent()) === "2", "next page");
  await page.locator("#sw-query").fill("Student");
  await page.waitForTimeout(800);
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "1 students",
  );
  check(
    querySeen === "Student",
    "debounced query passed to supported API field",
  );
  await page.locator("#sw-rows tr[data-id]").first().click();
  await page.waitForSelector("#sw-open");
  check(
    !(await page
      .locator("body")
      .evaluate((e) => e.classList.contains("sw-detail"))),
    "row selection only updates preview",
  );
  await page.locator("#sw-open").click();
  await page.waitForSelector("#profile-snapshot:not(.hidden)");
  await page.locator("#sw-back").click();
  check(
    (await page.locator("#sw-query").inputValue()) === "Student",
    "search restored on back",
  );
  check(
    (await page.locator("#sw-result-count").textContent()) === "1 students",
    "results restored on back",
  );
  await page.locator("#sw-query").fill("no-results");
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "0 students",
  );
  check(
    (await page.locator("#sw-rows").textContent()).includes("No matching"),
    "empty search state",
  );
  searchFail = true;
  await page.locator("#sw-query").fill("failure");
  await page.waitForSelector("#sw-retry-search");
  check(
    await page.locator("#sw-retry-search").isVisible(),
    "failed search retry",
  );
  searchFail = false;
  await page.locator("#sw-clear-query").click();
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "10 students",
  );
  await page.locator("#sw-class").selectOption("X");
  check(
    (await page.locator("#sw-result-count").textContent()) === "5 students",
    "class filter",
  );
  await page.locator("#sw-section").selectOption("B");
  check(
    (await page.locator("#sw-result-count").textContent()) === "2 students",
    "combined section filter",
  );
  await page.locator("#sw-reset-filters").click();
  await page.locator("#sw-filter-status").selectOption("inactive");
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "0 students",
  );
  check(true, "status filter");
  await page.locator("#sw-filter-status").selectOption("active");
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "10 students",
  );
  await page.locator('#sw-rows tr[data-id="QA0"]').click();
  await page.waitForSelector("#sw-open");
  await page.locator("#loader").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => !document.querySelector("#toast-container .toast"),
  );
  await page.screenshot({
    path: "output/student-workspace/directory-desktop.png",
    fullPage: false,
  });
  const previewBox = await page.locator("#sw-preview").boundingBox(),
    summaryBox = await page.locator(".sw-summary").boundingBox();
  check(
    Math.abs(previewBox.y - summaryBox.y) < 1,
    "reference preview aligns with summary",
  );
  const rowBox = await page
    .locator("#sw-rows tr[data-id]")
    .first()
    .boundingBox();
  check(rowBox.height <= 54, "reference compact table rows");
  await page.locator('[data-directory-view="grid"]').click();
  check(
    await page
      .locator(".sw-table-card")
      .evaluate((e) => e.classList.contains("sw-grid-view")),
    "grid view action",
  );
  await page.locator('[data-directory-view="list"]').click();
  check(
    !(await page
      .locator(".sw-table-card")
      .evaluate((e) => e.classList.contains("sw-grid-view"))),
    "list view action",
  );
  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    check(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "directory overflow " + width,
    );
    await page.locator("#loader").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => !document.querySelector("#toast-container .toast"),
    );
    await page.screenshot({
      path: `output/student-workspace/directory-${width}.png`,
      fullPage: true,
    });
  }
  await page.locator("#sw-open").click();
  await page.waitForSelector("#profile-snapshot:not(.hidden)");
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    check(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "profile overflow " + width,
    );
    await page.locator("#loader").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => !document.querySelector("#toast-container .toast"),
    );
    await page.screenshot({
      path: `output/student-workspace/profile-${width}.png`,
      fullPage: true,
    });
  }
  // Navigate within filtered results and ensure missing records never inherit prior fees.
  await page.setViewportSize({ width: 1586, height: 992 });
  await page.locator("#sw-back").click();
  await page.locator("#sw-query").fill("Missing");
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "1 students",
  );
  await page.locator("#sw-rows tr[data-id]").click();
  await page.waitForSelector("#sw-open");
  await page.locator("#sw-open").click();
  await page.waitForFunction(
    () =>
      document.querySelector("#snap-name").textContent === "Missing Data QA",
  );
  check(
    ["—", "Not available"].includes(
      await page.locator("#intel-fee-score").textContent(),
    ),
    "unavailable fees are not zero",
  );
  check(
    (await page.locator("#sw-progress svg").count()) === 0,
    "old chart cleared for empty student",
  );
  await page.evaluate(() =>
    localStorage.setItem("erp_offline_sync_enabled", "true"),
  );
  await page.locator("#sw-back").click();
  await page.locator("#sw-query").fill("Aarav");
  await page.waitForFunction(
    () =>
      document.querySelector("#sw-result-count").textContent === "1 students",
  );
  check(true, "offline index respects Query filtering");
  await page.evaluate(() =>
    localStorage.setItem("erp_offline_sync_enabled", "false"),
  );
  delayId = "QA0";
  await page.evaluate(() => {
    document.body.classList.add("sw-detail");
    document.dispatchEvent(
      new CustomEvent("workspace:open", { detail: "QA0" }),
    );
    document.dispatchEvent(
      new CustomEvent("workspace:open", { detail: "QAEMPTY" }),
    );
  });
  await page.waitForTimeout(700);
  check(
    (await page.locator("#snap-name").textContent()) === "Missing Data QA",
    "stale profile cannot replace newer student",
  );
  delayId = "";
  profileFail = true;
  await page.evaluate(() =>
    document.dispatchEvent(
      new CustomEvent("workspace:open", { detail: "QA0" }),
    ),
  );
  await page.waitForSelector("#sw-retry-profile");
  profileFail = false;
  await page.locator("#sw-retry-profile").click();
  await page.waitForFunction(
    () => document.querySelector("#snap-name").textContent === "Aarav Sharma",
  );
  check(true, "failed profile retry");
  check(errors.length === 0, "no JavaScript errors: " + errors.join("; "));
  console.log(
    `${assertions} browser assertions passed. Screenshots use synthetic QA data.`,
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
