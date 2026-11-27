import { attachDocuments, saveGeneratedPdf } from './common/drive-documents.js';
import {todaysFeeSummary} from './common/fee-summary.mjs';
import { mountLiveSmsStatus, signedInSchoolCode, smsDeliveryText } from './common/sms-ui.js';
// FeePayment.js - Fee Processing Terminal Logic
import { apiClient, apiFetch, API_BASE, showToast, initThemeSwitcher, getSchoolProfileCached, getSessionUserCached, prefetchApiCache } from './common/common.js';

// -- State --
let feeGridApi = null;
let historyGridApi = null;
let currentStudent = null; // { stud_id, name, father_name, mother_name, course, section, academic_year }
let loadAbortController = null; // cancel in-flight requests if student changes quickly
let latestReceiptData = null;
const RECEIPT_STYLE_KEY = 'fee-payment-receipt-style-v1';
const SHOW_STUDENT_PHOTO_KEY = 'fee-payment-show-student-photo-v1';
const PHOTO_BASE = `${API_BASE}/studentDetailedView/photo`;
const STUDENT_PHOTO_FALLBACK = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjY2JkNWUxIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PGNpcmNsZSBjeD0iMTIiIGN5PSI4IiByPSI1Ij48L2NpcmNsZT48cGF0aCBkPSJNMjAgMjFhOCA4IDAgMCAwLTE2IDAiPjwvcGF0aD48L3N2Zz4=';

