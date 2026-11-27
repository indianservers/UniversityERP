import { loadStylesheet } from './load-stylesheet.js';
loadStylesheet(new URL('./school-brand.css', import.meta.url));

// Apply only to application chrome, never to school fields or printed reports.
const names = '.erp-home-brand__name, #homeBrandName, #hp2SchoolName, #school, #bs-school-name, #wfd-school-name, #aas-school-name, #cw-school-name, #wa-school-name, #pr-school-name, #fee-page-school-name, .erp-topmenu__school-name, .erp-school-frame__name, [data-school-name]:not(body):not(html), .school-name, .brand-name, #school-name, #schoolName';
const brands = '.simple-brand, .hp2-brand, .cw-school-brand, .erp-topmenu__brand-row, .erp-school-frame__brand, .bs-brand, .wfd-brand, .wa-brand, .aas-brand, .ma-brand, .brand, .logo-area, .erp-page-brand';
const logos = '[data-school-logo], .simple-logo, .hp2-logo, .cw-school-logo, .erp-topmenu__logo, .erp-school-frame__logo, .bs-brand-mark, .wfd-brand-mark, .wa-brand-mark, .ma-school-mark, .brand-logo, .school-logo, #logo, #homeBrandLogo, .logo, .crest, :scope > img';

export function styleSchoolBrands(profile = {}, { addMissing = false } = {}) {
    const schoolName = profile.school_name || profile.SchoolName || profile.schoolName || profile.name || 'Institute ERP';
    const words = schoolName.trim().split(/\s+/);
    const initials = (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 2).map(word => word[0] || '').join('')).toUpperCase();
    const logo = profile.logo_base64 || profile.LogoBase64 || profile.logoBase64 || profile.logo_url || profile.logoUrl || '';
    const source = /^(data:|https?:|\/)/i.test(logo) ? logo : logo ? `data:image/*;base64,${logo}` : '';
    const candidates = [...document.querySelectorAll(names)].filter(node =>
        !node.matches('input, textarea, select, option') &&
        !node.closest('[data-app-dashboard-logo]') &&
        !node.closest('.app-legacy-brand') &&
        node.closest('header, aside, .erp-page-topbar, .erp-school-frame, .side-nav, .simple-brand, .erp-home-brand') &&
        !node.closest('dialog, .modal, .print-only, [hidden]'));

    const sidebarOnly = candidates.length && candidates.every(node => node.closest('aside, .side-nav'));
    if (addMissing && !document.querySelector('[data-app-dashboard-logo]') && (!candidates.length || sidebarOnly)) {
        const header = document.querySelector('header:not(dialog header):not(.modal header), .erp-page-topbar');
        const brand = document.createElement('div');
        brand.className = 'erp-home-brand erp-home-brand--added';
        if (sidebarOnly) brand.classList.add('erp-home-brand--mobile');
        const name = document.createElement('strong');
        name.className = 'erp-home-brand__name';
        brand.append(name);
        if (header) header.prepend(brand);
        else document.body.prepend(brand);
        candidates.push(name);
    }

    for (const name of candidates) {
        let brand = name.closest(brands) || name.closest('.erp-home-brand');
        if (!brand) {
            // Keep the existing name's ID and surrounding workspace controls intact.
            brand = document.createElement('div');
            name.before(brand);
            brand.append(name);
        }
        brand.classList.add('erp-home-brand');
        name.classList.add('erp-home-brand__name');
        name.textContent = schoolName;
        let mark = brand.querySelector(logos + ', .erp-home-brand__logo');
        if (mark?.tagName === 'IMG') {
            const wrapper = document.createElement('span');
            mark.replaceWith(wrapper);
            wrapper.append(mark);
            mark = wrapper;
        }
        if (!mark) {
            mark = document.createElement('span');
            brand.prepend(mark);
        }
        mark.classList.add('erp-home-brand__logo');
        mark.setAttribute('aria-hidden', 'true');
        if (source) {
            const image = document.createElement('img');
            image.src = source;
            image.alt = '';
            image.addEventListener('error', () => { mark.textContent = initials; }, { once: true });
            mark.replaceChildren(image);
        } else {
            mark.textContent = initials;
        }
    }
    document.dispatchEvent(new Event('erp:school-branding'));
}
