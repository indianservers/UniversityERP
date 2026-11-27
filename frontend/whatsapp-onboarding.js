// Meta's Login for Business popup is launched synchronously from a second click.
// Credentials and authorization codes are never saved in browser storage.
export function attachWhatsAppOnboarding({ api, refresh, root = document, win = window }) {
    const connect = root.getElementById('wa-connect-meta');
    const cancel = root.getElementById('wa-cancel-meta');
    const verify = root.getElementById('wa-verify-meta');
    const notice = root.getElementById('wa-onboarding-status');
    const pin = root.getElementById('wa-registration-pin');
    const base = '/admin/integrations/whatsapp';
    let session = null, sdk = null, flow = {}, timer = null, generation = 0;
    const report = message => { notice.textContent = message; };
    function reset() {
        if (flow.popup && !flow.completing) flow.popup.close();
        generation += 1;
        win.clearTimeout(timer);
        session = null; flow = {};
        connect.disabled = false; connect.textContent = 'Connect with Meta';
        cancel.hidden = true;
    }
    async function complete() {
        if (!session || !flow.code || !flow.wabaId || !flow.phoneNumberId || flow.completing) return;
        flow.completing = true;
        cancel.disabled = true;
        const current = session;
        try {
            const result = await api.post(base + '/onboarding/complete', {
                state: current.state, code: flow.code, wabaId: flow.wabaId,
                phoneNumberId: flow.phoneNumberId, registrationPin: flow.pin || null,
            });
            report(`Connected: ${result.businessName || ''} ${result.displayNumber || ''}. Select approved templates below before enabling notifications.`);
            pin.value = '';
            await refresh();
            verify.disabled = false;
            flow.popup?.postMessage({ type: 'SCHOOL_WHATSAPP_RESULT', state: current.state, success: true }, current.onboardingOrigin);
        } catch (error) {
            flow.popup?.postMessage({ type: 'SCHOOL_WHATSAPP_RESULT', state: current.state, success: false }, current.onboardingOrigin);
            report(error.message || 'Unable to complete connection. Start again.');
        }
        finally { cancel.disabled = false; reset(); }
    }
    function receive(event) {
        if (session?.onboardingOrigin && flow.launched && event.origin === session.onboardingOrigin && event.source === flow.popup) {
            const value = event.data;
            if (value?.type !== 'SCHOOL_WHATSAPP_AUTH' || value.state !== session.state || flow.completing) return;
            flow.code = value.code; flow.wabaId = value.wabaId; flow.phoneNumberId = value.phoneNumberId;
            void complete(); return;
        }
        if (!session || !flow.launched || event.origin !== 'https://www.facebook.com') return;
        let value;
        try { value = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; }
        catch { return; }
        if (value?.type !== 'WA_EMBEDDED_SIGNUP') return;
        if (['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(value.event)) {
            flow.wabaId = String(value.data?.waba_id || '');
            flow.phoneNumberId = String(value.data?.phone_number_id || '');
            if (!flow.wabaId || !flow.phoneNumberId) {
                report('Meta did not return a business account and phone number. Cancel and retry with a supported account.');
                return;
            }
            void complete();
        } else if (['CANCEL', 'ERROR'].includes(value.event) && !flow.completing) {
            reset(); report('Meta signup did not finish. You can start again.');
        }
    }
    async function loadSDK() {
        const ready = () => win.FB && !('__buffer' in win.FB);
        if (ready()) return win.FB;
        return new Promise((resolve, reject) => {
            const previous = win.fbAsyncInit;
            let script = root.getElementById('school-meta-sdk');
            const timeout = win.setTimeout(() => reject(new Error('Meta SDK did not load. Check connectivity and try again.')), 15000);
            const loaded = () => { if (ready()) { win.clearTimeout(timeout); resolve(win.FB); } };
            win.fbAsyncInit = () => { try { previous?.(); } finally { loaded(); } };
            if (!script) {
                script = root.createElement('script'); script.id = 'school-meta-sdk';
                script.src = 'https://connect.facebook.net/en_US/sdk.js'; script.async = true;
                script.crossOrigin = 'anonymous';
                script.addEventListener('load', loaded, { once: true });
                script.addEventListener('error', () => { win.clearTimeout(timeout); script.remove(); reject(new Error('Meta SDK failed to load')); }, { once: true });
                root.body.appendChild(script);
            } else {
                script.addEventListener('load', loaded, { once: true });
            }
            loaded();
        });
    }
    async function prepare() {
        const version = ++generation;
        connect.disabled = true; connect.textContent = 'Preparing…';
        try {
            if (pin.value && !/^\d{6}$/.test(pin.value)) throw new Error('Use a six-digit PIN for a new number, or leave it blank for an existing number.');
            const next = await api.post(base + '/onboarding/start', {});
            const loaded = next.onboardingOrigin ? null : await loadSDK();
            if (version !== generation) return;
            loaded?.init({ appId: next.appId, version: next.apiVersion, cookie: true, xfbml: false, fedCM: false });
            sdk = loaded; session = next; flow = { pin: pin.value };
            connect.textContent = 'Continue to Meta'; cancel.hidden = false;
            report('Ready. Continue to Meta to select your school’s account and phone number.');
            timer = win.setTimeout(() => {
                if (flow.completing) return;
                reset(); report('Signup expired. Start a new connection.');
            }, 10 * 60 * 1000);
        } catch (error) { reset(); report(error.message || 'Unable to prepare signup.'); }
        finally { if (version === generation) connect.disabled = false; }
    }
    function launch() {
        if (!session || (!sdk && !session.onboardingOrigin) || flow.launched) return;
        const current = session;
        connect.disabled = true; connect.textContent = 'Waiting for Meta…'; flow.launched = true;
        report('Complete the Meta popup. If it does not appear, check popup permissions or cancel and try again.');
        try {
            if (current.onboardingOrigin) {
                flow.popup = win.open(current.onboardingOrigin + '/WhatsAppConnect.html#' + encodeURIComponent(current.launchTicket), '_blank');
                if (!flow.popup) throw new Error('Popup blocked');
                flow.popup.focus?.();
                return;
            }
            sdk.login(response => {
                if (current !== session) return;
                if (response.authResponse?.code) { flow.code = response.authResponse.code; void complete(); }
                else if (!flow.completing) { reset(); report('Authorization was cancelled or returned no code. Start again.'); }
            }, { config_id: current.configId, response_type: 'code', override_default_response_type: true, extras: { version: 'v4' } });
        } catch { reset(); report('Meta could not open. Check popup permissions and start again.'); }
    }
    connect.addEventListener('click', () => { if (session) launch(); else void prepare(); });
    cancel.addEventListener('click', () => { if (!flow.completing) { reset(); report('Signup cancelled. Your existing connection was kept.'); } });
    verify.addEventListener('click', async () => {
        verify.disabled = true;
        try {
            const result = await api.post(base + '/connection/check', {});
            report(`Verified with Meta: ${result.businessName || ''} ${result.displayNumber || ''}`);
        } catch (error) { report(error.message || 'Connection verification failed.'); }
        finally { verify.disabled = false; }
    });
    win.addEventListener('message', receive);
    api.get(base + '/onboarding/status').then(status => {
        connect.disabled = !status.configured;
        verify.disabled = !status.connected;
        report(!status.configured ? 'Self-service onboarding needs platform configuration. Contact your administrator.' : status.connected ? 'An account is saved. Verify it with Meta or connect a replacement.' : 'Connect your school’s WhatsApp account securely through Meta.');
    }).catch(error => { connect.disabled = true; report(error.message || 'Unable to check WhatsApp setup.'); });
    return () => { reset(); win.removeEventListener('message', receive); };
}
