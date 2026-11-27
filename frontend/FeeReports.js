import { setCurrentAcademicYearField, apiClient, getSchoolProfileCached, showToast } from './common/common.js';

let gridApi = null;

const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number(amount) || 0);
};

const amountCell = { cellClass: 'amount-cell' };

const escapeAttribute = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const el = {
    academicYear: document.getElementById('academicYear'),
    course: document.getElementById('course'),
    section: document.getElementById('section'),
    feeType: document.getElementById('feeType'),
    useCourseFilter: document.getElementById('useCourseFilter'),
    enableDateFilter: document.getElementById('enableDateFilter'),
    dateRangeRow: document.getElementById('dateRangeRow'),
    fromDate: document.getElementById('fromDate'),
    toDate: document.getElementById('toDate'),
    conditionField: document.getElementById('conditionField'),
    condition: document.getElementById('condition'),
    amountMin: document.getElementById('amountMin'),
    amountMax: document.getElementById('amountMax'),
    maxAmountGroup: document.getElementById('maxAmountGroup'),
    receiptSearch: document.getElementById('receiptSearch'),
    seatTypeFilter: document.getElementById('seatTypeFilter'),
    paymentModeFilter: document.getElementById('paymentModeFilter'),
    concessionFilter: document.getElementById('concessionFilter'),
    transportOnly: document.getElementById('transportOnly'),
    balanceMin: document.getElementById('balanceMin'),
    balanceMax: document.getElementById('balanceMax'),
    btnLoadDetails: document.getElementById('btnLoadDetails'),
    btnReceiptSearch: document.getElementById('btnReceiptSearch'),
    btnExportExcel: document.getElementById('btnExportExcel'),
    btnExportPdf: document.getElementById('btnExportPdf'),
    btnRemindSms: document.getElementById('btnRemindSms'),
    btnRemindWhatsapp: document.getElementById('btnRemindWhatsapp'),
    btnRemindEmail: document.getElementById('btnRemindEmail'),
    statStudents: document.getElementById('statStudents'),
    statPaid: document.getElementById('statPaid'),
    statUnpaid: document.getElementById('statUnpaid'),
    errorBox: document.getElementById('errorBox'),
    btnPrint: document.getElementById('btnPrint'),
    gridTitle: document.getElementById('gridTitle'),
    gridReportSummary: document.getElementById('gridReportSummary'),
    gridReportExplain: document.getElementById('gridReportExplain'),
    gridReportIntent: document.getElementById('gridReportIntent'),
    reportIntelligencePanel: document.getElementById('reportIntelligencePanel'),
    dataQualityCard: document.getElementById('dataQualityCard'),
    dataQualityTitle: document.getElementById('dataQualityTitle'),
    dataQualityText: document.getElementById('dataQualityText'),
    cashierClosingCard: document.getElementById('cashierClosingCard'),
    cashierClosingTitle: document.getElementById('cashierClosingTitle'),
    cashierClosingText: document.getElementById('cashierClosingText'),
    themeFabToggle: document.getElementById('themeFabToggle'),
    themeFabPanel: document.getElementById('themeFabPanel'),
    feeSchoolLogo: document.getElementById('feeSchoolLogo'),
    feeSchoolName: document.getElementById('feeSchoolName'),
    filterPanel: document.getElementById('filterPanel'),
    filterPanelToggle: document.getElementById('filterPanelToggle'),
    filterPanelIcon: document.getElementById('filterPanelIcon'),
    // Enhancement refs
    frClock: document.getElementById('frClock'),
    frFilterChips: document.getElementById('frFilterChips'),
    frFilterBadge: document.getElementById('frFilterBadge'),
    frRateFill: document.getElementById('frRateFill'),
    statRate: document.getElementById('statRate'),
    exportDropWrap: document.getElementById('exportDropWrap'),
    notifyDropWrap: document.getElementById('notifyDropWrap'),
    btnExportDrop: document.getElementById('btnExportDrop'),
    btnNotifyDrop: document.getElementById('btnNotifyDrop'),
    reportTabs: Array.from(document.querySelectorAll('[data-report-tab]')),
    receiptLookupPanel: document.getElementById('receiptLookupPanel'),
    collectionDatePanel: document.getElementById('collectionDatePanel'),
};

let activeReportTab = 'filters';
let instituteFeeTypes = [];

const getInitials = (value = 'IS') => {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'IS';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
};

const escHtml = (v) => String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

// ── Live clock ──────────────────────────────────────────────────
const startClock = () => {
    if (!el.frClock) return;
    const tick = () => {
        const now = new Date();
        const h = String(now.getHours()).padStart(2, '0');
        const m = String(now.getMinutes()).padStart(2, '0');
        const s = String(now.getSeconds()).padStart(2, '0');
        el.frClock.textContent = `${h}:${m}:${s}`;
    };
    tick();
    setInterval(tick, 1000);
};

// ── Button label helper (preserves icon + badge inside button) ──
const setBtnLabel = (text) => {
    const span = el.btnLoadDetails?.querySelector('.fr-btn-label');
    if (span) span.textContent = text;
    else if (el.btnLoadDetails) el.btnLoadDetails.textContent = text;
};

// ── Collection rate (4th stat card) ─────────────────────────────
const updateCollectionRate = (paidNum, unpaidNum) => {
    const total = paidNum + unpaidNum;
    const rate = total > 0 ? Math.round((paidNum / total) * 100) : 0;
    if (el.statRate) el.statRate.textContent = total > 0 ? `${rate}%` : '—';
    document.getElementById('frRateRing')?.style.setProperty('--rate',`${rate}%`);
    const detail=document.getElementById('frRateDetail');if(detail) detail.textContent=`₹${formatCurrency(paidNum)} / ₹${formatCurrency(total)}`;
    if (el.frRateFill) el.frRateFill.style.width = `${rate}%`;
};

// ── Filter badge counter ─────────────────────────────────────────
const updateFilterBadge = () => {
    if (!el.frFilterBadge) return;
    let count = 0;
    const filterMode = activeReportTab === 'filters';
    if (activeReportTab === 'collection' && el.fromDate?.value && el.toDate?.value) count++;
    if (filterMode && el.useCourseFilter && !el.useCourseFilter.checked) count++;
    if (filterMode && el.condition?.value && el.condition.value !== 'ALL') count++;
    if (filterMode && el.seatTypeFilter?.value && el.seatTypeFilter.value !== 'ALL') count++;
    if (filterMode && el.paymentModeFilter?.value && el.paymentModeFilter.value !== 'ALL') count++;
    if (filterMode && el.concessionFilter?.value && el.concessionFilter.value !== 'ALL') count++;
    if (filterMode && el.transportOnly?.checked) count++;
    if (filterMode && el.balanceMin?.value?.trim()) count++;
    if (filterMode && el.balanceMax?.value?.trim()) count++;
    if (activeReportTab === 'receipt' && el.receiptSearch?.value?.trim()) count++;
    const reportType = document.querySelector('input[name="reportType"]:checked')?.value;
    if (filterMode && reportType && reportType !== 'Standard') count++;

    if (count > 0) {
        el.frFilterBadge.textContent = count;
        el.frFilterBadge.classList.add('is-visible');
    } else {
        el.frFilterBadge.classList.remove('is-visible');
    }
};

