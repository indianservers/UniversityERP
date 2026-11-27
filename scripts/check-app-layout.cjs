const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const failures = [],
    checks = [];
  fs.mkdirSync("output/app-layout", { recursive: true });
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname !== "127.0.0.1")
      return route.fulfill({ status: 204, body: "" });
    if (u.pathname.startsWith("/api/"))
      return route.fulfill({ json: { status: "success", data: [] } });
    if (
      /\.(?:m?js)(?:\?|$)/.test(u.pathname) &&
      !u.pathname.endsWith("/common/page-layout.js") &&
      !u.pathname.startsWith("/node_modules/") &&
      !u.pathname.startsWith("/@")
    )
      return route.fulfill({ contentType: "application/javascript", body: "" });
    return route.continue();
  });
  const excluded = new Set([
    "Login.html",
    "ParentLogin.html",
    "Install.html",
    "Reinstall.html",
    "CollegeSignup.html",
    "CollegeApprovals.html",
    "SignupStatus.html",
    "SignupTerms.html",
    "CertificateVerify.html",
  ]);
  const pages = fs
    .readdirSync("frontend")
    .filter(
      (n) =>
        n.endsWith(".html") &&
        !n.startsWith(".") &&
        !n.includes(".backup-") &&
        !excluded.has(n),
    );
  for (const [i, name] of pages.entries()) {
    await page.goto("http://127.0.0.1:5173/" + name, {
      waitUntil: "networkidle",
    });
    await page.waitForSelector("#app-page-header");
    const result = await page.evaluate(() => {
      const header = document.getElementById("app-page-header"),
        back = document.getElementById("app-back-dashboard"),
        logo = header.querySelector(".app-dashboard-logo"),
        r = header.getBoundingClientRect(),
        b = back.getBoundingClientRect();
      return {
        headerCount: document.querySelectorAll("#app-page-header").length,
        visible: !!r.height,
        back: back.getAttribute("href"),
        logo: logo.getAttribute("href"),
        backRight: innerWidth - b.right,
        headerLeft: r.left,
        headerWidth: r.width,
        sideMenus: [
          ...document.querySelectorAll("[data-app-side-menu]"),
        ].filter((n) => getComputedStyle(n).display !== "none").length,
        paddingLeft: getComputedStyle(document.body).paddingLeft,
        overflow: document.documentElement.scrollWidth - innerWidth,
        railGaps: [
          ...document.querySelectorAll(
            "body>.page,body>main,.admin-container,.fee-workspace>.page,#ma-main,#ai3d-main,#fi-main,.cem-shell,body>#app>.main,body>.top-nav",
          ),
        ]
          .filter(
            (n) =>
              n.getBoundingClientRect().height &&
              getComputedStyle(n).display !== "none",
          )
          .map((n) => {
            const r = n.getBoundingClientRect(),
              c = getComputedStyle(n);
            return {
              selector: n.tagName + "." + n.className,
              left: r.left,
              right: innerWidth - r.right,
              paddingLeft: c.paddingLeft,
              paddingRight: c.paddingRight,
            };
          })
          .filter(
            (r) =>
              Math.abs(r.left - r.right) > 110 ||
              parseFloat(r.paddingLeft) - parseFloat(r.paddingRight) > 110,
          ),
      };
    });
    const expectedDashboard = new URL(page.url()).pathname.includes("/parent/")
      ? "ParentDashboard.html"
      : "index.html";
    const good =
      result.headerCount === 1 &&
      result.visible &&
      result.back === expectedDashboard &&
      result.logo === expectedDashboard &&
      result.backRight >= 0 &&
      result.backRight < 50 &&
      result.sideMenus === 0 &&
      parseFloat(result.paddingLeft) === 0 &&
      result.railGaps.length === 0;
    if (!good) failures.push({ page: name, ...result });
    checks.push({ page: name, ...result });
    if ((i + 1) % 20 === 0) console.log("Checked", i + 1, "pages");
    if (
      [
        "StudentDetailedView.html",
        "Administration.html",
        "FeeMastering.html",
        "MarksAnalysis.html",
        "Inventory.html",
        "SearchStudent.html",
      ].includes(name)
    )
      await page.screenshot({
        path: "output/app-layout/" + name.replace(".html", "-desktop.png"),
        fullPage: false,
      });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of [
    "StudentDetailedView.html",
    "Administration.html",
    "FeeMastering.html",
    "MarksAnalysis.html",
    "Inventory.html",
    "SearchStudent.html",
    "addStudent.html",
    "FeePayment.html",
  ]) {
    await page.goto("http://127.0.0.1:5173/" + name, {
      waitUntil: "networkidle",
    });
    const r = await page.locator("#app-back-dashboard").boundingBox();
    if (!r || r.x < 0 || r.x + r.width > 391)
      failures.push({
        page: name,
        mobile: "dashboard action outside viewport",
        r,
      });
    await page.screenshot({
      path: "output/app-layout/" + name.replace(".html", "-mobile.png"),
      fullPage: false,
    });
  }
  fs.writeFileSync(
    "output/app-layout/layout-audit.json",
    JSON.stringify({ pages: checks, failures }, null, 2),
  );
  await browser.close();
  console.log(
    JSON.stringify({ pages: pages.length, mobilePages: 8, failures }, null, 2),
  );
  assert.equal(failures.length, 0, "shared navigation layout failures");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
