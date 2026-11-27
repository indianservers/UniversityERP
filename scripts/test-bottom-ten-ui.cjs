const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const origin = process.env.UI_REVIEW_ORIGIN || 'http://faculty-review.localhost:8004', out = path.resolve('artifacts/ui-bottom-ten');
fs.mkdirSync(out, { recursive: true });
const files = ['GowthamaBranches.html', 'MadinaBranches.html', 'MessageQueue.html', 'TeacherMeetings.html', 'ApplicationLogs.html', 'ProjectGuide.html', 'TimetableBuilder2.html', 'TimetableBuilder.html', 'ProjectGovernance.html', 'client-pages/SignupStatus.html'];
(async () => {
    const b = await chromium.launch(), context = await b.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    const checks = [], errors = [], observations = [], blocked = [], mockedWrites = [];
    let governanceFailure = true, timetableFailure = false, privateMode = 'expired', operatorRestricted = false;
    await context.addInitScript(() => { if (!location.protocol.startsWith('http'))
        return; localStorage.setItem('erp_theme', 'theme-light'); localStorage.setItem('erp_offline_sync_enabled', 'false'); localStorage.setItem('erp_important_pages_preloaded_at', String(Date.now())); localStorage.setItem('erp_offline_sync_last_warmup', String(Date.now())); });
    await context.route('**/*', async (route) => {
        const r = route.request(), u = new URL(r.url());
        const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
        if (r.method() === 'GET' && u.pathname === '/api/system/version')
            return reply({ mode: operatorRestricted ? 'multi_tenant' : 'standalone' });
        if (u.pathname === '/api/system/logs/frontend')
            return route.fulfill({ status: 204 });
        if (u.pathname === '/api/timetable-builder-v2/state') {
            if (r.method() === 'GET')
                return timetableFailure ? reply({ detail: 'Mock workspace unavailable' }, 503) : reply({ state: {} });
            mockedWrites.push(u.pathname);
            return reply({ status: 'saved' });
        }
        if (r.method() === 'GET' && u.pathname === '/api/project-governance/summary')
            return governanceFailure ? reply({ detail: 'Mock unavailable governance' }, 503) : reply({ data_quality: { missing_mobile: 3 }, duplicate_summary: [], recent_activity: [], feature_toggles: [], widget_visibility: [], announcements: [], history: [] });
        if (r.method() === 'GET' && u.pathname === '/api/mega-communication/queue')
            return reply({ rows: [{ id: 1, status: 'waiting', campaign_type: 'absentees', channel: 'portal', recipient_name: 'UI Review Parent', stud_id: 'UI-1', rendered_message: 'Review only', created_at: '2026-11-11T09:00:00' }, { id: 2, status: 'failed', campaign_type: 'fee_reminders', channel: 'sms', recipient_name: 'UI Review Recipient', stud_id: 'UI-2', rendered_message: 'Review only', error_message: 'Mock provider rejection' }, { id: 3, status: 'sent', campaign_type: 'greetings', channel: 'portal', recipient_name: 'UI Review Student', stud_id: 'UI-3', rendered_message: 'Review only' }] });
        if (r.method() === 'GET' && u.pathname === '/api/system/logs/catalog')
            return reply({ sources: { backend: [], frontend: [], db: [] } });
        if (r.method() === 'GET' && u.pathname === '/api/system/logs/entries')
            return reply({ entries: [{ timestamp: '2026-11-11T09:00:00', source: 'backend', level: 'ERROR', event: 'ui_fixture', message: '<script>Review-only escaped diagnostic</script>', logger: 'ui-review', details: { reason: 'Mocked response; no real exception' } }], count: 1 });
        if (u.pathname === '/api/public/college-signups/status')
            return privateMode === 'expired' ? reply({ detail: 'Expired test token' }, 410) : reply({ college: 'Review Academy', status: 'under_review', purpose: 'status', messages: [] });
        if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) {
            blocked.push(u.pathname);
            return route.abort();
        }
        return route.continue();
    });
    const p = await context.newPage();
    p.on('pageerror', e => errors.push(e.message));
    try {
        await p.goto(origin + '/review');
        for (const file of files) {
            await p.setViewportSize({ width: 1440, height: 1000 });
            await p.goto(origin + '/' + file);
            await p.waitForTimeout(1000);
            for (const width of [1440, 768, 390, 320]) {
                await p.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
                await p.waitForTimeout(60);
                const g = await p.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
                assert(g.scrollWidth <= width + 1, file + ' overflow at ' + width);
                observations.push({ file, ...g });
                if ([1440, 390].includes(width))
                    await p.screenshot({ path: path.join(out, file.replaceAll('/', '_') + '-' + (width === 1440 ? 'desktop' : 'mobile') + '.png') });
            }
        }
        checks.push('All ten pages fit 1440, 768, 390 and 320px without document overflow');
        for (const [file, domain] of [['GowthamaBranches.html', 'gowthamaeducationalinstitutions.com'], ['MadinaBranches.html', 'madinaedusociety.com']]) {
            await p.goto(origin + '/' + file);
            const links = p.locator('.branch-link');
            assert.equal(await links.count(), 3);
            for (let i = 0; i < 3; i++) {
                assert.equal(await links.nth(i).getAttribute('href'), 'https://b' + (i + 1) + '.' + domain + '/');
                assert.equal(await links.nth(i).getAttribute('target'), '_blank');
                assert.match(await links.nth(i).getAttribute('rel'), /noopener/);
            }
            await links.first().focus();
            assert(await links.first().evaluate(e => e === document.activeElement));
        }
        checks.push('Both branch portals retain all six original destinations and safe new-tab links');
        await p.goto(origin + '/MessageQueue.html');
        await p.waitForFunction(() => document.querySelector('#mq-status').textContent.includes('3 queue'));
        await p.locator('[data-mq-tab=all]').focus();
        await p.keyboard.press('ArrowRight');
        assert.equal(await p.locator('[data-mq-tab][aria-selected=true]').getAttribute('data-mq-tab'), 'pending');
        await p.keyboard.press('End');
        assert.equal(await p.locator('[data-mq-tab][aria-selected=true]').getAttribute('data-mq-tab'), 'sent');
        await p.locator('[data-mq-tab=failed]').click();
        assert.match(await p.locator('#mq-body').innerText(), /UI Review/);
        await p.fill('#mq-filter-search', 'does-not-match');
        assert(!((await p.locator('#mq-body').innerText()).includes('UI Review')));
        assert.equal(await p.locator('.queue-summary').getAttribute('open'), null);
        checks.push('MessageQueue status tabs support keyboard, search filters rows, and summaries stay expandable; no send/delete action clicked');
        await p.goto(origin + '/TeacherMeetings.html');
        await p.waitForSelector('[data-mp-search]');
        assert.equal(await p.locator('.teacher-navigation').getAttribute('open'), null);
        await p.locator('.teacher-navigation>summary').click();
        assert(await p.locator('#teacher-meetings-menu').isVisible());
        await p.locator('.teacher-navigation>summary').click();
        await p.locator('[data-mp-search]').fill('nonexistent-review-meeting');
        assert.match(await p.locator('[data-mp-status]').innerText(), /0 meeting/);
        checks.push('Teacher navigation expands on demand; assigned-meeting search and empty state remain usable');
        await p.goto(origin + '/ApplicationLogs.html');
        await p.waitForFunction(() => document.querySelector('#logs-status').textContent.includes('loaded'));
        assert.equal(await p.locator('#logs-tbody script').count(), 0);
        assert.match(await p.locator('#logs-tbody').innerText(), /<script>/);
        assert.equal(await p.locator('.log-maintenance').getAttribute('open'), null);
        assert(!(await p.locator('#btn-delete-all-log-files').isVisible()));
        await p.locator('.log-maintenance>summary').click();
        assert(await p.locator('#btn-delete-all-log-files').isVisible());
        await p.selectOption('#log-source', 'backend');
        checks.push('ApplicationLogs escapes diagnostic HTML and places destructive controls inside explicit maintenance disclosure');
        operatorRestricted = true;
        await p.goto('about:blank');
        await p.goto(origin + '/ApplicationLogs.html');
        await p.waitForFunction(() => document.querySelector('#logs-status').textContent.includes('restricted'));
        assert(await p.locator('#btn-delete-all-log-files').isDisabled());
        assert(await p.locator('#log-source').isDisabled());
        operatorRestricted = false;
        checks.push('Shared-backend log restriction still disables institute maintenance controls');
        await p.goto(origin + '/ProjectGuide.html');
        await p.fill('#guide-search', 'fees');
        assert.match(await p.locator('#guide-search-status').innerText(), /matching guide/);
        assert(await p.locator('.accordion[open]').count() > 0);
        await p.fill('#guide-search', 'no-such-task-xyz');
        assert.match(await p.locator('#guide-search-status').innerText(), /No guide sections/);
        await p.fill('#guide-search', '');
        assert(await p.locator('.hero a[href="FeePayment.html"]').isVisible());
        checks.push('ProjectGuide task links, search, matching disclosures and no-results feedback work');
        for (const file of ['TimetableBuilder.html', 'TimetableBuilder2.html']) {
            await p.goto(origin + '/' + file);
            await p.waitForSelector('button.step[data-step="1"]');
            assert.equal(await p.locator('button.step').count(), 7);
            await p.locator('button.step[data-step="1"]').focus();
            await p.keyboard.press('ArrowRight');
            assert(await p.locator('.wizard-panel[data-panel="2"]').isVisible());
            assert.equal(await p.locator('button.step[data-step="2"]').getAttribute('aria-current'), 'step');
            await p.keyboard.press('Home');
            assert(await p.locator('.wizard-panel[data-panel="1"]').isVisible());
            assert.equal(await p.locator('.timetable-maintenance').getAttribute('open'), null);
        }
        checks.push('Both timetable wizards retain seven steps, keyboard traversal, active-step state and separated reset/demo tools');
        timetableFailure = true;
        await p.goto('about:blank');
        await p.goto(origin + '/TimetableBuilder2.html');
        await p.waitForSelector('#timetable-load-status:not([hidden])');
        assert.match(await p.locator('#timetable-load-status').innerText(), /Saving remains disabled/);
        assert(await p.getByRole('button', { name: 'Reload workspace', exact: true }).isVisible());
        timetableFailure = false;
        checks.push('Timetable 2.0 has truthful load-failure recovery; save guard is unchanged');
        await p.goto(origin + '/ProjectGovernance.html');
        await p.waitForSelector('#status[data-state=error]');
        assert.match(await p.locator('#qualityGrid').innerText(), /unavailable/);
        assert(!(await p.locator('.pg-table-wrap').first().isVisible()));
        governanceFailure = false;
        await p.locator('#refreshBtn').click();
        await p.waitForSelector('#status[data-state=ready]');
        assert.match(await p.locator('#qualityGrid').innerText(), /3/);
        assert.equal(await p.getByLabel('Widget Key', { exact: true }).count(), 1);
        checks.push('Governance failure has no invented zero counts; Refresh recovers into real summary data and controls keep associated labels');
        await p.goto(origin + '/client-pages/SignupStatus.html');
        await p.waitForSelector('[data-state=needs-attention]');
        assert.match(await p.locator('#application-heading').innerText(), /private email link/);
        await p.goto('about:blank');
        await p.goto(origin + '/client-pages/SignupStatus.html#status:mock-private-link');
        await p.waitForFunction(() => document.querySelector('#application-heading').textContent.includes('no longer available'));
        assert.equal(new URL(p.url()).hash, '');
        privateMode = 'status';
        await p.goto('about:blank');
        await p.goto(origin + '/client-pages/SignupStatus.html#status:mock-private-link');
        await p.waitForFunction(() => document.querySelector('#application-heading').textContent === 'Your application status');
        checks.push('Public SignupStatus reuses private-token handling for missing, expired and successful status states');
        assert.deepEqual(errors, []);
        assert(blocked.every(x => x === '/api/system/logs/frontend'), 'Unexpected attempted mutations: ' + blocked.join(','));
        const result = { checks, observations, errors, mockedWorkspaceWrites: mockedWrites.length, blocked, realMutations: 0 };
        fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify(result, null, 2));
        console.log(JSON.stringify(result, null, 2));
    }
    finally {
        await b.close();
    }
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