function getInitials(value = 'SE') {
    const words = String(value || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return 'SE';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

function resolveSchoolName(profile = {}) {
    return profile.school_name || profile.SchoolName || profile.name || profile.schoolName || 'Institute ERP';
}

async function hydrateFeePageHeader() {
    const nameEl = document.getElementById('fee-page-school-name');
    const logoEl = document.getElementById('fee-page-school-logo');
    if (!nameEl || !logoEl) return;

    const [profile, user] = await Promise.all([
        getSchoolProfileCached().catch(() => ({})),
        getSessionUserCached().catch(() => null),
    ]);
    const collegeRoster = document.getElementById('fee-college-roster');
    if (collegeRoster && profile.institution_profile && profile.institution_profile !== 'school') {
        collegeRoster.hidden = !['admin', 'cashier'].includes(user?.role);
    }
    const schoolName = resolveSchoolName(profile);
    const logoBase64 = profile.logo_base64 || profile.LogoBase64 || '';
    nameEl.textContent = [schoolName, signedInSchoolCode(user)].filter(Boolean).join(' · ');

    if (logoBase64) {
        logoEl.classList.add('fee-school-logo--image');
        logoEl.innerHTML = `<img src="data:image/*;base64,${logoBase64}" alt="">`;
    } else {
        logoEl.classList.remove('fee-school-logo--image');
        logoEl.textContent = getInitials(schoolName);
    }
}

// -- Elements --
let currentAcademicYear = '';
const feeCurrentYearNote = document.getElementById('fee-current-year-note');
const feeLockedYear = document.getElementById('fee-locked-year');
const selCourse  = document.getElementById('sel-course');
const selSection = document.getElementById('sel-section');
const studentSearchEl = document.getElementById('student-search');
// NOTE: No legacy selStudent — student selection handled by mini-grid below
const chkShowStudentPhoto = document.getElementById('chk-show-student-photo');

const inpDate    = document.getElementById('inp-date');
const inpTime    = document.getElementById('inp-time');
const inpPaidBy  = document.getElementById('inp-paidby');
const selPaymentMode = document.getElementById('sel-payment-mode');
const inpAckNumber = document.getElementById('inp-ack-number');
const ackNumberGroup = document.getElementById('ack-number-group');
const inpSmsMobile = document.getElementById('inp-sms-mobile');
const inpDetails = document.getElementById('inp-details');
const inpFine    = document.getElementById('inp-fine');
const chkSendSms = document.getElementById('chk-send-sms');
const chkSendWhatsapp = document.getElementById('chk-send-whatsapp');
const chkSendParentApp = document.getElementById('chk-send-parent-app');
const feeSmsStatus = document.getElementById('fee-sms-status');
const btnOpenSmsDevices = document.getElementById('btn-open-sms-devices');
const btnRetryReceiptSms = document.getElementById('btn-retry-receipt-sms');
const btnRetryModalSms = document.getElementById('btn-retry-modal-sms');
const pendingReceiptSms = new Set();
const inpReprintReceiptId = document.getElementById('inp-reprint-receipt-id');
const selReceiptStyle = document.getElementById('sel-receipt-style');

const mainWorkspace       = document.getElementById('main-workspace');
const lblStudentName      = document.getElementById('lbl-student-name');
const lblStudentId        = document.getElementById('lbl-student-id');
const lblFatherName       = document.getElementById('lbl-father-name');
const lblMotherName       = document.getElementById('lbl-mother-name');
const lblTotalOutstanding = document.getElementById('lbl-total-outstanding');
const lblSelectedTotalTop = document.getElementById('lbl-selected-total-top');
const btnProcessPayment   = document.getElementById('btn-process-payment');
const btnReprintReceipt   = document.getElementById('btn-reprint-receipt');
const studentPhotoConfirm = document.getElementById('student-photo-confirm');
const studentConfirmPhoto = document.getElementById('student-confirm-photo');
const studentConfirmCaption = document.getElementById('student-confirm-caption');

const studentLoadingEl   = document.getElementById('student-loading');
const receiptModal       = document.getElementById('receipt-modal');
const modalReceiptNo     = document.getElementById('modal-receipt-no');
const btnPrintReceipt    = document.getElementById('btn-print-receipt');
const btnPrintDuplicate  = document.getElementById('btn-print-duplicate');
const btnPrintHalf       = document.getElementById('btn-print-half');
const btnPrintBwHalf     = document.getElementById('btn-print-bw-half');
const btnCloseModal      = document.getElementById('btn-close-modal');
const btnSendWhatsapp    = document.getElementById('btn-send-whatsapp');
const btnSendWhatsappPdf = document.getElementById('btn-send-whatsapp-pdf');
const btnSendEmail       = document.getElementById('btn-send-email');
const btnSavePdf         = document.getElementById('btn-save-pdf');
const receiptPrintArea   = document.getElementById('receipt-print-area');
const receiptOrgLogo     = document.getElementById('receipt-org-logo');
const receiptOrgName     = document.getElementById('receipt-org-name');
const receiptOrgTagline  = document.getElementById('receipt-org-tagline');
const receiptOrgAddress1 = document.getElementById('receipt-org-address-1');
const receiptOrgAddress2 = document.getElementById('receipt-org-address-2');
const receiptOrgAddress3 = document.getElementById('receipt-org-address-3');
const receiptOrgContact  = document.getElementById('receipt-org-contact');
const receiptStudentId   = document.getElementById('receipt-student-id');
const receiptStudentName = document.getElementById('receipt-student-name');
const receiptFatherName  = document.getElementById('receipt-father-name');
const receiptMotherName  = document.getElementById('receipt-mother-name');
const receiptClass       = document.getElementById('receipt-class');
const receiptSection     = document.getElementById('receipt-section');
const receiptAy          = document.getElementById('receipt-ay');
const receiptAdmnNo      = document.getElementById('receipt-admn-no');
const receiptDate        = document.getElementById('receipt-date');
const receiptTime        = document.getElementById('receipt-time');
const receiptPaidBy      = document.getElementById('receipt-paid-by');
const receiptPaymentMode = document.getElementById('receipt-payment-mode');
const receiptAckNumber   = document.getElementById('receipt-ack-number');
const receiptRemarks     = document.getElementById('receipt-remarks');
const receiptTotalPaid   = document.getElementById('receipt-total-paid');
const receiptBeforeBalance = document.getElementById('receipt-before-balance');
const receiptAfterBalance = document.getElementById('receipt-after-balance');
const receiptStatus      = document.getElementById('receipt-status');
const receiptItemsBody   = document.getElementById('receipt-items-body');
const receiptNote        = document.getElementById('receipt-note');
const receiptSummaryPaid = document.getElementById('receipt-summary-paid');
const receiptSummaryFine = document.getElementById('receipt-summary-fine');
const receiptSummaryTotal = document.getElementById('receipt-summary-total');
const receiptSummaryBalance = document.getElementById('receipt-summary-balance');
const receiptSignLeftLabel = document.getElementById('receipt-sign-left-label');
const receiptSignCenterLabel = document.getElementById('receipt-sign-center-label');
const receiptReceivedBy  = document.getElementById('receipt-received-by');
const SMS_BRIDGE_POPUP_FEATURES = 'popup=yes,width=620,height=650,resizable=yes,scrollbars=yes';
let smsBridgePopup = null;

// -- Helpers --
const fmt = (amount) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount || 0);

function currentDateTime() {
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    const time = now.toTimeString().slice(0, 5);
    return { date, time };
}

function safeText(value, fallback = '---') {
    const text = String(value ?? '').trim();
    return text || fallback;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getStudentPhotoUrl(studId) {
    if (!studId || studId === '---') return STUDENT_PHOTO_FALLBACK;
    return `${PHOTO_BASE}/${encodeURIComponent(studId)}?ts=${Date.now()}`;
}

function renderStudentAvatar(studId, className = 'student-mini-photo') {
    const photoUrl = getStudentPhotoUrl(studId);
    return `<img src="${photoUrl}" class="${className}" alt="Student photo" onerror="this.onerror=null;this.src='${STUDENT_PHOTO_FALLBACK}'">`;
}

function updateStudentPhotoConfirmation(student = currentStudent) {
    const enabled = Boolean(chkShowStudentPhoto?.checked);
    const studId = student?.stud_id || student?.Stud_ID || '';
    if (!studentPhotoConfirm || !studentConfirmPhoto) return;

    if (!enabled || !studId) {
        studentPhotoConfirm.classList.add('hidden');
        studentConfirmPhoto.removeAttribute('src');
        return;
    }

    studentConfirmPhoto.onerror = function handlePhotoError() {
        this.onerror = null;
        this.src = STUDENT_PHOTO_FALLBACK;
    };
    studentConfirmPhoto.src = getStudentPhotoUrl(studId);
    if (studentConfirmCaption) {
        studentConfirmCaption.textContent = `Confirm: ${student?.name || student?.Stud_Name || studId}`;
    }
    studentPhotoConfirm.classList.remove('hidden');
}

function loadStudentPhotoPreference() {
    if (!chkShowStudentPhoto) return;
    chkShowStudentPhoto.checked = localStorage.getItem(SHOW_STUDENT_PHOTO_KEY) !== 'false';
    updateStudentPhotoConfirmation();
}

function saveStudentPhotoPreference() {
    if (!chkShowStudentPhoto) return;
    localStorage.setItem(SHOW_STUDENT_PHOTO_KEY, String(chkShowStudentPhoto.checked));
    updateStudentPhotoConfirmation();
}

function updateFeeSmsStatus(message) {
    if (feeSmsStatus) feeSmsStatus.textContent = message;
}

function getSelectedReceiptChannels() {
    const channels = [];
    if (chkSendSms?.checked) channels.push('sms');
    if (chkSendWhatsapp?.checked) channels.push('whatsapp');
    if (chkSendParentApp?.checked) channels.push('parent_app');
    return channels;
}

function updatePaymentModeUi() {
    const mode = selPaymentMode?.value || 'Cash';
    const needsAck = mode !== 'Cash';
    ackNumberGroup?.classList.toggle('hidden', !needsAck);
    if (!needsAck && inpAckNumber) inpAckNumber.value = '';
}

function getSmsBridgeConsoleUrl() {
    return new URL('SmsBridgeConsole.html?source=fee-payment', window.location.href).toString();
}

function openSmsBridgePopup(initialUrl = 'about:blank') {
    if (smsBridgePopup && !smsBridgePopup.closed) {
        try {
            smsBridgePopup.focus();
            if (initialUrl && initialUrl !== 'about:blank') {
                smsBridgePopup.location.href = initialUrl;
            }
            return smsBridgePopup;
        } catch {
            // fall through and recreate popup
        }
    }

    smsBridgePopup = window.open(initialUrl, 'smsBridgeConsolePopup', SMS_BRIDGE_POPUP_FEATURES);
    return smsBridgePopup;
}

function showSmsPopupLoading(popup, title = 'Preparing SMS Bridge...') {
    if (!popup || popup.closed) return;
    try {
        popup.document.open();
        popup.document.write(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <title>Preparing SMS Bridge</title>
                <style>
                    body { font-family: Arial, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f172a; color: #e2e8f0; }
                    .box { padding: 24px 28px; border-radius: 16px; border: 1px solid rgba(148,163,184,.22); background: rgba(15,23,42,.92); box-shadow: 0 18px 48px rgba(0,0,0,.35); }
                    h1 { margin: 0 0 8px; font-size: 20px; }
                    p { margin: 0; color: #94a3b8; }
                </style>
            </head>
            <body>
                <div class="box">
                    <h1>${title}</h1>
                    <p>Checking connected SMS devices before payment continues.</p>
                </div>
            </body>
            </html>
        `);
        popup.document.close();
        popup.focus();
    } catch {
        // ignore popup DOM access issues
    }
}

async function fetchStudentMobileFallback(studId) {
    if (!studId) return '';
    try {
        const payload = await apiClient.get(`/editStudent/get/${encodeURIComponent(studId)}`);
        return String(payload?.data?.MobileNumber || '').trim();
    } catch {
        return '';
    }
}

function refreshFeeSmsStatus() {
    const channels = getSelectedReceiptChannels();
    if (!channels.length) {
        updateFeeSmsStatus('Receipt notification queue is turned off for the next payment.');
        return;
    }

    if (channels.includes('sms')) {
        updateFeeSmsStatus('Save the payment to send the receipt SMS. You can retry the SMS if the phone is offline.');
        return;
    }
    updateFeeSmsStatus(`Receipt will be queued for ${channels.map((value) => value.replace('_', ' ')).join(', ')} after payment.`);
}

function normalizeMobileNumber(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.startsWith('+')) {
        return `+${raw.slice(1).replace(/\D/g, '')}`;
    }
    return raw.replace(/\D/g, '');
}

function buildPaymentSmsMessage(receipt) {
    if (!receipt) return '';
    const schoolName = safeText(receipt.profile?.school_name || receipt.profile?.SchoolName || receipt.profile?.name, 'Institute ERP');
    const studentName = safeText(receipt.student?.name, 'Student');
    const studentId = safeText(receipt.student?.studId, '---');
    const admnNo = safeText(receipt.student?.admnNo, '---');
    const receiptNo = safeText(receipt.receiptNo, '---');
    const paidAmount = fmt(receipt.payment?.totalCollected || 0);
    const balanceDue = fmt(receipt.payment?.afterOutstanding || 0);
    const datePart = safeText(receipt.payment?.date, '');
    const timePart = safeText(receipt.payment?.time, '');
    const dateLine = [datePart, timePart].filter((item) => item && item !== '---').join(' ');
    const remarks = String(receipt.payment?.remarks || '').trim();

    const lines = [
        `${schoolName}: Fee payment received.`,
        `Student: ${studentName} (${studentId})`,
        `Admission No: ${admnNo}`,
        `Receipt No: ${receiptNo}`,
        `Paid: ${paidAmount}`,
        `Balance Due: ${balanceDue}`,
    ];

    if (dateLine) {
        lines.push(`Date: ${dateLine}`);
    }
    if (remarks) {
        lines.push(`Remarks: ${remarks}`);
    }

    return lines.join('\n');
}

async function sendSavedReceiptSms(receiptNo, previousMessageUuid = '') {
    return apiClient.post(`/feepayment/receipt/${encodeURIComponent(receiptNo)}/send-sms`,
        previousMessageUuid ? { previous_message_uuid: previousMessageUuid } : {});
}

const resendableReceiptSms = new Set(['sent', 'delivered', 'failed', 'rejected', 'invalid_number', 'no_mobile_number', 'no_device']);
let receiptSmsTimer;
function trackReceiptSms(receiptNo, initial = '') {
    const status = document.getElementById('receipt-sms-delivery');
    clearInterval(receiptSmsTimer);
    if (!status) return;
    if (btnRetryModalSms) {
        btnRetryModalSms.hidden = !pendingReceiptSms.has(receiptNo);
        btnRetryModalSms.textContent = 'Retry receipt SMS';
        btnRetryModalSms.onclick = () => retryReceiptSms(receiptNo);
    }
    const render = (message) => {
        status.textContent = message ? `Receipt SMS · ${message}` : '';
        status.hidden = !message;
    };
    render(initial || (pendingReceiptSms.has(receiptNo) ? 'Pending · retry receipt SMS' : ''));
    const refresh = async (first = false) => {
        if (latestReceiptData?.receiptNo !== receiptNo || !first && document.getElementById('receipt-modal')?.classList.contains('hidden')) {
            clearInterval(timer);
            return;
        }
        try {
            const result = await apiClient.get(`/feepayment/receipt/${encodeURIComponent(receiptNo)}/sms-status`, { onError: () => {} });
            if (timer !== receiptSmsTimer) return;
            if (result.status) {
                pendingReceiptSms.delete(receiptNo);
                if (btnRetryModalSms) {
                    const canResend = result.message_uuid && resendableReceiptSms.has(result.status);
                    btnRetryModalSms.hidden = !canResend;
                    btnRetryModalSms.textContent = 'Resend receipt SMS';
                    btnRetryModalSms.onclick = () => retryReceiptSms(receiptNo, result.message_uuid);
                }
                if (btnRetryReceiptSms?.textContent === `Retry SMS for receipt ${receiptNo}`) btnRetryReceiptSms.hidden = true;
                render(smsDeliveryText(result));
            }
            if (!result.status && btnRetryModalSms && !pendingReceiptSms.has(receiptNo)) {
                btnRetryModalSms.hidden = false;
                btnRetryModalSms.textContent = 'Send receipt SMS';
            }
            if (!result.status || resendableReceiptSms.has(result.status) && result.status !== 'sent') clearInterval(timer);
        } catch {
            if (timer === receiptSmsTimer && !initial) render('Status unavailable');
            clearInterval(timer);
        }
    };
    const timer = setInterval(refresh, 5000);
    receiptSmsTimer = timer;
    void refresh(true);
}

function offerReceiptSmsRetry(receiptNo) {
    pendingReceiptSms.add(receiptNo);
    if (btnRetryReceiptSms) {
        btnRetryReceiptSms.textContent = `Retry SMS for receipt ${receiptNo}`;
        btnRetryReceiptSms.hidden = false;
        btnRetryReceiptSms.onclick = () => retryReceiptSms(receiptNo);
    }
    if (latestReceiptData?.receiptNo === receiptNo) trackReceiptSms(receiptNo);
}

async function retryReceiptSms(receiptNo, previousMessageUuid = '') {
    if (previousMessageUuid && !window.confirm(`Send another SMS for receipt ${receiptNo} to the registered mobile number?`)) return;
    const controls = [btnRetryReceiptSms, btnRetryModalSms].filter(Boolean);
    controls.forEach((button) => { button.disabled = true; });
    try {
        const sms = await sendSavedReceiptSms(receiptNo, previousMessageUuid);
        pendingReceiptSms.delete(receiptNo);
        if (btnRetryReceiptSms?.textContent === `Retry SMS for receipt ${receiptNo}`) btnRetryReceiptSms.hidden = true;
        if (latestReceiptData?.receiptNo === receiptNo) trackReceiptSms(receiptNo, smsDeliveryText(sms));
        updateFeeSmsStatus(`Receipt ${receiptNo} SMS · ${smsDeliveryText(sms)}.`);
    } catch (error) {
        const message = error.message || 'SMS receipt could not be queued.';
        if (latestReceiptData?.receiptNo === receiptNo) trackReceiptSms(receiptNo, `Pending · ${message}`);
        updateFeeSmsStatus(`Receipt ${receiptNo} SMS pending. ${message}`);
    } finally {
        controls.forEach((button) => { button.disabled = false; });
    }
}

async function queueFeePaymentNotification(receipt, channels) {
    if (btnRetryReceiptSms) btnRetryReceiptSms.hidden = true;
    if (!channels.length || !receipt) {
        return;
    }

    const mobileNumber = normalizeMobileNumber(
        inpSmsMobile?.value ||
        receipt.student?.mobile ||
        currentStudent?.mobile ||
        ''
    );

    const payload = {
        campaign_type: 'fee_receipt',
        audience: 'parent',
        channel: channels.length > 1 ? 'all' : channels[0],
        delivery_channels: channels,
        subject: `Fee Receipt ${receipt.receiptNo}`,
        message: buildPaymentSmsMessage(receipt),
        status: 'waiting',
        workspace_mode: 'fee_payment',
        source_type: 'fee_receipt',
        source_ref: String(receipt.receiptNo || ''),
        recipients: [
            {
                stud_id: receipt.student?.studId || currentStudent?.stud_id || '',
                stud_name: receipt.student?.name || currentStudent?.name || '',
                course: receipt.student?.course || currentStudent?.course || '',
                section: receipt.student?.section || currentStudent?.section || '',
                recipient_name: receipt.student?.father || receipt.student?.mother || receipt.student?.name || 'Parent',
                recipient_role: 'parent',
                mobile_number: mobileNumber,
                subject: `Fee Receipt ${receipt.receiptNo}`,
                message: buildPaymentSmsMessage(receipt),
                info_note: `Receipt ${receipt.receiptNo} generated from FeePayment.html`,
            },
        ],
    };

    const otherChannels = channels.filter((channel) => channel !== 'sms');
    const outcomes = [];
    let failed = false;
    if (channels.includes('sms')) {
        try {
            const sms = await sendSavedReceiptSms(receipt.receiptNo);
            trackReceiptSms(receipt.receiptNo, smsDeliveryText(sms));
            outcomes.push(`Receipt SMS · ${smsDeliveryText(sms)}.`);
        } catch (error) {
            failed = true;
            outcomes.push(`SMS pending. ${error.message || 'Connect the phone and retry the receipt SMS.'}`);
            offerReceiptSmsRetry(receipt.receiptNo);
        }
    }
    if (otherChannels.length) {
        try {
            const response = await apiFetch('/mega-communication/queue', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...payload, channel: otherChannels.length > 1 ? 'all' : otherChannels[0], delivery_channels: otherChannels,
                }),
            });
            if (!response.ok) throw new Error('Receipt notification queue rejected the request.');
            outcomes.push('Other receipt notifications queued.');
        } catch (error) {
            failed = true;
            outcomes.push('Other receipt notifications could not be queued.');
        }
    }
    const message = `Payment saved. ${outcomes.join(' ')}`;
    updateFeeSmsStatus(message);
    showToast(message, failed ? 'warning' : 'success');
}

btnOpenSmsDevices?.addEventListener('click', () => {
    const popup = openSmsBridgePopup(getSmsBridgeConsoleUrl());
    if (!popup) {
        showToast('Popup blocked. Please allow popups for SMS Bridge Console.', 'warning');
        return;
    }
    updateFeeSmsStatus('Opened SMS Bridge Console for device connection management.');
    popup.focus();
});

function loadReceiptStyle() {
    const saved = localStorage.getItem(RECEIPT_STYLE_KEY) || 'default';
    if (selReceiptStyle) selReceiptStyle.value = saved;
    applyReceiptStyle(saved);
}

function applyReceiptStyle(style) {
    if (!receiptPrintArea) return;
    receiptPrintArea.classList.remove('style-default', 'style-classic', 'style-royal', 'style-emerald', 'style-sunset');
    receiptPrintArea.classList.add(`style-${style || 'default'}`);
}

function setReceiptCompactMode(enabled) {
    if (!receiptPrintArea) return;
    receiptPrintArea.classList.toggle('pdf-compact', Boolean(enabled));
}

function setReceiptOutputMode(enabled) {
    document.body.classList.toggle('receipt-output-mode', Boolean(enabled));
    setReceiptCompactMode(enabled);
}

function removeReceiptEmptyStates(root = receiptPrintArea) {
    root?.querySelectorAll('.erp-table-empty-state, .ag-overlay, .ag-overlay-panel, .ag-overlay-wrapper')
        .forEach((node) => node.remove());
}

function saveReceiptStyle() {
    const style = selReceiptStyle?.value || 'default';
    localStorage.setItem(RECEIPT_STYLE_KEY, style);
    applyReceiptStyle(style);
}

function getOutstandingFromGrid() {
    if (!feeGridApi) return 0;
    let total = 0;
    feeGridApi.forEachNode((node) => {
        total += Math.max(0, parseFloat(node.data?.Balance) || 0);
    });
    return total;
}

function populateReceipt(receipt) {
    if (!receipt) return;
    latestReceiptData = receipt;
    trackReceiptSms(receipt.receiptNo);
    applyReceiptStyle(selReceiptStyle?.value || 'default');

    modalReceiptNo.textContent = `#${receipt.receiptNo}`;
    receiptOrgName.textContent = receipt.profile.school_name || receipt.profile.SchoolName || receipt.profile.name || 'Institute ERP';
    receiptOrgTagline.textContent = receipt.profile.tagline;
    receiptOrgAddress1.textContent = receipt.profile.address1;
    receiptOrgAddress2.textContent = receipt.profile.address2;
    receiptOrgAddress3.textContent = receipt.profile.address3;
    receiptOrgContact.textContent = receipt.profile.contact;
    receiptSignLeftLabel.textContent = receipt.profile.signatureLeft || 'Received By';
    receiptSignCenterLabel.textContent = receipt.profile.signatureCenter || 'Authorized Signatory';

    if (receipt.profile.logoBase64) {
        receiptOrgLogo.src = `data:${detectImageMime(receipt.profile.logoBase64)};base64,${receipt.profile.logoBase64}`;
        receiptOrgLogo.classList.remove('hidden');
    } else {
        receiptOrgLogo.removeAttribute('src');
        receiptOrgLogo.classList.add('hidden');
    }

    receiptStudentId.textContent = receipt.student.studId;
    receiptStudentName.textContent = receipt.student.name;
    receiptFatherName.textContent = receipt.student.father;
    receiptMotherName.textContent = receipt.student.mother;
    receiptClass.textContent = receipt.student.course;
    receiptSection.textContent = receipt.student.section;
    receiptAy.textContent = receipt.student.academicYear;
    receiptAdmnNo.textContent = receipt.student.admnNo;

    receiptDate.textContent = receipt.payment.date;
    receiptTime.textContent = receipt.payment.time;
    receiptPaidBy.textContent = receipt.payment.paidBy;
    if (receiptPaymentMode) receiptPaymentMode.textContent = receipt.payment.paymentMode || 'Cash';
    if (receiptAckNumber) receiptAckNumber.textContent = receipt.payment.ackNumber || '---';
    receiptRemarks.textContent = receipt.payment.remarks;
    receiptTotalPaid.textContent = fmt(receipt.payment.feePaid);
    receiptBeforeBalance.textContent = fmt(receipt.payment.beforeOutstanding);
    receiptAfterBalance.textContent = fmt(receipt.payment.afterOutstanding);
    receiptStatus.textContent = receipt.payment.status;
    receiptReceivedBy.textContent = 'Cash Counter';
    receiptNote.textContent = receipt.payment.remarks;

    receiptItemsBody.innerHTML = receipt.receiptItems.map((item) => `
        <tr>
            <td>${item.feeType}</td>
            <td>${fmt(item.before)}</td>
            <td>${fmt(item.paid)}</td>
            <td>${fmt(item.after)}</td>
        </tr>
    `).join('') + `
        <tr class="total-row">
            <td>Total</td>
            <td>${fmt(receipt.payment.beforeOutstanding)}</td>
            <td>${fmt(receipt.payment.feePaid)}</td>
            <td>${fmt(receipt.payment.afterOutstanding)}</td>
        </tr>
    `;

    receiptSummaryPaid.textContent = fmt(receipt.payment.feePaid);
    receiptSummaryFine.textContent = fmt(receipt.payment.fineAmount);
    receiptSummaryTotal.textContent = fmt(receipt.payment.totalCollected);
    receiptSummaryBalance.textContent = fmt(receipt.payment.afterOutstanding);
    removeReceiptEmptyStates();
}

function detectImageMime(base64) {
    const value = String(base64 || '').trim();
    if (value.startsWith('/9j/')) return 'image/jpeg';
    if (value.startsWith('iVBORw0KGgo')) return 'image/png';
    if (value.startsWith('R0lGOD')) return 'image/gif';
    if (value.startsWith('UklGR')) return 'image/webp';
    return 'image/png';
}

function buildShareMessage(receipt) {
    if (!receipt) return '';
    return [
        `${receipt.profile.school_name || receipt.profile.SchoolName || receipt.profile.name || 'Institute ERP'}`,
        `Fee Receipt ${receipt.receiptNo}`,
        `Student: ${receipt.student.name} (${receipt.student.studId})`,
        `Admission No: ${receipt.student.admnNo || '---'}`,
        `Class: ${receipt.student.course} - ${receipt.student.section}`,
        `Date: ${receipt.payment.date} ${receipt.payment.time}`,
        `Paid: ${fmt(receipt.payment.totalCollected)}`,
        `Balance Due: ${fmt(receipt.payment.afterOutstanding)}`,
        `Paid By: ${receipt.payment.paidBy}`,
    ].join('\n');
}

function buildReceiptPrintStyles() {
    return `
        html, body {
            margin: 0;
            padding: 0;
            background: #ffffff !important;
            font-family: Inter, Arial, sans-serif;
            width: 210mm;
            min-height: 0;
            overflow: hidden !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }

        #fee-receipt-print-root {
            width: 100%;
            max-width: 210mm;
            margin: 0 auto;
            padding: 0;
            box-sizing: border-box;
        }

        #fee-receipt-print-root .receipt-sheet {
            width: 100% !important;
            max-width: 200mm !important;
            min-height: 0 !important;
            margin: 0 auto !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
        }

        #fee-receipt-print-root .receipt-sheet,
        #fee-receipt-print-root .receipt-card,
        #fee-receipt-print-root .receipt-note-box,
        #fee-receipt-print-root .receipt-summary-box {
            box-shadow: none !important;
        }

        #fee-receipt-print-root .receipt-table-wrap {
            overflow: hidden !important;
        }

        #fee-receipt-print-root .receipt-watermark {
            top: 8px;
            right: -4px;
        }

        #fee-receipt-print-root .receipt-table {
            width: 100%;
            min-width: 0;
        }

        #fee-receipt-print-root .receipt-sheet * {
            color: inherit;
        }

        @media print {
            @page {
                size: A4 portrait;
                margin: 3mm;
            }

            html, body {
                min-height: 0;
                overflow: hidden !important;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
            }

            #fee-receipt-print-root,
            #fee-receipt-print-root * {
                visibility: visible !important;
            }

            #fee-receipt-print-root {
                position: relative;
                inset: auto;
                width: 100%;
                height: auto;
                margin: 0;
                padding: 0;
                overflow: hidden;
            }

            #fee-receipt-print-root .receipt-sheet {
                width: 100% !important;
                max-width: 200mm !important;
                min-height: 0 !important;
                margin: 0 auto !important;
                padding: 3mm !important;
                border-radius: 0 !important;
                overflow: hidden !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
            }

            #fee-receipt-print-root .receipt-sheet.pdf-compact {
                padding: 2.5mm !important;
            }
        }
    `;
}

function getReceiptAssetUrl(path) {
    return new URL(path, window.location.href).toString();
}

function createReceiptRenderRoot(copyLabel = '', options = {}) {
    removeReceiptEmptyStates();
    const receiptClone = receiptPrintArea.cloneNode(true);
    receiptClone.dataset.tableTools = 'off';
    receiptClone.querySelectorAll('.erp-table-tools, .erp-column-resizer').forEach(node => node.remove());
    removeReceiptEmptyStates(receiptClone);
    receiptClone.classList.add('pdf-compact');
    if (options.halfPage) {
        receiptClone.classList.add('receipt-half-page-copy');
    }
    if (options.fillHalfPage) {
        receiptClone.classList.add('receipt-half-page-fill-copy');
    }
    receiptClone.style.margin = '0 auto';
    receiptClone.style.transform = 'none';
    const receiptWidth = options.fillHalfPage ? '174mm' : options.halfPage ? '196mm' : '200mm';
    receiptClone.style.width = receiptWidth;
    receiptClone.style.maxWidth = receiptWidth;
    receiptClone.style.pageBreakInside = 'avoid';
    if (copyLabel) {
        const badge = receiptClone.querySelector('.receipt-badge');
        if (badge) badge.textContent = copyLabel;
    }

    const root = document.createElement('div');
    root.id = 'fee-receipt-print-root';
    root.className = 'fee-receipt-output-root';
    root.appendChild(receiptClone);
    document.body.appendChild(root);
    return { root, receiptClone };
}

function createReceiptPrintClone(copyLabel = '', options = {}) {
    removeReceiptEmptyStates();
    const receiptClone = receiptPrintArea.cloneNode(true);
    receiptClone.dataset.tableTools = 'off';
    receiptClone.querySelectorAll('.erp-table-tools, .erp-column-resizer').forEach(node => node.remove());
    removeReceiptEmptyStates(receiptClone);
    receiptClone.classList.add('pdf-compact');
    if (options.halfPage) {
        receiptClone.classList.add('receipt-half-page-copy');
    }
    if (options.fillHalfPage) {
        receiptClone.classList.add('receipt-half-page-fill-copy');
    }
    receiptClone.style.margin = '0 auto';
    receiptClone.style.transform = 'none';
    const receiptWidth = options.fillHalfPage ? '174mm' : options.halfPage ? '196mm' : '200mm';
    receiptClone.style.width = receiptWidth;
    receiptClone.style.maxWidth = receiptWidth;
    receiptClone.style.pageBreakInside = 'avoid';
    receiptClone.style.breakInside = 'avoid';
    if (copyLabel) {
        const badge = receiptClone.querySelector('.receipt-badge');
        if (badge) badge.textContent = copyLabel;
    }
    return receiptClone;
}

function writeReceiptPrintWindow(printWindow, { title, bodyHtml, styles = '' }) {
    printWindow.document.open();
    printWindow.document.write(`<!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${title || 'Fee Receipt'}</title>
            <link rel="stylesheet" href="${getReceiptAssetUrl('FeeReceipt.css')}">
            <style>
                ${styles}
            </style>
        </head>
        <body class="receipt-output-mode">
            ${bodyHtml}
            <script>
                window.addEventListener('load', function () {
                    if (document.fonts && document.fonts.ready) {
                        document.fonts.ready.then(function () {
                            setTimeout(function () {
                                window.focus();
                                window.print();
                            }, 250);
                        });
                        return;
                    }
                    setTimeout(function () {
                        window.focus();
                        window.print();
                    }, 250);
                });
                window.addEventListener('afterprint', function () {
                    setTimeout(function () { window.close(); }, 250);
                });
            <\/script>
        </body>
        </html>`);
    printWindow.document.close();
}

async function renderReceiptImage(copyLabel = '', options = {}) {
    if (typeof window.html2canvas === 'undefined') {
        throw new Error('PDF image library not loaded.');
    }

    setReceiptOutputMode(true);
    const prepared = createReceiptRenderRoot(copyLabel, options);
    try {
        if (document.fonts?.ready) {
            await document.fonts.ready;
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const canvas = await window.html2canvas(prepared.receiptClone, {
            scale: options.scale || Math.max(4, Math.ceil(window.devicePixelRatio || 2)),
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
        });
        return canvas.toDataURL('image/png');
    } finally {
        prepared.root.remove();
        setReceiptOutputMode(false);
    }
}

async function printReceiptInCurrentWindow() {
    if (!latestReceiptData || !receiptPrintArea || !receiptModal) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }

    const printWindow = window.open('', '_blank', 'width=1200,height=900');
    if (!printWindow) {
        showToast('Popup blocked. Please allow popups for fee receipt printing.', 'warning');
        return;
    }

    try {
        const receiptClone = receiptPrintArea.cloneNode(true);
        receiptClone.classList.add('pdf-compact');
        receiptClone.style.margin = '0 auto';
        receiptClone.style.transform = 'none';
        receiptClone.style.width = '200mm';
        receiptClone.style.maxWidth = '200mm';
        receiptClone.style.pageBreakInside = 'avoid';

        const printShell = document.createElement('div');
        printShell.id = 'receipt-modal';
        printShell.innerHTML = `
            <div class="modal glass-panel receipt-shell">
                ${receiptClone.outerHTML}
            </div>
        `;

        const title = `Fee Receipt ${latestReceiptData.receiptNo || ''}`.trim();
        printWindow.document.open();
        printWindow.document.write(`<!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>${title || 'Fee Receipt'}</title>
                <link rel="stylesheet" href="${getReceiptAssetUrl('FeeReceipt.css')}">
                <style>
                    html, body { margin: 0; padding: 0; background: #fff; }
                    body { width: 210mm; min-height: 297mm; font-family: Inter, Arial, sans-serif; }
                </style>
            </head>
            <body class="receipt-output-mode">
                ${printShell.outerHTML}
                <script>
                    window.addEventListener('load', function () {
                        setTimeout(function () {
                            window.focus();
                            window.print();
                        }, 250);
                    });
                    window.addEventListener('afterprint', function () {
                        setTimeout(function () { window.close(); }, 250);
                    });
                <\/script>
            </body>
            </html>`);
        printWindow.document.close();
    } catch (error) {
        console.error(error);
        showToast('Print preview could not be opened.', 'error');
    }
}

async function saveReceiptAsPdf() {
    const pdfBundle = await buildReceiptPdfBundle();
    if (!pdfBundle) return;

    btnSavePdf.disabled = true;
    try {
        downloadBlob(pdfBundle.blob, pdfBundle.filename);
        showToast('Receipt PDF saved.', 'success');
    } catch (error) {
        console.error(error);
        showToast(`PDF save failed: ${error.message}`, 'error');
    } finally {
        btnSavePdf.disabled = false;
    }
}

async function printReceiptWithDuplicate() {
    if (!latestReceiptData || !receiptPrintArea) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }

    btnPrintDuplicate.disabled = true;
    try {
        showToast('Preparing sharp original and duplicate receipt...', 'success');
        const originalReceipt = createReceiptPrintClone('Original', { halfPage: true });
        const duplicateReceipt = createReceiptPrintClone('Duplicate', { halfPage: true });

        const printWindow = window.open('', '_blank', 'width=1200,height=900');
        if (!printWindow) {
            showToast('Popup blocked. Please allow popups for duplicate receipt printing.', 'warning');
            return;
        }

        const title = `Fee Receipt ${latestReceiptData.receiptNo || ''} - Original and Duplicate`.trim();
        writeReceiptPrintWindow(printWindow, {
            title: title || 'Fee Receipt Duplicate Print',
            bodyHtml: `
                <main class="receipt-vector-page duplicate-page">
                    <section class="receipt-copy">${originalReceipt.outerHTML}</section>
                    <section class="receipt-copy">${duplicateReceipt.outerHTML}</section>
                </main>
            `,
            styles: `
                @page { size: A4 portrait; margin: 4mm; }
                html, body {
                    margin: 0;
                    padding: 0;
                    width: 210mm;
                    height: 297mm;
                    background: #ffffff;
                    overflow: hidden;
                    font-family: Inter, Arial, sans-serif;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                * { box-sizing: border-box; }
                .receipt-vector-page,
                .receipt-vector-page * { visibility: visible !important; }
                .duplicate-page {
                    width: 202mm;
                    height: 289mm;
                    margin: 0 auto;
                    display: grid;
                    grid-template-rows: 1fr 1fr;
                    gap: 2mm;
                    background: #ffffff;
                }
                .receipt-copy {
                    min-height: 0;
                    display: grid;
                    place-items: center;
                    overflow: hidden;
                    border-bottom: 1px dashed #94a3b8;
                }
                .receipt-copy:last-child { border-bottom: 0; }
                .receipt-copy .receipt-sheet {
                    max-height: 141mm;
                    overflow: hidden;
                    box-shadow: none !important;
                    border-radius: 0 !important;
                }
                .receipt-watermark { display: none !important; }
                @media print {
                    html, body { width: 210mm; height: 297mm; }
                    body * { visibility: visible !important; }
                    .duplicate-page { break-after: avoid; page-break-after: avoid; }
                }
            `,
        });
    } catch (error) {
        console.error('Duplicate receipt print failed', error);
        showToast(`Duplicate print failed: ${error.message}`, 'error');
    } finally {
        btnPrintDuplicate.disabled = false;
    }
}

async function printReceiptHalfPage() {
    if (!latestReceiptData || !receiptPrintArea) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }

    btnPrintHalf.disabled = true;
    try {
        showToast('Preparing sharp half-page receipt...', 'success');
        const originalReceipt = createReceiptPrintClone('Original', { halfPage: true, fillHalfPage: true });

        const printWindow = window.open('', '_blank', 'width=1200,height=900');
        if (!printWindow) {
            showToast('Popup blocked. Please allow popups for half-page receipt printing.', 'warning');
            return;
        }

        const title = `Fee Receipt ${latestReceiptData.receiptNo || ''} - Half Page`.trim();
        writeReceiptPrintWindow(printWindow, {
            title: title || 'Fee Receipt Half Page Print',
            bodyHtml: `
                <main class="receipt-vector-page half-page">
                    ${originalReceipt.outerHTML}
                </main>
            `,
            styles: `
                @page { size: A4 portrait; margin: 3mm; }
                html, body {
                    margin: 0;
                    padding: 0;
                    width: 210mm;
                    height: 297mm;
                    background: #ffffff;
                    overflow: hidden;
                    font-family: Inter, Arial, sans-serif;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                * { box-sizing: border-box; }
                .receipt-vector-page,
                .receipt-vector-page * { visibility: visible !important; }
                .half-page {
                    width: 204mm;
                    height: 148.5mm;
                    margin: 0 auto;
                    display: grid;
                    place-items: start center;
                    overflow: hidden;
                    background: #ffffff;
                }
                .half-page .receipt-sheet {
                    max-height: 145mm;
                    overflow: hidden;
                    box-shadow: none !important;
                    border-radius: 0 !important;
                }
                .receipt-watermark { display: none !important; }
                @media print {
                    html, body { width: 210mm; height: 297mm; }
                    body * { visibility: visible !important; }
                    .half-page { break-after: avoid; page-break-after: avoid; }
                }
            `,
        });
    } catch (error) {
        console.error('Half-page receipt print failed', error);
        showToast(`Half-page print failed: ${error.message}`, 'error');
    } finally {
        btnPrintHalf.disabled = false;
    }
}

function formatReceiptPlainAmount(value) {
    const amount = Number(value || 0);
    return amount.toLocaleString('en-IN', {
        minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: 2,
    });
}

function getReceiptLogoHtml(profile = {}) {
    const schoolName = safeText(profile.school_name || profile.SchoolName || profile.name, 'Institute ERP');
    if (profile.logoBase64) {
        return `<img src="data:${detectImageMime(profile.logoBase64)};base64,${profile.logoBase64}" alt="">`;
    }
    return `<span>${escapeHtml(getInitials(schoolName))}</span>`;
}

function getBwSchoolNameSize(name = '') {
    const length = String(name || '').replace(/\s+/g, ' ').trim().length;
    if (length <= 24) return '4.15mm';
    if (length <= 32) return '3.55mm';
    if (length <= 40) return '3.1mm';
    return '2.75mm';
}

function buildBwHalfReceiptCopy(copyLabel = 'Original') {
    const receipt = latestReceiptData;
    const profile = receipt.profile || {};
    const student = receipt.student || {};
    const payment = receipt.payment || {};
    const schoolName = safeText(profile.school_name || profile.SchoolName || profile.name, 'Institute ERP');
    const schoolNameSize = getBwSchoolNameSize(schoolName);
    const companyLine = safeText(profile.receiptFooter || profile.footerText || profile.poweredBy, 'Indian Servers Pvt Ltd');
    const paidBy = safeText(payment.paidBy, 'N/A');
    const paymentMode = safeText(payment.paymentMode, 'Cash');
    const paidLine = [paidBy, paymentMode && paymentMode !== '---' ? paymentMode : ''].filter(Boolean).join(' - ');
    const dueAmount = formatReceiptPlainAmount(payment.afterOutstanding || 0);
    const totalPaid = formatReceiptPlainAmount(payment.feePaid || payment.totalCollected || 0);
    const rows = (receipt.receiptItems || []).map((item, index) => `
        <tr>
            <td class="fee-name">${index + 1}) ${escapeHtml(safeText(item.feeType, 'Fee'))}</td>
            <td class="fee-amount">${escapeHtml(formatReceiptPlainAmount(item.paid || 0))}</td>
        </tr>
    `).join('');

    return `
        <article class="bw-receipt-copy">
            <header class="bw-receipt-header">
                <div class="bw-logo">${getReceiptLogoHtml(profile)}</div>
                <div class="bw-heading">
                    <h1 style="--school-name-size:${schoolNameSize}">${escapeHtml(schoolName)}</h1>
                    <h2>FEE RECEIPT</h2>
                </div>
                <div class="bw-copy-label">${escapeHtml(copyLabel)}</div>
            </header>

            <section class="bw-info">
                <div class="bw-info-col">
                    <p><b>ST ID :</b> ${escapeHtml(safeText(student.studId))}</p>
                    <p><b>Admn No :</b> ${escapeHtml(safeText(student.admnNo))}</p>
                    <p><b>NAME :</b> ${escapeHtml(safeText(student.name))}</p>
                    <p><b>F Name :</b> ${escapeHtml(safeText(student.father))}</p>
                </div>
                <div class="bw-info-col">
                    <p><b>REC NO :</b> ${escapeHtml(safeText(receipt.receiptNo))}</p>
                    <p><b>Date :</b> ${escapeHtml(safeText(payment.date))}</p>
                    <p><b>Time :</b> ${escapeHtml(safeText(payment.time))}</p>
                    <p><b>Class :</b> ${escapeHtml(safeText(student.course))}</p>
                    <p><b>Sec :</b> ${escapeHtml(safeText(student.section))}</p>
                </div>
            </section>

            <section class="bw-items">
                <table>
                    <tbody>${rows || `<tr><td class="fee-name">1) Fee Payment</td><td class="fee-amount">${escapeHtml(totalPaid)}</td></tr>`}</tbody>
                </table>
            </section>

            <section class="bw-total">
                <span>Total Fee Paid:</span>
                <b>${escapeHtml(totalPaid)}</b>
            </section>

            <footer class="bw-footer">
                <span><b>Paid By:</b> ${escapeHtml(paidLine)}</span>
                <span><b>Due :</b> ${escapeHtml(dueAmount)}</span>
                <span><b>Auth Sign</b></span>
            </footer>
            <div class="bw-company">${escapeHtml(companyLine)}</div>
        </article>
    `;
}

function buildBwHalfReceiptStyles({ imageMode = false } = {}) {
    return `
        @page { size: A4 portrait; margin: 4mm; }
        html, body {
            margin: 0;
            padding: 0;
            width: 210mm;
            min-height: 297mm;
            background: #ffffff;
            color: #000000;
            font-family: Arial, Helvetica, sans-serif;
            overflow: hidden;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        * {
            box-sizing: border-box;
            color: #000000 !important;
            text-shadow: none !important;
            box-shadow: none !important;
        }
        .bw-half-page {
            width: 200mm;
            height: 145mm;
            margin: 0 auto;
            display: grid;
            grid-template-columns: repeat(2, 98.5mm);
            gap: 3mm;
            align-items: start;
            justify-content: center;
            background: #ffffff;
        }
        .bw-receipt-copy {
            height: 136mm;
            border: 0.45mm solid #000000;
            display: grid;
            grid-template-rows: 35mm 30mm 39mm 10mm 16mm 6mm;
            background: #ffffff;
            overflow: hidden;
            page-break-inside: avoid;
            break-inside: avoid;
        }
        .bw-receipt-header {
            position: relative;
            display: grid;
            grid-template-columns: 18mm minmax(0, 1fr) 11mm;
            align-items: center;
            gap: 1.4mm;
            padding: 3mm 2.6mm 2mm;
            border-bottom: 0.35mm solid #000000;
        }
        .bw-logo {
            width: 17mm;
            height: 17mm;
            align-self: center;
            margin-top: 2mm;
            border: 0.35mm solid #000000;
            border-radius: 50%;
            display: grid;
            place-items: center;
            overflow: hidden;
            font-size: 7mm;
            font-weight: 900;
        }
        .bw-logo img {
            width: 100%;
            height: 100%;
            object-fit: contain;
            filter: grayscale(1) contrast(1.2);
        }
        .bw-heading {
            text-align: center;
            min-width: 0;
        }
        .bw-heading h1 {
            margin: 0;
            font-size: var(--school-name-size, 3.55mm);
            line-height: 1;
            font-weight: 900;
            text-transform: uppercase;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: clip;
            letter-spacing: 0;
        }
        .bw-heading h2 {
            display: inline-block;
            margin: 5.5mm 0 0;
            font-size: 4.25mm;
            line-height: 1;
            font-weight: 900;
            text-decoration: underline;
        }
        .bw-copy-label {
            align-self: end;
            justify-self: end;
            padding-bottom: 1.5mm;
            font-size: 2.35mm;
            font-weight: 900;
            max-width: 14mm;
            overflow-wrap: anywhere;
        }
        .bw-info {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
            gap: 2.2mm;
            padding: 3.2mm 2.8mm;
            border-bottom: 0.35mm solid #000000;
            font-size: 2.85mm;
            font-weight: 800;
            line-height: 1.13;
        }
        .bw-info p {
            margin: 0 0 0.95mm;
            overflow-wrap: anywhere;
        }
        .bw-info b,
        .bw-footer b {
            font-weight: 900;
        }
        .bw-items {
            padding: 5mm 2.8mm 3mm;
            border-bottom: 0.35mm solid #000000;
            overflow: hidden;
        }
        .bw-items table {
            width: 100%;
            border-collapse: collapse;
            font-size: 4mm;
            font-weight: 900;
        }
        .bw-items td {
            padding: 1.2mm 0;
            vertical-align: top;
        }
        .bw-items .fee-name {
            text-align: center;
            padding-left: 8mm;
        }
        .bw-items .fee-amount {
            width: 24mm;
            text-align: right;
        }
        .bw-total {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 25mm;
            align-items: center;
            padding: 0 2.8mm;
            border-bottom: 0.35mm solid #000000;
            font-size: 3.65mm;
            font-weight: 900;
        }
        .bw-total span {
            text-align: center;
        }
        .bw-total b {
            text-align: right;
        }
        .bw-footer {
            display: grid;
            grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.8fr) 17mm;
            align-items: center;
            gap: 1.5mm;
            padding: 0 2.4mm;
            border-bottom: 0.35mm solid #000000;
            font-size: 2.75mm;
            font-weight: 800;
        }
        .bw-footer span {
            overflow-wrap: anywhere;
        }
        .bw-footer span:last-child {
            text-align: center;
        }
        .bw-company {
            display: grid;
            place-items: center;
            font-size: 2.35mm;
            font-weight: 500;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            padding: 0 2mm;
        }
        .bw-image-page {
            width: 200mm;
            height: 145mm;
            margin: 0;
            display: grid;
            place-items: start start;
            background: #ffffff;
        }
        .bw-image-page img {
            width: 200mm;
            height: auto;
            display: block;
        }
        @media print {
            html, body { width: 210mm; height: 297mm; }
            body * { visibility: visible !important; }
            .bw-half-page,
            .bw-image-page {
                break-after: avoid;
                page-break-after: avoid;
            }
        }
        ${imageMode ? '.bw-half-page { margin: 0; }' : ''}
    `;
}

function buildBwHalfReceiptPageHtml() {
    return `
        <main class="bw-half-page">
            ${buildBwHalfReceiptCopy('Original')}
            ${buildBwHalfReceiptCopy('Duplicate')}
        </main>
    `;
}

async function renderBwHalfReceiptImage() {
    if (typeof window.html2canvas === 'undefined') {
        throw new Error('Receipt image library not loaded.');
    }

    const root = document.createElement('div');
    root.className = 'bw-half-image-render-root';
    root.style.position = 'fixed';
    root.style.left = '-9999px';
    root.style.top = '0';
    root.style.width = '202mm';
    root.style.background = '#ffffff';
    root.innerHTML = `<style>${buildBwHalfReceiptStyles({ imageMode: true })}</style>${buildBwHalfReceiptPageHtml()}`;
    document.body.appendChild(root);

    try {
        if (document.fonts?.ready) {
            await document.fonts.ready;
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const target = root.querySelector('.bw-half-page');
        const canvas = await window.html2canvas(target, {
            scale: Math.max(3, Math.ceil(window.devicePixelRatio || 2)),
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
        });
        return canvas.toDataURL('image/png');
    } finally {
        root.remove();
    }
}

async function printBwHalfReceipt({ imageFallback = false } = {}) {
    if (!latestReceiptData) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }

    btnPrintBwHalf.disabled = true;
    try {
        showToast(imageFallback ? 'Preparing B/W receipt image print...' : 'Preparing B/W half receipt text print...', 'success');
        const printWindow = window.open('', '_blank', 'width=1200,height=900');
        if (!printWindow) {
            showToast('Popup blocked. Please allow popups for B/W receipt printing.', 'warning');
            return;
        }

        let bodyHtml = buildBwHalfReceiptPageHtml();
        if (imageFallback) {
            const imageUrl = await renderBwHalfReceiptImage();
            bodyHtml = `<main class="bw-image-page"><img src="${imageUrl}" alt="Fee receipt"></main>`;
        }

        writeReceiptPrintWindow(printWindow, {
            title: `Fee Receipt ${latestReceiptData.receiptNo || ''} - B/W Half`.trim(),
            bodyHtml,
            styles: buildBwHalfReceiptStyles({ imageMode: imageFallback }),
        });
    } catch (error) {
        console.error('B/W half receipt print failed', error);
        showToast(`B/W receipt print failed: ${error.message}`, 'error');
    } finally {
        btnPrintBwHalf.disabled = false;
    }
}

function getReceiptPdfFilename() {
    if (!latestReceiptData) return 'FeeReceipt.pdf';
    const studentPart = (latestReceiptData.student?.name || 'student')
        .replace(/[^a-z0-9]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'student';
    return `FeeReceipt_${latestReceiptData.receiptNo}_${studentPart}.pdf`;
}

function downloadBlob(blob, filename) {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

async function buildReceiptPdfBundle() {
    if (!latestReceiptData || !receiptPrintArea) {
        showToast('Generate or load a receipt first.', 'error');
        return null;
    }

    const JsPdfCtor = window.jspdf?.jsPDF || window.jsPDF;
    if (typeof window.html2canvas === 'undefined' || !JsPdfCtor) {
        showToast('PDF library not loaded.', 'error');
        return null;
    }

    const filename = getReceiptPdfFilename();

    let renderRoot = null;
    try {
        setReceiptOutputMode(true);
        const prepared = createReceiptRenderRoot();
        renderRoot = prepared.root;

        if (document.fonts?.ready) {
            await document.fonts.ready;
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const canvas = await window.html2canvas(prepared.receiptClone, {
            scale: Math.max(4, Math.ceil(window.devicePixelRatio || 2)),
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
        });

        const pdf = new JsPdfCtor({ unit: 'mm', format: 'a4', orientation: 'portrait' });
        const pageWidth = 210;
        const pageHeight = 297;
        const margin = 4;
        const maxWidth = pageWidth - (margin * 2);
        const maxHeight = pageHeight - (margin * 2);
        let imageWidth = maxWidth;
        let imageHeight = (canvas.height * imageWidth) / canvas.width;
        if (imageHeight > maxHeight) {
            imageHeight = maxHeight;
            imageWidth = (canvas.width * imageHeight) / canvas.height;
        }
        const x = (pageWidth - imageWidth) / 2;
        const y = margin;
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, imageWidth, imageHeight, undefined, 'SLOW');
        const blob = pdf.output('blob');
        if (latestReceiptData?.student?.studId) {
            void saveGeneratedPdf(blob, filename, {category:'fee_receipt',record_id:latestReceiptData.student.studId,
                academic_year:latestReceiptData.student.academicYear,source_ref:'receipt:'+latestReceiptData.receiptNo});
        }
        return { blob, filename };
    } catch (error) {
        console.error('Receipt PDF render failed', error);
        showToast(`PDF save failed: ${error.message}`, 'error');
        return null;
    } finally {
        renderRoot?.remove();
        setReceiptOutputMode(false);
    }
}

async function sendReceiptPdfToWhatsApp() {
    if (!latestReceiptData) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }

    btnSendWhatsappPdf.disabled = true;
    try {
        const waSettings = await apiClient.get('/admin/integrations/whatsapp').catch(() => null);
        if (waSettings?.data && waSettings.data.allow_pdf === false) {
            showToast('PDF sending is disabled in WhatsApp setup.', 'warning');
            return;
        }

        const pdfBundle = await buildReceiptPdfBundle();
        if (!pdfBundle) return;

        const shareText = `Fee receipt ${latestReceiptData.receiptNo} for ${latestReceiptData.student?.name || 'student'}`;
        const file = new File([pdfBundle.blob], pdfBundle.filename, { type: 'application/pdf' });

        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                title: pdfBundle.filename,
                text: shareText,
                files: [file],
            });
            showToast('Receipt PDF shared. Choose WhatsApp in the share sheet.', 'success');
            return;
        }

        downloadBlob(pdfBundle.blob, pdfBundle.filename);
        window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n\nThe PDF was downloaded. Please attach it in WhatsApp.`)}`, '_blank', 'noopener');
        showToast('Direct PDF attachment is not supported in this browser. The PDF was downloaded and a WhatsApp draft was opened.', 'warning', 6000);
    } catch (error) {
        if (error?.name === 'AbortError') {
            showToast('WhatsApp PDF sharing was cancelled.', 'warning');
            return;
        }
        console.error(error);
        showToast(`WhatsApp PDF send failed: ${error.message}`, 'error');
    } finally {
        btnSendWhatsappPdf.disabled = false;
    }
}

