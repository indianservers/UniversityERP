import test from 'node:test';
import assert from 'node:assert/strict';
import { credentialState, profileAttention, safeWebUrl } from './faculty-readiness.mjs';

const now = new Date(2026, 10, 8, 23, 59);
test('credential expiry uses calendar days and the 30-day renewal window', () => {
    for (const [date, label] of [['2026-11-07', 'Expired'], ['2026-11-08', 'Expires today'], ['2026-12-08', 'Expires in 30 day(s)'], ['2026-12-09', 'Valid'], ['', 'No expiry recorded'], ['2026-02-30', 'Check expiry date']]) {
        assert.equal(credentialState(date, now).label, label);
    }
});
test('follow-up supports legacy emergency contacts and excludes non-teaching subject warnings', () => {
    const profile = { mobile_no: '123', email: 'a@school.test', department: 'Office', designation: 'Staff', teaching_nonteaching: 'Non-Teaching', emergency_contact_name: 'Parent', emergency_contact_no: '456', education_background: [{}] };
    assert.deepEqual(profileAttention(profile, now), []);
    profile.teaching_nonteaching = 'Teaching';
    assert.equal(profileAttention(profile, now)[0].section, 'Specialization & Skills');
    profile.academic_data = { credentials: [{ name: 'Teaching license', expiry_date: '2026-11-07' }] };
    assert.equal(profileAttention(profile, now).at(-1).detail, 'Expired');
});
test('partial emergency contacts still need follow-up', () => {
    assert.ok(profileAttention({ academic_data: { emergency_contacts: [{ name: 'Parent' }] } }, now).some(item => item.section === 'Emergency Contacts'));
    assert.ok(!profileAttention({ academic_data: { emergency_contacts: [{ name: 'Parent', mobile: '123' }] } }, now).some(item => item.section === 'Emergency Contacts'));
});
test('verification links accept only absolute web URLs', () => {
    assert.equal(safeWebUrl('javascript:alert(1)'), '');
    assert.equal(safeWebUrl('//untrusted.test'), '');
    assert.equal(safeWebUrl('https://issuer.test/check?id=123'), 'https://issuer.test/check?id=123');
});
