// Keep editing states (empty, trailing decimal) without permitting exponent
// notation, signs, letters, or multiple decimal points.
export const isAttendanceNumberText = value => /^\d*(?:\.\d*)?$/.test(value);

export function bindAttendanceNumber(input) {
    input.type = 'text';
    input.inputMode = 'decimal';
    input.setAttribute('pattern', '[0-9]+([.][0-9]+)?');
    let previous = input.value;
    const replacement = text => input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);
    input.addEventListener('beforeinput', event => {
        if (event.inputType?.startsWith('insert') && event.data != null && !isAttendanceNumberText(replacement(event.data))) event.preventDefault();
    });
    input.addEventListener('paste', event => {
        const text = event.clipboardData?.getData('text');
        if (text != null && !isAttendanceNumberText(replacement(text))) event.preventDefault();
    });
    input.addEventListener('focus', () => { previous = input.value; });
    input.addEventListener('input', () => {
        if (isAttendanceNumberText(input.value)) previous = input.value;
        else input.value = previous;
    });
}