function populateReceiptFromServer(receipt) {
    if (!receipt) return;
    populateReceipt({
        receiptNo: receipt.receipt_no,
        profile: {
            name: safeText(receipt.profile?.school_name, 'School / College Name'),
            tagline: safeText(receipt.profile?.sub_line, 'Academic Excellence Receipt Copy'),
            address1: safeText(receipt.profile?.address_line1, ''),
            address2: safeText(receipt.profile?.address_line2, ''),
            address3: safeText(receipt.profile?.address_line3, ''),
            contact: safeText(receipt.profile?.contact_info, 'Contact details'),
            signatureLeft: safeText(receipt.profile?.signature_left, 'Received By'),
            signatureCenter: safeText(receipt.profile?.signature_center, 'Authorized Signatory'),
            logoBase64: receipt.profile?.logo_base64 || '',
        },
        student: {
            studId: safeText(receipt.student?.stud_id),
            name: safeText(receipt.student?.name),
            father: safeText(receipt.student?.father_name),
            mother: safeText(receipt.student?.mother_name),
            mobile: safeText(receipt.student?.mobile, ''),
            course: safeText(receipt.student?.course),
            section: safeText(receipt.student?.section),
            academicYear: safeText(receipt.student?.academic_year),
            admnNo: safeText(receipt.student?.admn_no),
        },
        payment: {
            date: safeText(receipt.payment?.date),
            time: safeText(receipt.payment?.time),
            paidBy: safeText(receipt.payment?.paid_by),
            paymentMode: safeText(receipt.payment?.payment_mode, 'Cash'),
            ackNumber: safeText(receipt.payment?.ack_number, ''),
            remarks: safeText(receipt.payment?.remarks || receipt.profile?.receipt_note || 'Payment received through fee counter'),
            feePaid: parseFloat(receipt.payment?.fee_paid) || 0,
            fineAmount: parseFloat(receipt.payment?.fine_amount) || 0,
            totalCollected: parseFloat(receipt.payment?.total_collected) || 0,
            beforeOutstanding: parseFloat(receipt.payment?.before_outstanding) || 0,
            afterOutstanding: parseFloat(receipt.payment?.after_outstanding) || 0,
            status: safeText(receipt.payment?.status, 'Paid'),
        },
        receiptItems: (receipt.items || []).map((item) => ({
            feeType: safeText(item.fee_type),
            before: parseFloat(item.before_balance) || 0,
            paid: parseFloat(item.paid_now) || 0,
            after: parseFloat(item.after_balance) || 0,
        })),
    });
}

