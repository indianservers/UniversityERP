// Page-scoped navigation affordances; all saves and permission checks stay in existing modules.
const adminNavigation = document.querySelector('.admin-navigation');
if (adminNavigation) {
    const mobile = matchMedia('(max-width: 900px)');
    const syncNavigation = () => { adminNavigation.open = !mobile.matches; };
    syncNavigation();
    mobile.addEventListener('change', syncNavigation);
}
for (const disclosure of document.querySelectorAll('.admin-navigation,.b3-navigation,.b3-advanced-settings,.b3-setup-help,.b3-secondary-search')) {
    disclosure.addEventListener('keydown', event => {
        if (event.key !== 'Escape')
            return;
        disclosure.open = false;
        disclosure.querySelector('summary')?.focus();
    });
}
document.addEventListener('click', event => {
    const button = event.target.closest('[data-b3-focus]');
    if (button)
        document.getElementById(button.dataset.b3Focus)?.focus();
});
function attachTabKeyboard(container, selector, vertical = false) {
    if (!container)
        return;
    container.setAttribute('role', 'tablist');
    container.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    const buttons = [...container.querySelectorAll(selector)];
    const sync = () => buttons.forEach(button => {
        const active = button.classList.contains('active');
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
        const id = button.dataset.target || (button.dataset.workspace ? `vault-${button.dataset.workspace}` : '');
        if (id)
            button.setAttribute('aria-controls', id);
    });
    for (const button of buttons) {
        button.addEventListener('keydown', event => {
            const forward = vertical ? 'ArrowDown' : 'ArrowRight', back = vertical ? 'ArrowUp' : 'ArrowLeft';
            if (![forward, back, 'Home', 'End'].includes(event.key))
                return;
            event.preventDefault();
            const visible = buttons.filter(b => !b.hidden && getComputedStyle(b).display !== 'none');
            const index = visible.indexOf(button);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : (index + (event.key === forward ? 1 : -1) + visible.length) % visible.length;
            visible[next]?.focus();
            visible[next]?.click();
            sync();
        });
        button.addEventListener('click', event => {
            sync();
            if (adminNavigation && event.detail > 0 && matchMedia('(max-width: 900px)').matches)
                adminNavigation.open = false;
        });
    }
    new MutationObserver(sync).observe(container, { subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
}
attachTabKeyboard(document.getElementById('adminSidebar'), '.tab-btn[data-target]', true);
if (document.body.classList.contains('ui-edit-student'))
    attachTabKeyboard(document.querySelector('.tabs-header'), '.tab-link[data-target]');
attachTabKeyboard(document.querySelector('.vault-tabs'), 'button[data-workspace]');
