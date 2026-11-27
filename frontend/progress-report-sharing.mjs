const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function contactDetails(student = {}) {
    const rawMobile = String(student.mobile ?? '').trim();
    let mobile = rawMobile.replace(/[\s().-]/g, '');
    if (mobile.startsWith('00')) mobile = '+' + mobile.slice(2);
    if (/^[6-9]\d{9}$/.test(mobile)) mobile = '+91' + mobile;
    mobile = /^\+?\d{10,15}$/.test(mobile) ? '+' + mobile.replace(/^\+/, '') : '';
    const email = String(student.email ?? '').trim();
    return {rawMobile, mobile, email: /^[^\s@,;?]+@[^\s@,;?]+\.[^\s@,;?]+$/.test(email) ? email : ''};
}

export function reportMessage(report, channel = 'email') {
    const student = report.student || {};
    const lines = [report.school_profile?.school_name || 'School Progress Report',
        `Progress report: ${student.name || student.stud_id || 'Student'}`,
        `Student ID: ${student.stud_id || '—'}`,
        `Class: ${[student.course, student.section].filter(Boolean).join(' - ') || '—'} | Academic year: ${student.academic_year || '—'}`];
    for (const exam of report.exam_reports || []) {
        const marks = exam.student_total == null || exam.total_max == null ? 'Marks unavailable' : `${exam.student_total}/${exam.total_max}`;
        const percent = exam.student_percentage == null ? '' : ` (${exam.student_percentage}%)`;
        lines.push(`${exam.exam || 'Examination'}: ${marks}${percent}${exam.student_grade ? ` | Grade: ${exam.student_grade}` : ''}${exam.result ? ` | ${exam.result}` : ''}`);
        if (channel !== 'sms') {
            for (const subject of exam.subjects || []) {
                lines.push(`  ${subject.subject || subject.name || 'Subject'}: ${subject.student_mark ?? subject.mark ?? 'Not recorded'} / ${subject.max_mark ?? '—'}`);
            }
        }
    }
    return lines.join('\n');
}

export function composeUrl(channel, report, ios = false) {
    const contact = contactDetails(report.student);
    const body = encodeURIComponent(reportMessage(report, channel));
    if (channel === 'email' && contact.email) {
        return `mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(`Progress Report - ${report.student?.name || report.student?.stud_id || 'Student'}`)}&body=${body}`;
    }
    if (channel === 'whatsapp' && contact.mobile) return `https://wa.me/${contact.mobile.slice(1)}?text=${body}`;
    if (channel === 'sms' && contact.mobile) return `sms:${contact.mobile}${ios ? '&' : '?'}body=${body}`;
    return '';
}

