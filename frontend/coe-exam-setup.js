export function createExamSetupView({ node, field, select, request, showNotice }) {
    return async function showExamCreation(parent, year, onCreated) {
        const panel = node('details');
        panel.append(node('summary', 'Create exam and grading scheme'));
        parent.append(panel);
        panel.addEventListener('toggle', async () => {
            if (!panel.open || panel.querySelector('form')) return;
            try {
                const data = await request('/coe/exam-setup');
                const form = node('form', null, {class:'fields'});
                const input = (label, name, type = 'text', value = '') => {
                    const control = node('input', null, {name, type, required:''});
                    control.value = value;
                    form.append(field(label, control));
                    return control;
                };
                const choice = (label, name, choices) => {
                    const control = select(choices);
                    control.name = name;
                    form.append(field(label, control));
                    return control;
                };
                input('Exam name', 'name').maxLength = 100;
                choice('Exam type', 'attempt_type', [['regular','Regular'], ['supplementary','Supplementary'], ['improvement','Improvement']]);
                input('Registration opens', 'registration_opens', 'date');
                input('Registration closes', 'registration_closes', 'date');
                input('Exam date', 'exam_date', 'date');
                const subject = choice('Subject', 'subject_id', [
                    ...data.subjects.map(row => [row.id, row.code + ' · ' + row.title + ' · Term ' + row.semester]),
                    ['new','Create a subject'],
                ]);
                const curriculum = choice('Curriculum', 'curriculum_id', data.curricula.map(row =>
                    [row.id, [row.department,row.programme,row.batch,row.regulation].join(' · ')]));
                const code = input('Subject code', 'code');
                const title = input('Subject name', 'title');
                const term = input('Semester', 'semester', 'number', '1');
                term.min = 1;
                const credits = input('Credits', 'credits', 'number', '4');
                credits.step = '.01';
                credits.min = 0;
                const subjectFields = [curriculum,code,title,term,credits];
                function toggleSubject() {
                    for (const control of subjectFields) {
                        control.closest('label').hidden = subject.value !== 'new';
                        control.disabled = subject.value !== 'new';
                    }
                }
                subject.addEventListener('change', toggleSubject);
                toggleSubject();
                for (const [label, name, value] of [
                    ['Internal maximum', 'internal', 40], ['Internal pass mark', 'internal_min', 16],
                    ['External maximum', 'external', 60], ['External pass mark', 'external_min', 24],
                    ['Overall pass percent', 'overall', 40],
                ]) {
                    const control = input(label, name, 'number', value);
                    control.min = name.endsWith('_min') || name === 'overall' ? 0 : .01;
                    control.step = '.01';
                }
                const grades = node('textarea', null, {name:'grades', rows:5, required:''});
                grades.value = '90, O, 10\n75, A, 9\n60, B, 8\n50, C, 7\n40, P, 5';
                form.append(field('Grades (minimum percent, letter, points per line)', grades));
                const save = node('button', 'Create exam', {class:'primary',type:'submit'});
                form.append(save);
                form.addEventListener('submit', async event => {
                    event.preventDefault();
                    save.disabled = true;
                    try {
                        const values = Object.fromEntries(new FormData(form));
                        const internalWeight = Math.round(10000 * Number(values.internal) /
                            (Number(values.internal) + Number(values.external))) / 100;
                        const result = await request('/coe/exam-setup', 'POST', {
                            exam: {
                                subject_id: values.subject_id === 'new' ? null : Number(values.subject_id), academic_year: year,
                                name: values.name, attempt_type: values.attempt_type,
                                registration_opens: values.registration_opens, registration_closes: values.registration_closes,
                                exam_date: values.exam_date,
                            },
                            subject: values.subject_id === 'new' ? {
                                curriculum_id:Number(values.curriculum_id), code:values.code, title:values.title,
                                semester:Number(values.semester), credits:values.credits, component:'theory',
                            } : null,
                            assessment: {
                                overall_minimum: values.overall,
                                components: [
                                    { code:'IA', label:'Internal', kind:'internal', maximum:values.internal,
                                        minimum:values.internal_min, weight:internalWeight },
                                    { code:'EA', label:'External', kind:'external', maximum:values.external,
                                        minimum:values.external_min, weight:(100 - internalWeight).toFixed(2) },
                                ],
                                grades: values.grades.trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
                                    const [minimum_percent, grade, points] = line.split(',').map(value => value.trim());
                                    return { minimum_percent, grade, points };
                                }),
                            },
                        });
                        await onCreated(result.id);
                        showNotice('Exam and grading scheme created.');
                    } catch (error) {
                        showNotice(error.message, true);
                    } finally {
                        save.disabled = false;
                    }
                });
                panel.append(form);
            } catch (error) {
                showNotice(error.message, true);
            }
        });
    };
}