// ── Active filter chips ──────────────────────────────────────────
const renderFilterChips = () => {
    if (!el.frFilterChips) return;
    const chips = [];

    const year = el.academicYear?.value;
    if (year) chips.push({ label: 'Year', value: year });

    const filterMode = activeReportTab === 'filters';
    const useCourse = filterMode && el.useCourseFilter?.checked;
    if (useCourse) {
        const course = el.course?.value;
        if (course) chips.push({ label: 'Class', value: course });
        const section = el.section?.value;
        if (section && section !== 'ALL') chips.push({ label: 'Section', value: section });
        const feeType = el.feeType?.value;
        if (feeType && feeType !== 'ALL') chips.push({ label: 'Fee Type', value: feeType });
    } else if (activeReportTab !== 'filters') {
        chips.push({ label: 'Scope', value: 'Whole Institute' });
    } else {
        chips.push({ label: 'Scope', value: 'Whole Institute' });
    }

    if (activeReportTab === 'collection') {
        const from = el.fromDate?.value;
        const to = el.toDate?.value;
        if (from && to) chips.push({ label: 'Dates', value: `${from} → ${to}` });
    }

    const condition = filterMode ? el.condition?.value : '';
    if (condition && condition !== 'ALL') {
        const condField = el.conditionField?.value === 'unpaid' ? 'Unpaid' : 'Paid';
        const min = el.amountMin?.value || '0';
        const max = el.amountMax?.value || '0';
        const amtStr = condition === 'In Between' ? `${min}-${max}` : `${min}`;
        chips.push({ label: condField, value: `${condition} ${amtStr}` });
    }

    const seatType = filterMode ? el.seatTypeFilter?.value : 'ALL';
    if (seatType && seatType !== 'ALL') chips.push({ label: 'Seat', value: seatType });

    const payMode = filterMode ? el.paymentModeFilter?.value : 'ALL';
    if (payMode && payMode !== 'ALL') chips.push({ label: 'Payment', value: payMode });

    const concession = filterMode ? el.concessionFilter?.value : 'ALL';
    if (concession && concession !== 'ALL') chips.push({ label: 'Concession', value: concession === 'applied' ? 'Applied' : 'Not Applied' });

    if (filterMode && el.transportOnly?.checked) chips.push({ label: 'Fee', value: 'Transport Only' });

    const balMin = filterMode ? el.balanceMin?.value?.trim() : '';
    const balMax = filterMode ? el.balanceMax?.value?.trim() : '';
    if (balMin || balMax) {
        const balStr = balMin && balMax ? `${balMin}-${balMax}` : balMin ? `>= ${balMin}` : `<= ${balMax}`;
        chips.push({ label: 'Balance', value: balStr });
    }

    const receipt = activeReportTab === 'receipt' ? el.receiptSearch?.value?.trim() : '';
    if (receipt) chips.push({ label: 'Receipt', value: receipt });

    const reportType = filterMode ? document.querySelector('input[name="reportType"]:checked')?.value : '';
    if (reportType && reportType !== 'Standard') chips.push({ label: 'Type', value: reportType });

    const scope = filterMode ? document.querySelector('input[name="scope"]:checked')?.value : '';
    if (scope && scope !== 'Course') chips.push({ label: 'Grouped', value: scope });

    if (!chips.length) {
        el.frFilterChips.innerHTML = '';
        return;
    }

    const chipHtml = chips.map((c) => `
        <div class="fr-chip">
            <span class="fr-chip-label">${escHtml(c.label)}</span>
            <span>${escHtml(c.value)}</span>
        </div>
    `).join('');

    el.frFilterChips.innerHTML = `${chipHtml}
        <button class="fr-chip-clear-all" type="button" id="frClearChips">✕ Clear</button>`;

    document.getElementById('frClearChips')?.addEventListener('click', () => {
        el.frFilterChips.innerHTML = '';
    });
};

// ── Dropdown toggle ──────────────────────────────────────────────
const setupDropdowns = () => {
    const pairs = [
        { trigger: el.btnExportDrop, wrap: el.exportDropWrap },
        { trigger: el.btnNotifyDrop, wrap: el.notifyDropWrap },
    ];

    pairs.forEach(({ trigger, wrap }) => {
        if (!trigger || !wrap) return;
        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            const opening = !wrap.classList.contains('is-open');
            // close all first
            [el.exportDropWrap, el.notifyDropWrap].forEach((w) => {
                if (w) {
                    w.classList.remove('is-open');
                    w.querySelector('.fr-drop-trigger')?.setAttribute('aria-expanded', 'false');
                }
            });
            if (opening) {
                wrap.classList.add('is-open');
                trigger.setAttribute('aria-expanded', 'true');
            }
        });
    });

    document.addEventListener('click', () => {
        [el.exportDropWrap, el.notifyDropWrap].forEach((w) => {
            if (w) {
                w.classList.remove('is-open');
                w.querySelector('.fr-drop-trigger')?.setAttribute('aria-expanded', 'false');
            }
        });
    });

    // Keep menus open when clicking inside them
    [el.exportDropWrap, el.notifyDropWrap].forEach((w) => {
        w?.querySelector('.fr-drop-menu')?.addEventListener('click', (e) => e.stopPropagation());
    });
};

const setReportTab = (tabName) => {
    activeReportTab = ['receipt', 'collection'].includes(tabName) ? tabName : 'filters';
    el.reportTabs.forEach((tab) => {
        const isActive = tab.dataset.reportTab === activeReportTab;
        tab.classList.toggle('is-active', isActive);
        tab.setAttribute('aria-selected', String(isActive));
    });
    el.filterPanel?.classList.toggle('hidden', activeReportTab !== 'filters');
    el.receiptLookupPanel?.classList.toggle('hidden', activeReportTab !== 'receipt');
    el.collectionDatePanel?.classList.toggle('hidden', activeReportTab !== 'collection');
    syncDateFilterState();
    setBtnLabel(activeReportTab === 'receipt' ? 'Search Receipt' : activeReportTab === 'collection' ? 'Load Transactions' : 'Generate Report');
    updateFilterBadge();
    renderFilterChips();
    updateReportContext();
};

const loadFeeHeaderProfile = async () => {
    try {
        const profile = await getSchoolProfileCached();
        const schoolName = profile.school_name || profile.SchoolName || profile.name || 'Institute ERP';
        const logoBase64 = profile.logo_base64 || profile.LogoBase64 || '';
        document.title = `${schoolName} — Fee Reports`;
        if (el.feeSchoolName) el.feeSchoolName.textContent = schoolName;
        if (el.feeSchoolLogo) {
            if (logoBase64) {
                el.feeSchoolLogo.innerHTML = `<img src="data:image/*;base64,${escapeAttribute(logoBase64)}" alt="">`;
            } else {
                el.feeSchoolLogo.textContent = getInitials(schoolName);
            }
        }
    } catch (_) {
        // Cosmetic header only; reports should not fail if profile is unavailable.
    }
};

const reportTypeLabels = {
    Standard: 'Standard List',
    AllFees1: 'All Fees List',
    AllFeesTotal: 'All Fees Total',
    AllInOneRow: 'Single Row',
};

const getSelectedText = (selectEl, fallback = '') => {
    if (!selectEl) return fallback;
    const selected = selectEl.options?.[selectEl.selectedIndex];
    return (selected?.textContent || selectEl.value || fallback || '').trim();
};

const getReportScopeLabel = () => {
    if (activeReportTab === 'receipt' || activeReportTab === 'collection') return 'All Classes';
    if (!el.useCourseFilter?.checked) return 'All Classes';

    const scope = document.querySelector('input[name="scope"]:checked')?.value || 'Course';
    const course = getSelectedText(el.course, 'Selected Class');
    const section = getSelectedText(el.section, '');

    if (scope === 'Institute') return 'All Classes';
    if (scope === 'Section' && section && section !== 'ALL') return `Class ${course}, Section ${section}`;
    return course ? `Single Class ${course}` : 'Selected Class';
};

const getReportLayoutLabel = (reportType) => reportTypeLabels[reportType] || reportType || 'Standard List';

const formatTodayLabel = () => new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
}).format(new Date());

const normalizePaymentMode = (value = '') => {
    const mode = String(value || '').trim();
    if (!mode) return 'Other';
    if (/upi|gpay|phonepe|paytm|qr/i.test(mode)) return 'UPI';
    if (/cash/i.test(mode)) return 'Cash';
    if (/card|debit|credit/i.test(mode)) return 'Card';
    if (/bank|neft|rtgs|imps|transfer/i.test(mode)) return 'Bank';
    return mode;
};

