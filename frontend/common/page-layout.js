import "./page-layout.css";
import { API_BASE } from "./runtime-config.js";

const excluded = new Set([
  "login.html",
  "parentlogin.html",
  "install.html",
  "reinstall.html",
  "collegesignup.html",
  "collegeportal.html",
  "collegeapprovals.html",
  "signupstatus.html",
  "signupterms.html",
  "certificateverify.html",
  "companyadmin.html",
]);
const sideMenus =
  '.sw-navigation,.ma-nav,.ai3d-rail,.fi-rail,.sp-rail,.main-sidebar,.app-sidebar,.navigation-rail,.left-nav,.right-nav,aside[aria-label="Main navigation"],aside[aria-label="School navigation"]';
const topHeaders =
  "header,.erp-page-topbar,.erp-school-frame,.erp-topmenu-wrap,.top-nav,.bs-topbar,.fee-topbar,.simple-topbar,.topbar,.glass-header";
const legacyBrand =
  ".cw-school-brand,.erp-home-brand,.erp-school-frame__brand,.simple-brand,.erp-page-brand,.workspace-brand,.fee-school-brand,.hp2-brand,.aas-brand,.bs-brand,.wfd-brand,.wa-brand,.fee-brand,.erp-brand,.erp-topmenu__brand-row,.brand:has(.brand-name,#school,#homeBrandName,.school-name,[data-school-name])";
const protectedContent =
  'dialog,.modal,.print-only,[role="dialog"],.receipt-preview,.receipt-sheet,.certificate-preview,.tc-certificate,.tc-bulk-print-area,[data-print-root]';
const dashboardLabel =
  /^(?:back to (?:dashboard|school erp|home)|dashboard|school erp)$/i;
const book =
  '<svg viewBox="0 0 40 36" aria-hidden="true"><path d="M3 5c6-2 11-1 16 3v25c-5-4-10-5-16-3zM37 5c-6-2-11-1-16 3v25c5-4 10-5 16-3z" fill="currentColor"/><path d="M1 9v23c7-2 12-1 18 3M39 9v23c-7-2-12-1-18 3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

export function dashboardDestination(path = location.pathname) {
  return /\/parent\//i.test(path) ? "ParentDashboard.html" : "index.html";
}

