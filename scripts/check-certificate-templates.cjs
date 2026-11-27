const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  });
  const page = await browser.newPage({
    viewport: { width: 1580, height: 1040 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGE ERROR", e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log("CONSOLE", m.text());
  });
  let templates = [],
    saves = 0;
  const defaults = {};
  await page.goto("about:blank");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 100;
    c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#172b4d";
    ctx.fillRect(0, 0, 100, 100);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 38px Georgia";
    ctx.fillText("GP", 15, 62);
    return c.toDataURL("image/png").split(",")[1];
  });
  const profile = {
    school_name: "Greenwood Public School",
    address_line1: "14 Knowledge Avenue",
    address_line2: "Bengaluru, Karnataka – 560001",
    contact_info: "080 1234 5678 · office@greenwood.example",
    sub_line: "Learning today. Leading tomorrow.",
    logo_base64: png,
    signature_base64: png,
    seal_base64: png,
    signature_center: "Principal",
    principal_name: "Configured Principal",
  };
  await page.route("**/api/**", async (route) => {
    const p = new URL(route.request().url()).pathname,
      m = route.request().method();
    let body = { status: "success" };
    if (p.endsWith("/auth/verify"))
      body = { username: "studio-test", role: "admin" };
    else if (p.endsWith("/school/info"))
      body = {
        name: profile.school_name,
        address: profile.address_line1,
        phone: profile.contact_info,
      };
    else if (p.endsWith("/admin/school-profile")) body = { data: profile };
    else if (p.match(/\/certificates\/\d+\/default$/)) {
      const id = Number(p.split("/").at(-2)),
        t = templates.find((t) => t.id === id);
      defaults[t.certificate_type] = id;
      templates.forEach((x) => {
        if (x.certificate_type === t.certificate_type)
          x.is_default = x.id === id;
      });
      body = { template_id: id };
    } else if (p.includes("/admin/templates/certificates")) {
      if (["POST", "PUT"].includes(m)) {
        const data = route.request().postDataJSON();
        let id =
          m === "PUT" ? Number(p.split("/").at(-1)) : templates.length + 1;
        body = { data: { ...data, id } };
        templates = templates.filter((t) => t.id !== id);
        templates.push(body.data);
        saves++;
      } else body = { data: templates };
    } else if (p.endsWith("/transfer-certificate/students"))
      body = {
        students: [
          {
            Stud_ID: "1",
            Stud_Name: "Aarav Alexander Krishnamurthy Subramanian Sharma",
            Father_Name: "Ramesh Sharma",
            Mother_Name: "Lakshmi Sharma",
            Course: "X",
            Section: "A",
            AdmnNo: "A001",
            DOB: "2010-06-14",
            Doj: "2018-06-10",
            Date_Of_Leaving: "2026-03-31",
          },
          {
            Stud_ID: "2",
            Stud_Name: "Incomplete Student",
            Course: "",
            Section: "A",
            AdmnNo: "",
          },
        ],
      };
    await route.fulfill({ json: body });
  });
  await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
  await page.waitForSelector(".template-card");
  assert.equal(await page.locator(".template-card").count(), 12);
  assert(await page.locator("#branding-notice").isHidden());
  await page.screenshot({
    path: "artifacts/certificate-gallery.png",
    fullPage: true,
  });
  const keys = await page
    .locator("[data-open]")
    .evaluateAll((nodes) => [...new Set(nodes.map((n) => n.dataset.open))]);
  const documents = [];
  for (const key of keys) {
    await page.locator(`[data-open="${key}"]`).first().click();
    await page.locator('[data-tool="templates"]').click();
    const docDownload = page.waitForEvent("download");
    await page.locator('[data-action="export-design"]').click();
    const dl = await docDownload;
    const doc = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    documents.push(doc);
    const texts = [];
    const visit = (objects) => {
      for (const o of objects) {
        if (o.text) texts.push(o.text);
        if (o.objects) visit(o.objects);
      }
    };
    visit(doc.pages[0].objects);
    assert(texts.includes(profile.school_name), key + " school name");
    assert(
      texts.some((t) => t.includes("Certificate No.") || t.includes("TC No.")),
      key + " certificate number",
    );
    assert(
      texts.some((t) => t.includes("{{name}}")),
      key + " student field",
    );
    assert(
      doc.pages[0].objects.filter((o) => o.type === "Image").length >= 3,
      key + " configured assets",
    );
    assert(
      !JSON.stringify(doc).includes('textBackgroundColor":"#eadbff'),
      key + " no export highlight",
    );
    if (key.includes("transfer")) assert.equal(doc.height, 1123);
    await page.locator('[data-action="save"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#save-state").textContent === "Saved to school",
    );
    await page.locator('[data-tab="preview"]').click();
    await page.locator("#academic-year").fill("2026-27");
    await page.locator("#academic-year").dispatchEvent("change");
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-action="load-students"]').disabled,
    );
    await page.waitForSelector("[data-student]");
    await page.locator("#select-all").check();
    if (key.includes("conduct") || key.includes("transfer")) {
      await page.locator("#conduct").selectOption("");
      assert.match(
        await page.locator("#validation-summary").textContent(),
        /0 ready/,
      );
      await page.locator("#conduct").selectOption("Good");
    }
    if (key.includes("transfer")) {
      await page.locator("#reason-for-leaving").fill("Change of residence");
      await page.locator("#reason-for-leaving").dispatchEvent("change");
    }
    await page.waitForFunction(() =>
      document
        .querySelector("#validation-summary")
        .textContent.includes("2 selected · 1 ready · 1 need review"),
    );
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /2 selected · 1 ready · 1 need review/,
    );
    const pdfDownload = page.waitForEvent("download");
    await page.locator('[data-action="export"]').click();
    const pdf = await pdfDownload;
    const data = fs.readFileSync(await pdf.path());
    assert(data.subarray(0, 4).toString() === "%PDF", key + " PDF export");
    if (key === "builtin-study-elegant-border")
      await page.screenshot({
        path: "artifacts/certificate-preview.png",
        fullPage: true,
      });
    await page.locator('[data-tab="templates"]').click();
    assert.equal(
      await page.locator('[data-open^="builtin-"]').count(),
      24,
      "12 originals retained",
    );
  }
  assert.equal(saves, 12);
  const signatures = documents.map((d) =>
    JSON.stringify(
      d.pages[0].objects.map((o) => [
        o.type,
        o.left,
        o.top,
        o.fontFamily,
        o.width,
      ]),
    ),
  );
  assert.equal(
    new Set(signatures).size,
    6,
    "three landscape and three portrait structures",
  );
  await page.reload();
  await page.waitForSelector(".template-card");
  assert.equal(
    await page.locator(".template-card").count(),
    24,
    "reload has 12 built-ins and 12 customized copies",
  );
  await page.locator("#style-filter").selectOption("Modern Minimal");
  assert.equal(await page.locator(".template-card").count(), 8);
  await page.locator("#style-filter").selectOption("");
  await page.locator('[data-key="saved-1"][data-card="menu"]').click();
  await page.locator('[data-key="saved-1"][data-card="default"]').click();
  assert.equal(defaults.study_certificate, 1);
  await page.locator('[data-open="saved-1"]').first().click();
  await page.locator('[data-panel="layers"]').click();
  await page.screenshot({
    path: "artifacts/certificate-editor.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-tool="text"]').click();
  assert(await page.locator("#tool-panel").isVisible());
  await page.screenshot({
    path: "artifacts/certificate-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      result: "passed",
      templates: keys.length,
      saves,
      exports: 12,
      errors,
    }),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