const getDisplayedRows = () => {
    const rows = [];
    gridApi?.forEachNodeAfterFilterAndSort?.((node) => {
        if (node?.data) rows.push(node.data);
    });
    return rows;
};

const getUniqueStudentCount = (rows) => {
    const unique = new Set();
    rows.forEach((row, index) => {
        const key = String(row.id || row.Stud_ID || row.name || row.Stud_Name || `row-${index}`).trim();
        if (key) unique.add(key);
    });
    return unique.size;
};

const getReportMoneyTotals = (rows) => rows.reduce((acc, row) => {
    acc.paid += getRowPaid(row);
    acc.unpaid += getRowBalance(row);
    return acc;
}, { paid: 0, unpaid: 0 });

const getDataQualityCounts = (rows) => {
    const seenStudents = new Map();
    let missingMobile = 0;
    let missingClass = 0;

    rows.forEach((row) => {
        const studentKey = String(row.id || row.Stud_ID || row.name || row.Stud_Name || '').trim();
        const mobile = String(row.mobile || row.MobileNumber || '').trim();
        const course = String(row.course || row.Course || '').trim();

        if (!mobile) missingMobile++;
        if (!course || course.toUpperCase() === 'ALL') missingClass++;
        if (studentKey) seenStudents.set(studentKey, (seenStudents.get(studentKey) || 0) + 1);
    });

    const duplicateStudents = Array.from(seenStudents.values()).filter((count) => count > 1).length;
    return { missingMobile, duplicateStudents, missingClass };
};

const updateReportExplainBar = (rows = getDisplayedRows()) => {
    if (!el.gridReportExplain) return;

    if (!rows.length) {
        el.gridReportExplain.innerHTML = '';
        return;
    }

    const { paid, unpaid } = getReportMoneyTotals(rows);
    const amountBase = activeReportTab === 'collection' || activeReportTab === 'receipt'
        ? 'Paid'
        : (el.conditionField?.value === 'unpaid' ? 'Unpaid' : 'Paid');
    const money = amountBase === 'Unpaid' ? unpaid : paid;
    const scope = getReportScopeLabel();
    const feeType = el.feeType?.value && el.feeType.value !== 'ALL' ? el.feeType.value : 'All Fee Heads';
    const studentCount = getUniqueStudentCount(rows);

    const chips = [
        `${studentCount} student${studentCount === 1 ? '' : 's'} found`,
        `${formatCurrency(money)} ${amountBase.toLowerCase()}`,
        scope,
        feeType,
        `As of ${formatTodayLabel()}`,
    ];

    el.gridReportExplain.innerHTML = chips
        .map((chip) => `<span>${escHtml(chip)}</span>`)
        .join('');
};

const updateDataQualityPanel = (rows = getDisplayedRows()) => {
    if (!el.reportIntelligencePanel || !el.dataQualityCard) return;

    if (!rows.length) {
        el.reportIntelligencePanel.classList.add('hidden');
        return;
    }

    const counts = getDataQualityCounts(rows);
    const issues = [
        `${counts.missingMobile} missing mobile number${counts.missingMobile === 1 ? '' : 's'}`,
        `${counts.duplicateStudents} duplicate student row${counts.duplicateStudents === 1 ? '' : 's'}`,
        `${counts.missingClass} without class mapping`,
    ];
    const hasIssues = counts.missingMobile || counts.duplicateStudents || counts.missingClass;

    el.reportIntelligencePanel.classList.remove('hidden');
    el.dataQualityCard.classList.toggle('is-clear', !hasIssues);
    if (el.dataQualityTitle) {
        el.dataQualityTitle.textContent = hasIssues
            ? 'Check before sending reminders'
            : 'Reminder data looks ready';
    }
    if (el.dataQualityText) {
        el.dataQualityText.textContent = issues.join(' | ');
    }
};

const updateCashierClosingPanel = (rows = getDisplayedRows()) => {
    if (!el.reportIntelligencePanel || !el.cashierClosingCard) return;

    if (activeReportTab !== 'collection' || !rows.length) {
        el.cashierClosingCard.classList.add('hidden');
        return;
    }

    const receipts = new Set();
    const totals = rows.reduce((acc, row) => {
        const mode = normalizePaymentMode(row.paymentMode || row.PaidBy || row.Payment_Mode);
        const paid = getRowPaid(row);
        const receiptNo = String(row.lastReceiptNo || row.Fee_Reciept_No || '').trim();
        if (receiptNo) receipts.add(receiptNo);
        if (mode === 'Cash') acc.cash += paid;
        else if (mode === 'UPI') acc.upi += paid;
        else acc.other += paid;
        return acc;
    }, { cash: 0, upi: 0, other: 0 });

    el.reportIntelligencePanel.classList.remove('hidden');
    el.cashierClosingCard.classList.remove('hidden');
    if (el.cashierClosingTitle) el.cashierClosingTitle.textContent = 'End-of-day collection snapshot';
    if (el.cashierClosingText) {
        el.cashierClosingText.textContent = [
            `Cash collected ${formatCurrency(totals.cash)}`,
            `UPI collected ${formatCurrency(totals.upi)}`,
            `Receipts count ${receipts.size || rows.length}`,
            totals.other ? `Other ${formatCurrency(totals.other)}` : '',
        ].filter(Boolean).join(' | ');
    }
};

const updateReportIntelligence = (rows = getDisplayedRows()) => {
    updateReportExplainBar(rows);
    updateDataQualityPanel(rows);
    updateCashierClosingPanel(rows);
};

const getReportIntentText = (reportType, amountBase) => {
    if (activeReportTab === 'receipt') {
        return 'It searches one receipt across the academic year; paid shows the receipt amount while balance shows current dues.';
    }
    if (activeReportTab === 'collection') {
        return 'It lists payments collected in the selected date range; paid shows collected amount while balance shows current dues.';
    }
    if (reportType === 'AllInOneRow') {
        return `It shows one row per student, with each fee head displaying ${amountBase.toLowerCase()} amounts.`;
    }
    if (reportType === 'AllFeesTotal') {
        return `It totals all fee heads per student and applies the condition against ${amountBase.toLowerCase()} amount.`;
    }
    if (reportType === 'AllFees1') {
        return `It lists each student fee head separately and applies the condition against ${amountBase.toLowerCase()} amount.`;
    }
    return `It lists student fee heads and applies the selected filters against ${amountBase.toLowerCase()} amount.`;
};

const updateReportContext = () => {
    const rowCount = gridApi?.getDisplayedRowCount?.();
    const rowSuffix = Number.isFinite(rowCount) ? ` (${rowCount} rows)` : '';

    if (activeReportTab === 'receipt') {
        const receipt = el.receiptSearch?.value?.trim();
        if (el.gridReportSummary) {
            el.gridReportSummary.textContent = `Showing All Classes - Receipt Search${receipt ? ` for ${receipt}` : ''}${rowSuffix}`;
        }
        if (el.gridReportIntent) el.gridReportIntent.textContent = getReportIntentText('Standard', 'Paid');
        updateReportExplainBar();
        return;
    }

    if (activeReportTab === 'collection') {
        const from = el.fromDate?.value || '';
        const to = el.toDate?.value || '';
        const dateText = from && to ? ` from ${from} to ${to}` : '';
        if (el.gridReportSummary) {
            el.gridReportSummary.textContent = `Showing All Classes - Collection Date Report${dateText}${rowSuffix}`;
        }
        if (el.gridReportIntent) el.gridReportIntent.textContent = getReportIntentText('Standard', 'Paid');
        updateReportExplainBar();
        return;
    }

    const reportType = document.querySelector('input[name="reportType"]:checked')?.value || 'Standard';
    const amountBase = el.conditionField?.value === 'unpaid' ? 'Unpaid' : 'Paid';
    const scopeLabel = getReportScopeLabel();
    const layoutLabel = getReportLayoutLabel(reportType);
    const condition = el.condition?.value || 'ALL';
    const conditionText = condition && condition !== 'ALL' ? `, ${condition}` : '';
    const feeType = el.feeType?.value && el.feeType.value !== 'ALL' ? `, ${el.feeType.value}` : '';

    if (el.gridReportSummary) {
        el.gridReportSummary.textContent = `Showing ${scopeLabel} - ${amountBase} List in ${layoutLabel}${conditionText}${feeType}${rowSuffix}`;
    }
    if (el.gridReportIntent) el.gridReportIntent.textContent = getReportIntentText(reportType, amountBase);
    updateReportExplainBar();
};

