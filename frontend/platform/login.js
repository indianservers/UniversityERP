const form = document.querySelector('form'), message = document.querySelector('#message');
form.onsubmit = async event => {
    event.preventDefault(); const button = form.querySelector('button'); button.disabled = true; message.textContent = 'Signing in…';
    try {
        const response = await fetch('/api/company-admin/login', {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Object.fromEntries(new FormData(form)))});
        const data = await response.json(); if (!response.ok) throw new Error(data.detail || 'Sign in failed');
        const collegeQueue = new URLSearchParams(location.search).get('queue') === 'college';
        location.replace(collegeQueue ? 'index.html?queue=college' : 'index.html');
    } catch (error) { message.textContent = error.message; } finally { button.disabled = false; }
};
