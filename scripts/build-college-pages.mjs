import { build } from '../frontend/node_modules/vite/dist/node/index.js';
import { fileURLToPath } from 'node:url';
import config from '../frontend/vite.config.js';
const root = fileURLToPath(new URL('../frontend/', import.meta.url));
await build({
    ...config,
    root,
    configFile: false,
    build: {
        ...config.build,
        outDir: fileURLToPath(new URL('../artifacts/college-signup-build/', import.meta.url)),
        rollupOptions: { input: Object.fromEntries(['CollegeSignup', 'CollegeApprovals', 'Login', 'CompanyAdmin'].map(name => [name, fileURLToPath(new URL(`../frontend/${name}.html`, import.meta.url))])) },
    },
});
