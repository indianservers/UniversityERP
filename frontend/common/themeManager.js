/**
 * themeManager.js
 * Universal theme management for AI Institute ERP.
 * Supports 7 professional themes and persists choice in localStorage.
 */

(function() {
    const THEMES = [
        { id: 'theme-slate', name: 'Slate', color: '#0f172a' },
        { id: 'theme-dark', name: 'Midnight', color: '#1e293b' },
        { id: 'theme-ocean', name: 'Ocean', color: '#0284c7' },
        { id: 'theme-emerald', name: 'Emerald', color: '#059669' },
        { id: 'theme-purple', name: 'Royal', color: '#7e22ce' },
        { id: 'theme-ruby', name: 'Ruby', color: '#dc2626' },
        { id: 'theme-neo', name: 'Neo', color: '#3b82f6' }
    ];

    const STORAGE_KEY = 'erp_user_theme';

    function applyTheme(themeId) {
        // Remove all theme classes
        THEMES.forEach(t => document.body.classList.remove(t.id));
        
        // Add selected theme class
        document.body.classList.add(themeId);
        
        // Save to localStorage
        localStorage.setItem(STORAGE_KEY, themeId);
    }

    function initTheme() {
        const savedTheme = localStorage.getItem(STORAGE_KEY) || 'theme-slate';
        applyTheme(savedTheme);
    }

    function createThemePicker() {
        const picker = document.createElement('div');
        picker.id = 'erp-theme-picker';
        picker.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 9999;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 10px;
        `;

        const trigger = document.createElement('button');
        trigger.innerHTML = '<i class="ph ph-palette"></i>';
        trigger.style.cssText = `
            width: 50px;
            height: 50px;
            border-radius: 25px;
            background: #fff;
            border: 1px solid #e2e8f0;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
            cursor: pointer;
            font-size: 1.5rem;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #475569;
            transition: transform 0.2s;
        `;
        trigger.onmouseover = () => trigger.style.transform = 'scale(1.1)';
        trigger.onmouseout = () => trigger.style.transform = 'scale(1)';

        const menu = document.createElement('div');
        menu.style.cssText = `
            background: #fff;
            padding: 10px;
            border-radius: 12px;
            box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
            display: none;
            flex-direction: column;
            gap: 5px;
            border: 1px solid #e2e8f0;
        `;

        THEMES.forEach(t => {
            const btn = document.createElement('button');
            btn.style.cssText = `
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 8px 12px;
                border: none;
                background: transparent;
                cursor: pointer;
                width: 100%;
                border-radius: 6px;
                font-family: inherit;
                font-size: 0.9rem;
                color: #1e293b;
                transition: background 0.2s;
            `;
            btn.innerHTML = `<span style="width: 12px; height: 12px; border-radius: 50%; background: ${t.color}"></span> ${t.name}`;
            btn.onclick = () => {
                applyTheme(t.id);
                menu.style.display = 'none';
            };
            btn.onmouseover = () => btn.style.background = '#f1f5f9';
            btn.onmouseout = () => btn.style.background = 'transparent';
            menu.appendChild(btn);
        });

        trigger.onclick = (e) => {
            e.stopPropagation();
            menu.style.display = menu.style.display === 'none' ? 'flex' : 'none';
        };

        document.addEventListener('click', () => {
            menu.style.display = 'none';
        });

        picker.appendChild(menu);
        picker.appendChild(trigger);
        document.body.appendChild(picker);
    }

    // Initialize on DOM load
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initTheme();
            createThemePicker();
        });
    } else {
        initTheme();
        createThemePicker();
    }
})();
