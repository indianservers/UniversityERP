// API configuration only: no authentication, navigation, or school initialization.
// Global API Base
const API_PROTOCOL = window.location.protocol === 'https:' ? 'https:' : 'http:';
const API_HOSTNAME = window.location.hostname || 'localhost';
const API_ORIGIN = window.location.origin && window.location.origin.startsWith('http') ? window.location.origin : '';
const IS_LOCALHOST = API_HOSTNAME === 'localhost' || API_HOSTNAME === '127.0.0.1';
const API_OVERRIDE_QUERY = new URLSearchParams(window.location.search).get('apiOrigin');
const API_OVERRIDE_STORAGE_KEY = 'ERP_API_ORIGIN';
const STORED_API_OVERRIDE_ORIGIN = IS_LOCALHOST ? (localStorage.getItem(API_OVERRIDE_STORAGE_KEY) || '') : '';
if (!IS_LOCALHOST && localStorage.getItem(API_OVERRIDE_STORAGE_KEY)) {
    localStorage.removeItem(API_OVERRIDE_STORAGE_KEY);
}
const API_OVERRIDE_ORIGIN = (
    API_OVERRIDE_QUERY ||
    window.ERP_API_ORIGIN ||
    STORED_API_OVERRIDE_ORIGIN ||
    ''
).trim().replace(/\/+$/, '');
const API_OVERRIDE_IS_CURRENT_STATIC_ORIGIN = Boolean(
    API_OVERRIDE_ORIGIN &&
    API_OVERRIDE_ORIGIN === API_ORIGIN &&
    IS_LOCALHOST &&
    !/:(8000|8001|8002)$/i.test(API_OVERRIDE_ORIGIN)
);
const LOCAL_API_ORIGINS = IS_LOCALHOST
    ? [
        `${API_PROTOCOL}//${API_HOSTNAME}:8000`,
        `${API_PROTOCOL}//${API_HOSTNAME}:8001`,
        `${API_PROTOCOL}//${API_HOSTNAME}:8002`,
        API_HOSTNAME === 'localhost' ? `${API_PROTOCOL}//127.0.0.1:8000` : `${API_PROTOCOL}//localhost:8000`,
        API_HOSTNAME === 'localhost' ? `${API_PROTOCOL}//127.0.0.1:8001` : `${API_PROTOCOL}//localhost:8001`,
        API_HOSTNAME === 'localhost' ? `${API_PROTOCOL}//127.0.0.1:8002` : `${API_PROTOCOL}//localhost:8002`,
    ]
    : [];
const LOCAL_API_BASES = LOCAL_API_ORIGINS.map((origin) => `${origin}/api`);

if (API_OVERRIDE_QUERY) {
    localStorage.setItem(API_OVERRIDE_STORAGE_KEY, API_OVERRIDE_ORIGIN);
}

export const API_BASE_CANDIDATES = Array.from(new Set([
    API_OVERRIDE_ORIGIN && !API_OVERRIDE_IS_CURRENT_STATIC_ORIGIN ? `${API_OVERRIDE_ORIGIN}/api` : null,
    API_ORIGIN ? `${API_ORIGIN}/api` : null,
    ...LOCAL_API_BASES,
].filter(Boolean)));
export const API_BASE = API_BASE_CANDIDATES[0];

export const ERP_SOFTWARE_VERSION = 'ERP 2.4.16';
// Deployment may select the configured COE provider; OpenAI remains the safe default.
export const COE_AI_PROVIDER = String(window.ERP_COE_AI_PROVIDER || 'openai').trim() || 'openai';
