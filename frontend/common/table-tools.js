import { loadStylesheet } from './load-stylesheet.js';
loadStylesheet(new URL('./table-tools.css', import.meta.url));
import './grid-headers.js';

(() => {
    'use strict';
    if (window.erpTableToolsLoaded) return;
    window.erpTableToolsLoaded = true;
    const enhanced = new WeakSet();
    let expanded = null;

    function expand(target, trigger) {
        if (expanded) return;
        const placeholder = document.createComment('Expanded table location');
        target.before(placeholder);
        const dialog = document.createElement('dialog');
        dialog.className = 'erp-table-dialog';
        dialog.setAttribute('aria-label', 'Expanded table view');
        const bar = document.createElement('div');
        bar.className = 'erp-table-dialog-bar';
        const title = document.createElement('strong');
        title.textContent = target.getAttribute('aria-label') || target.querySelector('caption')?.textContent || 'Expanded table view';
        const close = document.createElement('button');
        close.type = 'button'; close.textContent = 'Close expanded view ✕';
        const body = document.createElement('div');
        body.className = 'erp-table-dialog-body';
        bar.append(title, close); dialog.append(bar, body);
        // Keep page-specific styles and controls available when a workspace
        // opts to expand its full editor rather than only the table.
        (target.closest('.attendance-workspace') || document.body).append(dialog);
        body.append(target); target.classList.add('erp-table-expanded');
        expanded = { dialog, target };
        const restore = () => {
            if (placeholder.isConnected) placeholder.replaceWith(target);
            target.classList.remove('erp-table-expanded');
            expanded = null; dialog.remove();
            window.dispatchEvent(new Event('resize'));
            if (trigger.isConnected) trigger.focus();
        };
        close.addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', restore, { once: true });
        dialog.showModal(); close.focus();
        window.dispatchEvent(new Event('resize'));
    }

    function tableHeaders(table) {
        const rows = Array.from(table.tHead?.rows || []);
        return rows.length ? Array.from(rows.at(-1).cells) : Array.from(table.rows[0]?.cells || []).filter(cell => cell.tagName === 'TH');
    }

    function addResizeHandles(table) {
        if (table.closest('.ag-root-wrapper')) return;
        tableHeaders(table).forEach(header => {
            // A merged heading represents multiple columns, not one resizable field.
            if (header.colSpan !== 1 || header.querySelector(':scope > .erp-column-resizer')) return;
            header.classList.add('erp-resizable-heading');
            const handle = document.createElement('span');
            handle.className = 'erp-column-resizer'; handle.tabIndex = 0;
            handle.setAttribute('role', 'separator');
            handle.setAttribute('aria-orientation', 'vertical');
            const label = header.textContent.trim() || `Column ${header.cellIndex + 1}`;
            handle.setAttribute('aria-label', `Resize ${label}`);
            handle.title = 'Drag to resize · double-click to fit · arrow keys to adjust';
            const setWidth = width => {
                const bounded = Math.max(48, Math.min(2400, width));
                const delta = bounded - header.getBoundingClientRect().width;
                const tableWidth = table.getBoundingClientRect().width;
                header.style.width = `${bounded}px`;
                header.style.minWidth = `${bounded}px`;
                header.style.maxWidth = `${bounded}px`;
                table.style.width = `${Math.max(48, tableWidth + delta)}px`;
                table.style.minWidth = '0';
                handle.setAttribute('aria-valuenow', String(Math.round(bounded)));
            };
            handle.addEventListener('click', event => event.stopPropagation());
            handle.addEventListener('pointerdown', event => {
                if (event.button !== 0) return;
                event.preventDefault(); event.stopPropagation();
                const origin = event.clientX;
                const width = header.getBoundingClientRect().width;
                const rtl = getComputedStyle(table).direction === 'rtl';
                // Freeze all leaf widths before switching to fixed layout.
                tableHeaders(table).forEach(cell => { if (cell.colSpan === 1) cell.style.width = `${cell.getBoundingClientRect().width}px`; });
                table.style.width = `${table.getBoundingClientRect().width}px`;
                table.style.tableLayout = 'fixed';
                handle.setPointerCapture(event.pointerId);
                document.documentElement.classList.add('erp-column-dragging');
                const move = e => setWidth(width + (e.clientX - origin) * (rtl ? -1 : 1));
                const end = () => {
                    handle.removeEventListener('pointermove', move);
                    handle.removeEventListener('pointerup', end);
                    handle.removeEventListener('pointercancel', end);
                    handle.removeEventListener('lostpointercapture', end);
                    document.documentElement.classList.remove('erp-column-dragging');
                };
                handle.addEventListener('pointermove', move);
                handle.addEventListener('pointerup', end);
                handle.addEventListener('pointercancel', end);
                handle.addEventListener('lostpointercapture', end);
            });
            handle.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
                event.preventDefault(); event.stopPropagation();
                if (event.key === 'Home') fit();
                else setWidth(header.getBoundingClientRect().width + (event.key === 'ArrowRight' ? 16 : -16));
            });
            function fit() {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                let width = 48;
                Array.from(table.rows).slice(0, 501).forEach(row => {
                    const cell = row.cells[header.cellIndex];
                    if (!cell || cell.colSpan !== 1) return;
                    const style = getComputedStyle(cell); ctx.font = style.font;
                    const text = cell.innerText || cell.textContent || '';
                    const contentWidth = Math.max(...text.split('\n').map(line => ctx.measureText(line).width), 0);
                    width = Math.max(width, contentWidth + parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0) + 24);
                });
                setWidth(Math.min(width, 800));
            }
            handle.addEventListener('dblclick', event => { event.preventDefault(); event.stopPropagation(); fit(); });
            header.append(handle);
        });
    }

    function scan() {
        document.querySelectorAll('table').forEach(table => {
            if (table.closest('[data-table-tools="off"], .ag-root-wrapper, .erp-table-dialog')) return;
            addResizeHandles(table);
        });
        document.querySelectorAll('table, .ag-root-wrapper, [role="grid"]').forEach(node => {
            if (node.closest('[data-table-tools="off"], .erp-table-dialog')) return;
            if (node.matches('table') && (node.closest('.ag-root-wrapper') || !tableHeaders(node).length)) return;
            if (node.matches('[role="grid"]') && node.closest('.ag-root-wrapper')) return;
            const target = node.matches('.ag-root-wrapper') ? node.parentElement : node;
            if (!target || enhanced.has(target)) return;
            enhanced.add(target);
            const bar = document.createElement('div'); bar.className = 'erp-table-tools';
            const hint = document.createElement('span'); hint.textContent = 'Drag column edges to resize';
            const button = document.createElement('button'); button.type = 'button';
            button.className = 'erp-table-expand'; button.textContent = '⛶ Expand';
            button.setAttribute('aria-label', 'Expand table view');
            button.addEventListener('click', () => {
                const editor = node.dataset.tableExpandTarget;
                expand((editor && node.closest(editor)) || target, button);
            });
            bar.append(hint, button); target.before(bar);
        });
    }
    function start() {
        scan();
        let pending = false;
        new MutationObserver(records => {
            if (!records.some(record => Array.from(record.addedNodes).some(node => node.nodeType === 1 && !node.matches('.erp-table-tools, .erp-column-resizer') && (node.matches('table,thead,th,[role="grid"],.ag-root-wrapper') || node.querySelector('table,thead,th,[role="grid"],.ag-root-wrapper'))))) return;
            if (pending) return;
            pending = true; requestAnimationFrame(() => { pending = false; scan(); });
        }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
