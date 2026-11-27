import base from './vite.config.js';
import {resolve} from 'node:path';
export default {...base,build:{...base.build,outDir:resolve('../artifacts/homework-qa/build'),rollupOptions:{input:{homework:resolve('AssignmentTracker.html'),parent:resolve('parent/ParentDashboard.html')}}}};
