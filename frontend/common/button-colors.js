import { loadStylesheet } from './load-stylesheet.js';
loadStylesheet(new URL('./button-colors.css', import.meta.url));

// Classify newly rendered controls without changing handlers, IDs or form state.
function colorButton(button) {
    const copy = button.cloneNode(true);
    copy.querySelectorAll('i, svg, [aria-hidden="true"]').forEach(icon => icon.remove());
    const label = (copy.textContent.trim() || button.getAttribute('aria-label') || '')
        .replace(/^[^\p{L}\p{N}]*/u, '');
    const save = /^(?:Save|Saving)\b/i.test(label);
    const load = /^(?:Load|Loading)\b/i.test(label);
    button.classList.toggle('erp-action-save', save);
    button.classList.toggle('erp-action-load', load);
}

function startButtonColors() {
    if (document.body.hasAttribute('data-coe-workspace')) return;
    const collect = (node, buttons) => {
        const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        if (!element) return;
        const button = element.closest('button');
        if (button) buttons.add(button);
        element.querySelectorAll('button').forEach(item => buttons.add(item));
    };
    document.querySelectorAll('button').forEach(colorButton);
    const observer = new MutationObserver(mutations => {
        const buttons = new Set();
        for (const mutation of mutations) {
            // Scan inserted subtrees, rather than rescanning an entire grid.
            if (mutation.type === 'childList') {
                const button = mutation.target.nodeType === Node.ELEMENT_NODE
                    ? mutation.target.closest('button') : mutation.target.parentElement?.closest('button');
                if (button) buttons.add(button);
                mutation.addedNodes.forEach(node => collect(node, buttons));
            } else {
                const element = mutation.target.nodeType === Node.ELEMENT_NODE
                    ? mutation.target : mutation.target.parentElement;
                const button = element?.closest('button');
                if (button) buttons.add(button);
            }
        }
        buttons.forEach(button => { if (button.isConnected) colorButton(button); });
    });
    observer.observe(document.documentElement, {
        subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ['class', 'aria-label'],
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startButtonColors, { once: true });
} else {
    startButtonColors();
}
