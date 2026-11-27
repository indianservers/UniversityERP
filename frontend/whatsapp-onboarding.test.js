import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { attachWhatsAppOnboarding } from './whatsapp-onboarding.js';

async function fixture(central = false) {
    const dom = new JSDOM('<button id="wa-connect-meta"></button><button id="wa-cancel-meta"></button><button id="wa-verify-meta"></button><p id="wa-onboarding-status"></p><input id="wa-registration-pin">', { url: 'https://school.example' });
    const win = dom.window, calls = [], logins = [], initializations = [];
    win.FB = { init: value => initializations.push(value), login: (callback, options) => logins.push({ callback, options }) };
    const api = {
        get: async () => ({ configured: true, connected: false }),
        post: async (path, payload) => {
            calls.push({ path, payload });
            if (path.endsWith('/start')) return { state: 's'.repeat(43), appId: '12345', configId: '54321', apiVersion: 'v26.0', ...(central ? {onboardingOrigin:'https://edu.example',launchTicket:'signed-ticket'} : {}) };
            return { connected: true, businessName: 'Test School', displayNumber: '+919000000000' };
        },
    };
    let refreshes = 0;
    const dispose = attachWhatsAppOnboarding({ api, refresh: async () => { refreshes++; }, root: win.document, win });
    const button = win.document.getElementById('wa-connect-meta');
    const tick = () => new Promise(resolve => setImmediate(resolve));
    await tick();
    return { win, calls, logins, initializations, button, tick, dispose, refreshes: () => refreshes };
}

{
    const f = await fixture(true);
    try {
        const popup = {postMessage: () => {}, close: () => {}};
        let opened = 0;
        f.win.open = url => { assert.equal(url, 'https://edu.example/WhatsAppConnect.html#signed-ticket'); opened++; return popup; };
        f.button.click(); await f.tick();
        assert.equal(opened, 0);
        assert.equal(f.initializations.length, 0, 'Unique school domains never load or initialize Meta SDK');
        f.button.click(); assert.equal(opened, 1);
        const emit = (origin, source, state) => f.win.dispatchEvent(new f.win.MessageEvent('message', {origin, source, data:{type:'SCHOOL_WHATSAPP_AUTH',state,code:'auth-code',wabaId:'12345',phoneNumberId:'67890'}}));
        emit('https://evil.example', popup, 's'.repeat(43));
        emit('https://edu.example', null, 's'.repeat(43));
        emit('https://edu.example', popup, 'wrong-state');
        assert.equal(f.calls.filter(c=>c.path.endsWith('/complete')).length, 0);
        emit('https://edu.example', popup, 's'.repeat(43)); await f.tick();
        assert.equal(f.calls.filter(c=>c.path.endsWith('/complete')).length, 1);
        emit('https://edu.example', popup, 's'.repeat(43)); await f.tick();
        assert.equal(f.calls.filter(c=>c.path.endsWith('/complete')).length, 1);
    } finally { f.dispose(); f.win.close(); }
}

{
    const f = await fixture();
    try {
        const real = f.win.FB;
        let placeholderCalls = 0;
        f.win.FB = { __buffer: {}, init: () => { placeholderCalls++; }, login: () => { placeholderCalls++; } };
        f.button.click(); await f.tick();
        f.win.document.getElementById('school-meta-sdk').dispatchEvent(new f.win.Event('load'));
        await f.tick();
        assert.equal(f.button.disabled, true, 'Loader script load must not mark the buffering SDK ready');
        assert.equal(placeholderCalls, 0);
        f.win.FB = real;
        f.win.fbAsyncInit(); await f.tick();
        assert.equal(f.button.disabled, false);
        f.button.click();
        assert.equal(f.logins.length, 1, 'Login must call the real SDK after fbAsyncInit');
        assert.equal(placeholderCalls, 0);
    } finally { f.dispose(); f.win.close(); }
}

for (const order of ['code-first', 'assets-first']) {
    const f = await fixture();
    try {
        f.button.click(); await f.tick();
        assert.equal(f.logins.length, 0, 'Preparation must not open a popup after an await');
        assert.equal(f.initializations[0].fedCM, false, 'Business Login must use the popup flow');
        f.button.click();
        assert.equal(f.logins.length, 1, 'Popup launch must be synchronous with the user click');
        assert.equal(f.logins[0].options.response_type, 'code');
        const emit = origin => f.win.dispatchEvent(new f.win.MessageEvent('message', { origin,
            data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '12345', phone_number_id: '67890' } }) }));
        emit('https://evil.example');
        assert.equal(f.calls.filter(c => c.path.endsWith('/complete')).length, 0);
        if (order === 'code-first') f.logins[0].callback({ authResponse: { code: 'one-use-code' } });
        emit('https://www.facebook.com');
        if (order === 'assets-first') f.logins[0].callback({ authResponse: { code: 'one-use-code' } });
        emit('https://www.facebook.com');
        await f.tick();
        assert.equal(f.calls.filter(c => c.path.endsWith('/complete')).length, 1, 'Duplicate finish events must not exchange the code twice');
        assert.equal(f.refreshes(), 1);
        assert.equal(f.button.disabled, false);
        assert.equal(f.win.localStorage.length, 0);
    } finally { f.dispose(); f.win.close(); }
}
{
    const f = await fixture();
    try {
        f.button.click(); await f.tick(); f.button.click();
        f.win.document.getElementById('wa-cancel-meta').click();
        f.logins[0].callback({ authResponse: { code: 'late-code' } });
        await f.tick();
        assert.equal(f.calls.filter(c => c.path.endsWith('/complete')).length, 0, 'Cancelled sessions ignore late callbacks');
        assert.equal(f.button.disabled, false);
    } finally { f.dispose(); f.win.close(); }
}
{
    const f = await fixture();
    try {
        f.win.FB.login = () => { throw new Error('blocked'); };
        f.button.click(); await f.tick(); f.button.click();
        assert.equal(f.button.disabled, false, 'SDK launch errors must leave a retry action');
        assert.match(f.win.document.getElementById('wa-onboarding-status').textContent, /could not open/);
    } finally { f.dispose(); f.win.close(); }
}
console.log('PASS: synchronous popup, FedCM opt-out, both callback orders, origin filtering, duplicate protection, cancel/late callback, popup failure, no stored secrets. SDK/API mocked; no live authorization.');
