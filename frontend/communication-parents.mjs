// Keep one recipient per student and phone so personalized messages retain
// the correct child context when a parent has children in different classes.
export function parentRecipientContacts(parents = [], students = []) {
    const byId = new Map(students.map(student => [String(student.stud_id), student]));
    const contacts = [];
    for (const parent of parents) {
        const assigned = Array.isArray(parent.assigned_students)
            ? [...new Set(parent.assigned_students.map(String))] : [];
        const name = [parent.first_name, parent.middle_name, parent.last_name]
            .filter(Boolean).join(' ').trim() || parent.username;
        const numbers = [...new Set([parent.mobile1, parent.mobile2].filter(Boolean))];
        if (!numbers.length) numbers.push('');
        for (const id of assigned) {
            const student = byId.get(id);
            if (!student) continue;
            numbers.forEach((mobile, index) => contacts.push({
                id: `parent-${parent.username}-${student.stud_id}-${index}`,
                kind: 'parent', parent_username: parent.username,
                name, student_name: student.name, parent_name: name,
                stud_id: student.stud_id, admission_no: student.admission_no || '',
                assigned_students: [student.stud_id],
                course: student.course || '', section: student.section || '',
                mobile, email: parent.email || '',
                label: `${student.name} · ${name}`, selected: false,
                tags: ['Guardian', student.course, student.section ? `Section ${student.section}` : '']
                    .filter(Boolean),
            }));
        }
    }
    return contacts;
}
