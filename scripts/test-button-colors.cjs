const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Sai Satish/Documents/GitHub/BusinessSuite/frontend/node_modules/playwright');
(async () => {
 const browser = await chromium.launch({headless: true});
 try {
  const page = await browser.newPage();
  await page.setContent('<style>button { background: purple !important; color: black !important; }</style><main id="grid"></main>');
  await page.addStyleTag({path: path.resolve('frontend/common/button-colors.css')});
  const source = fs.readFileSync('frontend/common/button-colors.js', 'utf8').replace("import './button-colors.css';", '');
  await page.addScriptTag({content: source});
  await page.evaluate(() => {
   const grid = document.querySelector('#grid');
   grid.innerHTML = '<button id="save"><i aria-hidden="true">disk</i> Save row</button><button id="load">Load more</button><button id="other">Download</button>';
   window.clicks = 0;
   document.querySelector('#save').onclick = () => window.clicks++;
  });
  const color = async (id, expected) => {
   await page.waitForFunction(([id,expected]) => getComputedStyle(document.getElementById(id)).backgroundColor === expected, [id,expected]);
   assert.equal(await page.locator('#'+id).evaluate(n=>getComputedStyle(n).color), 'rgb(255, 255, 255)');
  };
  await color('save','rgb(4, 120, 87)'); await color('load','rgb(29, 78, 216)');
  assert.equal(await page.locator('#other').getAttribute('class'), null);
  await page.locator('#save').click(); assert.equal(await page.evaluate(()=>window.clicks), 1);
  await page.mouse.move(0,0);
  await page.evaluate(()=>{const b=document.querySelector('#save'); b.className='legacy'; b.textContent='Saving…'; b.disabled=true;});
  await color('save','rgb(4, 120, 87)'); assert(await page.locator('#save').isDisabled());
  await page.evaluate(()=>{const b=document.querySelector('#save'); b.firstChild.data='Loading…';});
  await color('save','rgb(29, 78, 216)');
  await page.evaluate(()=>{document.querySelector('#save').textContent='Cancel';});
  await page.waitForFunction(()=>!document.querySelector('#save').classList.contains('erp-action-load'));
  await page.evaluate(()=>{const b=document.createElement('button');b.id='created';b.textContent='✓ Save & New';document.querySelector('#grid').append(b);});
  await color('created','rgb(4, 120, 87)');
  await page.evaluate(()=>{const b=document.createElement('button');b.id='icon';b.setAttribute('aria-label','Load records');b.innerHTML='<svg aria-hidden="true"></svg>';document.body.append(b);});
  await color('icon','rgb(29, 78, 216)');
  await page.evaluate(()=>{document.querySelector('#icon').setAttribute('aria-label','Save records');});
  await color('icon','rgb(4, 120, 87)');
  console.log('PASS: generated buttons, icon labels, busy states, text-node edits, class replacement, action changes, disabled state and click handlers.');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exit(1);});