const updateGridTitle = () => {
    if (!el.gridTitle) return;
    const count = gridApi?.getDisplayedRowCount?.();
    el.gridTitle.textContent = Number.isFinite(count)
        ? `Report Data Grid (${count} rows)`
        : 'Report Data Grid';
    updateReportContext();
    updateReportIntelligence();
};

const updateStatValues = ({ students, paid, unpaid }) => {
    const nodes = [el.statStudents, el.statPaid, el.statUnpaid, el.statRate].filter(Boolean);
    nodes.forEach((node) => {
        node.style.transition = 'none';
        node.style.opacity = '0';
        node.style.transform = 'translateY(10px)';
    });

    window.setTimeout(() => {
        if (el.statStudents) el.statStudents.textContent = students;
        if (el.statPaid) el.statPaid.textContent = paid;
        if (el.statUnpaid) el.statUnpaid.textContent = unpaid;

        // Derive collection rate from the displayed amount strings.
        const paidNum = parseFloat(String(paid).replace(/[^\d.]/g, '')) || 0;
        const unpaidNum = parseFloat(String(unpaid).replace(/[^\d.]/g, '')) || 0;
        updateCollectionRate(paidNum, unpaidNum);

        nodes.forEach((node) => {
            node.style.transition = 'opacity 0.38s ease, transform 0.38s ease';
            node.style.opacity = '1';
            node.style.transform = '';
        });
    }, 120);
};

const syncFilterPanelState = () => {
    const collapsed = !!el.filterPanel?.classList.contains('is-collapsed');
    if (el.filterPanelToggle) el.filterPanelToggle.setAttribute('aria-expanded', String(!collapsed));
    if (el.filterPanelIcon) el.filterPanelIcon.classList.toggle('is-collapsed', collapsed);
};

const toggleFilterPanel = () => {
    el.filterPanel?.classList.toggle('is-collapsed');
    syncFilterPanelState();
};

const getSelectedRows = () => gridApi?.getSelectedRows?.() || [];

const requireSelectedRows = (actionLabel) => {
    const rows = getSelectedRows();
    if (!rows.length) {
        showToast(`Select at least one record to ${actionLabel}.`, 'warning');
        return null;
    }
    return rows;
};

const getNumber = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

const getCurrentReportType = () => document.querySelector('input[name="reportType"]:checked')?.value || 'Standard';

const getRowBalance = (row) => {
    const reportType = getCurrentReportType();
    if (reportType === 'AllInOneRow') return getNumber(row.grandRemaining);
    return getNumber(row.remaining);
};

const getRowPaid = (row) => {
    const reportType = getCurrentReportType();
    if (reportType === 'AllInOneRow') return getNumber(row.grandTotalPaid);
    return getNumber(row.paidAmount);
};

const getReminderFeeLabel = (row) => {
    const reportType = getCurrentReportType();
    if (reportType === 'AllInOneRow') {
        return el.feeType?.value && el.feeType.value !== 'ALL' ? el.feeType.value : 'all fee heads';
    }
    return row.feeType || el.feeType?.value || 'fee';
};

const buildFeeReminderMessage = (row) => {
    const studentName = row.name || row.Stud_Name || 'Student';
    const academicYear = el.academicYear?.value || '';
    const classLabel = [row.course, row.section].filter(Boolean).join(' - ') || 'your class';
    const feeLabel = getReminderFeeLabel(row);
    const balance = formatCurrency(getRowBalance(row));
    const paid = formatCurrency(getRowPaid(row));
    return [
        `Dear Parent, fee reminder for ${studentName} (${classLabel}).`,
        `Academic Year: ${academicYear || 'Current'}.`,
        `Fee Head: ${feeLabel}.`,
        `Paid: ${paid}. Balance Due: ${balance}.`,
        'Please clear the pending dues or contact the institute office if already paid.'
    ].join(' ');
};

const buildQueueRecipients = (rows) => rows.map((row) => {
    const balance = getRowBalance(row);
    const studentName = row.name || row.Stud_Name || 'Student';
    const feeLabel = getReminderFeeLabel(row);
    return {
        stud_id: String(row.id || row.Stud_ID || ''),
        stud_name: studentName,
        course: row.course || row.Course || '',
        section: row.section || row.Section || '',
        exam_name: '',
        recipient_name: `Parent of ${studentName}`,
        recipient_role: 'parent',
        parent_username: '',
        mobile_number: String(row.mobile || row.MobileNumber || '').trim(),
        email: String(row.email || row.Email || '').trim(),
        subject: `Fee Reminder - ${studentName}`,
        message: buildFeeReminderMessage(row),
        info_note: `FeeReports queue | ${feeLabel} | Balance ${formatCurrency(balance)}`,
        attachment_json: JSON.stringify({
            source: 'FeeReports',
            academic_year: el.academicYear?.value || '',
            report_type: getCurrentReportType(),
            fee_type: feeLabel,
            paid_amount: getRowPaid(row),
            balance_amount: balance,
        }),
    };
});

const confirmReminderDataQuality = (rows) => {
    const counts = getDataQualityCounts(rows);
    const issues = [
        counts.missingMobile ? `${counts.missingMobile} selected row(s) missing mobile number` : '',
        counts.duplicateStudents ? `${counts.duplicateStudents} duplicate student/admission row(s)` : '',
        counts.missingClass ? `${counts.missingClass} selected row(s) without class mapping` : '',
    ].filter(Boolean);

    if (!issues.length) return true;

    updateDataQualityPanel(rows);
    const message = [
        'Data quality alerts before sending reminders:',
        ...issues.map((issue) => `- ${issue}`),
        '',
        'Continue and queue reminders for valid rows?'
    ].join('\n');
    return window.confirm(message);
};

const queueFeeReminders = async (channel, button) => {
    const rows = requireSelectedRows(`queue ${channel} fee reminders`);
    if (!rows) return;

    const dueRows = rows.filter((row) => getRowBalance(row) > 0);
    if (!dueRows.length) {
        showToast('Selected records do not have pending fee balance to remind.', 'warning');
        return;
    }

    if (!confirmReminderDataQuality(dueRows)) {
        showToast('Reminder queue cancelled. Fix data alerts or select fewer rows.', 'warning');
        return;
    }

    const recipients = buildQueueRecipients(dueRows);
    const missingTargetCount = recipients.filter((recipient) => {
        if (channel === 'email') return !recipient.email;
        return !recipient.mobile_number;
    }).length;

    const academicYear = el.academicYear?.value || '';
    const payload = {
        campaign_type: 'fee_reminder',
        audience: 'parent',
        channel,
        delivery_channels: [channel],
        subject: `Fee Reminder${academicYear ? ` - ${academicYear}` : ''}`,
        message: 'Personalized fee reminder generated from Fee Reports. See each queue row for the student-specific balance.',
        status: 'waiting',
        workspace_mode: 'fee_reports',
        source_type: 'fee_reports',
        source_ref: `${academicYear || 'current'}:${getCurrentReportType()}:${el.feeType?.value || 'ALL'}`,
        recipients,
    };

    const originalText = button?.textContent || '';
    try {
        if (button) {
            button.disabled = true;
            button.textContent = 'Adding to Queue...';
        }
        const result = await apiClient.post('/mega-communication/queue', payload);
        const warning = missingTargetCount
            ? ` ${missingTargetCount} row(s) have missing ${channel === 'email' ? 'email' : 'mobile'} and can be fixed in Message Queue.`
            : '';
        showToast(`${result.message || `Queued ${recipients.length} reminder(s).`} Open Message Queue to process.${warning}`, missingTargetCount ? 'warning' : 'success');
    } catch (error) {
        console.error('Fee reminder queue failed', error);
        showToast(error.message || 'Failed to add reminders to Message Queue.', 'error');
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = originalText;
        }
    }
};

