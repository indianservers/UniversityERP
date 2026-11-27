const {
  chromium,
} = require("C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json: { data: [], username: "template-build", role: "admin" },
    }),
  );
  await page.goto("http://127.0.0.1:5174/CertificateTemplates.html");
  const rows = await page.evaluate(async () => {
    const { createBuiltinTemplates, normalizeBranding } =
      await import("/certificate-builtins.js");
    const rows = await createBuiltinTemplates(normalizeBranding({}));
    return rows.map((t) => ({
      builtin_key: t.builtin_key,
      builtin_version: t.builtin_version,
      template_name: t.template_name,
      certificate_type: t.certificate_type,
      orientation: t.orientation,
      page_size: t.page_size,
      doc: t.doc,
      svg: t.svg,
    }));
  });
  fs.writeFileSync(
    "backend/certificate_builtin_designs.json",
    JSON.stringify(rows),
  );
  console.log(
    "Generated " + rows.length + " versioned editable built-in designs",
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
