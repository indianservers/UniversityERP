import test from 'node:test';
import assert from 'node:assert/strict';
import {reloadPages} from './vite-page-scope.mjs';
const root='/frontend';
const module=(file,importers=[])=>({file:root+'/'+file,importers:new Set(importers)});
const exists=file=>['/frontend/ProgressReport.html','/frontend/MarksAnalysis.html','/frontend/index.html'].includes(file);
test('a progress helper reloads Progress Report without resetting Marks Analysis',()=>{const page=module('ProgressReport.js');assert.deepEqual(reloadPages([module('progress-workspace-domain.mjs',[module('progress-workspace.mjs',[page])])],root,exists),['/ProgressReport.html']);});
test('shared helpers reload every known consuming page once',()=>{const a=module('MarksAnalysis.js'),b=module('ProgressReport.js');assert.deepEqual(reloadPages([module('shared.mjs',[a,b,a])],root,exists),['/MarksAnalysis.html','/ProgressReport.html']);});
test('unknown entrypoints and index keep the safe global reload fallback',()=>{assert.equal(reloadPages([module('unknown.mjs')],root,exists),null);assert.equal(reloadPages([module('index.js')],root,exists),null);});
