// Template layout regression check. Start the Vite dev server before running.
// Page scripts and API requests are disabled; no school records are accessed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const base = process.env.SCHOOL_BRAND_QA_URL || 'http://127.0.0.1:5173';
const root = path.resolve(__dirname, '../frontend');

(async () => {
  const browser = await chromium.launch();
  let checked = 0;
  try {
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (url.pathname.endsWith('.html')) {
        const file = path.join(root, decodeURIComponent(url.pathname));
        const html = fs.readFileSync(file, 'utf8')
          .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<meta[^>]*http-equiv[^>]*>/gi, '');
        return route.fulfill({ body: html, contentType: 'text/html' });
      }
      return route.continue();
    });
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const file of fs.readdirSync(root).filter(file => file.endsWith('.html') && !file.startsWith('.'))) {
        await page.goto(`${base}/${file}`);
        const result = await page.evaluate(async () => {
          const { styleSchoolBrands } = await import('/common/school-brand.js');
          const profile = { school_name: 'Sri Venkateswara International School of Academic Excellence and Educational Institutions' };
          const inputValues = [...document.querySelectorAll('input')].map(input => input.value);
          styleSchoolBrands(profile, { addMissing: true });
          const initialCount = document.querySelectorAll('.erp-home-brand').length;
          styleSchoolBrands(profile, { addMissing: true });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const brands = [...document.querySelectorAll('.erp-home-brand')].filter(brand => {
            const rect = brand.getBoundingClientRect();
            // Closed mobile navigation drawers intentionally sit outside the viewport.
            return rect.width && rect.right > 0;
          }).map(brand => {
            const name = brand.querySelector('.erp-home-brand__name');
            const rect = brand.getBoundingClientRect();
            return {
              x: rect.x, right: rect.right,
              nameRight: name.getBoundingClientRect().right,
              scroll: name.scrollWidth, client: name.clientWidth,
              logos: brand.querySelectorAll('.erp-home-brand__logo').length,
              text: name.textContent,
              fontSize: parseFloat(getComputedStyle(name).fontSize),
            };
          });
          return {
            brands, initialCount, count: document.querySelectorAll('.erp-home-brand').length,
            fieldsPreserved: JSON.stringify(inputValues) === JSON.stringify([...document.querySelectorAll('input')].map(input => input.value)),
          };
        });
        const context = `${file} at ${width}px`;
        assert.equal(result.count, result.initialCount, `No duplicate brands: ${context}`);
        assert(result.fieldsPreserved, `School fields preserved: ${context}`);
        assert(result.brands.length, `School identity visible: ${context}`);
        for (const brand of result.brands) {
          assert(brand.x >= -1 && brand.right <= width + 1 && brand.nameRight <= width + 1, `Brand fits viewport: ${context}`);
          assert(brand.scroll <= brand.client + 1, `Full school name wraps: ${context}`);
          assert.equal(brand.logos, 1, `One logo: ${context}`);
          assert(brand.fontSize >= 17, `Readable name size: ${context}`);
        }
        checked++;
      }
    }
    // Uploaded logos and failed-image fallback use the same mark without losing IDs.
    await page.goto(`${base}/BrowserStudents.html`);
    await page.evaluate(async () => {
      const { styleSchoolBrands } = await import('/common/school-brand.js');
      styleSchoolBrands({ school_name: 'Example School', logo_url: '/missing-school-logo.png' });
      document.querySelector('.erp-home-brand__logo img').dispatchEvent(new Event('error'));
    });
    assert.equal(await page.locator('.erp-home-brand__logo').textContent(), 'ES');
    assert.equal(await page.locator('#bs-school-name').textContent(), 'Example School');
    await page.evaluate(async () => {
      const { mountMenu } = await import('/common/menu.js');
      const target = document.createElement('div');
      document.body.prepend(target);
      await mountMenu(target, {
        useLiveContext: false,
        schoolName: 'Example School',
        logoBase64: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="blue"/></svg>'),
      });
    });
    const menuLogo = page.locator('.erp-topmenu__brand-row .erp-home-brand__logo img');
    await menuLogo.waitFor();
    await page.waitForFunction(() => document.querySelector('.erp-topmenu__brand-row img')?.naturalWidth > 0);
    assert.equal(await page.locator('.erp-topmenu__school-name').textContent(), 'Example School');
    console.log(`Passed ${checked} page layouts, idempotency, form preservation, and logo fallback.`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