const getExportRows = () => {
    if (!gridApi) return [];
    const rows = [];
    gridApi.forEachNodeAfterFilterAndSort((node) => {
        rows.push(node.data || {});
    });
    return rows;
};

const getExportColumns = () => {
    if (!gridApi) return [];
    return (gridApi.getColumns?.() || [])
        .map((col) => col.getColDef())
        .filter((colDef) => colDef && colDef.field && !colDef.hide)
        .map((colDef) => ({
            field: colDef.field,
            headerName: colDef.headerName || colDef.field,
            valueFormatter: colDef.valueFormatter,
        }));
};

const getCellExportValue = (column, row) => {
    const rawValue = row?.[column.field];
    if (typeof column.valueFormatter === 'function') {
        try {
            return column.valueFormatter({ value: rawValue, data: row });
        } catch (_) {
            return rawValue ?? '';
        }
    }
    return rawValue ?? '';
};

const buildExportMatrix = () => {
    const columns = getExportColumns();
    const rows = getExportRows();
    return {
        columns,
        rows,
        headerRow: columns.map((column) => column.headerName),
        bodyRows: rows.map((row) => columns.map((column) => getCellExportValue(column, row))),
    };
};

const exportExcel = () => {
    const XLSX = window.XLSX;
    if (!XLSX) {
        showToast('Excel export library not loaded.', 'error');
        return;
    }
    const { columns, rows } = buildExportMatrix();
    if (!rows.length) {
        showToast('No report data to export.', 'warning');
        return;
    }
    const exportRows = rows.map((row) => {
        const out = {};
        columns.forEach((column) => {
            out[column.headerName] = getCellExportValue(column, row);
        });
        return out;
    });
    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Fees Report');
    XLSX.writeFile(workbook, 'fees_report.xlsx');
    showToast('Excel export ready.');
};

const exportPdf = () => {
    const jsPDF = window.jspdf?.jsPDF;
    if (!jsPDF) {
        showToast('PDF export library not loaded.', 'error');
        return;
    }
    const { headerRow, bodyRows } = buildExportMatrix();
    if (!bodyRows.length) {
        showToast('No report data to export.', 'warning');
        return;
    }

    try {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
        const tableOptions = {
            head: [headerRow],
            body: bodyRows,
            startY: 70,
            styles: { fontSize: 8, cellPadding: 4 },
            headStyles: { fillColor: [37, 99, 235] },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            margin: { left: 24, right: 24 },
        };
        const runAutoTable = doc.autoTable || window.jspdf?.autoTable || window.autoTable;

        doc.setFontSize(14);
        doc.text('Fees Report', 40, 36);
        doc.setFontSize(9);
        doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 54);

        if (typeof doc.autoTable === 'function') {
            doc.autoTable(tableOptions);
        } else if (typeof runAutoTable === 'function') {
            runAutoTable(doc, tableOptions);
        } else {
            showToast('PDF table export library not loaded.', 'error');
            return;
        }

        doc.save('fees_report.pdf');
        showToast('PDF export ready.');
    } catch (error) {
        console.error('PDF export failed:', error);
        showToast('PDF export failed. Please try again.', 'error');
    }
};

// Toggle for amount range inputs
el.condition.addEventListener('change', () => {
    if (el.condition.value === 'In Between') {
        el.maxAmountGroup.style.display = 'flex';
    } else {
        el.maxAmountGroup.style.display = 'none';
    }
});

// Helper to populate select elements correctly
const populateSelect = (element, items = [], includeAll = false) => {
    if (!element) return;
    const list = Array.isArray(items) ? items.filter((item) => item !== null && item !== undefined && String(item).trim() !== '') : [];
    element.innerHTML = '';
    if (includeAll) element.innerHTML += `<option value="ALL">ALL</option>`;

    // Default to a blank selection if no "ALL" option but we have items
    if (!includeAll && list.length > 0) {
        // Optional: element.innerHTML += `<option value="" disabled selected>Select...</option>`;
    }

    list.forEach(item => {
        const safeItem = escapeAttribute(item);
        element.innerHTML += `<option value="${safeItem}">${safeItem}</option>`;
    });
};

const syncCourseFilterState = () => {
    const enabled = !!el.useCourseFilter?.checked;
    if (el.course) el.course.disabled = !enabled;
    if (el.section) el.section.disabled = !enabled || !el.course.value;
    if (!enabled) {
        if (el.section) el.section.value = 'ALL';
    }
};

const syncDateFilterState = () => {
    const enabled = activeReportTab === 'collection';
    if (el.fromDate) el.fromDate.disabled = !enabled;
    if (el.toDate) el.toDate.disabled = !enabled;
    if (el.dateRangeRow) el.dateRangeRow.classList.toggle('is-disabled', !enabled);
};

const getDateFilterParams = () => {
    if (activeReportTab !== 'collection') {
        return { apply_dates: 0, from_date: '', to_date: '' };
    }

    const fromValue = el.fromDate?.value || '';
    const toValue = el.toDate?.value || '';
    if (!fromValue || !toValue) {
        throw new Error('Please select both from and to dates, or turn off date filtering.');
    }

    const fromDate = new Date(fromValue);
    const toDate = new Date(toValue);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        throw new Error('Please enter valid collection dates.');
    }
    if (fromDate > toDate) {
        throw new Error('From date cannot be later than to date.');
    }

    return { apply_dates: 1, from_date: fromValue, to_date: toValue };
};

const getAdvancedFilterParams = () => {
    const balanceMin = el.balanceMin?.value?.trim() || '';
    const balanceMax = el.balanceMax?.value?.trim() || '';

    if (balanceMin && balanceMax && Number(balanceMin) > Number(balanceMax)) {
        throw new Error('Balance Min cannot be greater than Balance Max.');
    }

    return {
        receipt_no: activeReportTab === 'receipt' ? (el.receiptSearch?.value?.trim() || '') : '',
        seat_type: el.seatTypeFilter?.value || 'ALL',
        payment_mode: el.paymentModeFilter?.value || 'ALL',
        concession_filter: el.concessionFilter?.value || 'ALL',
        transport_only: el.transportOnly?.checked ? 1 : 0,
        balance_min: balanceMin,
        balance_max: balanceMax,
    };
};

const hasAdvancedFilters = (params) => Boolean(
    params.receipt_no
    || (params.seat_type && params.seat_type !== 'ALL')
    || (params.payment_mode && params.payment_mode !== 'ALL')
    || (params.concession_filter && params.concession_filter !== 'ALL')
    || Number(params.transport_only) === 1
    || params.balance_min
    || params.balance_max
);

// Dependent logic bindings
el.course.addEventListener('change', () => {
    if (!el.useCourseFilter?.checked) return;
    loadDependentFilters();
});

el.academicYear.addEventListener('change', () => {
    if (el.useCourseFilter?.checked) {
        loadDependentFilters();
    } else {
        loadInstituteFeeTypes();
    }
});


const getConditionAmountMeta = (conditionField = 'paid') => {
    const showUnpaid = conditionField === 'unpaid';
    return {
        field: showUnpaid ? 'remaining' : 'paidAmount',
        headerName: showUnpaid ? 'Unpaid (Balance)' : 'Paid',
        allInOneField: showUnpaid ? 'grandRemaining' : 'grandTotalPaid',
        allInOneHeaderName: showUnpaid ? 'TOTAL UNPAID (BALANCE)' : 'TOTAL PAID',
        color: showUnpaid ? '#f87171' : '#4ade80',
    };
};

