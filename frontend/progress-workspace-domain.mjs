export function weightedPercentage(exams, field = 'student_total') {
    const valid = exams.filter(exam => Number(exam.total_max) > 0 && Number.isFinite(Number(exam[field])));
    const maximum = valid.reduce((sum, exam) => sum + Number(exam.total_max), 0);
    return maximum ? valid.reduce((sum, exam) => sum + Number(exam[field]), 0) / maximum * 100 : 0;
}

export function cohortRows(reports) {
    return reports.map(report => ({
        id: report.student?.stud_id || '', name: report.student?.name || '',
        course: report.student?.course || '', section: report.student?.section || '',
        total: (report.exam_reports || []).reduce((sum, exam) => sum + Number(exam.student_total || 0), 0),
        maximum: (report.exam_reports || []).reduce((sum, exam) => sum + Number(exam.total_max || 0), 0),
        percentage: weightedPercentage(report.exam_reports || []),
        status: !(report.exam_reports || []).length ? 'No marks' : report.exam_reports.some(exam => exam.result === 'Incomplete') ? 'Incomplete' : report.exam_reports.some(exam => exam.result === 'Fail') ? 'Needs improvement' : report.exam_reports.every(exam => exam.result === 'Pass') ? 'Pass' : 'Review',
    }));
}

export function reportCsv(reports) {
    const quote = value => {const text=String(value??'');const safe=/^\s*[=+@-]/.test(text)?"'"+text:text;return '"'+safe.replaceAll('"','""')+'"';};
    return ['Student ID,Student,Class,Section,Exam,Subject,Mark,Maximum,Status',
        ...reports.flatMap(report => (report.exam_reports || []).flatMap(exam => (exam.subjects || []).map(subject => [
            report.student?.stud_id, report.student?.name, report.student?.course, report.student?.section,
            exam.exam, subject.name, subject.student_mark, subject.max_mark, subject.status,
        ].map(quote).join(','))))].join('\r\n');
}

// ZIP STORE keeps each original PDF intact, without another browser dependency.
export async function pdfZip(files) {
    const encoder = new TextEncoder();
    const local = [], central = [];
    let offset = 0;
    for (const {name, blob} of files) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const filename = encoder.encode(name);
        let crc = 0xffffffff;
        for (const byte of bytes) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
        crc = (crc ^ 0xffffffff) >>> 0;
        const header = new Uint8Array(30 + filename.length), h = new DataView(header.buffer);
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
        h.setUint32(14, crc, true); h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true);
        h.setUint16(26, filename.length, true); header.set(filename, 30);
        const directory = new Uint8Array(46 + filename.length), d = new DataView(directory.buffer);
        d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true);
        d.setUint32(16, crc, true); d.setUint32(20, bytes.length, true); d.setUint32(24, bytes.length, true);
        d.setUint16(28, filename.length, true); d.setUint32(42, offset, true); directory.set(filename, 46);
        local.push(header, bytes); central.push(directory); offset += header.length + bytes.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, central.reduce((sum, item) => sum + item.length, 0), true); e.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], {type:'application/zip'});
}
