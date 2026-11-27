const loading = document.getElementById('ca-setup-loading');

try {
    // Both entry points use the same form markup, validation, and API wiring.
    const response = await fetch(new URL('./CollegeAcademics.html', document.baseURI));
    if (!response.ok) throw new Error('College academic setup could not load.');
    const template = new DOMParser().parseFromString(await response.text(), 'text/html');
    const workspace = template.querySelector('.ca-shell');
    if (!workspace) throw new Error('College academic setup could not load.');
    loading.after(workspace);
    await import('./CollegeAcademics.js');
    loading.remove();
} catch {
    loading.textContent = 'College academic setup could not load. Refresh to try again.';
}