const getStandardColDefs = ({
    includeTransactionColumns = false,
    conditionField = 'paid',
    showPaidAndUnpaid = false,
} = {}) => {
    const conditionAmount = getConditionAmountMeta(conditionField);
    const amountColumns = showPaidAndUnpaid
        ? [
            { field: 'paidAmount', headerName: 'Paid', valueFormatter: params => formatCurrency(params.value), cellStyle: { color: '#4ade80' }, ...amountCell },
            { field: 'remaining', headerName: 'Unpaid Fee', valueFormatter: params => formatCurrency(params.value), cellStyle: { color: '#f87171' }, ...amountCell },
        ]
        : [
            { field: conditionAmount.field, headerName: conditionAmount.headerName, valueFormatter: params => formatCurrency(params.value), cellStyle: { color: conditionAmount.color }, ...amountCell },
        ];
    const columns = [
        {
            colId: 'selectionSpacer',
            headerName: '',
            width: 54,
            minWidth: 54,
            maxWidth: 54,
            pinned: 'left',
            sortable: false,
            filter: false,
            resizable: false,
        },
        { field: 'id', headerName: 'ID', width: 90 },
        { field: 'name', headerName: 'Student Name', width: 180, filter: true },
        { field: 'course', headerName: 'Class/Course', width: 120 },
        { field: 'section', headerName: 'Section', width: 90 },
        { field: 'feeType', headerName: 'Fee Type', width: 130, filter: true },
        ...amountColumns,
        { field: 'concessionAmount', headerName: 'Concession', valueFormatter: params => formatCurrency(params.value || 0), width: 130, ...amountCell },
        { field: 'total', headerName: 'Req Total', valueFormatter: params => formatCurrency(params.value), ...amountCell },
        { field: 'seatType', headerName: 'Seat', width: 100 },
        { field: 'mobile', headerName: 'Mobile', width: 120 },
        { field: 'email', headerName: 'Email', width: 190, filter: true },
        { field: 'lastReceiptNo', headerName: 'Receipt No', width: 130, filter: true },
        { field: 'paymentMode', headerName: 'Payment Mode', width: 135, filter: true },
        { field: 'ackNumber', headerName: 'Ack / UTR', width: 145, filter: true }
    ];
    if (includeTransactionColumns) {
        const seatColumnIndex = columns.findIndex(column => column.field === 'seatType');
        columns.splice(seatColumnIndex, 0,
            { field: 'transactionDate', headerName: 'Fee Txn Date', width: 130, filter: true },
            { field: 'transactionTime', headerName: 'Fee Txn Time', width: 120, filter: true }
        );
    }
    return columns;
};

const setGridColumnDefs = (columnDefs) => {
    gridApi.setGridOption('columnDefs', columnDefs);
    gridApi.applyColumnState({
        state: columnDefs
            .map(column => column.colId || column.field)
            .filter(Boolean)
            .map(colId => ({ colId })),
        applyOrder: true,
    });
};

const initGrid = () => {
    if (!window.agGrid?.createGrid) {
        const message = 'AG Grid library is not loaded. Please upload frontend/vendor/js/ag-grid-community.min.js to the server.';
        console.error(message);
        if (el.errorBox) {
            el.errorBox.style.display = 'block';
            el.errorBox.innerHTML = `<strong>Grid library missing:</strong> ${message}`;
        }
        return;
    }
    const gridDiv = document.querySelector('#myGrid');
    const gridOptions = {
        theme: "legacy",
        columnDefs: getStandardColDefs(),
        rowData: [],
        defaultColDef: { sortable: true, resizable: true, flex: 1, minWidth: 100 },
        animateRows: true,
        rowSelection: {
            mode: 'multiRow',
            checkboxes: true,
            headerCheckbox: true,
            selectAll: 'filtered',
            enableClickSelection: false,
        },
        pagination: true,
        paginationPageSize: 100,
        loadingOverlayComponent: undefined,
        overlayLoadingTemplate: `
            <div class="erp-grid-loading">
                <span class="spinner-inline"></span>
                <strong>Loading fee data...</strong>
                <span class="erp-loading-skeleton"></span>
                <span class="erp-loading-skeleton"></span>
            </div>
        `,
        overlayNoRowsTemplate: `
            <div class="erp-grid-empty">
                <i class="ph ph-tray" aria-hidden="true"></i>
                <strong>No records found</strong>
                <span>Try changing the filters and generate the report again.</span>
            </div>
        `,
        onFilterChanged: updateGridTitle,
        onRowDataUpdated: updateGridTitle,
    };
    gridApi = window.agGrid.createGrid(gridDiv, gridOptions);
    updateGridTitle();
};

const buildPinnedTotalRow = (rows, reportType) => {
    const totals = rows.reduce((acc, row) => {
        if (reportType === 'AllInOneRow') {
            acc.grandTotalPaid += Number(row.grandTotalPaid) || 0;
            acc.grandRemaining += Number(row.grandRemaining) || 0;
        } else {
            acc.paidAmount += Number(row.paidAmount) || 0;
            acc.remaining += Number(row.remaining) || 0;
            acc.concessionAmount += Number(row.concessionAmount) || 0;
            acc.total += Number(row.total) || 0;
        }
        return acc;
    }, {
        paidAmount: 0,
        remaining: 0,
        concessionAmount: 0,
        total: 0,
        grandTotalPaid: 0,
        grandRemaining: 0,
    });

    if (reportType === 'AllInOneRow') {
        return {
            name: 'Total',
            grandTotalPaid: totals.grandTotalPaid,
            grandRemaining: totals.grandRemaining,
        };
    }

    return {
        name: 'Total',
        paidAmount: totals.paidAmount,
        remaining: totals.remaining,
        concessionAmount: totals.concessionAmount,
        total: totals.total,
    };
};

const loadInitialFilters = async () => {
    try {
        const [res, currentYearPayload] = await Promise.all([
            apiClient.get(`/frmFeesReport/filters/initial`),
            apiClient.get('/admin/currentAcademicYear').catch(() => ({ data: {} })),
        ]);
        if (res?.error) {
            throw new Error(res.error);
        }

        const currentAcademicYear = currentYearPayload?.data?.AcademicYear || '';


        populateSelect(el.course, res.courses || []);
        setCurrentAcademicYearField(el.academicYear, currentAcademicYear);
        if (currentAcademicYear && el.academicYear) {
            el.academicYear.value = currentAcademicYear;
        }
        instituteFeeTypes = Array.isArray(res.fee_types) ? res.fee_types : [];
        populateSelect(el.feeType, instituteFeeTypes, true);
        syncCourseFilterState();
        syncDateFilterState();

        // Initial load of dependents
        if (el.useCourseFilter?.checked && el.course.value && el.academicYear.value) {
            await loadDependentFilters();
        }
        updateReportContext();

    } catch (error) {
        el.errorBox.style.display = 'block';
        el.errorBox.innerHTML = `<strong>Error loading base data:</strong> ${error.message}`;
    }
};

const loadDependentFilters = async () => {
    try {
        if (el.useCourseFilter && !el.useCourseFilter.checked) return;
        const course = el.course.value;
        const academic_year = el.academicYear.value;
        if (!course) return;

        const res = await apiClient.get(`/frmFeesReport/filters/dependent?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(academic_year)}`);

        populateSelect(el.section, res.sections, true);
        populateSelect(el.feeType, res.fee_types, true);
        if (el.section && el.useCourseFilter?.checked) {
            el.section.disabled = false;
        }
        updateReportContext();

    } catch (error) {
        console.error("Failed dependent filters", error);
    }
};

