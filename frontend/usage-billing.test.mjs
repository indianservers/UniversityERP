import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

// Run the actual usage-page renderer with API-shaped data and a minimal DOM.
// No server, credentials or real school records are used by these tests.
function page() {
    const html = readFileSync(new URL('./Usage.html', import.meta.url), 'utf8');
    const source = readFileSync(new URL('./Usage.js', import.meta.url), 'utf8')
        .replace(/^import .*;\r?\n/gm, '').replace(/initialize\(\);\s*$/, '');
    const element = () => ({ children: [], textContent: '', value: '', addEventListener() {},
        append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; },
        get firstChild() { return this.children[0]; } });
    const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(match => [match[1], element()]));
    const context = vm.createContext({ URLSearchParams, Intl, Date, window: {}, location: { search: '' },
        document: { getElementById: id => elements.get(id), createElement: element, querySelectorAll: () => [] } });
    vm.runInContext(source, context);
    return { elements, render(data) { context.response = data; vm.runInContext('data = response; render();', context); } };
}
function response(count, requests, extra, total, base = 899) {
    const totals = { requests, billable: 4000, errors: 500, rejected: 1000, duration_ms: 0, inbound: 0, outbound: 0, slow: 0 };
    return { totals, monthly: totals, modules: [], series: [], started_at: '2026-11-01', all_requests_started_at: '2026-11-09',
        plan: { pack: count == null ? 'Unavailable' : 'Grow', student_count: count, tier_label: '201–400', source: 'automatic', quota: 5000, base_price: base, per_thousand: 20 },
        billing: { free_requests_remaining: Math.max(0, 5000 - requests), extra_requests: extra, base_price_inr: base, extra_usage_inr: extra * .02, estimated_monthly_inr: total, resets_at: '2026-12-01T00:00:00+00:00' } };
}
test('school billing screen uses all requests and displays exact cost breakdown', () => {
    const ui = page(); ui.render(response(201, 5500, 500, 909));
    assert.equal(ui.elements.get('consumed').textContent, '5,500');
    assert.equal(ui.elements.get('estimate').textContent, '₹909.00');
    assert.equal(ui.elements.get('billBreakdown').textContent, '₹899.00 school plan + ₹10.00 extra usage');
    assert.match(ui.elements.get('quotaNote').textContent, /0 free requests remaining · 500 extra requests/);
    assert.match(ui.elements.get('studentTier').textContent, /201 current students/);
    assert.equal(ui.elements.get('billingCards').children.length, 4);
    assert.equal(ui.elements.get('planPack').value, 'Automatic');
});
test('free allowance and unknown student counts do not display a false zero bill', () => {
    const ui = page(); ui.render(response(100, 2500, 0, 0, 0));
    assert.match(ui.elements.get('quotaNote').textContent, /2,500 free requests remaining/);
    assert.equal(ui.elements.get('estimate').textContent, '₹0.00');
    ui.render(response(null, 5001, 1, null, null));
    assert.equal(ui.elements.get('estimate').textContent, 'Unavailable');
    assert.match(ui.elements.get('studentTier').textContent, /Student count unavailable/);
    assert.match(ui.elements.get('billBreakdown').textContent, /₹0.02 extra usage/);
});
