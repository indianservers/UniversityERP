// Audits rendered header identity with isolated API fixtures; no live data is written.
const fs = require("fs"),
  path = require("path"),
  http = require("http");
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright",
);
const root = path.resolve("frontend/dist"),
  out = process.env.HEADER_AUDIT_SITES
    ? "artifacts/header-branding-production"
    : "artifacts/header-branding";
fs.mkdirSync(out, { recursive: true });
function collect(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (
      e.name.startsWith(".") ||
      ["dist", "node_modules", "vendor"].includes(e.name)
    )
      return [];
    const f = path.join(dir, e.name);
    return e.isDirectory()
      ? collect(f)
      : e.name.endsWith(".html") && !e.name.includes(".backup")
        ? [path.relative("frontend", f).replaceAll("\\", "/")]
        : [];
  });
}
const pages = collect("frontend").filter(
  (name) =>
    !process.env.HEADER_AUDIT_PAGES ||
    process.env.HEADER_AUDIT_PAGES.split(",").includes(name),
);
const sites = process.env.HEADER_AUDIT_SITES
  ? JSON.parse(fs.readFileSync(process.env.HEADER_AUDIT_SITES, "utf8"))
  : [{ host: "127.0.0.1:4191", name: "AUDIT SCHOOL" }];
const totalChecks = sites.length * pages.length * 2;
const publicPages = new Set([
  "login.html",
  "parentlogin.html",
  "install.html",
  "reinstall.html",
  "collegesignup.html",
  "collegeapprovals.html",
  "signupstatus.html",
  "signupterms.html",
  "certificateverify.html",
  "companyadmin.html",
]);
function expectsSharedHeader(name) {
  if (
    name.startsWith("client-pages/") ||
    name.startsWith("platform/") ||
    publicPages.has(path.basename(name).toLowerCase())
  )
    return false;
  return !/data-public-page\s*=\s*["']true["']/i.test(
    fs.readFileSync(path.join("frontend", name), "utf8"),
  );
}
const brands =
  ".erp-home-brand,.simple-brand,.hp2-brand,.cw-school-brand,.erp-topmenu__brand-row,.erp-school-frame__brand,.bs-brand,.wfd-brand,.wa-brand,.aas-brand,.ma-brand,.brand:has(.brand-name,#school,#homeBrandName,.school-name,[data-school-name]),.erp-page-brand,.workspace-brand,.fee-school-brand,.fee-brand,.erp-brand,.settings-brand";
