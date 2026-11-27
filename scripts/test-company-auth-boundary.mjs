import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../frontend/common/common.js', import.meta.url), 'utf8');
const classifier = source.slice(source.indexOf('export function isCompanyAdminPage()'), source.indexOf('export async function verifySessionAsync()')).replace('export ', '');
const verify = source.slice(source.indexOf('export async function verifySessionAsync()'), source.indexOf('export async function logoutAsync()')).replace('export ', '');
const initializer = source.slice(source.indexOf("document.addEventListener('DOMContentLoaded', async () => {"), source.indexOf("window.addEventListener('online', () => {"));

function context(pathname, search = '') {
    const calls = [];
    const listeners = {};
    const state = vm.createContext({
        window: { location: { pathname, search, href: 'unchanged' } }, URLSearchParams,
        document: { addEventListener: (name, fn) => { listeners[name] = fn; } },
        redirectIfSetupRequired: async () => { calls.push('school-setup'); return false; },
        retryReadResponse: async request => request(),
        initAutoSection: () => {},
        apiFetch: async path => { calls.push(path); return { ok: true }; },
        parseResponsePayload: async () => ({ role: 'admin', data: { ready: true } }),
        filterPageLinksForUser: () => {}, buildPageUrl: value => value,
        buildParentLoginUrl: () => 'parent/ParentLogin.html', console,
    });
    vm.runInContext(classifier + verify + initializer, state);
    return { state, calls, listeners };
}

for (const [path, query] of [['/CompanyAdmin.html', ''], ['/CollegeApprovals.html', ''], ['/Usage.html', '?company=1']]) {
    test(`${path}${query} never runs school authentication or global school initialization`, async () => {
        const { state, calls, listeners } = context(path, query);
        assert.equal(await vm.runInContext('verifySessionAsync()', state), null);
        await listeners.DOMContentLoaded();
        assert.deepEqual(calls, []);
        assert.equal(state.window.location.href, 'unchanged');
    });
}

test('school Usage still verifies the school session when using the shared guard', async () => {
    const { state, calls } = context('/Usage.html');
    assert.equal((await vm.runInContext('verifySessionAsync()', state)).role, 'admin');
    assert.deepEqual(calls, ['school-setup', '/auth/verify', '/admin/setup-readiness']);
});

for (const page of ['CompanyAdmin', 'Usage']) {
    test(`${page} imports only configuration, without the school initializer`, () => {
        const entry = readFileSync(new URL(`../frontend/${page}.js`, import.meta.url), 'utf8');
        assert.match(entry, /from '\.\/common\/runtime-config\.js'/);
        assert.doesNotMatch(entry, /from '\.\/common\/common\.js'/);
    });
}

test('configuration module has no auth, network calls or browser event handlers', () => {
    const config = readFileSync(new URL('../frontend/common/runtime-config.js', import.meta.url), 'utf8');
    assert.doesNotMatch(config, /fetch\(|addEventListener\(|location\.(?:href|assign|replace)|auth\/verify/);
});