const loadInstituteFeeTypes = async () => {
    try {
        const previousFeeType = el.feeType?.value || 'ALL';
        const res = await apiClient.get(`/frmFeesReport/filters/dependent?course=ALL&academic_year=${encodeURIComponent(el.academicYear.value || '')}`);
        instituteFeeTypes = Array.isArray(res.fee_types) ? res.fee_types : instituteFeeTypes;
        populateSelect(el.feeType, instituteFeeTypes, true);
        if (el.feeType && Array.from(el.feeType.options).some((option) => option.value === previousFeeType)) {
            el.feeType.value = previousFeeType;
        }
        updateReportContext();
    } catch (error) {
        console.error("Failed institute fee filters", error);
    }
};

const buildFilterParams = (scopeEl) => ({
    scope: el.useCourseFilter?.checked ? scopeEl.value : 'Institute',
    course: el.useCourseFilter?.checked ? (el.course.value || "") : "ALL",
    academic_year: el.academicYear.value || "",
    section: el.useCourseFilter?.checked ? (el.section.value || "ALL") : "ALL",
    use_course_filter: el.useCourseFilter?.checked ? 1 : 0,
});

const buildReceiptFilterParams = () => ({
    scope: 'Institute',
    course: 'ALL',
    academic_year: el.academicYear.value || "",
    section: 'ALL',
    use_course_filter: 0,
});

const loadReport = async () => {
    try {
        const receiptMode = activeReportTab === 'receipt';
        const collectionMode = activeReportTab === 'collection';
        setBtnLabel(receiptMode ? 'Searching...' : collectionMode ? 'Loading...' : 'Generating...');
        el.btnLoadDetails.disabled = true;
        el.errorBox.style.display = 'none';
        if (gridApi) gridApi.showLoadingOverlay();

        const scopeEl = document.querySelector('input[name="scope"]:checked');
        const reportTypeEl = document.querySelector('input[name="reportType"]:checked');

        if (!receiptMode && !collectionMode && (!scopeEl || !reportTypeEl)) {
            throw new Error("Missing scope or report type selection.");
        }

        const filterBase = (receiptMode || collectionMode) ? buildReceiptFilterParams() : buildFilterParams(scopeEl);
        const dateParams = receiptMode ? { apply_dates: 0, from_date: '', to_date: '' } : getDateFilterParams();
        const advancedParams = (receiptMode || collectionMode)
            ? {
                receipt_no: receiptMode ? (el.receiptSearch?.value?.trim() || '') : '',
                seat_type: 'ALL',
                payment_mode: 'ALL',
                concession_filter: 'ALL',
                transport_only: 0,
                balance_min: '',
                balance_max: '',
            }
            : getAdvancedFilterParams();
        const useClientSummary = hasAdvancedFilters(advancedParams) || Number(dateParams.apply_dates) === 1;
        const reportType = (receiptMode || collectionMode) ? 'Standard' : reportTypeEl.value;
        const conditionFieldValue = (receiptMode || collectionMode) ? 'paid' : el.conditionField.value;
        const conditionValue = (receiptMode || collectionMode) ? 'ALL' : el.condition.value;
        const selectedFeeType = (receiptMode || collectionMode) ? 'ALL' : (el.feeType.value || "ALL");

        // Fire stats summary and full report in parallel
        const [summaryPayload, payload] = await Promise.all([
            useClientSummary
                ? Promise.resolve(null)
                : apiClient.get(`/frmFeesReport/summary?${new URLSearchParams({ ...filterBase, ...dateParams, fee_type: selectedFeeType }).toString()}`, { fresh: true }).catch(() => null),
            apiClient.get(`/frmFeesReport/reports?${new URLSearchParams({
                ...filterBase,
                ...dateParams,
                ...advancedParams,
                report_type: reportType,
                fee_type: selectedFeeType,
                condition: conditionValue,
                condition_field: conditionFieldValue,
                amount_min: (receiptMode || collectionMode) ? 0 : (parseFloat(el.amountMin.value) || 0),
                amount_max: (receiptMode || collectionMode) ? 0 : (parseFloat(el.amountMax.value) || 0),
                // limit=0 → return all rows for client-side grid/export
                limit: 0,
            }).toString()}`, { fresh: true }),
        ]);

        const data = payload.data || [];
        const conditionField = conditionFieldValue || 'paid';
        const conditionAmount = getConditionAmountMeta(conditionField);

        // Dynamic Column Definition Change
        if (payload.report_type === "AllInOneRow") {
            let dynCols = [
                { field: 'id', headerName: 'ID', width: 90 },
                { field: 'name', headerName: 'Student Name', width: 180, filter: true },
                { field: 'course', headerName: 'Class' },
                { field: 'section', headerName: 'Sec' }
            ];

            if (payload.fee_types) {
                payload.fee_types.forEach(ft => {
                    dynCols.push({
                        field: ft,
                        headerName: `${ft} ${conditionField === 'unpaid' ? 'Unpaid' : 'Paid'}`,
                        valueFormatter: p => formatCurrency(p.value || 0),
                        cellStyle: { color: '#cbd5e1' }
                    });
                });
            }

            dynCols.push({ field: conditionAmount.allInOneField, headerName: conditionAmount.allInOneHeaderName, valueFormatter: p => formatCurrency(p.value), cellStyle: { color: conditionAmount.color }, ...amountCell });
            dynCols.push({ field: 'concessionAmount', headerName: 'Concession', valueFormatter: p => formatCurrency(p.value || 0), ...amountCell });
            dynCols.push({ field: 'mobile', headerName: 'Mobile' });
            dynCols.push({ field: 'email', headerName: 'Email' });
            dynCols.push({ field: 'lastReceiptNo', headerName: 'Receipt No' });
            dynCols.push({ field: 'paymentMode', headerName: 'Payment Mode' });

            setGridColumnDefs(dynCols);
        } else {
            setGridColumnDefs(getStandardColDefs({
                includeTransactionColumns: payload.report_type === "Standard" && conditionField === "paid",
                conditionField,
                showPaidAndUnpaid: activeReportTab === 'filters'
                    && ['Standard', 'AllFees1', 'AllFeesTotal'].includes(payload.report_type),
            }));
        }

        gridApi.setGridOption('rowData', data);
        gridApi.setGridOption('pinnedBottomRowData', data.length ? [buildPinnedTotalRow(data, payload.report_type)] : []);
        updateGridTitle();
        updateReportIntelligence(data);

        // Stats: prefer the fast /summary response; fall back to client-side sum
        if (summaryPayload && !summaryPayload.error) {
            updateStatValues({
                students: summaryPayload.total_students ?? getUniqueStudentCount(data),
                paid: formatCurrency(summaryPayload.total_paid ?? 0),
                unpaid: formatCurrency(summaryPayload.total_remaining ?? 0),
            });
        } else {
            let totalPaid = 0;
            let totalUnpaid = 0;
            data.forEach(row => {
                if (payload.report_type === "AllInOneRow") {
                    totalPaid += row.grandTotalPaid || 0;
                    totalUnpaid += row.grandRemaining || 0;
                } else {
                    totalPaid += row.paidAmount || 0;
                    totalUnpaid += row.remaining || 0;
                }
            });
            updateStatValues({
                students: getUniqueStudentCount(data),
                paid: formatCurrency(totalPaid),
                unpaid: formatCurrency(totalUnpaid),
            });
        }

        if (data.length === 0) {
            gridApi.showNoRowsOverlay();
        }

    } catch (error) {
        console.error(error);
        el.errorBox.style.display = 'block';
        let msg = error.response?.data?.detail || error.message;
        el.errorBox.innerHTML = `<strong>Failed to load:</strong> ${msg}`;
        if (gridApi) gridApi.setGridOption('rowData', []);
        if (gridApi) gridApi.setGridOption('pinnedBottomRowData', []);
        updateGridTitle();
        updateReportIntelligence([]);
    } finally {
        setBtnLabel(activeReportTab === 'receipt' ? 'Search Receipt' : activeReportTab === 'collection' ? 'Load Transactions' : 'Generate Report');
        el.btnLoadDetails.disabled = false;
        if (gridApi) gridApi.hideOverlay();
        renderFilterChips();
        updateReportContext();
    }
};