async function fetchReceiptAndShow(receiptId, successMessage) {
    const query = currentAcademicYear ? `?academic_year=${encodeURIComponent(currentAcademicYear)}` : '';
    const data = await apiClient.get(`/feepayment/receipt/${receiptId}${query}`);
    populateReceiptFromServer(data.receipt);
    receiptModal.classList.remove('hidden');
    if (successMessage) showToast(successMessage, 'success');
    return latestReceiptData;
}

function showStudentLoading(show) {
    studentLoadingEl.classList.toggle('hidden', !show);
    studentSearchEl.disabled = show;
    document.body.classList.toggle('fee-data-loading', Boolean(show));
}

function updateStudentHeader(student = {}) {
    const studId = student.stud_id || student.Stud_ID || '---';
    const studentName = student.name || student.Stud_Name || studId;
    const fatherName = student.father_name || student.Father_Name || '---';
    const motherName = student.mother_name || student.Mother_Name || '---';
    const course = student.course || '---';
    const section = student.section || '---';
    const academicYear = student.academic_year || '---';

    lblStudentName.textContent = studentName;
    lblStudentId.textContent = `ID: ${studId} | ${course} - ${section} | AY: ${academicYear}`;
    if (lblFatherName) lblFatherName.textContent = `Father: ${fatherName}`;
    if (lblMotherName) lblMotherName.textContent = `Mother: ${motherName}`;
    updateStudentPhotoConfirmation(student);
}

