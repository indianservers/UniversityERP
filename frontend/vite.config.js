import { cpSync, existsSync, readdirSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';
import { reloadPages } from '../scripts/vite-page-scope.mjs';

const rootDir = dirname(fileURLToPath(import.meta.url));

function collectHtmlFiles(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue; // Local QA pages are never production entrypoints.
        const fullPath = resolve(dir, entry.name);
        if (entry.isDirectory()) {
            if (['dist', 'node_modules', '.git'].includes(entry.name)) {
                continue;
            }
            files.push(...collectHtmlFiles(fullPath));
            continue;
        }
        if (entry.isFile() && extname(entry.name).toLowerCase() === '.html') {
            if (entry.name.includes('.backup-')) {
                continue;
            }
            files.push(fullPath);
        }
    }
    return files;
}

const htmlInputs = Object.fromEntries(
    collectHtmlFiles(rootDir).map((fullPath) => [
        relative(rootDir, fullPath).replace(/\\/g, '/').replace(/\.html$/i, ''),
        fullPath,
    ]),
);

const apiTarget = process.env.VITE_API_TARGET || 'http://127.0.0.1:8001';

function copyStaticVendor() {
    let vendorOutput;
    return {
        name: 'copy-static-vendor',
        configResolved(config) {
            vendorOutput = resolve(config.root, config.build.outDir, 'vendor');
        },
        closeBundle() {
            const vendorDir = resolve(rootDir, 'vendor');
            if (!existsSync(vendorDir)) {
                return;
            }
            cpSync(vendorDir, vendorOutput, {
                recursive: true,
                force: true,
                errorOnExist: false,
            });
            for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
                cpSync(resolve(rootDir, 'node_modules', 'pdfjs-dist', directory),
                    resolve(vendorOutput, 'coe-pdf', directory), { recursive: true });
            }
        },
    };
}

function localizePhosphorIcons() {
    return {
        name: 'localize-phosphor-icons',
        transformIndexHtml: {
            order: 'pre',
            handler(html, ctx) {
                const pagePath = (ctx.path || '/index.html').replace(/^\//, '');
                const depth = Math.max(0, pagePath.split('/').length - 1);
                const prefix = depth === 0 ? '' : '../'.repeat(depth);
                const iconLoader = `${prefix}vendor/icons/phosphor/index.js`;
                const regularStyle = `${prefix}vendor/icons/phosphor/regular/style.css`;

                return html
                    .replace(
                        /<script\s+src=["']https:\/\/unpkg\.com\/@phosphor-icons\/web(?:@[^"']*)?["']\s*><\/script>/gi,
                        `<script src="${iconLoader}"></script>`,
                    )
                    .replace(
                        /<link\s+rel=["']stylesheet["']\s+href=["']https:\/\/unpkg\.com\/@phosphor-icons\/web@[^"']*\/src\/regular\/style\.css["']\s*>/gi,
                        `<link rel="stylesheet" href="${regularStyle}">`,
                    );
            },
        },
    };
}

// Reload only consumers of a changed page module, including imported .mjs helpers.
// Shared or unknown entrypoints keep Vite's conservative full-reload behavior.
function scopeStandalonePageReloads() {
    return {
        name: 'scope-standalone-page-reloads',
        apply: 'serve',
        handleHotUpdate({ file, modules, server }) {
            if (!['.js', '.mjs'].includes(extname(file)) || !modules.length) return;
            const pages = reloadPages(modules, rootDir);
            if (!pages) return;
            for (const path of pages) server.ws.send({ type: 'full-reload', path });
            return [];
        },
    };
}

function sharedPageLayout() {
    return {
        name: 'shared-full-width-page-layout',
        transformIndexHtml: {
            order: 'pre',
            handler(_html, ctx) {
                const pagePath = (ctx.path || '/index.html').replace(/^\//, '');
                if (['COE.html', 'COELogin.html'].includes(pagePath) || pagePath.startsWith('client-pages/') ||
                    pagePath.split('/').some(part => part.startsWith('.'))) return;
                const prefix = '../'.repeat(Math.max(0, pagePath.split('/').length - 1));
                return [{ tag: 'script', attrs: { type: 'module', src: `${prefix}common/page-layout.js` }, injectTo: 'head' }];
            },
        },
    };
}

function installableWebApp() {
    return {
        name: 'installable-web-app',
        transformIndexHtml: {
            order: 'post',
            handler(html, ctx) {
                const pagePath = (ctx.path || '/index.html').replace(/^\//, '');
                const depth = Math.max(0, pagePath.split('/').length - 1);
                const prefix = depth === 0 ? '' : '../'.repeat(depth);
                return `${html.replace('</head>', `    <link rel="manifest" href="${prefix}app.webmanifest">\n    <meta name="theme-color" content="#2563eb">\n</head>`)}\n<script>if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('${prefix}app-sw.js', { scope: '${prefix || './'}' }).catch(() => {}));</script>`;
            },
        },
    };
}

export default defineConfig({
    plugins: [sharedPageLayout(), localizePhosphorIcons(), installableWebApp(), copyStaticVendor(), scopeStandalonePageReloads()],
    build: {
        emptyOutDir: false,
        rollupOptions: {
            input: htmlInputs,
            output: {
                assetFileNames(asset) {
                    // Some static hosts serve .mjs as text/plain, which prevents module workers from loading.
                    return asset.names.includes('pdf.worker.min.mjs')
                        ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]';
                },
            },
        },
    },
    server: {
        host: true,
        // Generated HTML must not reload active forms during a production build.
        watch: { ignored: ['**/dist/**'] },
        proxy: {
            '/api': {
                target: apiTarget,
                // Tenant resolution depends on the browser's original hostname.
                changeOrigin: false,
            },
        },
    },
});
