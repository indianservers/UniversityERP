import { API_BASE, apiClient, clearOfflineSyncCache, clearSessionCache, ERP_SOFTWARE_VERSION, getSetupStatus, parseResponsePayload, redirectIfSetupRequired, SOFTWARE_VERSION_LABEL } from './common/common.js?v=20260612-api-origin-clean';

// ── DOM refs (kept compatible with existing IDs) ─────────────────────────────
const loginForm        = document.getElementById('loginForm');
const btnLogin         = document.getElementById('btnLogin');
const btnText          = document.getElementById('btnText');
const schoolCodeInput  = document.getElementById('school_code');
const schoolCodeText   = document.getElementById('schoolCodeText');
const serviceStatus    = document.getElementById('serviceStatus');
const serviceStatusTitle   = document.getElementById('serviceStatusTitle');
const serviceStatusMessage = document.getElementById('serviceStatusMessage');
const serviceStatusIcon    = serviceStatus?.querySelector('i');
const erpLogoText         = document.getElementById('erpLogoText');
const softwareVersionText  = document.getElementById('softwareVersionText');
const softwareVersionFooter = document.getElementById('softwareVersionFooter');
const systemStatusBadge = document.getElementById('systemStatusBadge');
const systemStatusText  = document.getElementById('systemStatusText');

let backendReachable = false;
let failedAttempts   = 0;
const LOGIN_INFO_FALLBACK_API = 'http://67.205.171.121/api';

// ── Service Status ───────────────────────────────────────────────────────────
function updateSystemStatusBadge(type, title = '') {
    if (!systemStatusBadge) return;
    const isAuthError = /authentication/i.test(title);
    const state = isAuthError || type === 'success'
        ? 'online'
        : type === 'error'
            ? 'offline'
            : 'checking';
    const label = state === 'online' ? 'Online' : state === 'offline' ? 'Offline' : 'Checking';

    systemStatusBadge.classList.remove('checking', 'online', 'offline');
    systemStatusBadge.classList.add(state);
    systemStatusBadge.title = `Backend service ${label.toLowerCase()}`;
    if (systemStatusText) systemStatusText.textContent = label;
}

function setServiceStatus(type, title, message) {
    updateSystemStatusBadge(type, title);
    if (!serviceStatus) return;
    serviceStatus.classList.remove('service-status--checking', 'service-status--success', 'service-status--error');
    serviceStatus.classList.add(`service-status--${type}`, 'is-visible');
    if (serviceStatusTitle)   serviceStatusTitle.textContent   = title;
    if (serviceStatusMessage) serviceStatusMessage.textContent = message;
    if (serviceStatusIcon) {
        serviceStatusIcon.className = type === 'success'
            ? 'ph ph-check-circle'
            : type === 'error'
                ? 'ph ph-warning-circle'
                : 'ph ph-circle-notch';
    }
}

function setLoginEnabled(enabled, text = 'AUTHENTICATE ACCESS') {
    if (!btnLogin) return;
    btnLogin.disabled = !enabled;
    if (btnText) btnText.textContent = text;
}

function getConnectivityMessage(error) {
    const msg = error?.message || '';
    if (/502|bad gateway|failed to fetch|networkerror|load failed|unable to determine setup status/i.test(msg))
        return 'ERP backend is not reachable. Start the backend service and then refresh this page.';
    return msg || 'ERP backend is not reachable. Start the backend service and then refresh this page.';
}

async function checkBackendStatus({ quiet = false } = {}) {
    if (!quiet) {
        backendReachable = false;
        setLoginEnabled(false, 'CHECKING SERVICE...');
        setServiceStatus('checking', 'Checking ERP service', 'Verifying backend connectivity...');
    }
    try {
        const status = await getSetupStatus();
        backendReachable = true;
        setLoginEnabled(true);
        setServiceStatus('success', 'ERP service online', 'Backend connection verified. You can sign in.');
        return status;
    } catch (error) {
        backendReachable = false;
        setLoginEnabled(false, 'SERVICE OFFLINE');
        setServiceStatus('error', 'ERP backend unavailable', getConnectivityMessage(error));
        return null;
    }
}