// -- Grid Init --
function initFeeGrid() {
    const colDefs = [
        {
            field: 'FeeType',
            headerName: 'Fee Type',
            flex: 1.5,
            minWidth: 105,
            cellStyle: { fontWeight: '500' }
        },
        {
            field: 'Balance',
            headerName: 'Due Amount (₹)',
            width: 148,
            valueFormatter: p => fmt(p.value),
            cellClass: 'amount-cell',
            cellStyle: params => ({
                color: params.value > 0 ? '#c53045' : '#15803d',
                fontWeight: '700',
            })
        },
        {
            field: 'PayingAmount',
            headerName: 'Amount to Pay (₹)',
            width: 160,
            headerClass: 'paying-amount-header',
            cellEditor: 'agTextCellEditor',
            editable: params => !params.node.rowPinned && params.data.Balance > 0,
            cellClass: params => params.data.Balance > 0 ? 'editable-cell paying-amount-cell amount-cell' : 'paying-amount-cell amount-cell',
            valueFormatter: p => fmt(p.value),
            valueSetter: params => {
                const parsed = parseFloat(params.newValue);
                if (!isNaN(parsed) && parsed >= 0) {
                    params.data.PayingAmount = Math.min(parsed, params.data.Balance);
                    return true;
                }
                return false;
            }
        },
        {
            field: 'TotalFee',
            hide: true,
            headerName: 'Expected (₹)',
            width: 138,
            valueFormatter: p => fmt(p.value),
            cellClass: 'amount-cell',
        },
        {
            field: 'Paid',
            hide: true,
            headerName: 'Paid (₹)',
            width: 120,
            valueFormatter: p => fmt(p.value),
            cellClass: 'amount-cell',
        },
        {
            field: 'Concession',
            headerName: 'Concession (₹)',
            width: 150,
            valueFormatter: p => fmt(p.value),
            cellClass: 'amount-cell',
        }
    ];

    const gridDiv = document.getElementById('feeGrid');
    // Ensure correct theme class
    gridDiv.classList.add('ag-theme-alpine');
    gridDiv.style.height = 'auto';

    feeGridApi = agGrid.createGrid(gridDiv, {
        columnDefs: [...colDefs.filter(c=>c.field!=='PayingAmount'),colDefs.find(c=>c.field==='PayingAmount'), {
            colId: 'RemainingBalance',
            headerName: 'Balance After (₹)',
            width: 160,
            cellClass: 'amount-cell',
            valueGetter: params => params.node.rowPinned
                ? params.data.RemainingBalance
                : Math.max(0, Number(params.data.Balance) - (params.node.isSelected() ? Number(params.data.PayingAmount) || 0 : 0)),
            valueFormatter: p => fmt(p.value),
        }],
        singleClickEdit: true,
        onCellEditingStarted: event => {
            if (event.colDef.field !== 'PayingAmount') return;
            requestAnimationFrame(() => {
                const input = gridDiv.querySelector('.ag-cell-inline-editing[col-id="PayingAmount"] input');
                if (input && document.activeElement === input) input.select();
            });
        },
        stopEditingWhenCellsLoseFocus: true,
        rowData: [],
        rowSelection: {
            mode: 'multiRow',
            checkboxes: true,
            headerCheckbox: true,
            selectAll: 'filtered',
            enableClickSelection: false,
        },
        rowHeight: 48,
        headerHeight: 40,
        onSelectionChanged: recalcSelectedTotal,
        onCellValueChanged: event => {
            if (event.colDef.field === 'PayingAmount' && !event.node.rowPinned && event.source === 'edit') {
                event.node.setSelected(Number(event.data.PayingAmount) > 0);
            }
            recalcSelectedTotal();
        },
        defaultColDef: {
            sortable: true,
            resizable: true,
            suppressMovable: false
        },
        animateRows: true,
        domLayout: 'autoHeight',
        overlayLoadingTemplate: `
            <div class="fee-grid-overlay">
                <span class="spinner-inline"></span>
                <strong>Loading fee data...</strong>
                <span class="erp-loading-skeleton"></span>
            </div>
        `,
        overlayNoRowsTemplate: `
            <div class="fee-grid-overlay">
                <i class="ph ph-tray" aria-hidden="true"></i>
                <strong>No records found</strong>
                <span>No fee structure was found for this student.</span>
            </div>
        `
    });
}

