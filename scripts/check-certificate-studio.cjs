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
  const page = await browser.newPage({
    viewport: { width: 1500, height: 980 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let templates = [],
    saves = 0;
  await page.route("**/api/**", async (route) => {
    const p = new URL(route.request().url()).pathname;
    let body = { status: "success" };
    if (p.endsWith("/auth/verify"))
      body = { username: "studio-test", role: "admin" };
    else if (p.endsWith("/school/info") || p.endsWith("/school-profile"))
      body = {
        school_name: "Greenwood Public School",
        data: { school_name: "Greenwood Public School" },
      };
    else if (p.includes("/admin/templates/certificates")) {
      if (["POST", "PUT"].includes(route.request().method())) {
        const data = route.request().postDataJSON();
        body = { data: { ...data, id: 1 } };
        templates = [body.data];
        saves++;
      } else body = { data: templates };
    } else if (p.endsWith("/transfer-certificate/students"))
      body = {
        students: [
          {
            Stud_ID: "1",
            Stud_Name:
              "A very long student name for checking certificate layout and wrapping",
            Father_Name: "Parent Name",
            Course: "X",
            Section: "A",
            AdmnNo: "A001",
          },
          {
            Stud_ID: "2",
            Stud_Name: "Missing Class",
            Father_Name: "",
            Course: "",
            Section: "A",
            AdmnNo: "A002",
          },
        ],
      };
    else if (p.endsWith("/student-certificates/issue"))
      body = { certificate_id: "SC-TEST-001" };
    await route.fulfill({ json: body });
  });
  await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
  await page.waitForSelector(".template-card");
  await page.screenshot({
    path: "artifacts/certificate-gallery.png",
    fullPage: true,
  });
  assert.equal(await page.locator(".template-card").count(), 12);
  await page.locator('[data-category="Study"]').click();
  assert.equal(await page.locator(".template-card").count(), 3);
  await page
    .locator('[data-open="builtin-study-classic-formal"]')
    .first()
    .click();
  await page.waitForSelector("#editor-view:not([hidden])");
  await page.locator('[data-tool="text"]').click();
  await page.locator('[data-action="heading"]').click();
  await page.locator("#font-size").fill("36");
  await page.locator("#font-size").dispatchEvent("change");
  await page.locator('[data-action="duplicate"]').first().click();
  await page.locator('[data-panel="layers"]').click();
  const layerCount = await page.locator(".layer-row").count();
  assert(layerCount > 10);
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator(".layer-row").count(), layerCount - 1);
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await page.locator(".layer-row").count(), layerCount);
  await page.locator('[data-action="save"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector("#save-state").textContent === "Saved to school",
  );
  assert(saves > 0);
  await page.screenshot({
    path: "artifacts/certificate-editor.png",
    fullPage: true,
  });
  await page.locator('[data-tab="preview"]').click();
  await page.locator("#academic-year").fill("2026-27");
  await page.locator("#academic-year").dispatchEvent("change");
  await page.locator('[data-action="load-students"]').click();
  await page.waitForFunction(
    () => !document.querySelector('[data-action="load-students"]').disabled,
  );
  await page.waitForSelector("[data-student]");
  await page.locator("#select-all").check();
  assert.match(
    await page.locator("#validation-summary").textContent(),
    /2 selected · 1 ready · 1 need review/,
  );
  await page.screenshot({
    path: "artifacts/certificate-preview.png",
    fullPage: true,
  });
  const download = page.waitForEvent("download");
  await page.locator('[data-action="export"]').click();
  assert((await download).suggestedFilename().endsWith(".pdf"));
  await page.locator('[data-tab="templates"]').click();
  await page.locator("#template-search").fill("Classic");
  assert((await page.locator(".template-card").count()) >= 1);
  await page.reload();
  await page.waitForSelector(".template-card");
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(JSON.stringify({ result: "passed", saves, layerCount, errors }));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
