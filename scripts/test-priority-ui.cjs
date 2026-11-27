const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const origin = process.env.UI_REVIEW_ORIGIN || 'http://faculty-review.localhost:8004';
const out = path.resolve('artifacts/ui-priority');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const checks = [], errors = [], observations = [], mockedWrites = [];
  let signupScenario = 'status', statusAttempts = 0, metadataFailure = false;
  await context.addInitScript(() => {
    if (!location.protocol.startsWith('http')) return;
    localStorage.setItem('erp_offline_sync_enabled', 'false');
    localStorage.setItem('erp_important_pages_preloaded_at', String(Date.now()));
    localStorage.setItem('erp_offline_sync_last_warmup', String(Date.now()));
    localStorage.setItem('erp_theme', 'theme-light');
  });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (metadataFailure && req.method() === 'GET' && url.pathname === '/api/admin/integrations/sms') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'Mock unavailable channel settings' }) });
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.continue();
    if (url.pathname === '/api/system/logs/frontend') return route.fulfill({ status: 204 });
    mockedWrites.push({ path: url.pathname, method: req.method() });
    const respond = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/api/public/college-signups/status') {
      statusAttempts++;
      if (signupScenario === 'network' && statusAttempts === 1) return route.abort();
      if (signupScenario === 'expired') return respond({ detail: 'Expired private token' }, 410);
      return respond({ college: 'UI Review Academy', status: 'under_review', purpose: signupScenario === 'invitation' ? 'invitation' : 'status', messages: [{ message: '<script>Untrusted applicant text</script>' }] });
    }
    if (url.pathname === '/api/public/college-signups/activate') return respond({ message: 'Administrator activated', login_url: origin + '/Login.html' });
    if (url.pathname === '/api/auth/login') {
      const body = req.postDataJSON();
      assert.equal(body.username, '9000000000'); assert.equal(body.password, 'UI-test-password'); assert.equal(body.remember_device, true);
      return respond({ detail: 'Sign-in details were not recognized.' }, 401);
    }
    if (url.pathname === '/api/auth/parent/forgot-password') return respond({ message: 'If the account exists, a reset link has been requested.' });
    if (url.pathname === '/api/auth/parent/reset-password') return respond({ detail: 'Reset link is invalid or expired' }, 400);
    return route.abort(); // No real mutations, messages, credential changes or submissions.
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(origin + '/review');
    for (const file of ['AdvancedHome.html', 'MegaCommunication.html', 'SignupStatus.html', 'parent/ParentLogin.html']) {
      await page.goto(origin + '/' + file); await page.waitForTimeout(1100);
      for (const width of [1440, 768, 390, 320]) {
        await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
        await page.waitForTimeout(100);
        const geometry = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length, height: document.documentElement.scrollHeight }));
        assert(geometry.scrollWidth <= width + 1, file + ' horizontal overflow at ' + width);
        assert.equal(geometry.h1, 1, file + ' should have one main heading');
        observations.push({ file, ...geometry });
        if ([1440, 390].includes(width)) await page.screenshot({ path: path.join(out, file.replaceAll('/', '_') + '-' + (width === 1440 ? 'desktop' : 'mobile') + '.png') });
      }
    }
    checks.push('All four pages fit 1440, 768, 390 and 320px viewports with a single main heading');

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(origin + '/AdvancedHome.html'); await page.waitForSelector('.pin-btn');
    await page.waitForSelector('header .erp-home-brand');
    assert.equal(await page.locator('header .erp-home-brand').count(), 1);
    assert.equal(await page.locator('details.section > summary').count(), 9);
    await page.fill('#globalSearch', 'payroll');
    const payrollGroup = page.locator('#sec-faculty');
    assert(await payrollGroup.evaluate(e => e.open));
    assert(await page.locator('a.mod-card[href="FacultyPayroll.html"]').isVisible());
    await page.fill('#globalSearch', 'no-such-module-test');
    assert(await page.locator('#no-results').isVisible());
    await page.locator('#clearSearch').click();
    await page.locator('[data-scroll-target="#sec-faculty"]').click();
    assert(await payrollGroup.evaluate(e => e.open));
    await page.locator('a.mod-card[href="FacultyPayroll.html"] .pin-btn').click();
    assert(await page.locator('#pinnedLinks a[href="FacultyPayroll.html"]').isVisible());
    await page.reload();
    await page.waitForSelector('#pinnedLinks a[href="FacultyPayroll.html"]');
    await page.locator('#clearPinnedLinks').click();
    await page.locator('#themeToggleBtn').click();
    assert.equal(await page.locator('#themeToggleBtn').getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#themeToggleBtn').getAttribute('aria-expanded'), 'false');
    checks.push('AdvancedHome: one school header; module search opens groups, clear/no-results/jump/pins persist, theme menu supports Escape');

    for (const file of ['AdvancedHome.html', 'MegaCommunication.html']) {
      await page.goto(origin + '/' + file); await page.waitForTimeout(600);
      for (const theme of ['default', 'theme-light', 'theme-ocean', 'theme-neo-tactile', 'theme-ember-graphite', 'theme-harvest-pulse', 'theme-aurora-bloom', 'theme-arctic-breeze']) {
        if (file === 'AdvancedHome.html') await page.locator('#themeToggleBtn').click();
        await page.selectOption('#globalThemeSelect', theme);
        if (file === 'AdvancedHome.html') await page.keyboard.press('Escape');
        const contrast = await page.locator('h1').evaluate(node => {
          const rgb = v => v.match(/[\d.]+/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
          const lum = v => { const c = rgb(v); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
          let parent = node;
          while (parent && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(parent).backgroundColor)) parent = parent.parentElement;
          const a = lum(getComputedStyle(node).color), b = lum(getComputedStyle(parent || document.body).backgroundColor);
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        });
        assert(contrast >= 4.5, file + ' theme ' + theme + ' heading contrast ' + contrast);
      }
    }
    checks.push('Both workspaces: heading/surface contrast exceeds 4.5:1 in all eight theme selections');

    await page.goto(origin + '/MegaCommunication.html');
    await page.waitForSelector('[role=tab][aria-controls]');
    const attendance = page.locator('[data-campaign=absentees][role=tab]');
    await attendance.focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute('data-campaign'), 'fee_reminders');
    assert(await page.locator('[data-campaign-panel=fee_reminders]').isVisible());
    await page.keyboard.press('End');
    assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute('data-campaign'), 'greetings');
    await page.keyboard.press('Home');
    assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute('data-campaign'), 'absentees');
    await page.selectOption('#mega-channel', 'portal'); await page.fill('#mega-message-body', 'UI review only — do not send');
    assert.equal(await page.inputValue('#mega-message-body'), 'UI review only — do not send');
    checks.push('MegaCommunication: arrow/Home/End tab navigation switches labelled panels; composer remains editable without sending');
    metadataFailure = true; await page.reload();
    await page.locator('#mega-data-warning:not([hidden])').waitFor();
    assert(await page.getByRole('button', { name: 'Retry loading', exact: true }).isVisible());
    metadataFailure = false;
    checks.push('MegaCommunication: unavailable metadata has a persistent inline warning and retry, without covering the composer');

    let start = mockedWrites.length;
    await page.goto(origin + '/SignupStatus.html');
    await page.waitForSelector('[data-state=needs-attention]');
    assert.match(await page.locator('#application-heading').innerText(), /private email link/);
    assert.equal(mockedWrites.length, start, 'Missing token should not submit an API request');
    signupScenario = 'expired'; await page.goto('about:blank'); await page.goto(origin + '/SignupStatus.html#status:mock-expired-token');
    await page.waitForFunction(() => document.querySelector('#application-heading').textContent.includes('no longer available'));
    assert.equal(new URL(page.url()).hash, '');
    signupScenario = 'network'; statusAttempts = 0; await page.goto('about:blank');
    await page.goto(origin + '/SignupStatus.html#status:mock-retry-token');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.waitForFunction(() => document.querySelector('#application-heading').textContent === 'Your application status');
    assert.equal(statusAttempts, 2); assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.locator('#content script').count(), 0);
    assert.match(await page.locator('#content').innerText(), /<script>/);
    signupScenario = 'invitation'; await page.goto('about:blank'); await page.goto(origin + '/SignupStatus.html#invitation:mock-invitation-token');
    await page.getByLabel('Choose your school administrator password').fill('UI-only-password-123');
    await page.getByRole('button', { name: 'Activate school administrator' }).click();
    await page.getByRole('link', { name: /Open school sign in/ }).waitFor();
    checks.push('SignupStatus: missing/expired/network/retry/success/activation states work; private token leaves URL; applicant text stays escaped; no real writes');

    await page.goto(origin + '/parent/ParentLogin.html'); await page.waitForSelector('#p_login_btn:not([disabled])');
    await page.getByLabel('Mobile number', { exact: true }).fill('9000000000');
    await page.getByLabel('Password', { exact: true }).fill('UI-test-password');
    await page.getByRole('button', { name: 'Show password', exact: true }).click();
    assert.equal(await page.locator('#p_password').getAttribute('type'), 'text');
    await page.getByRole('button', { name: 'Hide password', exact: true }).click();
    await page.getByRole('button', { name: 'Forgot password?', exact: true }).click();
    assert.equal(await page.locator('#forgotPasswordLink').getAttribute('aria-expanded'), 'true');
    await page.getByLabel('Registered mobile or email').fill('ui-only@example.invalid');
    await page.getByRole('button', { name: 'Send Link', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#forgotStatus').textContent.includes('If the account exists'));
    await page.locator('#forgotIdentifier').focus(); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#forgotPasswordLink').getAttribute('aria-expanded'), 'false');
    await page.getByLabel('Remember this device').check();
    await page.locator('#p_login_btn').click(); await page.waitForSelector('#parent-login-error');
    assert.match(await page.locator('#parent-login-error').innerText(), /not recognized/);
    assert(!(await page.locator('#p_login_btn').isDisabled()));
    checks.push('Parent login: labelled fields, password reveal, recovery and Escape; failed login preserves registered-school/remember-device request and re-enables submit');
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 320, height: 844 });
    phone.on('pageerror', e => errors.push(e.message));
    await phone.goto(origin + '/parent/ParentLogin.html');
    await phone.waitForSelector('#parentInstallBtn.show');
    assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.screenshot({ path: path.join(out, 'parent_ParentLogin.html-mobile.png') });
    await phone.close();
    checks.push('Parent login also fits a fresh 320px phone load with the install-app control visible');
    assert.deepEqual(errors, []);
    const result = { checks, observations, errors, mockedMutationCount: mockedWrites.length, realMutations: 0 };
    fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
