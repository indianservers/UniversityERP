// Run from the repository root. Audits page imports and exercises the shared
// header treatment in Chromium without connecting to school data or changing it.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root = path.resolve(__dirname, '../frontend');
function walk(dir) {
    return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry =>
        entry.isDirectory() ? ['vendor','dist','node_modules','.git'].includes(entry.name) ? [] : walk(path.join(dir,entry.name))
            : /\.(html|js|mjs)$/.test(entry.name) ? [path.join(dir,entry.name)] : []);
}
const sources = new Map(walk(root).map(file => [file, fs.readFileSync(file,'utf8')]));
function dependencies(file) {
    const text = sources.get(file) || '';
    const refs = [
        ...text.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/g),
        ...text.matchAll(/\b(?:import|export)\s+(?:[^;]*?\bfrom\s*)?["']([^"']+)["']/g),
    ].map(match=>match[1]);
    return refs.filter(ref=>! /^(https?:|\/\/|data:)/.test(ref)).map(ref=>path.resolve(ref.startsWith('/') ? root : path.dirname(file), ref.replace(/^\//,'').split('?')[0]));
}
const graph = new Map([...sources.keys()].map(file=>[file,dependencies(file)]));
function closure(file, seen=new Set()) {
    if (seen.has(file)) return seen;
    seen.add(file);
    for (const dep of graph.get(file)||[]) closure(dep,seen);
    return seen;
}
const gridPattern = /<table\b|headerName\s*:|createGrid\s*\(|(?:node|el|createElement)\(['"](?:table|th)['"]/;
const gridPages = [...sources.keys()].filter(file=>file.endsWith('.html') && !path.basename(file).startsWith('.') && [...closure(file)].some(dep=>gridPattern.test(sources.get(dep)||'')));
for (const file of gridPages) assert([...closure(file)].some(dep=>dep===path.join(root,'common/grid-headers.js')), `Uncovered grid page: ${path.relative(root,file)}`);

(async()=>{
    const browser = await chromium.launch({headless:true});
    try {
        const page = await browser.newPage({viewport:{width:1600,height:1000}});
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        const headerMarkup = [...sources.values()].flatMap(source=>[...source.matchAll(/<th\b[^>]*>[\s\S]*?<\/th>/gi)].map(match=>match[0])).filter(html=>!html.includes('${'));
        await page.setContent('<main class="aa-app"><table class="aa-shared-grid"><thead><tr>'+headerMarkup.join('')+'</tr></thead></table></main>');
        for (const file of ['common/common.css','common/table-tools.css','attendance-analysis-grids.css','common/grid-headers.css']) await page.addStyleTag({content:fs.readFileSync(path.join(root,file),'utf8')});
        await page.addScriptTag({content:fs.readFileSync(path.join(root,'common/grid-headers.js'),'utf8').replace("import './grid-headers.css';",'')});
        await page.waitForTimeout(150);
        const uncovered=await page.locator('thead th').evaluateAll(nodes=>nodes.filter(n=>n.textContent.trim() && !/^(#|no\.?|s\.?\s*no\.?)$/i.test(n.textContent.trim()) && !n.querySelector('input[type="checkbox"]') && !n.dataset.gridCategory).map(n=>n.textContent));
        assert.deepEqual(uncovered,[],'Every non-selection header must have a category');
        const duplicateIcons=await page.locator('th').evaluateAll(nodes=>nodes.filter(n=>n.querySelectorAll('.erp-header-icon').length>1).map(n=>n.textContent));
        assert.deepEqual(duplicateIcons,[]);
        const pairs={identity:'Students',academic:'Class',time:'Date',positive:'Present Period Marks',risk:'Absent Students',finance:'Net Pay',action:'Actions',operations:'Route'};
        await page.evaluate(pairs=>{
            const table=document.createElement('table');table.id='cases';table.innerHTML='<thead><tr>'+Object.entries(pairs).map(([key,label])=>`<th id="case-${key}"><button>${label}</button></th>`).join('')+'</tr></thead>';document.querySelector('main').append(table);
        },pairs);
        await page.waitForTimeout(100);
        for (const category of Object.keys(pairs)) assert.equal(await page.locator('#case-'+category).getAttribute('data-grid-category'),category);
        const colors=await page.locator('#cases th').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
        assert.equal(new Set(colors).size,7,'Seven distinct color families; actions and operations share slate');
        await page.evaluate(()=>{
            window.sortClicks=0;document.querySelector('#case-time button').onclick=()=>window.sortClicks++;
        });
        await page.locator('#case-time button').evaluate(button=>button.click());
        assert.equal(await page.evaluate(()=>window.sortClicks),1);
        await page.locator('#case-time').evaluate(node=>node.innerHTML='<button>Outstanding Before</button>');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#case-time').getAttribute('data-grid-category'),'risk');
        await page.locator('#case-time button').evaluate(node=>node.lastChild.textContent='Jan');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#case-time').getAttribute('data-grid-category'),'time');
        await page.locator('#case-time').evaluate(node=>node.dataset.columnCategory='academic');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#case-time').getAttribute('data-grid-category'),'academic');
        const themedColors=await page.locator('#cases th').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
        for (const theme of ['theme-light','theme-ocean','theme-neo-tactile','theme-ember-graphite','theme-harvest-pulse','theme-aurora-bloom','theme-arctic-breeze']) {
            await page.evaluate(theme=>document.body.className=theme,theme);
            assert.deepEqual(await page.locator('#cases th').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor)),themedColors,theme+' category colors');
        }
        await page.locator('#cases').evaluate(node=>node.classList.add('ag-contrast'));
        await page.waitForTimeout(400);
        assert.equal(await page.locator('#case-risk button').evaluate(n=>getComputedStyle(n).color),'rgb(255, 255, 255)');
        await page.emulateMedia({forcedColors:'active'});
        const forced=await page.locator('#case-risk button').evaluate(n=>getComputedStyle(n).color);
        assert(forced,'Forced-colors labels remain available');
        await page.emulateMedia({forcedColors:'none'});
        // Exercise real AG Grid, including recycled headers after column updates.
        await page.addScriptTag({path:path.join(root,'vendor/js/ag-grid-community.min.js')});
        await page.evaluate(()=>{
            const host=document.createElement('div');host.id='real-grid';host.style.cssText='height:300px;width:1400px';document.body.prepend(host);
            window.testGrid=agGrid.createGrid(host,{columnDefs:[{headerName:'Identity',children:[{field:'name',headerName:'Student Name',sortable:true},{field:'dues',headerName:'Outstanding'}]},{field:'month',headerName:'Jan'}],rowData:[{name:'Sample student',dues:10,month:5}]});
        });
        await page.waitForTimeout(200);
        assert.equal(await page.locator('#real-grid .ag-header-cell[data-grid-category]').count(),3);
        assert.equal(await page.locator('#real-grid .ag-header-group-cell[data-grid-category]').count(),1);
        await page.evaluate(()=>window.testGrid.setGridOption('columnDefs',[{field:'name',headerName:'Teacher'},{field:'dues',headerName:'Amount'}]));
        await page.waitForTimeout(150);
        assert.equal(await page.locator('#real-grid .ag-header-cell[data-grid-category="finance"]').count(),1);
        assert.equal(await page.locator('#real-grid .erp-header-icon').count(),2);
        assert.deepEqual(errors,[]);
        console.log(`PASS: ${gridPages.length} grid pages load shared headers; ${headerMarkup.length} source headers categorized. Native and real AG Grid, grouping, sorting, dynamic replacement, overrides, seven themes and high contrast checked.`);
    } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