const searchByReceiptNumber = async () => {
    const receiptNo = el.receiptSearch?.value?.trim() || '';
    if (!receiptNo) {
        showToast('Enter a receipt number first.', 'warning');
        el.receiptSearch?.focus();
        return;
    }
    await loadReport();
};

document.addEventListener('DOMContentLoaded', () => {
    setupReferenceReport();
    initGrid();
    loadFeeHeaderProfile();
    loadInitialFilters();
    syncFilterPanelState();
    startClock();
    setupDropdowns();
    setReportTab('filters');
    updateFilterBadge();

    el.reportTabs.forEach((tab) => {
        tab.addEventListener('click', () => setReportTab(tab.dataset.reportTab));
    });

    if (el.useCourseFilter) {
        el.useCourseFilter.addEventListener('change', () => {
            syncCourseFilterState();
            updateFilterBadge();
            updateReportContext();
            if (el.useCourseFilter.checked && el.course.value) {
                loadDependentFilters();
            } else {
                loadInstituteFeeTypes();
            }
        });
    }

    if (el.enableDateFilter) {
        el.enableDateFilter.addEventListener('change', () => {
            syncDateFilterState();
            updateFilterBadge();
        });
    }

    // Bind filter badge updates to all relevant filter inputs
    [
        el.academicYear, el.course, el.section, el.feeType, el.conditionField,
        el.condition, el.seatTypeFilter, el.paymentModeFilter,
        el.concessionFilter, el.balanceMin, el.balanceMax, el.receiptSearch,
        el.fromDate, el.toDate,
    ].forEach((input) => {
        if (!input) return;
        const evt = ['SELECT', 'INPUT'].includes(input.tagName) && input.type !== 'number' && input.type !== 'search'
            ? 'change'
            : 'input';
        input.addEventListener(evt, () => {
            updateFilterBadge();
            updateReportContext();
        });
    });

    [el.transportOnly].forEach((input) => {
        input?.addEventListener('change', () => {
            updateFilterBadge();
            updateReportContext();
        });
    });

    document.querySelectorAll('input[name="reportType"], input[name="scope"]').forEach((r) => {
        r.addEventListener('change', () => {
            updateFilterBadge();
            updateReportContext();
        });
    });

    el.btnLoadDetails.addEventListener('click', () => {
        if (activeReportTab === 'receipt') {
            searchByReceiptNumber();
            return;
        }
        if (activeReportTab === 'collection') {
            loadReport();
            return;
        }
        loadReport();
    });
    el.btnReceiptSearch?.addEventListener('click', searchByReceiptNumber);
    el.receiptSearch?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            searchByReceiptNumber();
        }
    });
    el.filterPanelToggle?.addEventListener('click', toggleFilterPanel);
    el.btnExportExcel?.addEventListener('click', exportExcel);
    el.btnExportPdf?.addEventListener('click', exportPdf);
    el.btnRemindSms?.addEventListener('click', () => queueFeeReminders('sms', el.btnRemindSms));
    el.btnRemindWhatsapp?.addEventListener('click', () => queueFeeReminders('whatsapp', el.btnRemindWhatsapp));
    el.btnRemindEmail?.addEventListener('click', () => queueFeeReminders('email', el.btnRemindEmail));

    if (el.btnPrint) {
        el.btnPrint.addEventListener('click', () => {
            if (gridApi) {
                gridApi.setGridOption('domLayout', 'print');
                setTimeout(() => {
                    window.print();
                    showToast('Print dialog opened for fee report.', 'success');
                    gridApi.setGridOption('domLayout', 'normal');
                }, 500);
            }
        });
    }

    if (el.themeFabToggle && el.themeFabPanel) {
        el.themeFabToggle.addEventListener('click', () => {
            el.themeFabPanel.classList.toggle('hidden');
        });

        document.addEventListener('click', (event) => {
            if (!el.themeFabPanel.contains(event.target) && !el.themeFabToggle.contains(event.target)) {
                el.themeFabPanel.classList.add('hidden');
            }
        });
    }
});

function setupReferenceReport(){
    const stats=document.querySelector('.stats-row');const filters=document.getElementById('filterPanel');
    filters.before(stats);
    const body=document.getElementById('filterPanelBody');
    const main=document.createElement('div');main.className='fr-filter-main';
    main.append(document.getElementById('filterPanelToggle'),document.querySelector('.filter-grid'));
    body.prepend(main);
    const header=document.createElement('div');header.className='fr-filter-reset';
    const reset=document.createElement('button');reset.type='button';reset.textContent='↻ Reset';reset.id='frResetFilters';header.append(reset);main.prepend(header);
    const grid=document.querySelector('.filter-grid');
    for(const id of ['academicYear','course','section','feeType','paymentModeFilter','concessionFilter','conditionField','condition','amountMin','amountMax','seatTypeFilter','balanceMin','balanceMax','transportOnly','useCourseFilter']){
        const field=document.getElementById(id);if(field)grid.append(field.closest('.input-group'));
    }
    const advanced=document.createElement('details');advanced.className='fr-extra-filters';const advancedTitle=document.createElement('summary');advancedTitle.textContent='More filters · seat type & balance';advanced.append(advancedTitle);const advancedGrid=document.createElement('div');advanced.append(advancedGrid);
    for(const id of ['seatTypeFilter','balanceMin','balanceMax'])advancedGrid.append(document.getElementById(id).closest('.input-group'));main.append(advanced);
    const actions=document.querySelector('.header-actions');actions.append(document.getElementById('btnLoadDetails'));
    document.querySelector('.report-generate-actions')?.remove();
    document.querySelector('.grid-section .grid-header').after(document.getElementById('frFilterChips'));
    const info=document.createElement('details');info.className='fr-report-insights';const summary=document.createElement('summary');summary.textContent='Report insights & data quality';info.append(summary);
    for(const id of ['gridReportIntent','reportIntelligencePanel'])info.append(document.getElementById(id));
    document.getElementById('myGrid').after(info);
    const ring=document.createElement('div');ring.id='frRateRing';ring.setAttribute('aria-hidden','true');document.getElementById('statRate').parentElement.append(ring);
    const detail=document.createElement('small');detail.id='frRateDetail';document.getElementById('statRate').after(detail);
    for(const [id,text] of [['statStudents','In selected report'],['statPaid','Total fee collected'],['statUnpaid','Pending fee balance']]){const note=document.createElement('small');note.textContent=text;document.getElementById(id).after(note);}
    document.querySelectorAll('[data-quick-action]').forEach(button=>button.addEventListener('click',()=>document.getElementById(button.dataset.quickAction).click()));
    document.getElementById('frOverviewTab').addEventListener('click',()=>{setReportTab('filters');document.querySelector('.grid-section').scrollIntoView({behavior:'smooth',block:'start'});});
    document.getElementById('frViewDues').addEventListener('click',()=>{setReportTab('filters');el.conditionField.value='unpaid';el.condition.value='Greater Than';el.amountMin.value='0';el.condition.dispatchEvent(new Event('change'));loadReport();});
    reset.addEventListener('click',()=>{
        for(const field of [el.section,el.feeType,el.paymentModeFilter,el.concessionFilter,el.seatTypeFilter,el.condition]){if([...field.options].some(o=>o.value==='ALL'))field.value='ALL';}
        el.conditionField.value='paid';el.amountMin.value='0';el.amountMax.value='0';el.balanceMin.value='';el.balanceMax.value='';el.transportOnly.checked=false;el.useCourseFilter.checked=true;
        document.querySelector('input[name=scope][value=Course]').checked=true;document.querySelector('input[name=reportType][value=Standard]').checked=true;
        syncCourseFilterState();el.condition.dispatchEvent(new Event('change'));updateFilterBadge();updateReportContext();
    });
}
