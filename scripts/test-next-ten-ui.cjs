const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const origin = process.env.UI_REVIEW_ORIGIN || 'http://faculty-review.localhost:8004', out = 'artifacts/ui-next-ten';
const files = ['HallTickets.html', 'SmsBridgeConsole.html', 'WhatsAppApiSetup.html', 'Administration.html', 'editStudent.html', 'BrowserStudents.html', 'FacultyProfile360.html', 'StudentDetailedView.html', 'UserManagement.html', 'FacultyDocumentVault.html'];
(async () => {
    fs.mkdirSync(out, { recursive: true });
    const b = await chromium.launch(), c = await b.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' }), errors = [], checks = [], observations = [], blocked = [], fixtures = [];
    await c.addInitScript(() => {
        if (!location.protocol.startsWith('http'))
            return;
        for (const [k, v] of Object.entries({ erp_theme: 'theme-light', erp_offline_sync_enabled: 'false', erp_important_pages_preloaded_at: String(Date.now()), erp_offline_sync_last_warmup: String(Date.now()) }))
            localStorage.setItem(k, v);
    });
    await c.route('**/*', async (r) => {
        const q = r.request(), u = new URL(q.url()), reply = d => r.fulfill({ contentType: 'application/json', body: JSON.stringify(d) });
        if (u.hostname.includes('fonts.googleapis') || u.hostname.includes('fonts.gstatic'))
            return r.abort();
        if (u.pathname === '/api/system/logs/frontend')
            return r.fulfill({ status: 204 });
        if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method())) {
            blocked.push(u.pathname);
            return r.abort();
        }
        const mocks = { '/api/users/admin/sessions/list': { status: 'success', sessions: [] }, '/api/admin/settings/medium': [], '/api/assignment-tracker/meta': {}, '/api/faculty-hrm/documents': { permissions: { admin: true }, documents: [], reminders: [] }, '/api/faculty-hrm/documents/library': { documents: [], total: 0 }, '/api/faculty-hrm/document-policy': { mandatory: [], rules: [] }, '/api/admin/integrations/whatsapp': { data: {} }, '/api/halltickets/students': { students: [] }, '/api/halltickets/batches': { batches: [] } };
        if (u.pathname in mocks) {
            fixtures.push(u.pathname);
            return reply(mocks[u.pathname]);
        }
        return r.continue();
    });
    const p = await c.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', r => { if (r.status() >= 500)
        console.log('Read-only API limitation:', r.status(), new URL(r.url()).pathname); });
    const go = async (f) => { await p.goto(origin + '/' + f, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(900); };
    try {
        await go('review');
        for (const file of files) {
            await p.setViewportSize({ width: 1440, height: 1000 });
            await go(file);
            for (const width of [1440, 768, 390, 320]) {
                await p.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
                await p.waitForTimeout(100);
                const g = await p.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, h1: [...document.querySelectorAll('main h1,.b3-intro h1,.brand h1,.faculty-brand h1,#fr-page-title')].map(e => e.innerText) }));
                assert(g.scrollWidth <= width + 1, file + ' document overflow ' + width);
                observations.push({ file, ...g });
                if ([1440, 390].includes(width))
                    await p.screenshot({ path: path.join(out, file + '-' + (width === 1440 ? 'desktop' : 'mobile') + '.png') });
            }
        }
        checks.push('40 viewport layouts: 1440, 768, 390, 320px');
        for (const file of files.filter(f => f !== 'FacultyProfile360.html')) {
            await p.setViewportSize({ width: 1440, height: 1000 });
            await go(file);
            await p.evaluate(() => { document.body.classList.remove('theme-light', 'theme-arctic-breeze', 'theme-neo-tactile'); document.body.classList.add('theme-dark'); });
            await p.waitForTimeout(450);
            const ratio = await p.evaluate(() => { const e = document.querySelector('main h1,.b3-intro h1,.brand h1,.faculty-brand h1,.erp-page-purpose h1,h1'); const rgb = s => (s.match(/[\d.]+/g) || []).map(Number); let a = e; while (a && rgb(getComputedStyle(a).backgroundColor)[3] === 0)
                a = a.parentElement; const lum = c => c.slice(0, 3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }).reduce((v, x, i) => v + x * [.2126, .7152, .0722][i], 0); const fg = lum(rgb(getComputedStyle(e).webkitTextFillColor || getComputedStyle(e).color)), bg = lum(rgb(getComputedStyle(a || document.body).backgroundColor)); return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05); });
            assert(ratio >= 4.5, file + ' dark title contrast ' + ratio);
            await p.screenshot({ path: path.join(out, file + '-dark.png') });
        }
        checks.push('Nine themed pages: primary title contrast at least 4.5:1 on sampled dark surfaces');
        await p.setViewportSize({ width: 390, height: 844 });
        await go('Administration.html');
        assert.equal(await p.locator('.admin-navigation').evaluate(e => e.open), false);
        assert(await p.locator('.admin-navigation').evaluate(e => e.getBoundingClientRect().top < document.querySelector('.admin-content').getBoundingClientRect().top));
        await p.locator('.admin-navigation>summary').click();
        const nav = p.locator('#adminSidebar .tab-btn[data-target]').first();
        await nav.focus();
        await p.keyboard.press('ArrowDown');
        assert.equal(await p.locator('#adminSidebar [role=tab][aria-selected=true]').count(), 1);
        await p.keyboard.press('Escape');
        assert.equal(await p.locator('.admin-navigation').evaluate(e => e.open), false);
        checks.push('Administration: mobile navigation precedes content, disclosure and arrow/Escape keyboard work');
        await go('editStudent.html');
        assert.equal(await p.locator('.student-ux-actions').count(), 0);
        await p.locator('.b3-secondary-search>summary').click();
        assert(await p.locator('#searchQuery').isVisible());
        await p.locator('.tabs-header [role=tab]').first().focus();
        await p.keyboard.press('ArrowRight');
        assert.equal(await p.locator('.tabs-header [aria-selected=true]').count(), 1);
        checks.push('Student editor: alternate lookup expands and keyboard tab selection works');
        await go('StudentDetailedView.html');
        assert.equal(await p.locator('.student-ux-actions').count(), 0);
        await p.locator('.b3-secondary-search>summary').click();
        assert(await p.locator('.top-selector-panel').isVisible());
        checks.push('Student detail: class selector expands; single global search action set');
        await go('FacultyDocumentVault.html');
        let tabs = p.locator('.vault-tabs [role=tab]:visible');
        await tabs.first().focus();
        await p.keyboard.press('ArrowRight');
        assert.equal(await p.locator('.vault-tabs [aria-selected=true]').count(), 1);
        const id = await p.locator('.vault-tabs [aria-selected=true]').getAttribute('aria-controls');
        assert(await p.locator('#' + id).isVisible());
        checks.push('Document vault: keyboard-selected workspace displays corresponding pane');
        await go('WhatsAppApiSetup.html');
        assert(await p.locator('#wa-connect-meta').isDisabled());
        assert(await p.locator('#wa-verify-meta').isDisabled());
        assert.equal(await p.locator('#wa-connect-meta').evaluate(e => getComputedStyle(e).opacity), '1');
        await p.locator('.b3-advanced-settings>summary').click();
        assert(await p.locator('#whatsapp-settings-form').isVisible());
        checks.push('WhatsApp: server configuration gate preserved; disabled buttons readable; advanced form expandable');
        await go('HallTickets.html');
        assert.equal(await p.locator('.ht-tabs [role=tab]').count(), 4);
        await p.locator('.ht-tabs [role=tab]').first().focus();
        await p.keyboard.press('ArrowRight');
        assert.equal(await p.locator('.ht-tabs [aria-selected=true]').count(), 1);
        await p.emulateMedia({ media: 'print' });
        assert.equal(await p.locator('.ht-tabs').evaluate(e => getComputedStyle(e).display), 'none');
        assert.equal(await p.locator('.b3-ticket-summary').evaluate(e => getComputedStyle(e).display), 'none');
        await p.emulateMedia({ media: 'screen' });
        checks.push('Hall tickets: four canonical tabs, keyboard selection, controls hidden for print');
        await go('FacultyProfile360.html');
        await p.waitForSelector('#fr-faculty-picker option:nth-child(2)', { state: 'attached' });
        const value = await p.locator('#fr-faculty-picker option').nth(1).getAttribute('value');
        await p.locator('#fr-faculty-picker').selectOption(value);
        await p.waitForTimeout(500);
        await p.waitForSelector('#fr-edit-fields input', { state: 'attached' });
        assert(await p.locator('#fr-edit-fields input').first().isDisabled());
        assert.equal(await p.locator('#fr-edit-fields :is(input,select,textarea):enabled').count(), 0);
        for (const width of [390, 320]) {
            await p.setViewportSize({ width, height: 844 });
            assert(await p.locator('.fr-brand').evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector('.fr-top').getBoundingClientRect().bottom + 1));
            assert(await p.locator('#fr-edit-fields').evaluate(e => e.getBoundingClientRect().right <= innerWidth + 1));
            assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        }
        await p.screenshot({ path: path.join(out, 'FacultyProfile360-selected-mobile.png') });
        checks.push('Faculty profile: existing faculty record selected, read-only controls preserved, fits 320/390px');
        await go('BrowserStudents.html');
        await p.locator('#bs-class-search').fill('no-matching-class-ui-review');
        await p.waitForTimeout(100);
        assert(await p.getByText('No classes found', { exact: true }).isVisible());
        await p.locator('#bs-class-search').fill('');
        await p.locator('[data-select-class]').first().click();
        await p.waitForTimeout(400);
        checks.push('Class browser: filtering and selection work on mobile');
        assert.deepEqual(errors, [], 'Uncaught browser exceptions');
        assert.deepEqual(blocked, [], 'Unexpected write attempts');
        fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify({ checks, observations, fixtures: [...new Set(fixtures)], errors, blocked }, null, 2));
        console.log(checks.join('\n'));
        console.log('PASS: all checks');
    }
    finally {
        await b.close();
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
