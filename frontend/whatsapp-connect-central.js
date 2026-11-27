// The central origin is shared by schools with independent domains. No cookies
// or credentials cross tenants: the authenticated opener completes the exchange.
const button = document.getElementById('continue');
const status = document.getElementById('status');
const school = document.getElementById('school');
let session, code, assets, sent = false, launched = false;
const ticket = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
function report(message) { status.textContent = message; }
function send() {
    if (!session || !code || !assets || sent || !window.opener) return;
    sent = true;
    window.opener.postMessage({ type: 'SCHOOL_WHATSAPP_AUTH', state: session.state, code, ...assets }, session.returnOrigin);
    code = null;
    report('Meta authorization received. Your school dashboard is verifying the connection…');
}
window.addEventListener('message', event => {
    if (!session) return;
    if (event.source === window.opener && event.origin === session.returnOrigin && event.data?.type === 'SCHOOL_WHATSAPP_RESULT' && event.data.state === session.state) {
        report(event.data.success ? 'WhatsApp connected. You can close this window and return to your school dashboard.' : 'Your school could not verify the connection. Return to its dashboard to review the error and start again.');
        return;
    }
    if (!launched || event.origin !== 'https://www.facebook.com') return;
    let value;
    try { value = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
    if (value?.type !== 'WA_EMBEDDED_SIGNUP') return;
    if (['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(value.event)) {
        if (!/^\d{5,40}$/.test(String(value.data?.waba_id)) || !/^\d{5,40}$/.test(String(value.data?.phone_number_id))) {
            report('Meta did not return the account and phone identifiers. Return to your school and start again.'); return;
        }
        assets = { wabaId: String(value.data.waba_id), phoneNumberId: String(value.data.phone_number_id) }; send();
    } else if (['CANCEL', 'ERROR'].includes(value.event) && !sent) {
        report('Meta signup did not finish. Return to your school dashboard and start a new connection.');
    }
});
async function prepare() {
    if (!ticket || !window.opener) return;
    try {
        const response = await fetch('/api/integrations/whatsapp/onboarding/bootstrap', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || 'School signup link is unavailable');
        session = result;
        school.textContent = 'School dashboard: ' + session.returnOrigin;
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Meta SDK could not load. Return to your school and try again.')), 15000);
            window.fbAsyncInit = () => { clearTimeout(timeout); resolve(); };
            const script = document.createElement('script'); script.src = 'https://connect.facebook.net/en_US/sdk.js'; script.async = true; script.crossOrigin = 'anonymous';
            script.onerror = () => { clearTimeout(timeout); reject(new Error('Meta SDK could not load.')); };
            document.body.appendChild(script);
        });
        window.FB.init({ appId: session.appId, version: session.apiVersion, cookie: true, xfbml: false, fedCM: false });
        button.hidden = false; button.disabled = false;
        report('Ready. Continue to Meta to authorize your school’s business account.');
        setTimeout(() => { if (!sent) { button.disabled = true; session = null; code = null; assets = null; report('This signup link expired. Start again from your school dashboard.'); } }, 10 * 60 * 1000);
    } catch (error) { report(error.message); }
}
button.addEventListener('click', () => {
    if (!session || launched) return;
    launched = true; button.disabled = true;
    report('Complete the Meta popup, then return here.');
    try {
        window.FB.login(response => {
            if (sent) return;
            if (response.authResponse?.code) { code = response.authResponse.code; send(); }
            else report('Meta did not return an authorization code. Start again from your school dashboard.');
        }, { config_id: session.configId, response_type: 'code', override_default_response_type: true, extras: { version: 'v4' } });
    } catch { report('Meta could not open. Allow popups and start again from your school dashboard.'); }
});
void prepare();