function initHistoryGrid() {
    const colDefs = [
        {
            field: 'Fee_Reciept_No',
            headerName: 'Receipt #',
            width: 110,
            cellStyle: { fontWeight: '700' }
        },
        {
            field: 'Type',
            headerName: 'Fee Type',
            flex: 1,
            minWidth: 130
        },
        {
            field: 'Amount_Paid',
            headerName: 'Amount (₹)',
            width: 130,
            valueFormatter: p => fmt(p.value),
        },
        {
            field: 'On_Date',
            headerName: 'Date',
            width: 115,
            valueFormatter: p => p.value ? String(p.value).slice(0, 10) : '—'
        },
        { field: 'Time', headerName: 'Time', width: 80 },
        { field: 'PaidBy', headerName: 'Paid By', width: 120 },
        { field: 'Details', headerName: 'Remarks', flex: 1, minWidth: 130 },
        {headerName:'Receipt',width:90,sortable:false,filter:false,cellRenderer:params=>{
            const button=document.createElement('button'); button.type='button'; button.className='fee-history-print';
            button.textContent='Print'; button.setAttribute('aria-label',`Reprint receipt ${params.data?.Fee_Reciept_No || ''}`);
            button.addEventListener('click',()=>fetchReceiptAndShow(params.data.Fee_Reciept_No).catch(error=>showToast(error.message,'error')));return button;
        }}
    ];

    const gridDiv = document.getElementById('historyGrid');
    gridDiv.classList.add('ag-theme-alpine');
    gridDiv.style.height = '360px';

    historyGridApi = agGrid.createGrid(gridDiv, {
        columnDefs: colDefs,
        rowData: [],
        rowHeight: 48,
        headerHeight: 40,
        defaultColDef: { sortable: true, resizable: true, filter: true },
        animateRows: true,
        pagination: true,
        paginationPageSize: 10,
        paginationPageSizeSelector: [10, 20, 50, 100],
        overlayNoRowsTemplate: `
            <div class="fee-grid-overlay">
                <i class="ph ph-receipt" aria-hidden="true"></i>
                <strong>No records found</strong>
                <span>No historical fee transactions are available.</span>
            </div>
        `
    });
}

// -- Recalculate selected total --
function updateFeeGridTotalRow(rows = []) {
    if (!feeGridApi) return;
    const totals = rows.reduce((acc, row) => {
        acc.Balance += Number(row.Balance) || 0;
        acc.PayingAmount += Number(row.PayingAmount) || 0;
        acc.TotalFee += Number(row.TotalFee) || 0;
        acc.Paid += Number(row.Paid) || 0;
        acc.Concession += Number(row.Concession) || 0;
        return acc;
    }, { Balance: 0, PayingAmount: 0, TotalFee: 0, Paid: 0, Concession: 0 });
    feeGridApi.setGridOption('pinnedBottomRowData', rows.length ? [{ FeeType: 'Total', ...totals }] : []);
}

function recalcSelectedTotal() {
    if (!feeGridApi) return;
    const selectedRows = feeGridApi.getSelectedRows();
    const total = selectedRows.reduce((sum, row) => sum + (parseFloat(row.PayingAmount) || 0), 0);
    const count = selectedRows.filter(row => Number(row.PayingAmount) > 0).length;
    const fine = Math.max(0, Number(inpFine.value) || 0);
    const summary = document.getElementById('fee-payment-summary');
    if (summary) summary.textContent = `${count} fee header${count === 1 ? '' : 's'} selected · ${fmt(total + fine)} to pay${fine ? ` (includes ${fmt(fine)} fine)` : ''}`;
    if (lblSelectedTotalTop) lblSelectedTotalTop.textContent = fmt(total);
    const pinned=feeGridApi.getPinnedBottomRow(0);
    if(pinned) feeGridApi.setGridOption('pinnedBottomRowData',[{...pinned.data,PayingAmount:total,RemainingBalance:Math.max(0, pinned.data.Balance - total)}]);
    feeGridApi.refreshCells({ columns: ['RemainingBalance'], force: true });
}

function focusAndSelect(element) {
    if (!element) return;
    element.focus({ preventScroll: false });
    if (typeof element.select === 'function') element.select();
}

function selectDueRowsForShortcut() {
    if (!feeGridApi) return;
    let selected = 0;
    feeGridApi.forEachNode((node) => {
        const balance = parseFloat(node.data?.Balance) || 0;
        node.setSelected(balance > 0);
        if (balance > 0) selected += 1;
    });
    recalcSelectedTotal();
    showToast(selected ? `${selected} due row(s) selected.` : 'No due rows available to select.', selected ? 'success' : 'error');
}

function handleFeeKeyboardShortcut(event) {
    const key = String(event.key || '').toLowerCase();
    const receiptOpen = !receiptModal?.classList.contains('hidden');

    if (key === 'escape' && receiptOpen) {
        event.preventDefault();
        receiptModal.classList.add('hidden');
        return;
    }

    if ((event.ctrlKey || event.metaKey) && key === 'p' && receiptOpen) {
        event.preventDefault();
        btnPrintReceipt?.click();
        return;
    }

    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    if (key === 's') {
        event.preventDefault();
        focusAndSelect(studentSearchEl);
    } else if (key === 'b') {
        event.preventDefault();
        focusAndSelect(inpPaidBy);
    } else if (key === 'a') {
        event.preventDefault();
        selectDueRowsForShortcut();
    } else if (key === 'p') {
        event.preventDefault();
        if (!btnProcessPayment?.disabled) btnProcessPayment?.click();
    } else if (key === 'r') {
        event.preventDefault();
        focusAndSelect(inpReprintReceiptId);
    }
}

// ============================================================
//  STUDENT MINI-GRID (3-column selector in sidebar)
// ============================================================
let studentMiniGridApi = null;
let allStudentData     = [];   // full list for client-side search

