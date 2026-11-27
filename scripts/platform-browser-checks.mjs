/** Reusable browser regression checks for the documented CUA browser API.
 * Execute from cua_repl with an already selected Browser, a disposable QA server,
 * and explicit QA credentials. No native prompts, real recipients, or production hosts.
 * Password activation remains a live HTTP integration test (qa-platform-onboarding.py).
 */
export async function verifyPlatform(browser, {baseUrl, ownerEmail, ownerPassword, saveScreenshot}) {
    const url=new URL(baseUrl);
    if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5186')throw new Error('Only the isolated QA frontend on port 5186 is allowed');
    const tab=await browser.tabs.new(),checks=[];
    const assert=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label);};
    await tab.goto(baseUrl+'/CollegeSignup.html');
    await tab.playwright.getByRole('button',{name:'Request trial access'}).click();
    assert(await tab.playwright.getByLabel('School / institution name').evaluate(e=>e.validity.valueMissing),'Required institution validation');
    const stamp=Date.now().toString(36),name='CUA Regression '+stamp;
    for(const[label,value]of Object.entries({'School / institution name':name,Designation:'Principal','Your name':'Synthetic Principal','Work email':stamp+'@example.test','Phone number':'+91 9999999999',Country:'India','State / province':'Telangana',Address:'123 Synthetic Test Street','Postal code':'500001','City / location':'Hyderabad','Estimated students':'50','Estimated staff':'10'}))await tab.playwright.getByLabel(label,{exact:true}).fill(value);
    await tab.playwright.getByLabel('Students',{exact:true}).check();
    for(const label of ['I am authorized','I accept the','I consent'])await tab.playwright.getByLabel(label).check();
    if(saveScreenshot)await saveScreenshot('signup',await tab.screenshot({fullPage:false}));
    await tab.playwright.getByRole('button',{name:'Request trial access'}).click();
    await tab.playwright.getByText('Submission grants no school access.',{exact:false}).waitFor({state:'visible'});
    checks.push('Valid signup remains pending and creates no school session');
    await tab.goto(baseUrl+'/platform/login.html');
    await tab.playwright.getByLabel('Platform email').fill(ownerEmail);
    await tab.playwright.getByLabel('Password',{exact:true}).fill(ownerPassword);
    await tab.playwright.getByRole('button',{name:'Sign in to platform'}).click();
    await tab.playwright.getByRole('heading',{name:'Platform overview',exact:true}).waitFor({state:'visible'});
    if(saveScreenshot)await saveScreenshot('dashboard',await tab.screenshot({fullPage:false}));
    checks.push('Independent platform owner login and dashboard');
    await tab.playwright.getByRole('button',{name:'Signup requests',exact:true}).click();
    await tab.playwright.getByLabel('School, contact or reference').fill(name);
    await tab.playwright.getByRole('button',{name:'Apply filters',exact:true}).click();
    await tab.playwright.getByText('1 matching requests · page 1',{exact:true}).waitFor({state:'visible'});
    await tab.playwright.getByRole('button',{name:'Open request',exact:true}).click();
    await tab.playwright.getByRole('button',{name:'Start / resume review'}).click();
    await tab.playwright.getByText('under review',{exact:true}).waitFor({state:'visible'});
    await tab.playwright.getByRole('button',{name:'Request information',exact:true}).click();
    await tab.playwright.getByLabel('Applicant-facing message').fill('Please confirm the synthetic postal address');
    await tab.playwright.getByRole('button',{name:'Continue',exact:true}).click();
    await tab.playwright.getByText('awaiting information',{exact:true}).waitFor({state:'visible'});
    if(saveScreenshot)await saveScreenshot('review',await tab.screenshot({fullPage:false}));
    checks.push('Review and information-request transition');
    await tab.playwright.getByRole('button',{name:'Close ×'}).click();
    await tab.playwright.getByRole('button',{name:'Development outbox',exact:true}).click();
    await tab.playwright.getByText('Development previews only. No messages have been sent.').waitFor({state:'visible'});
    const privateHref=await tab.playwright.getByRole('row').filter({hasText:stamp+'@example.test'}).filter({hasText:'awaiting information'}).getByRole('link').getAttribute('href');
    const applicant=await browser.tabs.new();await applicant.goto(baseUrl+privateHref);
    await applicant.playwright.getByLabel('address',{exact:true}).fill('456 Corrected Synthetic Street');
    await applicant.playwright.getByRole('button',{name:'Submit correction',exact:true}).click();
    await applicant.playwright.getByText('Correction received. Your request is under review.',{exact:true}).waitFor({state:'visible'});
    checks.push('Private one-use applicant correction');
    await tab.playwright.getByRole('button',{name:'School directory',exact:true}).click();
    await tab.playwright.getByRole('button',{name:'Search directory',exact:true}).waitFor({state:'visible'});
    if(saveScreenshot)await saveScreenshot('directory',await tab.screenshot({fullPage:false}));
    checks.push('Platform-only school directory');
    const logs=await tab.dev.logs({levels:['error'],limit:20});assert(logs.length===0,'No captured browser console errors');
    return {checks,tab,applicant};
}