const profile = {
  status: "success",
  name: "AUDIT SCHOOL",
  school_name: "AUDIT SCHOOL",
  logo_url:
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="blue"/></svg>',
    ),
};
const server = http.createServer((req, res) => {
  let p = path.join(
    root,
    decodeURIComponent(new URL(req.url, "http://localhost").pathname),
  );
  if (
    !p.startsWith(root) ||
    !fs.existsSync(p) ||
    fs.statSync(p).isDirectory()
  ) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader(
    "content-type",
    p.endsWith(".html")
      ? "text/html"
      : p.endsWith(".js")
        ? "application/javascript"
        : p.endsWith(".css")
          ? "text/css"
          : p.endsWith(".svg")
            ? "image/svg+xml"
            : p.endsWith(".json")
              ? "application/json"
              : "application/octet-stream",
  );
  fs.createReadStream(p).pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(4191, "127.0.0.1", r));
  const browser = await chromium.launch();
  let queue = sites.flatMap((site) =>
      pages.flatMap((name) =>
        [1440, 390].map((width) => ({ name, width, site })),
      ),
    ),
    results = [];
  try {
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (queue.length) {
          const { name, width, site } = queue.shift(),
            page = await browser.newPage({ viewport: { width, height: 1000 } });
          const schoolProfile = {
            ...profile,
            name: site.name,
            school_name: site.name,
          };
          let errors = [];
          page.on("pageerror", (e) => errors.push(e.message));
          await page.route("**/*", (route) => {
            const u = new URL(route.request().url());
            if (u.host !== site.host)
              return route.fulfill({ status: 204, body: "" });
            if (!u.pathname.startsWith("/api/")) {
              // Production HTML is fetched from the live host. Identical, checksum-verified
              // release assets can be reused locally to avoid repeatedly downloading vendors.
              if (
                process.env.HEADER_AUDIT_SITES &&
                route.request().resourceType() !== "document"
              ) {
                const asset = path.join(root, decodeURIComponent(u.pathname));
                if (
                  asset.startsWith(root + path.sep) &&
                  fs.existsSync(asset) &&
                  fs.statSync(asset).isFile()
                ) {
                  const contentType = asset.endsWith(".js")
                    ? "application/javascript"
                    : asset.endsWith(".css")
                      ? "text/css"
                      : asset.endsWith(".svg")
                        ? "image/svg+xml"
                        : "application/octet-stream";
                  return route.fulfill({
                    contentType,
                    body: fs.readFileSync(asset),
                  });
                }
              }
              return route.continue();
            }
            if (
              u.pathname.endsWith("/school/info") ||
              u.pathname.includes("school-profile") ||
              u.pathname.endsWith("school_profile")
            )
              return route.fulfill({ json: schoolProfile });
            if (
              u.pathname.endsWith("/auth/verify") ||
              u.pathname.endsWith("/auth/parent/verify")
            )
              return route.fulfill({
                json: {
                  status: "success",
                  role: u.pathname.includes("/parent/") ? "parent" : "admin",
                  username: "audit",
                  expires: Math.floor(Date.now() / 1000) + 3600,
                },
              });
            if (u.pathname.endsWith("/setup/status"))
              return route.fulfill({
                json: {
                  installed: true,
                  tenant_installed: true,
                  status: "success",
                },
              });
            if (u.pathname.endsWith("/setup-readiness"))
              return route.fulfill({
                json: { status: "success", data: { ready: true } },
              });
            return route.fulfill({
              json: { status: "success", data: [], academic_year: "2026-2027" },
            });
          });
          try {
            const origin = site.host.startsWith("127.0.0.1:")
              ? "http://"
              : "https://";
            const response = await page.goto(origin + site.host + "/" + name, {
              waitUntil: "domcontentloaded",
              timeout: 20000,
            });
            await page.waitForTimeout(650);
            if (name === "FeePayment.html") {
              await page.evaluate(() => {
                const preview = document.createElement("article");
                preview.className = "receipt-preview";
                preview.innerHTML =
                  '<header><div class="erp-home-brand" id="audit-print-brand">Printed school identity</div></header>';
                document.body.append(preview);
              });
              await page.waitForTimeout(100);
            }
            const result = await page.evaluate((brands) => {
              const visible = (n) => {
                if (!n.getClientRects().length) return false;
                for (let p = n; p; p = p.parentElement) {
                  const c = getComputedStyle(p);
                  if (c.display === "none" || c.visibility === "hidden")
                    return false;
                }
                return true;
              };
              const nodes = [...document.querySelectorAll(brands)].filter(
                (n) =>
                  visible(n) &&
                  !n.closest(
                    "#app-page-header,dialog,.modal,.print-only,[data-app-side-menu],.receipt-preview,.certificate-preview",
                  ) &&
                  n.closest(
                    "header,aside,.erp-page-topbar,.erp-school-frame,.top-nav,.bs-topbar,.fee-topbar,.simple-topbar,.topbar,.side-nav",
                  ),
              );
              const top = nodes.filter(
                (n) => !nodes.some((p) => p !== n && p.contains(n)),
              );
              return {
                sharedHeaders:
                  document.querySelectorAll("#app-page-header").length,
                sharedLogos: document.querySelectorAll(
                  "#app-page-header .app-logo-mark",
                ).length,
                brandImages: document.querySelectorAll(
                  "[data-app-dashboard-logo] img",
                ).length,
                schoolName: document.querySelector("[data-app-school-name]")
                  ?.textContent,
                legacy: top.map((n) => ({
                  tag: n.tagName,
                  id: n.id,
                  cls: n.className,
                  text: n.textContent.trim().slice(0, 120),
                })),
                nested: document.querySelectorAll(
                  "[data-app-dashboard-logo] .erp-home-brand",
                ).length,
                printIdentityPreserved:
                  !document.getElementById("audit-print-brand") ||
                  visible(document.getElementById("audit-print-brand")),
                feeReminderPreserved:
                  !document.getElementById("btn-whatsapp-fee-reminder") ||
                  visible(document.getElementById("btn-whatsapp-fee-reminder")),
              };
            }, brands);
            results.push({
              host: site.host,
              page: name,
              width,
              expectedHeaders: expectsSharedHeader(name) ? 1 : 0,
              status: response.status(),
              url: page.url(),
              ...result,
              errors,
            });
            if (result.legacy.length || result.nested)
              await page.screenshot({
                path:
                  out +
                  "/audit-" +
                  name.replaceAll("/", "_") +
                  "-" +
                  width +
                  ".png",
              });
          } catch (e) {
            results.push({
              host: site.host,
              page: name,
              width,
              error: e.message,
            });
          }
          await page.close();
          if (results.length % 20 === 0)
            console.log("Checked", results.length, "/", totalChecks);
        }
      }),
    );
    fs.writeFileSync(
      out + "/all-pages-local-audit.json",
      JSON.stringify(results, null, 2),
    );
    const failures = results.filter(
      (r) =>
        r.error ||
        r.status !== 200 ||
        r.sharedHeaders !== r.expectedHeaders ||
        r.nested ||
        r.printIdentityPreserved === false ||
        r.feeReminderPreserved === false ||
        (r.sharedHeaders &&
          (r.legacy?.length ||
            r.brandImages !== 1 ||
            r.sharedLogos !== 1 ||
            r.schoolName !== sites.find((s) => s.host === r.host).name)) ||
        (!r.sharedHeaders && r.legacy?.length > 1),
    );
    console.log(
      JSON.stringify(
        {
          pages: pages.length,
          sites: sites.length,
          checks: results.length,
          failures,
        },
        null,
        2,
      ),
    );
    if (failures.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