export function initReportSharing({getReports, preparePdf}) {
    const dialog = document.createElement('dialog');
    dialog.className = 'pr-share-dialog';
    dialog.setAttribute('aria-labelledby', 'pr-share-title');
    dialog.innerHTML = `<header><div><h2 id="pr-share-title">Share Progress Report</h2><p>Each message contains only the selected student’s results.</p></div><button type="button" data-close aria-label="Close sharing">×</button></header>
        <label>Student<select id="pr-share-student"></select></label>
        <div class="pr-share-contacts" id="pr-share-contacts"></div>
        <fieldset><legend>Channel</legend><label><input type="radio" name="pr-share-channel" value="email">Email</label><label><input type="radio" name="pr-share-channel" value="whatsapp">WhatsApp</label><label><input type="radio" name="pr-share-channel" value="sms">Text SMS</label></fieldset>
        <label>Message preview<textarea id="pr-share-message" readonly rows="8"></textarea></label>
        <p class="pr-share-help" id="pr-share-help"></p><p role="status" id="pr-share-status"></p>
        <footer><button type="button" id="pr-share-pdf">Download this student’s PDF</button><button type="button" id="pr-share-native" hidden>Share PDF…</button><button type="button" id="pr-share-open">Open draft</button></footer>`;
    document.body.append(dialog);
    const select = dialog.querySelector('select');
    const draft = dialog.querySelector('#pr-share-open');
    const pdfButton = dialog.querySelector('#pr-share-pdf');
    const nativeButton = dialog.querySelector('#pr-share-native');
    const status = dialog.querySelector('#pr-share-status');
    let reports = [];
    let files = new Map();
    let busy = false;
    const selected = () => reports[Number(select.value)];
    const channel = () => dialog.querySelector('input[name="pr-share-channel"]:checked')?.value || 'email';
    const update = () => {
        const report = selected();
        if (!report) return;
        const contact = contactDetails(report.student);
        dialog.querySelector('#pr-share-contacts').innerHTML = `<span><b>Mobile:</b> ${escape(contact.rawMobile || 'Not saved')}</span><span><b>Email:</b> ${escape(contact.email || 'Missing or invalid email')}</span>`;
        dialog.querySelector('textarea').value = reportMessage(report, channel());
        const names = {email:'Email', whatsapp:'WhatsApp', sms:'SMS'};
        draft.textContent = `Open ${names[channel()]} draft`;
        draft.disabled = busy || !composeUrl(channel(), report);
        pdfButton.disabled = busy;
        select.disabled = busy;
        dialog.querySelectorAll('input').forEach(input => input.disabled = busy);
        dialog.querySelector('#pr-share-help').textContent = channel() === 'sms'
            ? 'Opens your SMS app with a text-only results summary and the saved number. Long messages may use multiple SMS segments. No PDF is attached.'
            : 'Opens an addressed draft in your email or WhatsApp app. To send the full report, download this student’s PDF and attach it there. Nothing is sent until you send it in that app.';
        const file = files.get(String(report.student?.stud_id));
        nativeButton.hidden = !file || !navigator.canShare?.({files:[file]});
        nativeButton.disabled = busy;
        status.textContent = !composeUrl(channel(), report) ? 'Save a valid contact in the student profile before sharing on this channel.' : '';
    };
    for (const name of ['email','whatsapp','sms']) {
        document.getElementById(`pr-${name}`)?.addEventListener('click', () => {
            reports = getReports().filter(report => report.student?.stud_id);
            if (!reports.length) return;
            files = new Map();
            select.innerHTML = reports.map((report, index) => `<option value="${index}">${escape(report.student.name || report.student.stud_id)} · ${escape(report.student.stud_id)}</option>`).join('');
            dialog.querySelector(`input[value="${name}"]`).checked = true;
            update();
            dialog.showModal();
        });
    }
    dialog.querySelector('[data-close]').onclick = () => { if (!busy) dialog.close(); };
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    select.onchange = update;
    dialog.querySelectorAll('input').forEach(input => input.onchange = update);
    draft.onclick = () => {
        const url = composeUrl(channel(), selected(), /iPhone|iPad|iPod/.test(navigator.userAgent));
        if (!url) return;
        if (channel() === 'whatsapp') window.open(url, '_blank', 'noopener,noreferrer');
        else window.location.href = url;
        status.textContent = 'Draft opened. Delivery is completed in your messaging app; the ERP has not marked it as sent.';
    };
    pdfButton.onclick = async () => {
        const report = selected();
        if (!report || busy) return;
        const id = String(report.student.stud_id);
        busy = true;
        update();
        status.textContent = 'Preparing the selected student’s PDF…';
        try {
            let file = files.get(id);
            if (!file) {
                const blob = await preparePdf(id);
                file = new File([blob], `Progress_Report_${id.replace(/[^\w-]/g,'_')}.pdf`, {type:'application/pdf'});
                files.set(id, file);
            }
            const url = URL.createObjectURL(file);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = file.name;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            busy = false;
            update();
            status.textContent = 'PDF downloaded. Attach it to the addressed draft, or use Share PDF if your device supports it.';
        } catch (error) {
            busy = false;
            update();
            status.textContent = error.message || 'PDF preparation failed.';
        }
    };
    nativeButton.onclick = async () => {
        const report = selected();
        const file = files.get(String(report?.student?.stud_id));
        if (!file) return;
        try {
            await navigator.share({files:[file], title:`${report.student.name || report.student.stud_id} Progress Report`});
            status.textContent = 'PDF handed to the selected app. Choose the recipient shown above; delivery is handled by that app.';
        } catch (error) {
            status.textContent = error.name === 'AbortError' ? 'Sharing cancelled.' : 'File sharing is unavailable. Attach the downloaded PDF to the draft.';
        }
    };
}