function initStudentMiniGrid() {
    const colDefs = [{field:'Stud_Name',headerName:'Student',flex:1,minWidth:160,cellRenderer:params=>{
        const row=document.createElement('div');row.className='fee-student-choice';
        const avatar=document.createElement('span');avatar.className='fee-student-avatar';
        avatar.textContent=getInitials(params.data?.Stud_Name||'S');
        const studId = params.data?.Stud_ID;
        if (studId) {
            const photo = document.createElement('img');
            photo.className = 'fee-student-avatar-photo';
            photo.alt = `${params.data?.Stud_Name || studId} photo`;
            photo.loading = 'lazy';
            photo.decoding = 'async';
            photo.onerror = () => { photo.onerror = null; photo.remove(); };
            photo.src = getStudentPhotoUrl(studId);
            avatar.appendChild(photo);
        }
        const text=document.createElement('span');const name=document.createElement('strong');name.textContent=params.data?.Stud_Name||params.data?.Stud_ID;
        const detail=document.createElement('small');detail.textContent=`ID: ${params.data?.Stud_ID||'—'} | ${selCourse.value} - ${selSection.value}`;
        text.append(name,detail);row.append(avatar,text);return row;
    }}];

    const gridDiv = document.getElementById('student-mini-grid');
    gridDiv.style.height = '200px';

    studentMiniGridApi = agGrid.createGrid(gridDiv, {
        columnDefs: colDefs,
        rowData: [],
        rowSelection: {
            mode: 'singleRow',
            enableClickSelection: true,
        },
        rowHeight: 66,
        headerHeight: 0,
        animateRows: true,
        domLayout: 'normal',
        defaultColDef: { sortable: true, resizable: true },
        onRowClicked: (e) => {
            const row = e.data;
            if (!row) return;
            const course  = selCourse.value;
            const section = selSection.value;
            const year    = currentAcademicYear;
            if (!course || !section || !year) return;
            loadLedger(row.Stud_ID, course, section, year, row);
        },
        overlayNoRowsTemplate:
            '<span style="padding:1rem;opacity:0.5;font-size:0.84rem">Select a section to list students.</span>'
    });
}

// Live search filter
studentSearchEl?.addEventListener('input', () => {
    if (!studentMiniGridApi) return;
    const q = (studentSearchEl.value || '').toLowerCase().trim();
    const filtered = q
        ? allStudentData.filter(s =>
            (s.Stud_Name  || '').toLowerCase().includes(q) ||
            (s.Stud_ID    || '').toString().toLowerCase().includes(q) ||
            (s.Father_Name|| '').toLowerCase().includes(q)
          )
        : allStudentData;
    studentMiniGridApi.setGridOption('rowData', filtered);
});

// -- Load ledger data for a student --
function defaultPayingAmount(row) {
    const balance = Math.max(0, Number(row.Balance) || 0);
    const next = Number(row.NextInstallmentAmount) || 0;
    return next > 0 ? Math.min(balance, next) : balance;
}

async function loadLedger(studId, course, section, year, studentRecord = {}) {
    // Cancel any previous in-flight request
    if (loadAbortController) loadAbortController.abort();
    loadAbortController = new AbortController();
    const signal = loadAbortController.signal;

    currentStudent = null;
    showStudentLoading(true);
    mainWorkspace.classList.add('hidden');

    // Reset datetime inputs to current
    const { date, time } = currentDateTime();
    inpDate.value   = date;
    inpTime.value   = time;
    inpFine.value   = 0;
    inpPaidBy.value = '';
    if (inpSmsMobile) inpSmsMobile.value = '';
    inpDetails.value = '';

    try {
        const data = await apiClient.get(`/feepayment/summary?stud_id=${encodeURIComponent(studId)}&academic_year=${encodeURIComponent(year)}`);
        if (signal.aborted) return;

        // Student context
        let resolvedMobile = String(
            data.student?.mobile ||
            studentRecord.MobileNumber ||
            ''
        ).trim();

        if (!resolvedMobile) {
            resolvedMobile = await fetchStudentMobileFallback(studId);
        }

        currentStudent = {
            stud_id: studId,
            name: data.student?.name || studentRecord.Stud_Name || studentRecord.name || studId,
            father_name: studentRecord.Father_Name || studentRecord.father_name || '',
            mother_name: studentRecord.Mother_Name || studentRecord.mother_name || '',
            mobile: resolvedMobile,
            admn_no: studentRecord.AdmnNo || studentRecord.admn_no || '',
            photo_url: getStudentPhotoUrl(studId),
            course: data.student?.course || course,
            section: data.student?.section || section,
            academic_year: year
        };
        if (inpSmsMobile) {
            inpSmsMobile.value = currentStudent.mobile || '';
        }

        // Header
        updateStudentHeader(currentStudent);

        // Outstanding
        const feeData = data.fee_data || [];
        const outstanding = feeData.reduce((sum, r) => sum + Math.max(0, parseFloat(r.Balance) || 0), 0);
        lblTotalOutstanding.textContent = fmt(outstanding);

        // Fee grid
        const rowData = feeData.map(r => ({
            ...r,
            Balance:       parseFloat(r.Balance) || 0,
            PayingAmount:  defaultPayingAmount(r)
        }));
        feeGridApi.setGridOption('rowData', rowData);
        updateFeeGridTotalRow(rowData);
        updateReferenceSummary(data);
        recalcSelectedTotal();

        // History grid
        historyGridApi.setGridOption('rowData', data.transaction_history || []);

        mainWorkspace.classList.remove('hidden');

    } catch (e) {
        if (e.name === 'AbortError') return; // silently ignore cancelled requests
        console.error(e);
        showToast('Failed to load ledger: ' + e.message, 'error');
    } finally {
        showStudentLoading(false);
        // Re-enable student search
        if (studentSearchEl) studentSearchEl.disabled = false;
    }
}

// ============================================================
//  FILTERS INIT & CASCADE
// ============================================================

function loadFeeFilterData(endpoint) {
    // A stalled request must not leave the terminal in its initial loading state.
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Filter request timed out. Reload to retry.')), 15000);
        apiClient.get(endpoint).then(data => {
            if (data?.error) throw new Error(data.error);
            return data;
        }).then(resolve, reject).finally(() => clearTimeout(timer));
    });
}

async function initFilters() {
    selCourse.disabled = true;
    const yearReady = loadFeeFilterData('/admin/currentAcademicYear').then(data => {
        const year = String(data?.data?.AcademicYear || '').trim();
        currentAcademicYear = year;
        if (feeCurrentYearNote) feeCurrentYearNote.textContent = `Current Academic Year: ${year || 'Not configured'}`;
        if (feeLockedYear) {
            feeLockedYear.textContent = year || 'Not configured';
            feeLockedYear.classList.toggle('is-missing', !year);
        }
        if (!year) showToast('Current academic year is not configured. Please set it in Administration.', 'error');
        return Boolean(year);
    }).catch(error => {
        currentAcademicYear = '';
        if (feeCurrentYearNote) feeCurrentYearNote.textContent = 'Unable to load current academic year. Reload to retry.';
        if (feeLockedYear) {
            feeLockedYear.textContent = 'Unable to load — reload to retry';
            feeLockedYear.classList.add('is-missing');
        }
        console.error('Academic year init failed:', error);
        showToast(error.message || 'Unable to load current academic year.', 'error');
        return false;
    });
    const coursesReady = loadFeeFilterData('/frmFeesReport/filters/initial').then(data => {
        selCourse.innerHTML = '<option value="">Select Course...</option>';
        (data.courses || []).forEach(course => selCourse.add(new Option(course, course)));
        return true;
    }).catch(error => {
        selCourse.innerHTML = '<option value="">Unable to load courses — reload to retry</option>';
        console.error('Course init failed:', error);
        showToast(error.message || 'Failed to load courses.', 'error');
        return false;
    });
    const [hasYear, hasCourses] = await Promise.all([yearReady, coursesReady]);
    selCourse.disabled = !(hasYear && hasCourses);
}

// Course -> Sections
selCourse.addEventListener('change', async () => {
    const course = selCourse.value;
    selSection.innerHTML = '<option value="">Select Section...</option>';
    selSection.disabled = true;
    // Reset student mini-grid
    allStudentData = [];
    studentSearchEl.value = '';
    studentSearchEl.disabled = true;
    if (studentMiniGridApi) studentMiniGridApi.setGridOption('rowData', []);
    document.getElementById('student-mini-grid').classList.add('hidden');
    mainWorkspace.classList.add('hidden');
    currentStudent = null;
    if (inpSmsMobile) inpSmsMobile.value = '';
    updateStudentHeader();

    if (!course) return;

    try {
        const year = currentAcademicYear;
        if (!year) {
            showToast('Current academic year is not configured. Please set it in Administration.', 'error');
            return;
        }
        const data = await apiClient.get(`/frmFeesReport/filters/dependent?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(year)}`);

        (data.sections || []).forEach(s => {
            const opt = document.createElement('option');
            opt.value = s; opt.textContent = s;
            selSection.appendChild(opt);
        });
        selSection.disabled = false;
        (data.sections || []).slice(0, 3).forEach((section) => {
            prefetchApiCache(`/feepayment/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
        });
    } catch (e) {
        showToast('Failed to load sections.', 'error');
    }
});

// Section -> Students
selSection.addEventListener('change', async () => {
    const course  = selCourse.value;
    const section = selSection.value;

    // Clear mini-grid and search
    allStudentData = [];
    studentSearchEl.value = '';
    studentSearchEl.disabled = true;
    if (studentMiniGridApi) studentMiniGridApi.setGridOption('rowData', []);
    document.getElementById('student-mini-grid').classList.add('hidden');
    mainWorkspace.classList.add('hidden');
    currentStudent = null;
    if (inpSmsMobile) inpSmsMobile.value = '';
    updateStudentHeader();

    if (!course || !section) return;

    try {
        const data = await apiClient.get(`/feepayment/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);

        allStudentData = data.students || [];
        if (studentMiniGridApi) {
            studentMiniGridApi.setGridOption('rowData', allStudentData);
            document.getElementById('fee-stat-students').textContent = allStudentData.length.toLocaleString('en-IN');
        }
        allStudentData.slice(0, 8).forEach((student) => {
            if (!student?.Stud_ID || !currentAcademicYear) return;
            prefetchApiCache(`/feepayment/summary?stud_id=${encodeURIComponent(student.Stud_ID)}&academic_year=${encodeURIComponent(currentAcademicYear)}`);
        });
        studentSearchEl.disabled = false;
        document.getElementById('student-mini-grid').classList.remove('hidden');

        if (allStudentData.length === 0) {
            showToast('No students found for this section.', 'warning');
        }
    } catch (e) {
        showToast('Failed to load students.', 'error');
    }
});

// ============================================================
//  PROCESS PAYMENT
// ============================================================
function reviewFeePayment(payments, fineAmount, paymentMode, ackNumber) {
    const dialog = document.getElementById('payment-review');
    document.getElementById('payment-review-student').textContent = `${currentStudent.name || currentStudent.stud_id} · ${currentStudent.stud_id}`;
    document.getElementById('payment-review-mode').textContent = `${paymentMode}${ackNumber ? ` · ${ackNumber}` : ''}`;
    const items = document.getElementById('payment-review-items');
    items.replaceChildren();
    for (const payment of payments) {
        const row = document.createElement('tr');
        for (const value of [payment.fee_type, fmt(payment.amount), fmt(Math.max(0, payment.balanceBefore - payment.amount))]) {
            const cell = document.createElement('td');
            cell.textContent = value;
            row.append(cell);
        }
        items.append(row);
    }
    document.getElementById('payment-review-fine').textContent = fmt(fineAmount);
    document.getElementById('payment-review-total').textContent = fmt(payments.reduce((sum, p) => sum + p.amount, 0) + fineAmount);
    dialog.returnValue = '';
    return new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
        dialog.showModal();
    });
}

