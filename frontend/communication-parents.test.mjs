import test from 'node:test';
import assert from 'node:assert/strict';
import { parentRecipientContacts } from './communication-parents.mjs';

const parents = [{ username: 'guardian', first_name: 'Parent', mobile1: '9000000001',
    mobile2: '9000000001', assigned_students: ['one', 'two', 'three', 'one'] }];
const students = [
    { stud_id: 'one', name: 'First Child', course: 'Class 1', section: 'A' },
    { stud_id: 'two', name: 'Second Child', course: 'Class 2', section: 'B' },
    { stud_id: 'three', name: 'Third Child', course: 'Class 2', section: 'A' },
];

test('each linked child keeps their own class, section and messaging context', () => {
    const contacts = parentRecipientContacts(parents, students);
    assert.equal(contacts.length, 3);
    assert.deepEqual(contacts.map(c => [c.stud_id, c.course, c.section]),
        [['one', 'Class 1', 'A'], ['two', 'Class 2', 'B'], ['three', 'Class 2', 'A']]);
    assert.deepEqual(contacts[1].tags, ['Guardian', 'Class 2', 'Section B']);
    assert.deepEqual(contacts[1].assigned_students, ['two']);
    assert.equal(new Set(contacts.map(c => c.id)).size, 3);
});

test('class and section filtering retains only the matching children of a parent', () => {
    const matching = students.filter(s => s.course === 'Class 2' && s.section === 'A');
    assert.deepEqual(parentRecipientContacts(parents, matching).map(c => c.stud_id), ['three']);
});

test('distinct parent phones remain separate and missing mappings are omitted', () => {
    const contacts = parentRecipientContacts([
        { ...parents[0], mobile2: '9000000002', assigned_students: ['one', 'missing'] },
    ], students);
    assert.equal(contacts.length, 2);
    assert.deepEqual(contacts.map(c => c.mobile), ['9000000001', '9000000002']);
    assert.deepEqual(parentRecipientContacts([{ username: 'unmapped' }], students), []);
});
