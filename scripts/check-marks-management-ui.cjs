const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
(async () => {
    const browser = await chromium.launch({
        headless: true,
        executablePath:
            'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    });
    const page = await browser.newPage({
        viewport: { width: 1448, height: 1086 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error' && msg.text().includes('AG Grid'))
            console.log(msg.text());
    });
    const papers = ['Hindi', 'English', 'Maths', 'Science', 'Social'].map(
        (name, i) => ({ index: i + 1, name, max: 100, pass: 35 }),
    );
    let rows = [
        {
            id: 1,
            stud_id: '1',
            name: 'Sai',
            mark1: null,
            mark2: 76,
            mark3: 67,
            mark4: 87,
            mark5: 99,
            version: 'v1',
        },
        {
            id: 2,
            stud_id: '2',
            name: 'Vamsi',
            mark1: 54,
            mark2: 76,
            mark3: 56,
            mark4: 77,
            mark5: 79,
            version: 'v2',
        },
    ];
    let revision = 0,
        status = 'draft',
        saveCount = 0;
    await page.route('**/api/**', async (route) => {
        const u = new URL(route.request().url()),
            p = u.pathname,
            method = route.request().method();
        let data = { status: 'success' };
        if (p.endsWith('/auth/verify'))
            data = { role: 'admin', username: 'ui-test' };
        else if (p.endsWith('/setup-readiness'))
            data = { data: { ready: true } };
        else if (p.endsWith('/school/info') || p.endsWith('/school-profile'))
            data = {
                school_name: 'Local School',
                data: { school_name: 'Local School' },
            };
        else if (p.endsWith('/exams/courses')) data = { courses: ['I Class'] };
        else if (p.endsWith('/currentAcademicYear'))
            data = { data: { AcademicYear: '2026-2027' } };
        else if (p.endsWith('/exams/sections')) data = { sections: ['A'] };
        else if (p.endsWith('/exams/list'))
            data = { exams: [{ Exam: 'Term 1' }, { Exam: 'Term 0' }] };
        else if (p.endsWith('/marks/list'))
            data = {
                marks: rows,
                papers,
                total_papers: 5,
                grade_rules: [
                    { Grade: 'A', Min: 80, Max: 100 },
                    { Grade: 'B', Min: 60, Max: 79.9 },
                    { Grade: 'C', Min: 0, Max: 59.9 },
                ],
                workflow: { status, revision },
                can_approve: true,
            };
        else if (p.endsWith('/marks/save')) {
            const body = route.request().postDataJSON();
            saveCount++;
            revision++;
            for (const e of body.entries) {
                const row = rows.find((r) => r.id === e.id);
                Object.assign(row, e.marks);
                row.version += 'n';
            }
            data = {
                saved: body.entries.map((e) => ({
                    id: e.id,
                    version: rows.find((r) => r.id === e.id).version,
                })),
            };
        } else if (p.endsWith('/marks/workflow')) {
            const b = route.request().postDataJSON();
            status = {
                submit: 'submitted',
                approve: 'approved',
                lock: 'locked',
                reopen: 'draft',
            }[b.action];
            revision++;
            data = { workflow: { status, revision } };
        } else if (p.endsWith('/marks/history')) data = { history: [] };
        else if (p.endsWith('/marks/copy-source'))
            data = { papers, students: rows.map((r) => ({ ...r, mark1: 90 })) };
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(data),
        });
    });
    await page.goto('http://127.0.0.1:5174/MasteringMarks.html');
    await page.selectOption('#mm-course', 'I Class');
    await page.selectOption('#mm-exam', 'Term 1');
    await page.getByRole('button', { name: 'Load Marksheet' }).click();
    await page.waitForSelector('.mm-score');
    assert.equal(
        await page.locator('.ag-center-cols-container .mm-score').count(),
        10,
    );
    await page.screenshot({
        path: 'artifacts/marks-management/desktop.png',
        fullPage: true,
    });
    const mark = page.locator(
        '.ag-center-cols-container input[data-row="1"][data-field="mark1"]',
    );
    await mark.fill('90');
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#mm-completed').innerText(), '2');
    assert.match(await page.locator('#mm-dirty').innerText(), /1 students/);
    await mark.fill('101');
    assert.equal(await mark.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.locator('#mm-save').isDisabled(), true);
    await mark.fill('90');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+y');
    await page.locator('#mm-save').click();
    await page.waitForTimeout(100);
    assert.equal(saveCount, 1);
    await page.locator('#mm-tools-toggle').click();
    await page.locator('#mm-search').fill('Vamsi');
    await page.waitForTimeout(600);
    assert.equal(
        await page.locator('.ag-center-cols-container .ag-row').count(),
        1,
    );
    await page.locator('#mm-search').fill('');
    await page.locator('#mm-grades').click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.locator('#mm-copy').click();
    await page
        .getByRole('button', { name: 'Preview marks', exact: true })
        .click();
    await page.waitForSelector('#mm-dialog table');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    // Spreadsheet paste previews a rectangular block, then supports batch undo.
    await mark.evaluate((input) => {
        const clipboard = new DataTransfer();
        clipboard.setData('text/plain', '88\t77\n55\t66');
        input.dispatchEvent(
            new ClipboardEvent('paste', {
                clipboardData: clipboard,
                bubbles: true,
                cancelable: true,
            }),
        );
    });
    await page.waitForSelector('#mm-dialog table');
    assert.equal(await page.locator('#mm-dialog tbody tr').count(), 4);
    await page
        .getByRole('button', { name: 'Apply changes', exact: true })
        .click();
    assert.equal(await mark.inputValue(), '88');
    await page.locator('#mm-undo').click();
    assert.equal(await mark.inputValue(), '90');
    // Excel import uses the same subject mapping and validation as paste.
    const excel = await page.evaluate(() => {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(
            wb,
            XLSX.utils.aoa_to_sheet([
                ['Student ID', 'Hindi', 'English'],
                ['1', 88, 77],
            ]),
            'Marks',
        );
        return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
    });
    await page
        .locator('#mm-import-file')
        .setInputFiles({
            name: 'marks.xlsx',
            mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            buffer: Buffer.from(excel, 'base64'),
        });
    await page.waitForSelector('#mm-dialog table');
    assert.equal(await page.locator('#mm-dialog tbody tr').count(), 2);
    await page
        .getByRole('button', { name: 'Apply changes', exact: true })
        .click();
    assert.equal(await mark.inputValue(), '88');
    await page.locator('#mm-undo').click();
    // Multi-select absence can target one subject and remains undoable.
    await page
        .getByRole('checkbox', { name: 'Select Sai', exact: true })
        .check();
    await page
        .locator('button[onclick="marksEngine.markSelectedAbsent()"]')
        .click();
    await page.selectOption('#mm-bulk-subject', '2');
    await page
        .getByRole('button', { name: 'Preview changes', exact: true })
        .click();
    await page
        .getByRole('button', { name: 'Apply changes', exact: true })
        .click();
    assert.equal(
        await page
            .locator(
                '.ag-center-cols-container input[data-row="1"][data-field="mark2"]',
            )
            .inputValue(),
        'AB',
    );
    await page.locator('#mm-undo').click();
    // An attempted context switch preserves edits when discard is declined.
    await mark.fill('91');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.selectOption('#mm-exam', 'Term 0');
    assert.equal(await page.locator('#mm-exam').inputValue(), 'Term 1');
    await page.locator('#mm-undo').click();
    await page.locator('#mm-history').click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.locator('#mm-auto').check();
    await mark.fill('89');
    await page.waitForTimeout(1900);
    assert.equal(saveCount, 2);
    await page.locator('#mm-review').click();
    await page
        .getByRole('button', { name: 'Submit for review', exact: true })
        .click();
    await page.waitForTimeout(150);
    assert.equal(await mark.isDisabled(), true);
    await page.locator('#mm-review').click();
    await page
        .getByRole('button', { name: 'Approve marks', exact: true })
        .click();
    await page.locator('#mm-review').click();
    await page
        .getByRole('button', { name: 'Lock marksheet', exact: true })
        .click();
    assert.equal(status, 'locked');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.mm-mobile').isVisible(), true);
    assert.equal(await page.locator('#mm-grid').isVisible(), false);
    await page.screenshot({
        path: 'artifacts/marks-management/mobile.png',
        fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
        'Passed browser checks: visible inputs, calculations, validation, undo/redo, save, search, grade rules, copy/import/paste previews, batch undo, bulk absence, leave protection, history, auto-save, review, lock and mobile view.',
    );
    await browser.close();
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