inpFine.addEventListener('input', recalcSelectedTotal);
btnProcessPayment.addEventListener('click', async () => {
    if (btnProcessPayment.disabled) return;
    feeGridApi?.stopEditing();
    if (!currentStudent) {
        showToast('No student loaded.', 'error'); return;
    }

    const closeSmsPopupIfUnused = () => {};

    const selectedRows = feeGridApi.getSelectedRows();
    const payments = selectedRows
        .map(r => ({
            fee_type: r.FeeType,
            amount: parseFloat(r.PayingAmount) || 0,
            balanceBefore: parseFloat(r.Balance) || 0
        }))
        .filter(p => p.amount > 0);

    const fineAmount = parseFloat(inpFine.value) || 0;

    if (payments.length === 0 && fineAmount === 0) {
        closeSmsPopupIfUnused();
        showToast('No fees selected or amount is zero.', 'error'); return;
    }

    const date    = inpDate.value;
    const time    = inpTime.value;
    const paidBy  = inpPaidBy.value.trim();
    const paymentMode = selPaymentMode?.value || 'Cash';
    const ackNumber = inpAckNumber?.value?.trim() || '';
    const details = inpDetails.value.trim();
    const beforeOutstanding = getOutstandingFromGrid();

    if (!date) {
        closeSmsPopupIfUnused();
        showToast('Payment date is required.', 'error'); return;
    }
    if (!time) {
        closeSmsPopupIfUnused();
        showToast('Received time is required.', 'error'); return;
    }

    if (paymentMode !== 'Cash' && !ackNumber) {
        showToast('Acknowledgement / UTR number is required for non-cash payments.', 'error'); return;
    }

    btnProcessPayment.disabled = true;
    let savedReceiptNo;
    let channels = [];

    try {
        if (!(await reviewFeePayment(payments, fineAmount, paymentMode, ackNumber))) return;
        channels = getSelectedReceiptChannels();
        const payload = {
            stud_id:       currentStudent.stud_id,
            course:        currentStudent.course,
            section:       currentStudent.section,
            academic_year: currentStudent.academic_year,
            date,
            time,
            paid_by:  paidBy,
            payment_mode: paymentMode,
            ack_number: ackNumber,
            details:  details || '',
            fine_amount: fineAmount,
            fine_type:   fineAmount > 0 ? 'Late Fee' : '',
            payments: payments.map(({ fee_type, amount }) => ({ fee_type, amount }))
        };

        const result = await apiClient.post('/feepayment/process-payment', payload);
        savedReceiptNo = result.receipt_no;
        if (currentStudent?.stud_id === payload.stud_id && inpPaidBy.value.trim() === paidBy) {
            inpPaidBy.value = '';
        }

        // Show receipt modal
        await reloadLedgerSilently();
        const receipt = await fetchReceiptAndShow(result.receipt_no, `Payment recorded! Receipt #${result.receipt_no}`);
        await queueFeePaymentNotification(receipt, channels);
        if (result.whatsapp_status && !['sent', 'disabled'].includes(result.whatsapp_status)) {
            showToast('Payment saved. WhatsApp confirmation needs attention in the communication queue.', 'warning');
        }

    } catch (e) {
        console.error(e);
        if (savedReceiptNo) {
            if (channels.includes('sms')) offerReceiptSmsRetry(savedReceiptNo);
            const message = `Payment saved as receipt ${savedReceiptNo}. ${channels.includes('sms') ? 'SMS pending. Retry the receipt SMS.' : 'Receipt details could not be loaded.'}`;
            showToast(message, 'warning');
            updateFeeSmsStatus(message);
        } else {
            showToast('Payment error: ' + e.message, 'error');
            updateFeeSmsStatus('Payment was not confirmed. Check the payment history before retrying.');
        }
    } finally {
        btnProcessPayment.disabled = false;
    }
});

async function reloadLedgerSilently() {
    if (!currentStudent) return;
    try {
        const data = await apiClient.get(`/feepayment/summary?stud_id=${encodeURIComponent(currentStudent.stud_id)}&academic_year=${encodeURIComponent(currentStudent.academic_year)}`);

        const feeData    = data.fee_data || [];
        const outstanding = feeData.reduce((sum, r) => sum + Math.max(0, parseFloat(r.Balance) || 0), 0);
        lblTotalOutstanding.textContent = fmt(outstanding);

        const rowData = feeData.map(r => ({
            ...r,
            Balance:      parseFloat(r.Balance) || 0,
            PayingAmount: defaultPayingAmount(r)
        }));
        feeGridApi.setGridOption('rowData', rowData);
        updateFeeGridTotalRow(rowData);
        updateReferenceSummary(data);
        recalcSelectedTotal();
        historyGridApi.setGridOption('rowData', data.transaction_history || []);
        return data;
    } catch (e) {
        console.error('Silent refresh failed:', e);
        return null;
    }
}

// -- Receipt Modal --
btnCloseModal.addEventListener('click', () => {
    receiptModal.classList.add('hidden');
});

btnPrintReceipt.addEventListener('click', () => {
    showToast('Opening print dialog for fee receipt.', 'success');
    printReceiptInCurrentWindow();
});

btnPrintDuplicate?.addEventListener('click', printReceiptWithDuplicate);
btnPrintHalf?.addEventListener('click', printReceiptHalfPage);
btnPrintBwHalf?.addEventListener('click', (event) => {
    printBwHalfReceipt({ imageFallback: Boolean(event.shiftKey) });
});
btnSavePdf?.addEventListener('click', saveReceiptAsPdf);
btnSendWhatsappPdf?.addEventListener('click', sendReceiptPdfToWhatsApp);

btnSendWhatsapp?.addEventListener('click', () => {
    if (!latestReceiptData) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }
    const message = buildShareMessage(latestReceiptData);
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
    showToast('WhatsApp draft opened. Direct delivery can be wired later.', 'success');
});

btnSendEmail?.addEventListener('click', () => {
    if (!latestReceiptData) {
        showToast('Generate or load a receipt first.', 'error');
        return;
    }
    const subject = `${latestReceiptData.profile.name} - Fee Receipt ${latestReceiptData.receiptNo}`;
    const body = buildShareMessage(latestReceiptData);
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    showToast('Email draft opened. Direct mail delivery can be added later.', 'success');
});

btnReprintReceipt?.addEventListener('click', async () => {
    const receiptId = parseInt(inpReprintReceiptId?.value || '', 10);
    if (!receiptId) {
        showToast('Enter a valid receipt ID.', 'error');
        return;
    }

    btnReprintReceipt.disabled = true;
    try {
        await fetchReceiptAndShow(receiptId, `Receipt #${receiptId} loaded for reprint.`);
    } catch (error) {
        console.error(error);
        showToast(`Reprint failed: ${error.message}`, 'error');
    } finally {
        btnReprintReceipt.disabled = false;
    }
});

function isFeePaymentMobile() {
    return window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
}

function applyFeePaymentResponsiveGridSizing() {
    const mobile = isFeePaymentMobile();
    const feeRowHeight = mobile ? 58 : 48;
    const feeHeaderHeight = mobile ? 44 : 40;
    const miniRowHeight = 66;
    const miniHeaderHeight = 0;
    feeGridApi?.setGridOption('rowHeight', feeRowHeight);
    feeGridApi?.setGridOption('headerHeight', feeHeaderHeight);
    historyGridApi?.setGridOption('rowHeight', feeRowHeight);
    historyGridApi?.setGridOption('headerHeight', feeHeaderHeight);
    studentMiniGridApi?.setGridOption('rowHeight', miniRowHeight);
    studentMiniGridApi?.setGridOption('headerHeight', miniHeaderHeight);
    feeGridApi?.resetRowHeights?.();
    historyGridApi?.resetRowHeights?.();
    studentMiniGridApi?.resetRowHeights?.();
}

// -- Startup --
document.addEventListener('DOMContentLoaded', () => {
    mountLiveSmsStatus(document.getElementById('fee-live-phone'));
    setupReferenceLayout();
    initThemeSwitcher();
    hydrateFeePageHeader();
    initFilters();
    initFeeGrid();
    initHistoryGrid();
    initStudentMiniGrid();
    applyFeePaymentResponsiveGridSizing();

    // Set today's date and current time as defaults
    const { date, time } = currentDateTime();
    if (inpDate) inpDate.value = date;
    if (inpTime) inpTime.value = time;

    loadReceiptStyle();
    loadStudentPhotoPreference();
    selReceiptStyle?.addEventListener('change', saveReceiptStyle);
    chkShowStudentPhoto?.addEventListener('change', saveStudentPhotoPreference);
    chkSendSms?.addEventListener('change', refreshFeeSmsStatus);
    chkSendWhatsapp?.addEventListener('change', refreshFeeSmsStatus);
    chkSendParentApp?.addEventListener('change', refreshFeeSmsStatus);
    selPaymentMode?.addEventListener('change', updatePaymentModeUi);
    document.addEventListener('keydown', handleFeeKeyboardShortcut);
    window.addEventListener('resize', applyFeePaymentResponsiveGridSizing);
    window.addEventListener('orientationchange', () => setTimeout(applyFeePaymentResponsiveGridSizing, 150));
    updatePaymentModeUi();
    refreshFeeSmsStatus();
});

attachDocuments({filterYear:true,context:()=>({record_type:'student',record_id:currentStudent?.stud_id||'',academic_year:currentStudent?.academic_year||''}),categories:['fee_receipt'],title:'Selected student receipts · Drive'});

function setupReferenceLayout() {
    const sidebar=document.querySelector('.sidebar');
    const year=document.querySelector('.fee-year-lock');
    if(year) sidebar.insertBefore(year,sidebar.querySelector('.filter-group'));
    const photoOptions=document.getElementById('fee-photo-options');
    for(const selector of ['.fee-photo-toggle','.fee-photo-helper']) {
        const element=document.querySelector(selector);if(element) photoOptions.append(element);
    }
    const footer=document.querySelector('.payment-footer');
    footer.prepend(btnProcessPayment);
    const summary = document.createElement('span');
    summary.id = 'fee-payment-summary';
    summary.setAttribute('role', 'status');
    summary.textContent = '0 fee headers selected · ₹0.00 to pay';
    btnProcessPayment.before(summary);
    document.querySelector('.pay-actions')?.remove();
    document.getElementById('fee-open-reprint')?.addEventListener('click',()=>{
        document.getElementById('fee-receipt-options').open=true;
        inpReprintReceiptId.focus(); inpReprintReceiptId.scrollIntoView({behavior:'smooth',block:'center'});
    });
    document.getElementById('btn-clear-payment')?.addEventListener('click',()=>{
        feeGridApi?.deselectAll();
        feeGridApi?.forEachNode(node=>node.setDataValue('PayingAmount',defaultPayingAmount(node.data)));
        const now=currentDateTime();inpDate.value=now.date;inpTime.value=now.time;
        inpFine.value=0;inpDetails.value='';selPaymentMode.value='Cash';updatePaymentModeUi(); if(inpAckNumber) inpAckNumber.value='';
        inpPaidBy.value='';recalcSelectedTotal();
    });
    for(const select of [selCourse,selSection]) select.addEventListener('change',()=>{
        document.getElementById('fee-stat-students').textContent='—';
        for(const key of ['collected','outstanding','receipts']) document.getElementById('fee-stat-'+key).textContent='—';
    });
}
function updateReferenceSummary(data) {
    const dues=data.fee_data||[],history=data.transaction_history||[];
    const today=currentDateTime().date;
    const summary=todaysFeeSummary(history,today);
    document.getElementById('fee-stat-collected').textContent=fmt(summary.collected);
    document.getElementById('fee-stat-outstanding').textContent=fmt(dues.reduce((sum,row)=>sum+Math.max(0,Number(row.Balance)||0),0));
    document.getElementById('fee-stat-receipts').textContent=summary.receipts;
    const pending=dues.filter(row=>Number(row.Balance)>0).length;
    document.getElementById('fee-pending-count').textContent=pending?`${pending} Pending`:'All paid';
}


document.getElementById('btn-whatsapp-fee-reminder')?.addEventListener('click', async (event) => {
    if (!currentStudent?.stud_id) return showToast('Select a student first.', 'error');
    const button = event.currentTarget;
    button.disabled = true;
    try {
        const query = new URLSearchParams({stud_id: currentStudent.stud_id, academic_year: currentStudent.academic_year || ''});
        const result = await apiClient.post(`/feepayment/whatsapp-reminder?${query}`, {});
        showToast(result.whatsapp_status === 'sent' ? 'WhatsApp accepted the pending fee reminder.' : result.whatsapp_status === 'disabled' ? 'Pending fee reminders are disabled in communication settings.' : 'Reminder queued but delivery failed. Check the communication queue.', result.whatsapp_status === 'sent' ? 'success' : 'error');
    } catch (error) {
        showToast(error.message || 'Unable to send fee reminder.', 'error');
    } finally {
        button.disabled = false;
    }
});
