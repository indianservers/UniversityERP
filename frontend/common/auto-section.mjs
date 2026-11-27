const sectionName = /(?:^|[-_])sections?(?:$|[-_])|sections?(?:filter)?$/i;
const courseName = /(?:^|[-_])(?:course|class)(?:$|[-_])|(?:course|class)(?:filter)?$/i;
const aggregate = /^(?:all|all[ _-]?sections?|all[ _-]?classes|all[ _-]?courses|any|\*|-1)$/i;

export function onlySectionOption(select) {
    const options = [...select.options].filter(option => {
        const value = option.value.trim();
        return value && !option.disabled && !option.parentElement?.disabled && !aggregate.test(value)
            && !/^(?:select|choose|loading|all sections|any section)\b/i.test(option.textContent.trim());
    });
    const values = new Set(options.map(option => option.value));
    return values.size === 1 ? options[0] : null;
}

function classIsSelected(select, root) {
    const fields = [...root.querySelectorAll('select')];
    const paired = [select.id, select.name].filter(Boolean).flatMap(name => [
        name.replace(/section/ig, 'course'), name.replace(/section/ig, 'class'),
    ]);
    const course = fields.find(field => paired.includes(field.id) || paired.includes(field.name));
    if (!course) return true;
    return [...course.selectedOptions].some(option => option.value.trim() && !aggregate.test(option.value.trim()));
}

export function initAutoSection(root = document) {
    const seen = new WeakMap();
    let timer;
    const scan = () => {
        for (const select of root.querySelectorAll('select')) {
            if (!sectionName.test(select.id) && !sectionName.test(select.name)) continue;
            if (select.matches(':disabled') || select.dataset.autoSection === 'false' || !classIsSelected(select, root)) continue;
            const option = onlySectionOption(select);
            if (!option) { seen.delete(select); continue; }
            const signature = [...select.options].map(item => `${item.value}:${item.disabled}`).join('|');
            const changed = select.multiple ? !option.selected : select.value !== option.value;
            if (!changed && seen.get(select) === signature) continue;
            // Remember before dispatch: handlers may synchronously rebuild their options.
            seen.set(select, signature);
            if (select.multiple) [...select.options].forEach(item => { item.selected = item === option; });
            else select.value = option.value;
            select.dispatchEvent(new Event('change', {bubbles:true}));
        }
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(scan, 0); };
    const observer = new MutationObserver(schedule);
    observer.observe(root === document ? document.documentElement : root, {
        subtree:true, childList:true, attributes:true, attributeFilter:['disabled','value','label'],
    });
    const onChange = event => {
        const field = event.target;
        if (field.tagName !== 'SELECT') return;
        if (courseName.test(field.id) || courseName.test(field.name)) {
            // A different class can have the same sole section label. Its new
            // option list must still notify its own dependent data loaders.
            root.querySelectorAll('select').forEach(select => seen.delete(select));
        }
    };
    root.addEventListener('change', onChange, true);
    schedule();
    return () => { clearTimeout(timer); observer.disconnect(); root.removeEventListener('change', onChange, true); };
}
