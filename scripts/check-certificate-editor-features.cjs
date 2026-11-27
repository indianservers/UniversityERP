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
        acceptDownloads: true,
      }),
      errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.stack);
    });
    let templates = [],
      configuredLogo = "";
    await page.route("**/api/**", async (route) => {
      const p = new URL(route.request().url()).pathname,
        m = route.request().method();
      let body = { status: "success" };
      if (p.endsWith("/auth/verify"))
        body = { username: "canvas-qa", role: "admin" };
      else if (p.endsWith("/school/info"))
        body = { name: "Canvas Test School" };
      else if (p.endsWith("/admin/school-profile"))
        body = {
          data: {
            school_name: "Canvas Test School",
            signature_center: "Principal",
            logo_base64: configuredLogo,
          },
        };
      else if (p.includes("/admin/templates/certificates")) {
        if (m === "POST" || m === "PUT") {
          const data = route.request().postDataJSON(),
            id =
              m === "POST" ? templates.length + 1 : Number(p.split("/").at(-1));
          body = { data: { ...data, id } };
          templates[id - 1] = body.data;
        } else body = { data: templates.filter(Boolean) };
      }
      await route.fulfill({ json: body });
    });
    await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
    await page.waitForSelector(".template-card");
    await page.locator('[data-action="new"]').click();
    async function doc() {
      await page.locator('[data-tool="templates"]').click();
      const next = page.waitForEvent("download");
      await page.locator('[data-action="export-design"]').click();
      return JSON.parse(fs.readFileSync(await (await next).path(), "utf8"));
    }
    async function prop(name, value) {
      const input = page.locator(`[data-prop="${name}"]`);
      await input.fill(String(value));
      await input.dispatchEvent("change");
    }
    async function point(x, y) {
      const box = await page.locator(".upper-canvas").boundingBox(),
        d = await page
          .locator('[data-studio="portrait"]')
          .getAttribute("aria-pressed");
      const width = d === "true" ? 794 : 1123;
      return {
        x: box.x + (x * box.width) / width,
        y: box.y + (y * box.width) / width,
      };
    }
    async function click(x, y, extend = false) {
      if (!extend) {
        const blank = await point(1100, 770);
        await page.mouse.click(blank.x, blank.y);
      }
      const p = await point(x, y);
      await page.mouse.click(p.x, p.y);
    }
    async function studio(name) {
      await page.locator(`[data-studio="${name}"]`).first().click();
    }
    const positions = [
      [100, 170],
      [380, 330],
      [800, 470],
    ];
    for (const [x, y] of positions) {
      await page.locator('[data-tool="elements"]').click();
      await page.locator('[data-action="rectangle"]').click();
      await prop("left", x);
      await prop("top", y);
    }
    await doc();
    // 5. Multi-selection alignment and equal spacing.
    await click(225, 220);
    await page.keyboard.down("Shift");
    await click(505, 380, true);
    await click(925, 520, true);
    await page.keyboard.up("Shift");
    await studio("align-top");
    await studio("distribute-x");
    let design = await doc();
    assert(design.pages[0].objects.every((o) => Math.abs(o.top - 170) < 0.1));
    assert(
      Math.abs(design.pages[0].objects[1].left - 450) < 1,
      "Equal horizontal spacing",
    );
    // 6. Copy / paste style, without changing positions.
    await click(225, 220);
    await page.locator("#fill-color").fill("#ef4444");
    await page.locator("#fill-color").dispatchEvent("change");
    await page.locator('.design-tools [data-studio="copy-style"]').click();
    await click(575, 220);
    await page.locator('.design-tools [data-studio="paste-style"]').click();
    design = await doc();
    assert.equal(design.pages[0].objects[1].fill, "#ef4444");
    assert.equal(design.pages[0].objects[1].left, 450);
    // 7. Exact physical sizing, aspect lock, and both flip directions.
    const ratio =
      Number(await page.locator("#studio-object-width").inputValue()) /
      Number(await page.locator("#studio-object-height").inputValue());
    await page.locator("#studio-object-width").fill("80");
    await page.locator("#studio-object-width").dispatchEvent("change");
    assert(
      Math.abs(
        Number(await page.locator("#studio-object-width").inputValue()) - 80,
      ) < 0.15,
    );
    assert(
      Math.abs(
        Number(await page.locator("#studio-object-width").inputValue()) /
          Number(await page.locator("#studio-object-height").inputValue()) -
          ratio,
      ) < 0.03,
    );
    await studio("flip-x");
    await studio("flip-y");
    design = await doc();
    assert(
      design.pages[0].objects[1].flipX && design.pages[0].objects[1].flipY,
    );
    const beforeOrientation = structuredClone(design);
    // 1. Vertical/horizontal whole-document conversion, reversible and undoable.
    await studio("portrait");
    design = await doc();
    assert.deepEqual([design.width, design.height], [794, 1123]);
    assert.equal(design.pages[0].objects.length, 3);
    await studio("landscape");
    design = await doc();
    assert(
      Math.abs(
        design.pages[0].objects[1].scaleX -
          beforeOrientation.pages[0].objects[1].scaleX,
      ) < 0.001,
    );
    await page.keyboard.press("Control+z");
    assert.equal(
      await page
        .locator('[data-studio="portrait"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.keyboard.press("Control+Shift+z");
    assert.equal(
      await page
        .locator('[data-studio="landscape"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    // 3. Editor-only grid, mm rulers and margin overlays.
    await page.locator("#studio-grid").check();
    await page.locator("#studio-grid-size").selectOption("10");
    assert(await page.locator(".studio-ruler-h").isVisible());
    assert(await page.locator(".editor-guide-overlay").isVisible());
    design = await doc();
    assert.equal(
      design.pages[0].objects.length,
      3,
      "Guides never become certificate elements",
    );
    // 4. Drag to the edge of another object, with live snapping indicators.
    const rect = design.pages[0].objects[1],
      edge = rect.left + (rect.width + rect.strokeWidth) * rect.scaleX,
      start = await point(925, 220),
      end = await point(edge + 3 + 125, 223);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 14 });
    const guidePixels = await page
      .locator(".editor-guide-overlay")
      .evaluate((canvas) => {
        const data = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (
            data[i] > 170 &&
            data[i + 1] < 100 &&
            data[i + 2] > 150 &&
            data[i + 3] > 100
          )
            count++;
        return count;
      });
    assert(guidePixels > 20, "Live snapping lines appear");
    await page.mouse.up();
    design = await doc();
    assert(
      Math.abs(design.pages[0].objects[2].left - edge) < 2,
      "Object edge snapped",
    );
    // 2. Free panning at fit zoom, hand keyboard shortcut and pointer-centered zoom.
    await page.locator('[data-action="fit"]').click();
    const prior = await page
      .locator("#canvas-scroll")
      .evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
    await studio("hand");
    const canvasBox = await page.locator(".upper-canvas").boundingBox();
    await page.mouse.move(canvasBox.x + 180, canvasBox.y + 180);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + 250, canvasBox.y + 225, { steps: 8 });
    await page.mouse.up();
    const panned = await page
      .locator("#canvas-scroll")
      .evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop }));
    assert(
      Math.abs(panned.left - prior.left) > 40,
      "Canvas pans without moving objects",
    );
    await page.keyboard.press("v");
    await page.locator('[data-action="fit"]').click();
    const boxBefore = await page.locator(".upper-canvas").boundingBox(),
      cursor = {
        x: boxBefore.x + boxBefore.width * 0.6,
        y: boxBefore.y + boxBefore.height * 0.55,
      },
      sceneBefore = {
        x: (cursor.x - boxBefore.x) / (boxBefore.width / 1123),
        y: (cursor.y - boxBefore.y) / (boxBefore.width / 1123),
      };
    await page.mouse.move(cursor.x, cursor.y);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Control");
    await page.waitForTimeout(150);
    const boxAfter = await page.locator(".upper-canvas").boundingBox();
    assert(boxAfter.width > boxBefore.width);
    assert(
      Math.abs(
        (cursor.x - boxAfter.x) / (boxAfter.width / 1123) - sceneBefore.x,
      ) < 2,
      "Pointer-centered X zoom",
    );
    assert(
      Math.abs(
        (cursor.y - boxAfter.y) / (boxAfter.width / 1123) - sceneBefore.y,
      ) < 2,
      "Pointer-centered Y zoom",
    );
    await page.locator('[data-action="fit"]').click();
    // 8. Visual non-destructive crop, reset, cancel and undo.
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 400;
      c.height = 240;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#226c9c";
      ctx.fillRect(0, 0, 400, 240);
      ctx.fillStyle = "#eebc35";
      ctx.fillRect(200, 0, 200, 240);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page
      .locator("#asset-upload")
      .setInputFiles({
        name: "crop-test.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
    await prop("left", 70);
    await prop("top", 530);
    await page.locator('[data-tool="uploads"]').click();
    await page.locator('[data-action="crop"]').first().click();
    await page.waitForSelector("#studio-crop-dialog[open]");
    await page.locator("#crop-ratio").selectOption("1");
    const region = await page.locator("#crop-selection").boundingBox();
    await page.mouse.move(
      region.x + region.width / 2,
      region.y + region.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      region.x + region.width / 2 + 40,
      region.y + region.height / 2,
      { steps: 5 },
    );
    await page.mouse.up();
    await studio("crop-apply");
    design = await doc();
    let image = design.pages[0].objects.find((o) => o.type === "Image");
    assert(image.cropX > 0);
    assert(Math.abs(image.width - image.height) < 1);
    assert.equal(
      image.src,
      "data:image/png;base64," + png,
      "Original source retained",
    );
    await page.keyboard.press("Control+z");
    design = await doc();
    image = design.pages[0].objects.find((o) => o.type === "Image");
    assert.equal(image.width, 400);
    assert.equal(image.cropX, 0);
    // 9. Three actual page thumbnails, reorder and undo.
    await page.locator('[data-action="add-page"]').click();
    await page.locator('[data-tool="elements"]').click();
    await page.locator('[data-action="circle"]').click();
    await page.locator('[data-action="add-page"]').click();
    await page.locator('[data-tool="text"]').click();
    await page.locator('[data-action="paragraph"]').click();
    await studio("pages");
    await page.waitForFunction(
      () => document.querySelectorAll(".page-thumbnail").length === 3,
    );
    await page
      .locator('[data-studio-page="2"]')
      .dragTo(page.locator('[data-studio-page="0"]'));
    await page.waitForFunction(
      () => document.querySelector("#page-select").value === "0",
    );
    design = await doc();
    assert.equal(design.pages[0].objects[0].type, "Textbox");
    assert.equal(design.pages[2].objects[0].type, "Circle");
    await page.keyboard.press("Control+z");
    design = await doc();
    assert.equal(design.pages[1].objects[0].type, "Circle");
    assert.equal(design.pages[2].objects[0].type, "Textbox");
    // 10. Context menu plus multi-object copy/paste and persistence.
    const text = await point(560, 382);
    await page.mouse.click(text.x, text.y, { button: "right" });
    await page.waitForSelector(".studio-context-menu:not([hidden])");
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await page.evaluate(() => document.activeElement.textContent),
      "Paste objects",
    );
    await page
      .locator('.studio-context-menu [data-studio="duplicate"]')
      .click();
    design = await doc();
    assert.equal(design.pages[2].objects.length, 2);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    design = await doc();
    assert.equal(
      design.pages[2].objects.length,
      4,
      "Multi-selection paste keeps editable objects",
    );
    await page.keyboard.press("Control+a");
    await page.locator('[data-action="lock"]').first().click();
    design = await doc();
    assert(
      design.pages[2].objects.every(
        (o) => o.lockMovementX && o.lockScalingX && o.lockRotation,
      ),
      "Multi-object locks persist",
    );
    await page.locator('[data-action="lock"]').first().click();
    await page.locator('[data-action="save"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#save-state").textContent === "Saved to school",
    );
    await page.screenshot({
      path: "artifacts/certificate-canva-workspace.png",
      fullPage: true,
    });
    await page.reload();
    await page.waitForSelector('[data-open="saved-1"]');
    await page.locator('[data-open="saved-1"]').first().click();
    design = await doc();
    assert.equal(design.pages.length, 3);
    assert.equal(design.pages[2].objects.length, 4);
    await page.locator('[data-tab="templates"]').click();
    await page
      .locator('[data-open="builtin-study-classic-formal"]')
      .first()
      .click();
    await studio("portrait");
    const branded = await doc(),
      logoBefore = branded.pages[0].objects.find((o) =>
        o.binding?.startsWith("logo"),
      ),
      logoWidth = logoBefore.width * logoBefore.scaleX;
    await page.locator('[data-action="save"]').click();
    await page.waitForFunction(
      () =>
        document.querySelector("#save-state").textContent === "Saved to school",
    );
    configuredLogo = png;
    await page.reload();
    await page.waitForSelector('[data-open="saved-2"]');
    await page.locator('[data-open="saved-2"]').first().click();
    const reopened = await doc(),
      logoAfter = reopened.pages[0].objects.find((o) => o.binding === "logo");
    assert.equal(reopened.width, 794);
    assert(
      logoAfter && logoAfter.type === "Image",
      "Configured logo replaces the fallback",
    );
    assert(
      Math.abs(logoAfter.width * logoAfter.scaleX - logoWidth) < 1,
      "Linked branding preserves portrait dimensions",
    );
    await page.screenshot({
      path: "artifacts/certificate-portrait-workspace.png",
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        result: "passed",
        features: 10,
        pages: 3,
        orientations: ["portrait", "landscape"],
        saveReload: true,
        errors,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
