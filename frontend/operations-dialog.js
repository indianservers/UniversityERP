/** Accessible, cancellable forms for corrections and financial actions. */
export function askForm(title, fields) {
    return new Promise(resolve => {
        const dialog=document.createElement('dialog');
        dialog.style.cssText='border:1px solid #ccd7e8;border-radius:14px;padding:24px;max-width:min(480px,92vw);width:100%;color:#172b4d;margin:auto;position:fixed;inset:0;max-height:90vh;overflow:auto';
        dialog.setAttribute('aria-label',title);
        const form=document.createElement('form');
        const heading=document.createElement('h2');heading.textContent=title;form.append(heading);
        for(const field of fields){
            const label=document.createElement('label');label.textContent=field.label;label.style.cssText='display:grid;gap:6px;margin:14px 0';
            const input=document.createElement(field.options?'select':'input');input.name=field.name;input.required=true;input.style.cssText='padding:10px;border:1px solid #a8b8cd;border-radius:6px;font:inherit';
            if(field.options)for(const value of field.options){const option=document.createElement('option');option.value=value;option.textContent=value;input.append(option);}
            else {input.type=field.type||'text';if(field.type==='number'){input.min='0.01';input.step='0.01';}}
            input.value=field.value||(field.options?field.options[0]:'');label.append(input);form.append(label);
        }
        const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>finish(null);
        const submit=document.createElement('button');submit.textContent='Confirm';submit.style.marginLeft='12px';
        form.append(cancel,submit);dialog.append(form);document.body.append(dialog);
        let settled=false;
        function finish(result){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(result);}
        form.onsubmit=e=>{e.preventDefault();finish(Object.fromEntries(new FormData(form)));};
        dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
        dialog.showModal();
    });
}
export async function askText(title,value='') {
    const result=await askForm(title,[{name:'text',label:'Reason',value}]);
    return result?.text?.trim()||null;
}
