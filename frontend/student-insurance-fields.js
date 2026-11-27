const types = { life: 'Life insurance', health: 'Health insurance' };
const fields = [
    ['company', 'Insurance company', 150],
    ['policy_number', 'Policy number', 100],
    ['member_id', 'Insurance ID / member ID', 100],
    ['valid_until', 'Valid until'],
];

export function mountStudentInsurance(anchor) {
    const section = document.createElement('section');
    section.className = 'registration-card';
    const title = document.createElement('h3');
    title.textContent = 'Student Insurance';
    section.append(title);
    const inputs = {};
    for (const [type, name] of Object.entries(types)) {
        const group = document.createElement('div');
        group.className = 'form-grid two-columns';
        const heading = document.createElement('h3');
        heading.textContent = name;
        inputs[type] = {};
        for (const [key, labelText, maxLength] of fields) {
            const field = document.createElement('div');
            field.className = 'input-group';
            const label = document.createElement('label');
            label.textContent = labelText;
            const input = document.createElement('input');
            input.id = `student-insurance-${type}-${key}`;
            label.htmlFor = input.id;
            input.type = key === 'valid_until' ? 'date' : 'text';
            if (maxLength) input.maxLength = maxLength;
            field.append(label, input);
            group.append(field);
            inputs[type][key] = input;
        }
        section.append(heading, group);
    }
    anchor.after(section);
    return {
        load(records) {
            for (const [type, group] of Object.entries(inputs)) {
                for (const [key, input] of Object.entries(group)) input.value = records?.[type]?.[key] ?? '';
            }
        },
        value() {
            return Object.fromEntries(Object.entries(inputs).map(([type, group]) => {
                const details = Object.fromEntries(Object.entries(group).map(([key, input]) => [key, input.value.trim()]));
                details.valid_until ||= null;
                return [type, Object.values(details).some(Boolean) ? details : null];
            }));
        },
    };
}
