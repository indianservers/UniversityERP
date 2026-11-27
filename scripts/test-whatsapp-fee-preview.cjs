// Offline browser regression: real campaign controls and rendering, synthetic API data.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root = path.resolve(__dirname, '..');

(async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const html = fs.readFileSync(path.join(root, 'frontend/WhatsAppWebCommunication.html'), 'utf8')
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<link\b[^>]*>/gi, '');
        await page.setContent(html);
        let source = fs.readFileSync(path.join(root, 'frontend/WhatsAppWebCommunication.js'), 'utf8')
            .replace(/^import .*;\r?\n/gm, '');
        // Skip network/session startup; exercise the actual page functions below.
        source = source.slice(0, source.indexOf("document.addEventListener('DOMContentLoaded'"))
            + source.slice(source.indexOf('function cache()'));
        await page.addScriptTag({content: `
            const showToast = () => {};
            const apiClient = {get: async url => {
                if (url.includes('/progress-report/exams?')) return {exams:['Midterm','Final']};
                if (url.includes('/report-subjects?')) return {subjects:['Maths','Science']};
                if (url.includes('/fee-heads?')) return {heads:['Tuition','Transport']};
                if (url.includes('/preview/fee-reminders?')) {
                    const heads = new URLSearchParams(url.split('?')[1]).getAll('fee_heads');
                    return {rows:[{Stud_ID:122,balance:heads.length ? '14000.00' : '18000.00'}, {Stud_ID:'139',balance:'2500.50'}]};
                }
                throw Error('Unexpected API request: ' + url);
            }};
            ${source}
            cache();
            enableListboxToggles();
            state.currentYear='2026-2027'; state.schoolName='Test School';
            state.contacts=[{id:'s122',stud_id:'122',name:'First Student',parent_name:'First Parent',course:'I',section:'A'},
                {id:'s139',stud_id:'139',name:'Second Student',parent_name:'Second Parent',course:'I',section:'A'}];
            state.activeContactId='s122';
            els.course.innerHTML='<option value="I">I</option>';
            els.section.innerHTML='<option value="A">A</option>';
            selectCampaign('fees');
            window.feeTest={state,els,renderThreadPreview,buildRecipientTokens,renderTemplateTokens,selectCampaign};
        `});
        assert.equal(await page.locator('#wa-fee-head-search').count(), 0);
        await page.locator('#wa-fee-heads option').first().waitFor({state:'attached'});
        const selection = id => page.locator(id).evaluate(select => Array.from(select.selectedOptions, o => o.value));
        await page.locator('#wa-fee-heads option').nth(0).click();
        await page.locator('#wa-fee-heads option').nth(1).click();
        assert.deepEqual(await selection('#wa-fee-heads'), ['Tuition','Transport']);
        await page.locator('#wa-fee-heads option').nth(0).click();
        assert.deepEqual(await selection('#wa-fee-heads'), ['Transport']);
        await page.locator('#wa-fee-heads option').nth(1).click();
        assert.deepEqual(await selection('#wa-fee-heads'), []);
        await page.locator('#wa-fee-heads option').nth(0).click();
        assert.match(await page.locator('#wa-thread-preview').innerText(), /load fee balances/);
        await page.click('#wa-build-campaign');
        await page.waitForFunction(() => document.querySelector('#wa-thread-preview').textContent.includes('14,000.00'));
        let preview = await page.locator('#wa-thread-preview').innerText();
        assert.match(preview, /Fee heads: Tuition/);
        assert.doesNotMatch(preview, /Value not loaded|\{\{fee_/);
        assert.equal(await page.evaluate(async () => {
            const t = window.feeTest, contact = t.state.contacts[0];
            const tokens = await t.buildRecipientTokens(contact);
            return t.renderTemplateTokens(t.els.message.value, contact) === t.renderTemplateTokens(t.els.message.value, contact, tokens);
        }), true, 'Preview and delivery use the same selected-head amount');
        await page.evaluate(() => {feeTest.state.activeContactId='s139';feeTest.renderThreadPreview();});
        assert.match(await page.locator('#wa-thread-preview').innerText(), /2,500.50/);
        await page.evaluate(() => {
            feeTest.state.contacts.push({id:'parent122',kind:'parent',stud_id:'122',name:'First Parent',student_name:'First Student'});
            feeTest.state.activeContactId='parent122';feeTest.renderThreadPreview();
        });
        assert.match(await page.locator('#wa-thread-preview').innerText(), /14,000.00/);
        await page.selectOption('#wa-fee-heads', []);
        preview = await page.locator('#wa-thread-preview').innerText();
        assert.match(preview, /load fee balances/);
        assert.doesNotMatch(preview, /14,000.00/);
        await page.click('#wa-build-campaign');
        await page.waitForFunction(() => document.querySelector('#wa-thread-preview').textContent.includes('18,000.00'));
        assert.match(await page.locator('#wa-thread-preview').innerText(), /All due fee heads/);
        await page.evaluate(() => {feeTest.state.feePreview.clear();feeTest.renderThreadPreview();});
        preview = await page.locator('#wa-thread-preview').innerText();
        assert.match(preview, /Fee data unavailable/);
        assert.doesNotMatch(preview, /18,000.00|₹0.00/);
        // Recreated campaign lists and the Student tools list use the same behavior.
        for (const category of ['report','exams']) {
            await page.evaluate(category => feeTest.selectCampaign(category), category);
            await page.locator('#wa-campaign-exams option').first().waitFor({state:'attached'});
            assert.deepEqual(await selection('#wa-campaign-exams'), ['Midterm','Final']);
            await page.locator('#wa-campaign-exams option').first().click();
            assert.deepEqual(await selection('#wa-campaign-exams'), ['Final']);
            await page.locator('#wa-campaign-exams option').first().click();
            assert.deepEqual(await selection('#wa-campaign-exams'), ['Midterm','Final']);
            await page.locator('#wa-campaign-subjects option').first().waitFor({state:'attached'});
            await page.locator('#wa-campaign-subjects option').first().click();
            assert.deepEqual(await selection('#wa-campaign-subjects'), ['Maths']);
            await page.locator('#wa-campaign-subjects option').first().click();
            assert.deepEqual(await selection('#wa-campaign-subjects'), []);
            await page.locator('#wa-campaign-exams option').first().click();
            await page.locator('#wa-campaign-exams option').nth(1).click();
            assert.deepEqual(await selection('#wa-campaign-exams'), []);
            assert.equal(await page.locator('#wa-campaign-subjects option').count(), 0);
        }
        await page.evaluate(() => {
            feeTest.els.reportExam.innerHTML='<option value="Midterm">Midterm</option><option value="Final">Final</option>';
            feeTest.els.reportExam.closest('[data-tool-panel]').classList.add('active');
            feeTest.els.reportExam.closest('details').open=true;
        });
        const reportOption = page.locator('#wa-report-exam option').first();
        await reportOption.click();
        assert.deepEqual(await selection('#wa-report-exam'), ['Midterm']);
        await reportOption.click();
        assert.deepEqual(await selection('#wa-report-exam'), []);
        assert.deepEqual(errors, []);
        console.log('PASS: fee preview and delivery parity; click-to-toggle fee heads, progress report/notice exams, subjects and Student tools exams; selections preserve other options and can all be cleared. No messages sent.');
    } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