function initPageLayout() {
  const page = location.pathname.split("/").pop().toLowerCase();
  if (
    excluded.has(page) ||
    location.pathname.includes("/client-pages/") ||
    location.pathname.includes("/platform/") ||
    document.body.dataset.publicPage === "true"
  )
    return;
  if (document.getElementById("app-page-header")) return;
  document.body.classList.add("app-full-width");
  document.body.dataset.appPage = page;
  const destination = dashboardDestination();
  const header = document.createElement("header");
  header.id = "app-page-header";
  header.className =
    "app-global-header" +
    (page === "studentdetailedview.html" ? "" : " erp-page-topbar");
  header.innerHTML = `<a class="app-dashboard-logo" data-app-dashboard-logo href="${destination}" aria-label="School dashboard"><span class="app-logo-mark">${book}</span><span class="app-logo-copy"><span data-app-school-name data-school-name>Institute ERP</span><small>by Indian Servers</small></span></a><div class="app-header-context"></div><div class="app-header-actions"><a class="app-dashboard-back erp-auto-backlink" id="app-back-dashboard" href="${destination}" aria-label="Back to Dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5-7 7 7 7M3 12h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Back to Dashboard</span></a></div>`;
  document.body.prepend(header);
  // Resolve identity from the current host, including pages without common.js.
  // Never cache another school's identity in shared browser storage.
  const schoolCode = localStorage.getItem("erp_school_code") || "";
  fetch(
    `${API_BASE}/school/info${schoolCode ? `?code=${encodeURIComponent(schoolCode)}` : ""}`,
    { credentials: "include" },
  )
    .then(async (response) => {
      if (response.ok) return response;
      // Standalone schools use their signed-in institute profile when no public code is available.
      return fetch(`${API_BASE}/admin/school-profile`, {
        credentials: "include",
      });
    })
    .then((response) => (response.ok ? response.json() : null))
    .then((response) => {
      const profile = response?.data || response;
      const name = String(
        profile?.school_name || profile?.SchoolName || profile?.name || "",
      ).trim();
      if (!name) return;
      header.querySelector("[data-app-school-name]").textContent = name;
      header
        .querySelector("[data-app-dashboard-logo]")
        .setAttribute("aria-label", `${name} dashboard`);
      document.title = document.title.replace(
        /BestSchool|AI Institute ERP|Institute ERP|Institute Name/gi,
        () => name,
      );
      const mark = header.querySelector(".app-logo-mark");
      const initials = name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0] || "")
        .join("")
        .toUpperCase();
      const logo = profile.logo_url || profile.logoUrl || "";
      const base64 = profile.logo_base64 || profile.LogoBase64 || "";
      mark.textContent = initials;
      if (logo || base64) {
        const image = document.createElement("img");
        image.src = logo || `data:image/*;base64,${base64}`;
        image.alt = "";
        image.addEventListener(
          "error",
          () => {
            mark.textContent = initials;
          },
          { once: true },
        );
        mark.replaceChildren(image);
      }
    })
    .catch(() => {});
  let scheduled = false;
  const scheduleReconcile = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(reconcile);
  };

  function reconcile() {
    scheduled = false;
    document.querySelectorAll(legacyBrand).forEach((brand) => {
      if (header.contains(brand) || brand.closest(protectedContent)) return;
      if (
        !brand.closest(topHeaders + ",aside,.side-nav") &&
        !brand.classList.contains("erp-home-brand--added")
      )
        return;
      // Some old identity rows also own real controls. Keep their existing nodes and handlers.
      const controls = [
        ...brand.querySelectorAll(
          'nav,button,input,select,textarea,details,[role="tablist"],[role="status"],.erp-topmenu__user-line',
        ),
      ];
      controls
        .filter(
          (node) =>
            !controls.some(
              (parent) => parent !== node && parent.contains(node),
            ),
        )
        .forEach((node) => brand.before(node));
      brand.classList.add("app-legacy-brand");
    });
    document
      .querySelectorAll(sideMenus)
      .forEach((node) => (node.dataset.appSideMenu = "true"));
    if (page === "attendanceintelligence.html")
      document
        .querySelector("aside.rail")
        ?.setAttribute("data-app-side-menu", "true");
    if (page === "homepage3.html")
      document
        .querySelector("aside.sidebar")
        ?.setAttribute("data-app-side-menu", "true");
    if (document.body.dataset.inventoryWorkspace === "true")
      document
        .querySelectorAll("#app>aside.sidebar")
        .forEach((node) => (node.dataset.appSideMenu = "true"));
    // Fee and administration side panels also contain the page's working tabs.
    // Keep those controls in place and turn the panels into horizontal toolbars.
    document.querySelectorAll(".fee-sidebar,.admin-sidebar").forEach((node) => {
      node.classList.add("app-workflow-tabs");
      node
        .querySelectorAll('[role="tablist"]')
        .forEach((tabs) => tabs.setAttribute("aria-orientation", "horizontal"));
    });
    const admin = document.querySelector(".admin-navigation");
    if (admin && !admin.dataset.appLayoutReady) {
      admin.dataset.appLayoutReady = "true";
      admin.open = true;
    }
    document.querySelectorAll(".faculty-tab-sidebar").forEach((node) => {
      if (document.querySelector(".faculty-tabs-header"))
        node.dataset.appSideMenu = "true";
    });
    document.querySelectorAll("aside").forEach((node) => {
      if (
        node.dataset.appSideMenu ||
        node.classList.contains("app-workflow-tabs")
      )
        return;
      // Preserve selectors, settings, forms and student previews: they are content,
      // not application navigation. Only identify an otherwise pure link menu.
      if (
        !node.querySelector("nav") ||
        node.querySelector(
          'input,select,textarea,[role="tab"],button[data-tab],button[data-target]',
        )
      )
        return;
      const links = [...node.querySelectorAll("nav a[href]")].filter((a) =>
        /\.html(?:[?#]|$)/i.test(a.getAttribute("href")),
      );
      if (links.length >= 3) node.dataset.appSideMenu = "true";
    });

    // Merge the student workspace breadcrumb/search into the shared top bar.
    const studentBar = document.querySelector(
      ".student-workspace .erp-page-topbar",
    );
    if (studentBar) {
      for (const node of [...studentBar.children]) {
        if (node.matches(".sw-crumb"))
          header.querySelector(".app-header-context").append(node);
        else if (node.matches(".sw-command,.sw-admin"))
          header
            .querySelector(".app-header-actions")
            .insertBefore(node, document.getElementById("app-back-dashboard"));
      }
    }
    const theme = document.querySelector(".theme-fab-wrap");
    if (theme && !header.contains(theme))
      header
        .querySelector(".app-header-actions")
        .insertBefore(theme, document.getElementById("app-back-dashboard"));
    header
      .querySelectorAll(".erp-home-brand--added")
      .forEach((n) => n.classList.add("app-legacy-brand"));
    document.querySelectorAll(topHeaders).forEach((bar) => {
      if (
        bar === header ||
        header.contains(bar) ||
        bar.closest(protectedContent)
      )
        return;
      bar.querySelectorAll("a[href],button").forEach((link) => {
        if (header.contains(link)) return;
        const label = (link.getAttribute("aria-label") || link.textContent)
          .replace(/[^\p{L}\p{N}\s]/gu, "")
          .replace(/\s+/g, " ")
          .trim();
        if (dashboardLabel.test(label))
          link.classList.add("app-duplicate-dashboard-link");
      });
      const copy = bar.cloneNode(true);
      copy
        .querySelectorAll(
          ".app-legacy-brand,.app-duplicate-dashboard-link,script,style",
        )
        .forEach((node) => node.remove());
      if (
        !copy.textContent.trim() &&
        !copy.querySelector("button,input,select,textarea,a[href]")
      )
        bar.classList.add("app-replaced-header");
    });
    // Old auto-backlink rows and injected side-menu toggles must not remain as
    // floating right-hand navigation. Preserve the controls' original DOM IDs.
    document
      .querySelectorAll(".erp-backlink-row,.bs-bottom-back-wrap")
      .forEach((row) => row.classList.add("app-replaced-header"));
  }

  reconcile();
  document.addEventListener("erp:school-branding", scheduleReconcile);
  const observer = new MutationObserver((records) => {
    if (scheduled) return;
    const changed = records.some((record) =>
      [...record.addedNodes].some(
        (node) =>
          node.nodeType === 1 &&
          (!header.contains(node) || node.matches(".erp-home-brand--added")) &&
          (node.matches(
            `${topHeaders},${sideMenus},aside,.admin-navigation,.faculty-tabs-header,.theme-fab-wrap,.erp-home-brand--added`,
          ) ||
            node.querySelector(
              `${topHeaders},${sideMenus},aside,.admin-navigation,.faculty-tabs-header,.theme-fab-wrap,.erp-home-brand--added`,
            )),
      ),
    );
    if (changed) {
      scheduleReconcile();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", initPageLayout, { once: true });
else initPageLayout();
