const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const output = path.resolve("output/pdf");
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1580, height: 1040 },
      acceptDownloads: true,
    });
    await context.addInitScript(() => {
      window.__printCalls = 0;
      window.print = () => {
        window.__printCalls++;
      };
    });
    const page = await context.newPage(),
      errors = [];
    context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("about:blank");
    const images = await page.evaluate(() => {
      function make(w, h, kind) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d");
        x.fillStyle = "#153b71";
        x.fillRect(0, 0, w, h);
        x.fillStyle = "#e7b844";
        x.fillRect(8, 8, w - 16, h - 16);
        x.fillStyle = "#167f65";
        x.fillRect(w / 2, 12, w / 2 - 12, h - 24);
        x.fillStyle = "#fff";
        x.font = "bold 15px Arial";
        x.fillText(kind, 14, h / 2 + 6);
        return c.toDataURL("image/png");
      }
      return { logo: make(120, 120, "QA"), photo: make(128, 80, "SAMPLE") };
    });
    const profile = {
      school_name: "SAMPLE SCHOOL - PRINT QA",
      sub_line: "SAMPLE - NOT A VALID CERTIFICATE",
      address_line1: "Test address for A4 layout verification",
      contact_info: "Test contact line",
      logo_base64: images.logo.split(",")[1],
      signature_center: "Test Signatory",
    };
    const students = [
      {
        Stud_ID: "QA-1",
        Stud_Name: "Sample Student One",
        Father_Name: "Sample Parent One",
        Course: "X",
        Section: "A",
        AdmnNo: "QA001",
      },
      {
        Stud_ID: "QA-2",
        Stud_Name:
          "Sample Student With A Very Long Name For Wrapping Verification",
        Father_Name: "Sample Parent Two",
        Course: "X",
        Section: "A",
        AdmnNo: "QA002",
      },
      {
        Stud_ID: "QA-3",
        Stud_Name: "Sample Student Three",
        Father_Name: "Sample Parent Three",
        Course: "X",
        Section: "A",
        AdmnNo: "QA003",
      },
      {
        Stud_ID: "QA-4",
        Stud_Name: "Incomplete Sample",
        Course: "",
        AdmnNo: "",
      },
    ];
    const templates = [],
      records = new Map(),
      attempts = new Map();
    let transientFailure = true;
    await context.route("**/api/**", async (route) => {
      const url = new URL(route.request().url()),
        p = url.pathname,
        method = route.request().method();
      let body = { status: "success" };
      if (p.endsWith("/auth/verify"))
        body = { username: "print-qa", role: "admin" };
      else if (p.endsWith("/school/info")) body = { name: profile.school_name };
      else if (p.endsWith("/admin/school-profile")) body = { data: profile };
      else if (p.includes("/admin/templates/certificates")) {
        if (method === "POST" || method === "PUT") {
          const payload = route.request().postDataJSON(),
            id =
              method === "POST"
                ? templates.length + 1
                : Number(p.split("/").at(-1));
          body = { data: { ...payload, id } };
          templates[id - 1] = body.data;
        } else body = { data: templates.filter(Boolean) };
      } else if (p.endsWith("/transfer-certificate/students"))
        body = { students };
      else if (p.endsWith("/student-certificates/issue")) {
        const payload = route.request().postDataJSON();
        attempts.set(payload.stud_id, (attempts.get(payload.stud_id) || 0) + 1);
        if (payload.stud_id === "QA-2" && transientFailure) {
          transientFailure = false;
          await route.fulfill({
            status: 503,
            json: { detail: "Temporary QA failure" },
          });
          return;
        }
        if (!records.has(payload.request_id)) {
          const student = students.find((s) => s.Stud_ID === payload.stud_id),
            id = "SAMPLE-QA-" + student.Stud_ID;
          records.set(payload.request_id, {
            certificate_id: id,
            design_document: payload.design_document,
            merged_data: {
              name: student.Stud_Name,
              father_name: student.Father_Name,
              mother_name: "",
              admission_no: student.AdmnNo,
              course: student.Course,
              section: student.Section,
              academic_year: payload.academic_year,
              school_name: profile.school_name,
              issue_date: payload.issue_date,
              principal_designation: "Test Signatory",
              certificate_no: id,
              certificate_number: id,
              purpose: "",
              place_of_issue: "",
            },
          });
        }
        body = records.get(payload.request_id);
      }
      await route.fulfill({ json: body });
    });
    async function saveDownload(action, file) {
      const waiting = page.waitForEvent("download", { timeout: 60000 });
      await page.locator(`[data-action="${action}"]`).click();
      await (await waiting).saveAs(path.join(output, file));
    }
    async function printToPdf(action, file) {
      const waiting = context.waitForEvent("page");
      await page.locator(`[data-action="${action}"]`).click();
      const popup = await waiting;
      await popup.waitForFunction(
        () => document.documentElement.dataset.printReady === "true",
        { timeout: 60000 },
      );
      assert.equal(
        await popup.evaluate(() => window.__printCalls),
        1,
        "Browser print invoked",
      );
      assert.equal(
        await popup.locator(".certificate-sheet").count(),
        Number(
          (await popup.locator(".print-tools span").textContent()).match(
            /^\d+/,
          )[0],
        ),
      );
      await popup.emulateMedia({ media: "print" });
      assert.equal(
        await popup.locator(".print-tools").isVisible(),
        false,
        "Toolbars excluded from print",
      );
      await popup.pdf({
        path: path.join(output, file),
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
      });
      await popup.close();
    }
    await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
    await page.waitForSelector(".template-card");
    await page
      .locator('[data-open="builtin-study-elegant-border"]')
      .first()
      .click();
    await page.locator('[data-tool="uploads"]').click();
    await page
      .locator("#asset-upload")
      .setInputFiles({
        name: "sample-photo.png",
        mimeType: "image/png",
        buffer: Buffer.from(images.photo.split(",")[1], "base64"),
      });
    await page.waitForSelector('[data-prop="left"]');
    await page.locator('[data-prop="left"]').fill("430");
    await page.locator('[data-prop="left"]').dispatchEvent("change");
    await page.locator('[data-prop="top"]').fill("550");
    await page.locator('[data-prop="top"]').dispatchEvent("change");
    await page.locator('[data-tool="text"]').click();
    await page.locator('[data-action="heading"]').click();
    await page.locator("#font-size").fill("16");
    await page.locator("#font-size").dispatchEvent("change");
    for (const [prop, value] of [
      ["left", "700"],
      ["top", "570"],
      ["width", "260"],
    ]) {
      await page.locator(`[data-prop="${prop}"]`).fill(value);
      await page.locator(`[data-prop="${prop}"]`).dispatchEvent("change");
    }
    const box = await page.locator(".upper-canvas").boundingBox(),
      scale = box.width / 1123;
    await page.mouse.dblclick(box.x + 820 * scale, box.y + 581 * scale);
    await page.keyboard.press("Control+a");
    await page.keyboard.type("SAMPLE - inspection complete");
    await page.keyboard.press("Escape");
    await page.locator('[data-action="save"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#save-state").textContent === "Saved to school",
    );
    const saved = templates[0];
    const encoded = saved.body_html.match(
        /^<!--CERTIFICATE_STUDIO_V1:([^>]+)-->/,
      )[1],
      design = JSON.parse(Buffer.from(encoded, "base64").toString());
    assert(
      JSON.stringify(design).includes("SAMPLE - inspection complete"),
      "Custom text saved",
    );
    assert(
      design.pages[0].objects.filter((o) => o.type === "Image").length >= 2,
      "School logo and uploaded image saved",
    );
    await page.locator('[data-tab="preview"]').click();
    await page.locator("#academic-year").fill("2026-27");
    await page.locator("#academic-year").dispatchEvent("change");
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-action="load-students"]').disabled,
    );
    await page.locator("#select-all").check();
    assert.match(
      await page.locator("#validation-summary").textContent(),
      /4 selected · 3 ready · 1 need review/,
    );
    await page.locator("#output-layout").selectOption("full");
    await saveDownload("export", "certificate-full-a4-color.pdf");
    await page.locator("#output-layout").selectOption("half");
    await saveDownload("export", "certificate-half-a4-color.pdf");
    await printToPdf("print", "certificate-half-a4-print.pdf");
    await page.locator("#output-layout").selectOption("two-up");
    await saveDownload("issue", "certificate-bulk-partial.pdf");
    assert.equal(records.size, 2);
    assert.match(
      await page.locator("#issue-progress").textContent(),
      /2 generated · 1 failed · 1 skipped/,
    );
    await saveDownload("issue", "certificate-bulk-color-two-up.pdf");
    assert.equal(records.size, 3);
    assert.equal(attempts.get("QA-1"), 1);
    assert.equal(attempts.get("QA-2"), 2);
    assert.equal(attempts.get("QA-3"), 1);
    assert(!attempts.has("QA-4"));
    assert.match(
      await page.locator("#issue-progress").textContent(),
      /3 generated · 0 failed · 1 skipped/,
    );
    await printToPdf("print-batch", "certificate-bulk-color-print.pdf");
    await page.locator("#output-color").selectOption("bw");
    await saveDownload("export-batch", "certificate-bulk-bw-two-up.pdf");
    await printToPdf("print-batch", "certificate-bulk-bw-print.pdf");
    await page.locator("#output-color").selectOption("color");
    await page.locator("#output-layout").selectOption("duplicate");
    await saveDownload("export", "certificate-original-duplicate.pdf");
    await page.locator("#output-layout").selectOption("two-up");
    await page.locator("#export-format").selectOption("png");
    await saveDownload("export", "certificate-color-two-up.png");
    await page.locator("#skip-incomplete").uncheck();
    await page.locator('[data-action="export-selected"]').click();
    assert.match(await page.locator("#toast").textContent(), /incomplete/);
    await page.locator("#skip-incomplete").check();
    await page.locator("#export-format").selectOption("pdf");
    await saveDownload("export-selected", "certificate-selected-previews.pdf");
    assert.equal(records.size, 3, "Preview output does not issue records");
    await page.locator('[data-tab="templates"]').click();
    await page
      .locator('[data-open="builtin-bonafide-modern-minimal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    await page.locator("#output-layout").selectOption("full");
    await saveDownload("export", "certificate-modern-color.pdf");
    await page.locator('[data-tab="templates"]').click();
    await page
      .locator('[data-open="builtin-transfer-classic-formal"]')
      .first()
      .click();
    await page.locator('[data-tab="preview"]').click();
    Object.assign(students[0], {
      DOB: "2010-06-14",
      Doj: "2018-06-10",
      Date_Of_Leaving: "2026-03-31",
    });
    await page.locator('[data-action="load-students"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-action="load-students"]').disabled,
    );
    await page.locator("#conduct").selectOption("Good");
    await page.locator("#reason-for-leaving").fill("Sample reason");
    await page.locator("#output-layout").selectOption("full");
    await saveDownload("export", "certificate-portrait-full-a4.pdf");
    await page.locator("#output-layout").selectOption("half");
    await saveDownload("export", "certificate-portrait-half-a4.pdf");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(output, "verification.json"),
      JSON.stringify(
        {
          result: "passed",
          issuedSampleRecords: records.size,
          attempts: Object.fromEntries(attempts),
          pdfs: fs.readdirSync(output).filter((f) => f.endsWith(".pdf")),
          errors,
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({
        result: "passed",
        issuedSampleRecords: records.size,
        partialFailureRetried: true,
        printCalls: 3,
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
