import test from 'node:test';
import assert from 'node:assert/strict';
import { bindAttendanceNumber, isAttendanceNumberText } from './attendance-number.mjs';

test('attendance accepts decimal editing and rejects letters, signs and exponents', () => {
    for (const value of ['0', '1', '1.5', '22.5', '', '1.', '.5']) assert.ok(isAttendanceNumberText(value));
    for (const value of ['e', '1e2', '-1', '+1', '1..5', 'abc', '1 5', '1.5abc']) assert.equal(isAttendanceNumberText(value), false);
});

test('typing and paste are rejected before changing the cell; input fallback restores value', () => {
    const handlers = {};
    const input = { value: '1.5', selectionStart: 3, selectionEnd: 3,
        setAttribute() {}, addEventListener(name, callback) { handlers[name] = callback; } };
    bindAttendanceNumber(input);
    let prevented = false;
    handlers.beforeinput({ inputType: 'insertText', data: 'e', preventDefault() { prevented = true; } });
    assert.ok(prevented);
    prevented = false;
    handlers.paste({ clipboardData: { getData: () => 'abc' }, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    input.value = '1e2'; handlers.input(); assert.equal(input.value, '1.5');
    input.selectionStart = 0; input.selectionEnd = 3;
    prevented = false;
    handlers.beforeinput({ inputType: 'insertText', data: '2.5', preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    input.value = '2.5'; handlers.input(); assert.equal(input.value, '2.5');
});