// ── Live Clock ───────────────────────────────────────────────────────────────
function initClock() {
    const timeEl = document.getElementById('clockTime');
    const dateEl = document.getElementById('clockDate');
    function tick() {
        const now = new Date();
        if (timeEl) timeEl.textContent = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (dateEl) dateEl.textContent = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    }
    tick();
    setInterval(tick, 1000);
}

// ── Time Greeting ────────────────────────────────────────────────────────────
function setGreeting() {
    const el = document.getElementById('greetingText') || document.getElementById('greeting');
    if (!el) return;
    const h = new Date().getHours();
    const text = h < 12 ? 'Good Morning \u2014 Welcome Back!'
               : h < 17 ? 'Good Afternoon \u2014 Welcome Back!'
               : h < 21 ? 'Good Evening \u2014 Welcome Back!'
                         : 'Good Evening \u2014 Welcome Back!';
    let index = 0;
    el.textContent = '';

    function type() {
        el.textContent = text.slice(0, index);
        index += 1;
        if (index <= text.length) {
            setTimeout(type, 42);
        }
    }

    type();
}

// ── Canvas Particles ─────────────────────────────────────────────────────────
function initParticles() {
    const canvas = document.getElementById('particleCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W = canvas.width  = window.innerWidth;
    let H = canvas.height = window.innerHeight;
    window.addEventListener('resize', () => {
        W = canvas.width  = window.innerWidth;
        H = canvas.height = window.innerHeight;
    });

    const pts = Array.from({ length: 55 }, () => ({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - .5) * .38, vy: (Math.random() - .5) * .38,
        r: Math.random() * 1.8 + .4,
        op: Math.random() * .45 + .1
    }));

    let mx = W / 2, my = H / 2;
    document.addEventListener('mousemove', e => { mx = e.clientX; my = e.clientY; });

    (function draw() {
        ctx.clearRect(0, 0, W, H);
        pts.forEach(p => {
            p.x += p.vx; p.y += p.vy;
            if (p.x < 0 || p.x > W) p.vx *= -1;
            if (p.y < 0 || p.y > H) p.vy *= -1;
        });
        pts.forEach((a, i) => {
            pts.slice(i + 1).forEach(b => {
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (d < 115) {
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
                    ctx.strokeStyle = `rgba(99,102,241,${.15 * (1 - d / 115)})`;
                    ctx.lineWidth = .5; ctx.stroke();
                }
            });
        });
        pts.forEach(p => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(99,102,241,${p.op})`;
            ctx.fill();
        });
        requestAnimationFrame(draw);
    })();
}

// ── Bokeh Orbs ───────────────────────────────────────────────────────────────
function initBokeh() {
    const field = document.getElementById('bokehField');
    if (!field) return;
    const colors = [
        'rgba(99,102,241,.12)','rgba(168,85,247,.1)',
        'rgba(6,182,212,.08)','rgba(245,158,11,.07)'
    ];
    for (let i = 0; i < 8; i++) {
        const o = document.createElement('div');
        o.className = 'bokeh-orb';
        const s = 80 + Math.random() * 160;
        o.style.cssText = `width:${s}px;height:${s}px;left:${Math.random()*100}%;top:${Math.random()*100}%;background:${colors[i%colors.length]};animation-duration:${8+Math.random()*9}s;animation-delay:${Math.random()*5}s;`;
        field.appendChild(o);
    }
}

// ── Floating Geo Shapes ───────────────────────────────────────────────────────
function initGeoShapes() {
    const field = document.getElementById('geoField');
    if (!field) return;
    const types = ['circle','hex','tri'];
    for (let i = 0; i < 8; i++) {
        const el = document.createElement('div');
        el.className = `geo-shape ${types[i % types.length]}`;
        const s = 18 + Math.random() * 38;
        el.style.cssText = `width:${s}px;height:${s}px;left:${Math.random()*100}%;top:${75+Math.random()*25}%;animation-duration:${14+Math.random()*18}s;animation-delay:${Math.random()*12}s;`;
        field.appendChild(el);
    }
}

// ── Shooting Stars ────────────────────────────────────────────────────────────
function spawnStar() {
    const star = document.createElement('div');
    star.className = 'shooting-star';
    star.style.left = `${Math.random() * 70}%`;
    star.style.top  = `${Math.random() * 50}%`;
    document.body.appendChild(star);
    setTimeout(() => star.remove(), 900);
}
function initShootingStars() {
    (function next() {
        spawnStar();
        setTimeout(next, 3000 + Math.random() * 5000);
    })();
}

// ── Mouse Parallax on Form Panel ─────────────────────────────────────────────
function initParallax() {
    const panel = document.querySelector('.form-panel');
    if (!panel) return;
    const moveGlow = e => {
        const rect = panel.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        panel.style.setProperty('--glow-x', `${Math.max(0, Math.min(100, x))}%`);
        panel.style.setProperty('--glow-y', `${Math.max(0, Math.min(100, y))}%`);
        panel.style.setProperty('--glow-opacity', '.95');
    };

    panel.addEventListener('mousemove', moveGlow);
    panel.addEventListener('mouseenter', moveGlow);
    panel.addEventListener('mouseleave', () => {
        panel.style.setProperty('--glow-opacity', '0');
    });

    document.addEventListener('mousemove', e => {
        const dx = (e.clientX / window.innerWidth  - .5) * 4;
        const dy = (e.clientY / window.innerHeight - .5) * 3;
        panel.style.transform = `perspective(1100px) rotateY(${dx}deg) rotateX(${-dy}deg)`;
    });
    document.addEventListener('mouseleave', () => { panel.style.transform = ''; });
}

// ── Floating Labels ───────────────────────────────────────────────────────────
function initFloatingLabels() {
    document.querySelectorAll('.f-group input').forEach(inp => {
        const g = inp.closest('.f-group');
        inp.addEventListener('focus',  () => g.classList.add('focused'));
        inp.addEventListener('blur',   () => {
            g.classList.remove('focused');
            g.classList.toggle('valid', inp.value.trim().length > 0);
        });
        inp.addEventListener('input',  () => g.classList.toggle('valid', inp.value.trim().length > 0));
    });
}

// ── Password Toggle ───────────────────────────────────────────────────────────
function initPasswordToggle() {
    const btn  = document.getElementById('eyeBtn');
    const icon = document.getElementById('eyeIcon');
    const pwd  = document.getElementById('password');
    if (!btn || !pwd) return;
    btn.addEventListener('click', () => {
        const show = pwd.type === 'password';
        pwd.type = show ? 'text' : 'password';
        if (icon) icon.className = show ? 'ph ph-eye-slash' : 'ph ph-eye';
    });
}

// ── Remember Me ───────────────────────────────────────────────────────────────
function initRememberMe() {
    const cb  = document.getElementById('rememberMe');
    const inp = document.getElementById('username');
    if (!cb || !inp) return;
    const saved = localStorage.getItem('erp_remember_username');
    if (saved) { inp.value = saved; cb.checked = true; inp.closest('.f-group')?.classList.add('valid'); }
}
function saveRememberMe() {
    const cb  = document.getElementById('rememberMe');
    const inp = document.getElementById('username');
    if (!cb || !inp) return;
    if (cb.checked) localStorage.setItem('erp_remember_username', inp.value);
    else localStorage.removeItem('erp_remember_username');
}

// ── Caps Lock Warning ─────────────────────────────────────────────────────────
function initCapsLock() {
    const warn = document.getElementById('capsWarn');
    const pwd  = document.getElementById('password');
    if (!warn || !pwd) return;
    pwd.addEventListener('keyup', e => {
        warn.classList.toggle('on', !!e.getModifierState?.('CapsLock'));
    });
    pwd.addEventListener('focus', () => warn.classList.remove('on'));
}

// ── Key Hint ──────────────────────────────────────────────────────────────────
function initKeyHint() {
    const hint = document.getElementById('keyHint');
    if (!hint) return;
    function check() {
        const ok = !!(document.getElementById('username')?.value.trim()) &&
                   !!(schoolCodeInput?.value.trim()) &&
                   !!(document.getElementById('password')?.value);
        hint.style.display = ok ? 'inline-block' : 'none';
    }
    document.querySelectorAll('#loginForm input').forEach(i => i.addEventListener('input', check));
}

// ── Login Attempts ────────────────────────────────────────────────────────────
function updateAttemptsWarn() {
    const el = document.getElementById('attWarn');
    if (!el) return;
    if (failedAttempts >= 1) {
        el.textContent = `${Math.max(0, 5 - failedAttempts)} attempt${5 - failedAttempts === 1 ? '' : 's'} remaining before lockout.`;
        el.classList.add('on');
    } else {
        el.classList.remove('on');
    }
}

// ── Shake ─────────────────────────────────────────────────────────────────────
function shakeForm() {
    const f = document.getElementById('loginForm');
    if (!f) return;
    f.classList.remove('shake');
    void f.offsetWidth;
    f.classList.add('shake');
    setTimeout(() => f.classList.remove('shake'), 600);
}

// ── Success Burst ─────────────────────────────────────────────────────────────
function showSuccess() {
    const overlay = document.getElementById('successOverlay');
    if (overlay) overlay.classList.add('on');

    // Burst particles from button center
    if (btnLogin) {
        const rect = btnLogin.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top  + rect.height / 2;
        const colors = ['#6366f1','#a855f7','#06b6d4','#34d399','#fbbf24'];
        for (let i = 0; i < 16; i++) {
            const dot = document.createElement('div');
            dot.className = 'burst-dot';
            const angle = (i / 16) * Math.PI * 2;
            const dist  = 80 + Math.random() * 80;
            dot.style.cssText = `
                left:${cx}px;top:${cy}px;
                background:${colors[i % colors.length]};
                --tx:translate(${Math.cos(angle)*dist}px,${Math.sin(angle)*dist}px);
                animation-delay:${Math.random() * .1}s;
            `;
            document.body.appendChild(dot);
            setTimeout(() => dot.remove(), 1000);
        }
    }
}

// ── Magnetic Button ───────────────────────────────────────────────────────────
function initMagneticButton() {
    if (!btnLogin) return;
    btnLogin.addEventListener('mousemove', e => {
        const r = btnLogin.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width  / 2)) / (r.width  / 2);
        const dy = (e.clientY - (r.top  + r.height / 2)) / (r.height / 2);
        btnLogin.style.transform = `translateX(${dx*8}px) translateY(${dy*5}px)`;
    });
    btnLogin.addEventListener('mouseleave', () => { btnLogin.style.transform = ''; });
}

// ── Ripple Effect ─────────────────────────────────────────────────────────────
function addRipple(e) {
    const btn  = e.currentTarget;
    const rect = btn.getBoundingClientRect();
    const r = document.createElement('span');
    r.className = 'ripple';
    r.style.left = `${e.clientX - rect.left - 5}px`;
    r.style.top  = `${e.clientY - rect.top  - 5}px`;
    btn.appendChild(r);
    setTimeout(() => r.remove(), 750);
}

// ── Tab Switcher ──────────────────────────────────────────────────────────────
function initTabs() {
    document.querySelectorAll('.l-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.l-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const isQr = tab.dataset.tab === 'qr';
            const form = document.getElementById('loginForm');
            const qrP  = document.getElementById('qrPanel');
            const capsW = document.getElementById('capsWarn');
            if (form)  form.style.display  = isQr ? 'none' : '';
            if (qrP)   qrP.style.display   = isQr ? 'flex' : 'none';
            if (capsW) capsW.style.display  = isQr ? 'none' : '';
        });
    });
}

// ── Accessibility Toggle ──────────────────────────────────────────────────────
function initA11y() {
    const btn  = document.getElementById('a11yBtn');
    const icon = document.getElementById('a11yIcon');
    if (!btn) return;
    if (localStorage.getItem('erp_hc') === '1') {
        document.body.classList.add('high-contrast');
        if (icon) icon.className = 'ph ph-eye-slash';
    }
    btn.addEventListener('click', () => {
        const on = document.body.classList.toggle('high-contrast');
        localStorage.setItem('erp_hc', on ? '1' : '0');
        if (icon) icon.className = on ? 'ph ph-eye-slash' : 'ph ph-eye';
    });
}

// ── Counter Animation ─────────────────────────────────────────────────────────
function animateCounter(el, target, suffix = '') {
    const dur = 1600, t0 = performance.now();
    (function step(now) {
        const p = Math.min((now - t0) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.floor(eased * target).toLocaleString('en-IN') + suffix;
        if (p < 1) requestAnimationFrame(step);
    })(t0);
}

// ── Typewriter ────────────────────────────────────────────────────────────────
const typewriterTimers = new WeakMap();

function typewriter(el, text, speed = 38) {
    const nextText = String(text || '');
    const currentTimer = typewriterTimers.get(el);
    if (currentTimer) clearTimeout(currentTimer);
    typewriterTimers.delete(el);

    if (el.dataset.typewriterText === nextText && el.textContent === nextText) {
        return;
    }

    el.dataset.typewriterText = nextText;
    el.textContent = '';
    let i = 0;
    const next = () => {
        if (el.dataset.typewriterText !== nextText) return;
        if (i < nextText.length) {
            el.textContent += nextText[i++];
            typewriterTimers.set(el, setTimeout(next, speed));
            return;
        }
        typewriterTimers.delete(el);
    };
    next();
}

// ── Apply School Info ─────────────────────────────────────────────────────────
function setOptionalLoginImage(wrapId, imgId, src) {
    const wrap = document.getElementById(wrapId);
    const img = document.getElementById(imgId);
    if (!wrap || !img) return;
    if (src) {
        img.onerror = () => {
            img.removeAttribute('src');
            wrap.classList.remove('has-image');
        };
        img.src = src;
        wrap.classList.add('has-image');
    } else {
        img.onerror = null;
        img.removeAttribute('src');
        wrap.classList.remove('has-image');
    }
}

const DEFAULT_LOGIN_TICKER_LINES = [
    'Fee portal open',
    'Exam schedule released',
    'New term begins June 1',
    'Transport routes updated',
];
let lastAppliedSchoolName = '';

function parseTickerLines(value) {
    return String(value || '')
        .split(/\r?\n|\|/)
        .map((line) => line.trim())
        .filter(Boolean);
}

function applyLoginTicker(text) {
    const ticker = document.querySelector('.announcement-ticker');
    const track = document.querySelector('.ticker-track');
    if (!track) return;

    const lines = parseTickerLines(text);
    const items = lines.length ? lines : DEFAULT_LOGIN_TICKER_LINES;
    if (ticker) ticker.hidden = false;
    const repeatedItems = [...items, ...items];
    track.innerHTML = '';

    repeatedItems.forEach((item, index) => {
        const span = document.createElement('span');
        if (index === 0 || index === items.length) {
            const icon = document.createElement('i');
            icon.className = 'ph ph-megaphone';
            span.appendChild(icon);
        }
        span.appendChild(document.createTextNode(item));
        track.appendChild(span);
    });
}

function applySchoolInfo(info) {
    if (!info) return;
    setSchoolPanelLoading(false);

    const nameEl = document.getElementById('schoolName');
    if (nameEl && info.name) {
        const nextName = String(info.name || '').trim();
        if (nextName && nextName !== lastAppliedSchoolName) {
            lastAppliedSchoolName = nextName;
            typewriter(nameEl, nextName, 35);
        } else if (nextName && nameEl.textContent !== nextName && !typewriterTimers.get(nameEl)) {
            nameEl.textContent = nextName;
        }
    }

    const mottoEl = document.getElementById('schoolMotto');
    if (mottoEl) mottoEl.textContent = info.motto || 'Excellence in School Management';

    // Logo
    if (info.logo_url) {
        const inner = document.getElementById('schoolLogoInner');
        if (inner) {
            const img = new Image();
            img.alt = info.name || '';
            img.onload = () => { inner.innerHTML = ''; inner.appendChild(img); };
            img.src = info.logo_url;
        }
    } else {
        const logoText = document.getElementById('schoolLogoText');
        if (logoText && info.name) {
            logoText.textContent = info.name.split(' ').filter(Boolean).slice(0,2).map(w => w[0]).join('').toUpperCase();
        }
    }

    const campusBg = document.getElementById('campusBg');
    if (campusBg) {
        if (info.login_left_image_url) {
            campusBg.style.backgroundImage = `linear-gradient(135deg,rgba(6,9,16,.22),rgba(15,23,42,.18)), url("${info.login_left_image_url}")`;
            campusBg.classList.add('has-image');
        } else {
            campusBg.style.removeProperty('background-image');
            campusBg.classList.remove('has-image');
        }
    }
    setOptionalLoginImage('loginHeaderImageWrap', 'loginHeaderImage', info.login_header_image_url || '');
    setOptionalLoginImage('loginFooterImageWrap', 'loginFooterImage', info.login_footer_image_url || '');
    if (info.show_login_news === false) {
        const ticker = document.querySelector('.announcement-ticker');
        if (ticker) ticker.hidden = true;
    } else {
        applyLoginTicker(info.login_ticker_text || '');
    }

    // Board
    const boardBadge = document.getElementById('boardBadge');
    const boardName  = document.getElementById('boardName');
    if (boardBadge && boardName && info.board) {
        boardName.textContent = info.board;
        boardBadge.style.display = 'inline-flex';
    }

    // Established
    const estBadge = document.getElementById('estBadge');
    const estYear  = document.getElementById('estYear');
    if (estBadge && estYear && info.established) {
        estYear.textContent = `Est. ${info.established}`;
        estBadge.style.display = 'inline-flex';
    }

    // Address
    const addrWrap = document.getElementById('schoolAddress');
    const addrText = document.getElementById('schoolAddressText');
    if (addrWrap && addrText && info.address) {
        addrText.textContent = info.address;
        addrWrap.style.display = 'flex';
    }

    // Contact strip
    const strip = document.getElementById('contactStrip');
    if (strip) {
        strip.innerHTML = '';
        if (info.phone)   strip.innerHTML += `<div class="contact-item"><i class="ph ph-phone"></i><span>${info.phone}</span></div>`;
        if (info.email)   strip.innerHTML += `<div class="contact-item"><i class="ph ph-envelope"></i><span>${info.email}</span></div>`;
        if (info.website) strip.innerHTML += `<div class="contact-item"><i class="ph ph-globe"></i><span>${info.website}</span></div>`;
    }

    // School color
    if (info.primary_color) {
        document.documentElement.style.setProperty('--lp', info.primary_color);
    }

    // Stats
    const statsEl = document.getElementById('schoolStats');
    if (statsEl && (info.student_count || info.branch_count)) {
        statsEl.innerHTML = '';
        if (info.student_count) {
            const item = document.createElement('div');
            item.className = 'stat-item';
            const val = document.createElement('div');
            val.className = 'stat-val';
            val.textContent = '0';
            item.appendChild(val);
            item.innerHTML += '<div class="stat-lbl">Students</div>';
            statsEl.appendChild(item);
            animateCounter(val, info.student_count, '+');
        }
        if (info.branch_count) {
            const item = document.createElement('div');
            item.className = 'stat-item';
            item.innerHTML = `<div class="stat-val">${info.branch_count}</div><div class="stat-lbl">Branches</div>`;
            statsEl.appendChild(item);
        }
    }

    // Academic year
    const ayEl = document.getElementById('academicYearText');
    if (ayEl && info.academic_year) ayEl.textContent = `Academic Year ${info.academic_year}`;
}

// ── School Info Fetch ─────────────────────────────────────────────────────────
let _fetchTimer = null;
let _lastAppliedSchoolCode = '';
function setSchoolPanelLoading(isLoading) {
    document.getElementById('schoolPanel')?.classList.toggle('is-loading', isLoading);
}

function isLocalLoginHost() {
    return ['localhost', '127.0.0.1'].includes(window.location.hostname);
}

function hasLoginScreenImages(info) {
    return !!(info?.login_header_image_url || info?.login_left_image_url || info?.login_footer_image_url);
}

async function fetchSchoolInfo(code) {
    const endpoint = `/school/login-info?code=${encodeURIComponent(code)}`;
    try {
        const info = await apiClient.get(endpoint);
        if (hasLoginScreenImages(info) || !isLocalLoginHost()) return info;
        if (LOGIN_INFO_FALLBACK_API) {
            return {
                ...info,
                login_header_image_url: `${LOGIN_INFO_FALLBACK_API}/school/login-image/header?code=${encodeURIComponent(code)}`,
                login_left_image_url: `${LOGIN_INFO_FALLBACK_API}/school/login-image/left?code=${encodeURIComponent(code)}`,
                login_footer_image_url: `${LOGIN_INFO_FALLBACK_API}/school/login-image/footer?code=${encodeURIComponent(code)}`,
            };
        }
    } catch (error) {
        if (!isLocalLoginHost()) throw error;
    }

    if (!isLocalLoginHost() || !LOGIN_INFO_FALLBACK_API || API_BASE.startsWith(LOGIN_INFO_FALLBACK_API)) {
        return null;
    }

    const response = await fetch(`${LOGIN_INFO_FALLBACK_API}${endpoint}`, { credentials: 'omit' });
    if (!response.ok) throw new Error(`School info fallback failed (${response.status})`);
    return await parseResponsePayload(response);
}

function scheduleSchoolFetch(code) {
    clearTimeout(_fetchTimer);
    if (!code || code.length < 2) {
        setSchoolPanelLoading(false);
        return;
    }
    setSchoolPanelLoading(true);
    _fetchTimer = setTimeout(() => {
        loadSchoolInfoNow(code).catch(() => {});
    }, 450);
}

async function loadSchoolInfoNow(code) {
    const normalizedCode = (code || '').trim().toUpperCase();
    if (!normalizedCode || normalizedCode.length < 2) {
        setSchoolPanelLoading(false);
        return;
    }
    setSchoolPanelLoading(true);
    try {
        const info = await fetchSchoolInfo(normalizedCode);
        if (info) {
            _lastAppliedSchoolCode = normalizedCode;
            applySchoolInfo(info);
        } else {
            setSchoolPanelLoading(false);
        }
    } catch {
        if (_lastAppliedSchoolCode !== normalizedCode) {
            applySchoolInfo({ name: `Institute ${normalizedCode}`, motto: 'Secure School Management System' });
        } else {
            setSchoolPanelLoading(false);
        }
    }
}

function retrySchoolInfoLoad(code) {
    window.setTimeout(() => {
        loadSchoolInfoNow(code).catch(() => {});
    }, 900);
}

/*
        try {
            const info = await fetchSchoolInfo(code);
            if (info) applySchoolInfo(info);
        } catch {
            // Endpoint not yet available — show a friendly fallback
            applySchoolInfo({ name: `Institute ${code}`, motto: 'Secure School Management System' });
        }
    }, 450);
}
*/

// ── Loading Step Cycle ────────────────────────────────────────────────────────
const STEPS = ['VERIFYING CREDENTIALS...', 'CONNECTING TO SCHOOL...', 'LOADING DASHBOARD...'];
function startStepCycle() {
    let i = 0;
    const iv = setInterval(() => {
        i++;
        if (btnText && i < STEPS.length) btnText.textContent = STEPS[i];
        else clearInterval(iv);
    }, 700);
    return iv;
}

// ── DOMContentLoaded ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    // Versions
    if (erpLogoText)          erpLogoText.textContent         = ERP_SOFTWARE_VERSION;
    if (softwareVersionText)  softwareVersionText.textContent  = SOFTWARE_VERSION_LABEL;
    if (softwareVersionFooter) softwareVersionFooter.textContent = SOFTWARE_VERSION_LABEL;

    // Visual inits
    initClock();
    setGreeting();
    initParticles();
    initBokeh();
    initGeoShapes();
    initShootingStars();
    initParallax();
    initFloatingLabels();
    initPasswordToggle();
    initRememberMe();
    initCapsLock();
    initTabs();
    initA11y();
    initKeyHint();
    initMagneticButton();
    if (btnLogin) btnLogin.addEventListener('click', addRipple);

    await redirectIfSetupRequired();
    const status = await checkBackendStatus();

    // Resolve school code
    const params = new URLSearchParams(window.location.search);
    const qCode    = params.get('school_code') || params.get('schoolcode') || '';
    const saved    = localStorage.getItem('erp_school_code') || '';
    const defCode  = (status?.default_school_code || '').trim().toUpperCase();
    const code     = (qCode || defCode || saved || 'DEMO').trim().toUpperCase();

    if (schoolCodeInput && code) schoolCodeInput.value = code;
    if (schoolCodeText)          schoolCodeText.textContent = code || 'Not set';
    if (schoolCodeInput) schoolCodeInput.closest?.('.f-group')?.classList.toggle('valid', code.length > 0);

    // Fetch school info once resolved, including DEMO because it can have a saved tenant profile.
    if (code) {
        await loadSchoolInfoNow(code);
        retrySchoolInfoLoad(code);
    }

    // Re-fetch on code change
    schoolCodeInput?.addEventListener('input', () => {
        const c = schoolCodeInput.value.trim().toUpperCase();
        if (schoolCodeText) schoolCodeText.textContent = c || 'Not set';
        scheduleSchoolFetch(c);
    });
});

// ── Form Submit ───────────────────────────────────────────────────────────────
loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!backendReachable) {
        const s = await checkBackendStatus();
        if (!s) return;
    }

    const username    = document.getElementById('username').value;
    const school_code = (schoolCodeInput?.value.trim().toUpperCase() || 'LOCAL');
    const password    = document.getElementById('password').value;

    saveRememberMe();
    setLoginEnabled(false, STEPS[0]);
    const stepInterval = startStepCycle();

    try {
        if (schoolCodeText) schoolCodeText.textContent = school_code || 'Not set';

        const data = await apiClient.post('/auth/login', { username, school_code, password });

        if (data) {
            const verifiedCode = data.school_code || school_code;
            localStorage.setItem('erp_school_code', verifiedCode);
            localStorage.setItem('erp_signed_in_school', JSON.stringify({ id: String(data.school_id ?? ''), code: verifiedCode }));
            // Recheck outstanding daily backups after each successful login.
            for (const key of Object.keys(sessionStorage)) {
                if (key.startsWith('erp_daily_backups:') && key.endsWith(':shown')) sessionStorage.removeItem(key);
            }
            clearSessionCache();
            await clearOfflineSyncCache();
            clearInterval(stepInterval);
            failedAttempts = 0;
            showSuccess();
            const collegePortal = ['college_student', 'college_hod'].includes(data.role);
            const coePortal = ['coe', 'coe_scanner', 'coe_evaluator', 'coe_operator', 'coe_reviewer', 'coe_faculty_marks'].includes(data.role);
            const home = coePortal ? 'COE.html' : collegePortal ? 'CollegePortal.html' : 'index.html';
            setTimeout(() => { window.location.href = home; }, 1300);
        }
    } catch (error) {
        clearInterval(stepInterval);
        const message = error?.message || 'Connectivity error. Ensure ERP service is online.';

        if (/502|bad gateway|failed to fetch|networkerror|load failed/i.test(message)) {
            backendReachable = false;
            setLoginEnabled(false, 'SERVICE OFFLINE');
            setServiceStatus('error', 'ERP backend unavailable', getConnectivityMessage(error));
            return;
        }

        if (/school not found|school_code is required|school.*inactive/i.test(message)) {
            try {
                const s = await getSetupStatus();
                if (s?.registry_repair_required || !s?.school_exists) {
                    alert(`${message}\n\nThe institute registry needs repair. Opening Repair Database now.`);
                    window.location.href = 'Reinstall.html';
                    return;
                }
            } catch { /* fall through */ }
        }

        failedAttempts++;
        updateAttemptsWarn();
        shakeForm();
        setLoginEnabled(true);
        setServiceStatus('error', 'Authentication Failed', message);
    }
});
