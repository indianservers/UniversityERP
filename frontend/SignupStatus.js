const token=location.hash.slice(1).split(':')[1]||'',root=document.querySelector('#content'),message=document.querySelector('#message');
history.replaceState(null,'',location.pathname); // Token stays in memory, outside referrers and browser history.
const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
async function api(path,body={}){const res=await fetch('/api/public/college-signups/'+path,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,...body})});const data=await res.json();if(!res.ok){const error=new Error(typeof data.detail==='string'?data.detail:'Check the entered details and try again.');error.status=res.status;throw error;}return data;}
function action(label,task){const b=el('button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await task();}catch(e){message.textContent=e.message;}finally{b.disabled=false;}};return b;}
const heading=document.querySelector('#application-heading'),card=document.querySelector('.status-card'),recovery=document.querySelector('#recovery');
const timeline = document.querySelector('#status-timeline');
function renderTimeline(data) {
    const step = data.purpose === 'invitation' || data.status === 'approved' ? 2
        : ['under_review','awaiting_information'].includes(data.status) ? 1 : 0;
    timeline.hidden = !['pending','under_review','awaiting_information','approved'].includes(data.status) && data.purpose !== 'invitation';
    Array.from(timeline.children).forEach((node,index) => {
        if (step === index) node.setAttribute('aria-current','step');
        else node.removeAttribute('aria-current');
        node.toggleAttribute('data-complete',index < step);
    });
}

function showIssue(title,description,retry=false){
    timeline.hidden=true; heading.textContent=title;message.textContent=description;card.setAttribute('aria-busy','false');card.dataset.state='needs-attention';
    recovery.replaceChildren();recovery.hidden=false;
    if(retry)recovery.append(action('Try again',loadApplication));
    const link=el('a','Start a new application');link.href='CollegeSignup.html';link.className=retry?'recovery-secondary':'recovery-primary';recovery.append(link);
}
async function loadApplication(){
    root.replaceChildren();recovery.replaceChildren();recovery.hidden=true;timeline.hidden=true;card.setAttribute('aria-busy','true');
    heading.textContent='Checking your private link';message.textContent='This should only take a moment.';
    if(!token){showIssue('Open your private email link','For your privacy, application details are only available through the secure link in your email. Open the latest message from our team, then follow its application link.');return;}
    try{
    const data=await api('status');renderTimeline(data);card.dataset.state='ready';heading.textContent=data.purpose==='invitation'?'Your workspace is ready':data.purpose==='correction'?'Update your application':'Your application status';message.textContent=data.college+' · '+data.status.replaceAll('_',' ');for(const m of (data.messages||[]))root.append(el('p',m.message));
    if(data.purpose==='invitation'){
        const form=el('form'),label=el('label','Choose your administrator password'),input=el('input');input.type='password';input.autocomplete='new-password';input.minLength=12;input.maxLength=128;input.required=true;label.append(input);form.append(label);const button=el('button','Activate administrator access');form.append(button);form.onsubmit=async event=>{event.preventDefault();button.disabled=true;try{const result=await api('activate',{password:input.value});input.value='';root.replaceChildren();message.textContent=result.message;const link=el('a','Open institution sign in ↗');link.href=result.login_url;root.append(link);}catch(e){message.textContent=e.message;button.disabled=false;}};root.append(form);
    }else if(data.purpose==='correction'){
        const form=el('form'),profile=data.application;
        const catalogue=await(await fetch('/api/public/college-signups/catalogue')).json();
        for(const[k,v]of Object.entries(profile)){
            if(k==='website_confirm'||k==='email'||k==='modules')continue;
            const titles={college:'School / institution name',contact:'Primary contact name',phone:'Phone with country code',terms:'I accept the application terms and privacy notice',consent:'I consent to contact about this request',authorized:'I am authorized to represent this institution'};
            const label=el('label',titles[k]||k.replaceAll('_',' '));let input;
            if(k==='institution_type'||k==='plan'){
                input=el('select');const choices=k==='plan'?catalogue.plans:['school','college','university','other'];for(const value of choices){const option=el('option',value);option.value=value;input.append(option);}
            }else input=el(k==='notes'?'textarea':'input');
            input.name=k;input.value=v;input.required=!['notes','website','source'].includes(k);
            if(typeof v==='number'){input.type='number';input.min=k==='campuses'?1:0;input.max=k==='students'?1000000:k==='staff'?100000:1000;}
            if(typeof v==='boolean'){input.type='checkbox';input.checked=v;label.className='check';}
            label.append(input);form.append(label);
        }
        const modules=el('fieldset');modules.append(el('legend','Requested modules'));
        for(const[k,title]of Object.entries(catalogue.modules)){const label=el('label',title),input=el('input');input.type='checkbox';input.name='modules';input.value=k;input.checked=profile.modules.includes(k);label.className='check';label.append(input);modules.append(label);}form.append(modules);
        const terms=el('a','Read application terms and privacy notice');terms.href='/SignupTerms.html';terms.target='_blank';form.append(terms);
        const button=el('button','Submit correction');form.append(button);form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{const application={...profile,...Object.fromEntries(new FormData(form))};application.modules=new FormData(form).getAll('modules');for(const k of ['students','staff','campuses'])application[k]=Number(application[k]);for(const k of ['authorized','terms','consent'])application[k]=form.elements[k].checked;const result=await api('correct',{version:data.version,application});root.replaceChildren();message.textContent=result.message;}catch(error){message.textContent=error.message;button.disabled=false;}};root.append(form);
    }else if(['pending','under_review','awaiting_information'].includes(data.status))root.append(action('Withdraw application',async()=>{if(confirm('Withdraw this application?')){const result=await api('withdraw');message.textContent=result.message;root.replaceChildren();}}));
}catch(error){
    if([400,401,403,404,410].includes(error.status))showIssue('This link is no longer available','Your link may have expired or already been used. Open the latest email from our team, or contact us for help with your application.');
    else showIssue('We couldn’t connect','Your application has not been changed. Check your connection and try again. If this continues, contact our team for help.',true);
}finally{card.setAttribute('aria-busy','false');}
}
loadApplication();
