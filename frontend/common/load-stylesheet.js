export function loadStylesheet(url) {
    if (Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(link => link.href === url.href)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url.href;
    document.head.append(link);
}
