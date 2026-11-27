import { installWorkspace } from './student-performance-workspace.mjs';
const API_PROTOCOL = window.location.protocol === 'https:' ? 'https:' : 'http:';
const API_HOSTNAME = window.location.hostname || 'localhost';
const API_ORIGIN = window.location.origin && window.location.origin.startsWith('http') ? window.location.origin : '';
const IS_LOCALHOST = API_HOSTNAME === 'localhost' || API_HOSTNAME === '127.0.0.1';
const API_BASE_CANDIDATES = Array.from(new Set([
    API_ORIGIN ? `${API_ORIGIN}/api` : null,
    ...(IS_LOCALHOST ? [
        `${API_PROTOCOL}//localhost:8000/api`,
        `${API_PROTOCOL}//localhost:8001/api`,
        `${API_PROTOCOL}//localhost:8002/api`,
        `${API_PROTOCOL}//127.0.0.1:8000/api`,
        `${API_PROTOCOL}//127.0.0.1:8001/api`,
        `${API_PROTOCOL}//127.0.0.1:8002/api`,
    ] : []),
].filter(Boolean)));

function getEl(id) {
    return document.getElementById(id);
}

function showLoader() {
    getEl('loader')?.classList.remove('hidden');
}

function hideLoader() {
    getEl('loader')?.classList.add('hidden');
}

function showToast(message, isError = false) {
    const toast = getEl('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.style.backgroundColor = isError ? '#ef4444' : '#4f46e5';
    toast.classList.add('show');
    toast.style.transform = 'translateX(0)';
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => {
        toast.classList.remove('show');
        toast.style.transform = 'translateX(200%)';
    }, 3000);
}

async function fetchAPI(url, options = {}) {
    let lastError = null;

    for (const apiBase of API_BASE_CANDIDATES) {
        try {
            const response = await fetch(`${apiBase}${url}`, {
                ...options,
                credentials: 'include',
            });
            const text = await response.text();
            let data = {};
            try {
                data = text ? JSON.parse(text) : {};
            } catch {
                data = { detail: text?.trim().startsWith('<') ? `${response.status} ${response.statusText}` : text };
            }
            if (!response.ok) {
                const detail = Array.isArray(data.detail) ? data.detail.map(item => `${(item.loc || []).slice(1).join('.')}: ${item.msg}`).join('; ') : data.detail || data.message || 'API Error';
                throw new Error(detail);
            }
            return data;
        } catch (error) {
            lastError = error;
            if (!(error instanceof TypeError)) {
                throw error;
            }
        }
    }

    throw new Error(lastError?.message || 'Failed to fetch');
}

function safeNumber(value) {
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

function average(values) {
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function standardDeviation(values) {
    if (!values.length) return 0;
    const avg = average(values);
    const variance = average(values.map((value) => (value - avg) ** 2));
    return Math.sqrt(variance);
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

const TAB_ITEM_MAP = {
    radar: 0,
    bar: 1,
    marks: 2,
    line: 3,
    benchmark: 4,
    risk: 5,
    ai: 6,
};

const performanceEngine = {
    analysisStack: [],
    charts: {},
    latestModel: null,
    studentGridApi: null,
    studentRows: [],
    selectedStudent: null,

    async init() {
        showLoader();
        try {
            const data = await fetchAPI('/exams/courses');
            this.configureYears?.(data);
            const courseSelect = getEl('sp-course');
            if (courseSelect) {
                courseSelect.innerHTML = '<option value="">Select Course</option>' +
                    (data.courses || []).map((course) => `<option value="${this.escapeAttr(course)}">${this.escapeHtml(course)}</option>`).join('');
            }
            this.resetSelections();
            this.resetAnalytics(true);
        } catch (error) {
            showToast(error.message, true);
        } finally {
            hideLoader();
        }
    },

    resetSelections() {
        getEl('sp-section').innerHTML = '<option value="">Select Section</option>';
        this.renderExamSelector([]);
        this.studentRows = [];
        this.selectedStudent = null;
        if (this.studentGridApi) {
            this.studentGridApi.setGridOption('rowData', []);
        }
        const search = getEl('sp-student-search');
        if (search) search.value = '';
    },

    initStudentGrid() {
        const gridHost = getEl('sp-student-grid');
        if (!gridHost || this.studentGridApi) return;
        this.studentGridApi = agGrid.createGrid(gridHost, {
            columnDefs: [
                { field: 'Stud_ID', headerName: 'ID', width: 90, minWidth: 80 },
                { field: 'Stud_Name', headerName: 'Student Name', flex: 1.4, minWidth: 150 },
                { field: 'Gender', headerName: 'Gender', width: 100, minWidth: 90 },
                { field: 'Father_Name', headerName: 'Father Name', flex: 1.2, minWidth: 150 },
            ],
            rowData: [],
            rowSelection: { mode: 'singleRow', checkboxes: false, enableClickSelection: true },
            rowHeight: 42,
            headerHeight: 34,
            defaultColDef: { sortable: true, resizable: true },
            onRowClicked: (event) => {
                this.selectedStudent = event.data || null;
            },
            overlayNoRowsTemplate: '<span style="padding:1rem;color:#64748b;">Select section to load students.</span>',
        });

        getEl('sp-student-search')?.addEventListener('input', () => {
            const query = (getEl('sp-student-search')?.value || '').toLowerCase().trim();
            const rows = query
                ? this.studentRows.filter((student) =>
                    String(student.Stud_ID || '').toLowerCase().includes(query) ||
                    String(student.Stud_Name || '').toLowerCase().includes(query) ||
                    String(student.Gender || '').toLowerCase().includes(query) ||
                    String(student.Father_Name || '').toLowerCase().includes(query)
                )
                : this.studentRows;
            this.studentGridApi.setGridOption('rowData', rows);
        });
    },

    resetAnalytics(clearStack = false) {
        if (clearStack) {
            this.analysisStack = [];
            this.renderStack();
        }

        Object.keys(this.charts).forEach((key) => {
            if (this.charts[key]) {
                this.charts[key].destroy();
                this.charts[key] = null;
            }
        });

        const analyticsContent = getEl('analytics-content');
        if (analyticsContent) analyticsContent.style.display = 'none';
        this.latestModel = null;

        [
            ['kpi-avg', '0%'],
            ['kpi-top', '0%'],
            ['kpi-stab', '0%'],
            ['kpi-delta', '0.0'],
            ['kpi-risk', 'LOW'],
            ['kpi-pred', '+0.0%'],
            ['kpi-volatility', '0.0'],
            ['kpi-win-leader', '-'],
            ['kpi-dominant', '-'],
            ['kpi-attention', '-'],
        ].forEach(([id, value]) => {
            const element = getEl(id);
            if (element) element.innerText = value;
        });

        [
            'ai-summary-list',
            'ai-stats-list',
            'ai-recommendations',
            'peer-wins-board',
            'benchmark-summary',
            'risk-alerts',
            'momentum-signals',
            'subject-heat-head',
            'subject-heat-body',
            'marks-table-head',
            'marks-table-body',
        ].forEach((id) => {
            const element = getEl(id);
            if (element) element.innerHTML = '';
        });
    },

    renderExamSelector(exams = []) {
        const examHost = getEl('sp-exam');
        if (!examHost) return;

        if (!exams.length) {
            examHost.innerHTML = '<div class="exam-empty-state">Choose a class first to load available base exams.</div>';
            return;
        }

        examHost.innerHTML = `
            <div class="exam-toolbar">
                <span>Select one or more exams for the active student.</span>
                <div class="exam-toolbar-actions">
                    <button type="button" class="ghost-chip-btn" onclick="performanceEngine.toggleAllExams(true)">Select All</button>
                    <button type="button" class="ghost-chip-btn" onclick="performanceEngine.toggleAllExams(false)">Clear</button>
                </div>
            </div>
            <div class="exam-checkbox-grid">
                ${exams.map((exam) => `
                    <label class="exam-checkbox-card" data-exam-card="${this.escapeAttr(exam)}">
                        <input type="checkbox" value="${this.escapeAttr(exam)}" onchange="performanceEngine.syncExamSelectionState()">
                        <span class="exam-checkbox-indicator"></span>
                        <span class="exam-checkbox-label">${this.escapeHtml(exam)}</span>
                    </label>
                `).join('')}
            </div>
        `;
        this.syncExamSelectionState();
    },

    syncExamSelectionState() {
        document.querySelectorAll('[data-exam-card]').forEach((card) => {
            const checkbox = card.querySelector('input[type="checkbox"]');
            card.classList.toggle('is-selected', !!checkbox?.checked);
        });
    },

    toggleAllExams(shouldSelect) {
        const examHost = getEl('sp-exam');
        if (!examHost) return;
        examHost.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
            checkbox.checked = shouldSelect;
        });
        this.syncExamSelectionState();
    },

    async updateSections() {
        const course = getEl('sp-course').value;
        const sectionSelect = getEl('sp-section');
        this.resetAnalytics(true);

        if (!course) {
            this.resetSelections();
            return;
        }

        showLoader();
        try {
            const [sectionData, examsData] = await Promise.all([
                fetchAPI(`/exams/sections?course=${encodeURIComponent(course)}`),
                fetchAPI(`/exams/list?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getEl('sp-year')?.value || '')}`),
            ]);

            sectionSelect.innerHTML = '<option value="">Select Section</option>' +
                (sectionData.sections || []).map((section) => `<option value="${this.escapeAttr(section)}">${this.escapeHtml(section)}</option>`).join('');

            this.renderExamSelector((examsData.exams || [])
                .map((examRow) => examRow?.Exam || '')
                .filter(Boolean));
        } catch (error) {
            showToast(error.message, true);
        } finally {
            hideLoader();
        }
    },

    async updateStudents() {
        const course = getEl('sp-course').value;
        const section = getEl('sp-section').value;
        this.resetAnalytics();

        if (!course || !section) {
            this.studentRows = [];
            this.selectedStudent = null;
            this.studentGridApi?.setGridOption('rowData', []);
            return;
        }

        showLoader();
        try {
            const data = await fetchAPI(`/exams/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
            this.studentRows = data.students || [];
            this.selectedStudent = null;
            this.studentGridApi?.setGridOption('rowData', this.studentRows);
        } catch (error) {
            showToast(error.message, true);
        } finally {
            hideLoader();
        }
    },

    addStudentToStack() {
        const course = getEl('sp-course').value;
        const section = getEl('sp-section').value;
        const exams = this.getSelectedExams();
        const studId = this.selectedStudent?.Stud_ID || '';
        const studName = this.selectedStudent?.Stud_Name || '';

        if (!course || !section || !studId || !exams.length) {
            showToast('Please select class, section, student, and at least one exam before adding.', true);
            return false;
        }

        const newEntries = exams
            .filter((exam) => !this.analysisStack.some((entry) => entry.key === `${studId}_${exam}`))
            .map((exam) => ({
                key: `${studId}_${exam}`,
                studId,
                studName,
                exam,
                course,
                section,
            }));

        if (!newEntries.length) {
            showToast('These student-exam combinations are already in the analysis stack.', true);
            return false;
        }

        this.analysisStack.push(...newEntries);
        this.renderStack();
        showToast(`Added ${newEntries.length} exam${newEntries.length > 1 ? 's' : ''} to the analysis stack.`);
        return true;
    },

    async analyzeSelection() {
        const added = this.addStudentToStack();
        if (!added && !this.analysisStack.length) {
            return;
        }
        await this.analyzeStack();
    },

    removeStudentFromStack(key) {
        this.analysisStack = this.analysisStack.filter((entry) => entry.key !== key);
        this.renderStack();
        if (!this.analysisStack.length) this.resetAnalytics();
    },

    renderStack() {
        const list = getEl('stack-list');
        if (!list) return;
        if (!this.analysisStack.length) {
            list.innerHTML = '<span class="text-slate-600 text-sm italic">Add students to start comparison...</span>';
            return;
        }

        list.innerHTML = this.analysisStack.map((entry) => `
            <div class="student-chip">
                ${this.escapeHtml(entry.studName)} (${this.escapeHtml(entry.exam)})
                <button type="button" aria-label="Remove ${this.escapeAttr(entry.studName)} (${this.escapeAttr(entry.exam)}) from analysis" onclick="performanceEngine.removeStudentFromStack('${this.escapeAttr(entry.key)}')"><i class="ph ph-x-circle" aria-hidden="true"></i></button>
            </div>
        `).join('');
    },

    getSelectedExams() {
        const examHost = getEl('sp-exam');
        if (!examHost) return [];
        return Array.from(examHost.querySelectorAll('input[type="checkbox"]:checked'))
            .map((option) => option.value)
            .filter(Boolean);
    },

    switchTab(tab) {
        document.querySelectorAll('.tab-item').forEach((element) => element.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach((element) => {
            element.style.display = 'none';
        });

        const activeIndex = TAB_ITEM_MAP[tab];
        const tabItems = [...document.querySelectorAll('.tab-item')];
        if (typeof activeIndex === 'number' && tabItems[activeIndex]) {
            tabItems[activeIndex].classList.add('active');
        }

        const target = getEl(`tab-${tab}`);
        if (target) target.style.display = tab === 'ai' ? 'block' : 'grid';
    },

    async analyzeStack() {
        if (!this.analysisStack.length) {
            showToast('Add at least one student to run analysis.', true);
            return;
        }

        showLoader();
        try {
            const rawResults = await Promise.all(this.analysisStack.map(async (entry) => {
                const [singleDetail, allTrend] = await Promise.all([
                    fetchAPI(`/marks/student-analysis?course=${encodeURIComponent(entry.course)}&section=${encodeURIComponent(entry.section)}&stud_id=${encodeURIComponent(entry.studId)}&exam=${encodeURIComponent(entry.exam)}`),
                    fetchAPI(`/marks/student-all-exams?course=${encodeURIComponent(entry.course)}&section=${encodeURIComponent(entry.section)}&stud_id=${encodeURIComponent(entry.studId)}`),
                ]);
                return {
                    entry,
                    detail: this.normalizeDetail(singleDetail),
                    trend: this.normalizeTrend(allTrend?.data),
                };
            }));

            const results = rawResults.filter((result) => result.detail.papers.length > 0);
            if (!results.length) {
                this.resetAnalytics();
                showToast('No marks data found for the selected students/exams.', true);
                return;
            }

            const model = this.buildAnalysisModel(results);
            this.renderAnalysis(model);
            getEl('analytics-content').style.display = 'block';
            this.switchTab('radar');
            showToast('Deep analysis completed.');
        } catch (error) {
            this.resetAnalytics();
            showToast(error.message, true);
        } finally {
            hideLoader();
        }
    },

    normalizeDetail(detail) {
        const papers = Array.isArray(detail?.papers) ? detail.papers : [];
        const normalizedPapers = papers
            .map((paper, index) => ({
                index: paper?.index ?? index + 1,
                name: (paper?.name || `Paper ${index + 1}`).trim(),
                mark: safeNumber(paper?.mark),
                max: safeNumber(paper?.max),
                pass: safeNumber(paper?.pass),
                percentage: safeNumber(paper?.percentage),
                grade: paper?.grade || '',
                status: paper?.status || 'Pass',
            }))
            .filter((paper) => paper.name);

        const total = normalizedPapers.reduce((sum, paper) => sum + paper.mark, 0);
        const totalMax = normalizedPapers.reduce((sum, paper) => sum + paper.max, 0);
        const percentage = totalMax > 0 ? Number(((total / totalMax) * 100).toFixed(1)) : safeNumber(detail?.percentage);

        return {
            papers: normalizedPapers,
            total,
            totalMax,
            percentage,
            grade: detail?.grade || '',
        };
    },

    normalizeTrend(rows) {
        if (!Array.isArray(rows)) return [];
        return rows
            .map((row) => ({
                exam: row?.exam || '',
                percentage: safeNumber(row?.percentage),
            }))
            .filter((row) => row.exam);
    },

    buildAnalysisModel(results) {
        const colors = [
            { bg: 'rgba(99, 102, 241, 0.36)', bord: '#6366f1' },
            { bg: 'rgba(16, 185, 129, 0.36)', bord: '#10b981' },
            { bg: 'rgba(245, 158, 11, 0.36)', bord: '#f59e0b' },
            { bg: 'rgba(239, 68, 68, 0.36)', bord: '#ef4444' },
            { bg: 'rgba(139, 92, 246, 0.36)', bord: '#8b5cf6' },
            { bg: 'rgba(14, 165, 233, 0.36)', bord: '#0ea5e9' },
        ];

        const labels = [...new Set(results.flatMap((result) => result.detail.papers.map((paper) => paper.name)))];
        const subjectStats = labels.map((label) => {
            const values = results.map((result) => {
                const paper = result.detail.papers.find((item) => item.name === label);
                const raw = paper ? safeNumber(paper.mark) : null;
                const max = paper ? safeNumber(paper.max) : 0;
                const score = paper && max > 0 ? Number(((raw / max) * 100).toFixed(1)) : null;
                return {
                    student: result.entry.studName,
                    exam: result.entry.exam,
                    raw,
                    max,
                    score,
                };
            });
            const avg = average(values.filter(item => item.max > 0).map((item) => item.score));
            const maxValue = Math.max(...values.filter(item => item.max > 0).map((item) => item.score), 0);
            const minValue = Math.min(...values.filter(item => item.max > 0).map((item) => item.score));
            const leader = values.find((item) => item.score === maxValue) || values[0];
            return {
                label,
                values,
                average: Number(avg.toFixed(1)),
                max: Number(maxValue.toFixed(1)),
                min: Number(minValue.toFixed(1)),
                spread: Number((maxValue - minValue).toFixed(1)),
                leader: leader?.student || '-',
            };
        });

        const studentMetrics = results.map((result) => {
            const normalizedScores = labels.map((label) => {
                const paper = result.detail.papers.find((item) => item.name === label);
                return paper && paper.max > 0 ? Number(((paper.mark / paper.max) * 100).toFixed(1)) : null;
            });
            const trendValues = result.trend.map((row) => safeNumber(row.percentage));
            const momentum = trendValues.length >= 2 ? trendValues[trendValues.length - 1] - trendValues[0] : 0;
            const volatility = standardDeviation(trendValues.length ? trendValues : [result.detail.percentage]);
            const stability = clamp(100 - volatility * 2.4, 0, 100);
            const bestScore = Math.max(...normalizedScores.filter(x => x !== null), 0);
            const worstScore = Math.min(...normalizedScores.filter(x => x !== null), 100);
            const bestSubject = subjectStats.find((subject) => subject.values.some((value) => value.student === result.entry.studName && value.score === bestScore))?.label || labels[0] || '-';
            const worstSubject = subjectStats.find((subject) => subject.values.some((value) => value.student === result.entry.studName && value.score === worstScore))?.label || labels[0] || '-';
            return {
                key: result.entry.key,
                name: result.entry.studName,
                exam: result.entry.exam,
                percentage: safeNumber(result.detail.percentage),
                normalizedScores,
                trendValues,
                momentum: Number(momentum.toFixed(1)),
                volatility: Number(volatility.toFixed(1)),
                stability: Number(stability.toFixed(1)),
                bestSubject,
                worstSubject,
                examCount: result.trend.length,
                winCount: 0,
                detail: result.detail,
                trend: result.trend,
            };
        });

        subjectStats.forEach((subject) => {
            const topScore = Math.max(...subject.values.map((value) => value.score), 0);
            const winners = subject.values.filter((value) => value.score === topScore);
            winners.forEach((winner) => {
                const metric = studentMetrics.find((student) => student.name === winner.student);
                if (metric) metric.winCount += 1;
            });
        });

        const percentages = studentMetrics.map((metric) => metric.percentage);
        const avgPct = average(percentages);
        const topPct = Math.max(...percentages);
        const minPct = Math.min(...percentages);
        const avgDelta = average(studentMetrics.map((metric) => metric.momentum));
        const avgVolatility = average(studentMetrics.map((metric) => metric.volatility));
        const winLeader = [...studentMetrics].sort((a, b) => b.winCount - a.winCount || b.percentage - a.percentage)[0];
        const dominantSubject = [...subjectStats].sort((a, b) => b.average - a.average)[0];
        const attentionSubject = [...subjectStats].sort((a, b) => a.average - b.average)[0];

        const bandCounts = {
            excellence: studentMetrics.filter((metric) => metric.percentage >= 85).length,
            strong: studentMetrics.filter((metric) => metric.percentage >= 70 && metric.percentage < 85).length,
            developing: studentMetrics.filter((metric) => metric.percentage >= 50 && metric.percentage < 70).length,
            intervention: studentMetrics.filter((metric) => metric.percentage < 50).length,
        };

        const examLabels = [...new Set(results.flatMap((result) => result.trend.map((row) => row.exam)))];
        const groupTrend = examLabels.map((exam) => {
            const values = results.map((result) => {
                const row = result.trend.find((item) => item.exam === exam);
                return row ? safeNumber(row.percentage) : null;
            }).filter((value) => value !== null);
            return {
                exam,
                average: Number(average(values).toFixed(1)),
            };
        });

        const gapData = [...studentMetrics]
            .sort((a, b) => b.percentage - a.percentage)
            .map((metric) => ({
                name: `${metric.name} (${metric.exam})`,
                gap: Number((topPct - metric.percentage).toFixed(1)),
            }));

        return {
            results,
            colors,
            labels,
            subjectStats,
            studentMetrics,
            avgPct,
            topPct,
            minPct,
            avgDelta,
            avgVolatility,
            winLeader,
            dominantSubject,
            attentionSubject,
            bandCounts,
            groupTrend,
            gapData,
        };
    },

    renderAnalysis(model) {
        this.latestModel = model;
        const stability = clamp(100 - (model.topPct - model.minPct), 0, 100);
        getEl('kpi-avg').innerText = `${model.avgPct.toFixed(1)}%`;
        getEl('kpi-top').innerText = `${model.topPct.toFixed(1)}%`;
        getEl('kpi-stab').innerText = `${stability.toFixed(1)}%`;
        getEl('kpi-delta').innerText = model.avgDelta.toFixed(1);
        getEl('kpi-risk').innerText = model.topPct - model.minPct > 25 ? 'HIGH' : model.topPct - model.minPct > 12 ? 'MED' : 'LOW';
        getEl('kpi-pred').innerText = `${this.projectionText || 'Insufficient history'}`;
        getEl('kpi-volatility').innerText = model.avgVolatility.toFixed(1);
        getEl('kpi-win-leader').innerText = model.winLeader ? `${model.winLeader.name} (${model.winLeader.winCount})` : '-';
        getEl('kpi-dominant').innerText = model.dominantSubject?.label || '-';
        getEl('kpi-attention').innerText = model.attentionSubject?.label || '-';

        this.renderMultiRadar(model);
        this.renderMultiPolar(model);
        this.renderMultiBar(model);
        this.renderSubjectLeaderChart(model);
        this.renderMultiLine(model);
        this.renderMomentumArea(model);
        this.renderConsistencyDoughnut(model);
        this.renderGapChart(model);
        this.renderRiskScatter(model);
        this.renderSubjectVariance(model);
        this.renderSubjectHeatTable(model);
        this.renderMarksTable(model);
        this.renderPeerWinsBoard(model);
        this.renderMomentumSignals(model);
        this.renderBenchmarkSummary(model);
        this.renderRiskAlerts(model);
        this.renderDeepInsights(model);
    },

    chartToImage(canvasId) {
        const canvas = getEl(canvasId);
        if (!canvas) return '';
        try {
            return canvas.toDataURL('image/png', 1.0);
        } catch (_) {
            return '';
        }
    },

    cloneInner(id) {
        return getEl(id)?.innerHTML || '';
    },

    escapeText(value) {
        return this.escapeHtml(value).replace(/\n/g, '<br>');
    },

    async exportDetailedPdf() {
        // The installed workspace supplies the shared, paginated html2pdf report.
        showToast('Select a student and apply analysis before exporting.', true);
    },

    commonChartOptions(extra = {}) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: {
                legend: {
                    labels: { color: '#cbd5e1' },
                },
                tooltip: {
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    backgroundColor: 'rgba(15,23,42,.94)',
                    borderColor: 'rgba(148,163,184,.2)',
                    borderWidth: 1,
                },
            },
            ...extra,
        };
    },

    renderMultiRadar(model) {
        const canvas = getEl('radarChart');
        if (!canvas || !model.labels.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.radar) this.charts.radar.destroy();

        const datasets = model.studentMetrics.map((metric, index) => {
            const color = model.colors[index % model.colors.length];
            return {
                label: `${metric.name} (${metric.exam})`,
                data: metric.normalizedScores,
                backgroundColor: color.bg,
                borderColor: color.bord,
                borderWidth: 2,
                pointRadius: 3,
            };
        });

        this.charts.radar = new Chart(ctx, {
            type: 'radar',
            data: { labels: model.labels, datasets },
            options: this.commonChartOptions({
                scales: {
                    r: {
                        beginAtZero: true,
                        max: 100,
                        grid: { color: 'rgba(255,255,255,0.05)' },
                        angleLines: { color: 'rgba(255,255,255,0.08)' },
                        pointLabels: { color: '#94a3b8' },
                        ticks: { color: '#94a3b8', backdropColor: 'transparent' },
                    },
                },
            }),
        });
    },

    renderMultiPolar(model) {
        const canvas = getEl('polarChart');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.polar) this.charts.polar.destroy();

        this.charts.polar = new Chart(ctx, {
            type: 'polarArea',
            data: {
                labels: model.studentMetrics.map((metric) => `${metric.name} (${metric.exam})`),
                datasets: [{
                    data: model.studentMetrics.map((metric) => metric.percentage),
                    backgroundColor: model.studentMetrics.map((_, index) => model.colors[index % model.colors.length].bg),
                    borderColor: model.studentMetrics.map((_, index) => model.colors[index % model.colors.length].bord),
                    borderWidth: 1.5,
                }],
            },
            options: this.commonChartOptions({
                scales: {
                    r: {
                        beginAtZero: true,
                        max: 100,
                        grid: { color: 'rgba(255,255,255,0.05)' },
                        ticks: { color: '#94a3b8', backdropColor: 'transparent' },
                    },
                },
                plugins: {
                    legend: { position: 'bottom', labels: { color: '#cbd5e1' } },
                },
            }),
        });
    },

    renderMultiBar(model) {
        const canvas = getEl('compBarChart');
        if (!canvas || !model.labels.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.bar) this.charts.bar.destroy();

        const datasets = model.studentMetrics.map((metric, index) => {
            const color = model.colors[index % model.colors.length];
            return {
                label: `${metric.name} (${metric.exam})`,
                data: model.labels.map((label) => {
                    const paper = metric.detail.papers.find((item) => item.name === label);
                    return paper ? safeNumber(paper.mark) : 0;
                }),
                backgroundColor: color.bg,
                borderColor: color.bord,
                borderWidth: 1,
                borderRadius: 8,
            };
        });

        const yMax = Math.max(
            ...model.subjectStats.flatMap((subject) => subject.values.map((item) => item.max)),
            100
        );

        this.charts.bar = new Chart(ctx, {
            type: 'bar',
            data: { labels: model.labels, datasets },
            options: this.commonChartOptions({
                interaction: { mode: 'index', intersect: false },
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, suggestedMax: yMax, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderSubjectLeaderChart(model) {
        const canvas = getEl('subjectLeaderChart');
        if (!canvas || !model.subjectStats.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.subjectLeader) this.charts.subjectLeader.destroy();

        this.charts.subjectLeader = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: model.subjectStats.map((subject) => subject.label),
                datasets: [{
                    label: 'Top Subject Score %',
                    data: model.subjectStats.map((subject) => subject.max),
                    backgroundColor: model.subjectStats.map((_, index) => model.colors[index % model.colors.length].bg),
                    borderColor: model.subjectStats.map((_, index) => model.colors[index % model.colors.length].bord),
                    borderWidth: 1,
                    borderRadius: 8,
                }],
            },
            options: this.commonChartOptions({
                indexAxis: 'y',
                scales: {
                    x: { beginAtZero: true, max: 100, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderMultiLine(model) {
        const canvas = getEl('compLineChart');
        if (!canvas || !model.groupTrend.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.line) this.charts.line.destroy();

        const datasets = model.studentMetrics.map((metric, index) => {
            const color = model.colors[index % model.colors.length];
            return {
                label: `${metric.name} (${metric.exam})`,
                data: model.groupTrend.map((groupPoint) => {
                    const point = metric.trend.find((row) => row.exam === groupPoint.exam);
                    return point ? safeNumber(point.percentage) : null;
                }),
                borderColor: color.bord,
                backgroundColor: color.bg,
                tension: 0.35,
                pointRadius: 4,
                spanGaps: true,
            };
        });

        this.charts.line = new Chart(ctx, {
            type: 'line',
            data: { labels: model.groupTrend.map((item) => item.exam), datasets },
            options: this.commonChartOptions({
                interaction: { mode: 'nearest', intersect: false },
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, max: 100, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderMomentumArea(model) {
        const canvas = getEl('momentumAreaChart');
        if (!canvas || !model.groupTrend.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.momentumArea) this.charts.momentumArea.destroy();

        this.charts.momentumArea = new Chart(ctx, {
            type: 'line',
            data: {
                labels: model.groupTrend.map((item) => item.exam),
                datasets: [{
                    label: 'Group Average %',
                    data: model.groupTrend.map((item) => item.average),
                    borderColor: '#22c55e',
                    backgroundColor: 'rgba(34,197,94,.18)',
                    fill: true,
                    tension: 0.35,
                    pointRadius: 4,
                }],
            },
            options: this.commonChartOptions({
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, max: 100, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderConsistencyDoughnut(model) {
        const canvas = getEl('consistencyDoughnutChart');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.consistency) this.charts.consistency.destroy();

        this.charts.consistency = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Excellence', 'Strong', 'Developing', 'Intervention'],
                datasets: [{
                    data: [
                        model.bandCounts.excellence,
                        model.bandCounts.strong,
                        model.bandCounts.developing,
                        model.bandCounts.intervention,
                    ],
                    backgroundColor: ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444'],
                    borderWidth: 0,
                }],
            },
            options: this.commonChartOptions({
                cutout: '66%',
                plugins: {
                    legend: { position: 'bottom', labels: { color: '#cbd5e1' } },
                },
            }),
        });
    },

    renderGapChart(model) {
        const canvas = getEl('gapChart');
        if (!canvas || !model.gapData.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.gap) this.charts.gap.destroy();

        this.charts.gap = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: model.gapData.map((item) => item.name),
                datasets: [{
                    label: 'Gap To Leader %',
                    data: model.gapData.map((item) => item.gap),
                    backgroundColor: 'rgba(248,113,113,.35)',
                    borderColor: '#f87171',
                    borderWidth: 1,
                    borderRadius: 8,
                }],
            },
            options: this.commonChartOptions({
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderRiskScatter(model) {
        const canvas = getEl('riskScatterChart');
        if (!canvas || !model.studentMetrics.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.riskScatter) this.charts.riskScatter.destroy();

        this.charts.riskScatter = new Chart(ctx, {
            type: 'scatter',
            data: {
                datasets: model.studentMetrics.map((metric, index) => {
                    const color = model.colors[index % model.colors.length];
                    return {
                        label: `${metric.name} (${metric.exam})`,
                        data: [{ x: metric.percentage, y: metric.stability }],
                        backgroundColor: color.bg,
                        borderColor: color.bord,
                        pointRadius: clamp(6 + metric.volatility, 6, 18),
                    };
                }),
            },
            options: this.commonChartOptions({
                scales: {
                    x: { beginAtZero: true, max: 100, title: { display: true, text: 'Performance %', color: '#cbd5e1' }, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, max: 100, title: { display: true, text: 'Stability %', color: '#cbd5e1' }, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderSubjectVariance(model) {
        const canvas = getEl('subjectVarianceChart');
        if (!canvas || !model.subjectStats.length) return;
        const ctx = canvas.getContext('2d');
        if (this.charts.subjectVariance) this.charts.subjectVariance.destroy();

        this.charts.subjectVariance = new Chart(ctx, {
            data: {
                labels: model.subjectStats.map((subject) => subject.label),
                datasets: [
                    {
                        type: 'bar',
                        label: 'Average %',
                        data: model.subjectStats.map((subject) => subject.average),
                        backgroundColor: 'rgba(59,130,246,.34)',
                        borderColor: '#3b82f6',
                        borderWidth: 1,
                        borderRadius: 8,
                    },
                    {
                        type: 'line',
                        label: 'Spread %',
                        data: model.subjectStats.map((subject) => subject.spread),
                        borderColor: '#f59e0b',
                        backgroundColor: 'rgba(245,158,11,.2)',
                        tension: 0.25,
                        pointRadius: 4,
                    },
                ],
            },
            options: this.commonChartOptions({
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { beginAtZero: true, max: 100, ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            }),
        });
    },

    renderSubjectHeatTable(model) {
        const head = getEl('subject-heat-head');
        const body = getEl('subject-heat-body');
        if (!head || !body) return;

        head.innerHTML = `
            <tr>
                <th>Student</th>
                ${model.labels.map((label) => `<th>${this.escapeHtml(label)}</th>`).join('')}
            </tr>
        `;

        body.innerHTML = model.studentMetrics.map((metric) => `
            <tr>
                <td><strong>${this.escapeHtml(metric.name)}</strong><br><span style="color:#94a3b8">${this.escapeHtml(metric.exam)}</span></td>
                ${metric.normalizedScores.map((score) => `<td><div class="heat-cell" style="background:${this.getHeatColor(score)}">${score === null ? '—' : score.toFixed(1) + '%'}</div></td>`).join('')}
            </tr>
        `).join('');
    },

    renderMarksTable(model) {
        const head = getEl('marks-table-head');
        const body = getEl('marks-table-body');
        if (!head || !body) return;

        head.innerHTML = `
            <tr>
                <th>Student</th>
                <th>Exam</th>
                ${model.labels.map((label) => `<th>${this.escapeHtml(label)}</th>`).join('')}
                <th>Total</th>
                <th>%</th>
                <th>Grade</th>
                <th>Best Subject</th>
                <th>Attention</th>
            </tr>
        `;

        body.innerHTML = model.studentMetrics.map((metric) => {
            const marksCells = model.labels.map((label) => {
                const paper = metric.detail.papers.find((item) => item.name === label);
                if (!paper) return '<td>-</td>';
                const mark = safeNumber(paper.mark);
                const max = safeNumber(paper.max);
                const percentage = safeNumber(paper.percentage);
                const grade = paper.grade || '-';
                return `<td><strong>${mark}</strong>${max > 0 ? `/${max}` : ''}<br><small>${percentage.toFixed(1)}% | ${this.escapeHtml(grade)}</small></td>`;
            }).join('');

            return `
                <tr>
                    <td><strong>${this.escapeHtml(metric.name)}</strong></td>
                    <td>${this.escapeHtml(metric.exam)}</td>
                    ${marksCells}
                    <td><strong>${metric.detail.total}</strong>${metric.detail.totalMax > 0 ? `/${metric.detail.totalMax}` : ''}</td>
                    <td>${metric.percentage.toFixed(1)}%</td>
                    <td>${this.escapeHtml(metric.detail.grade || '-')}</td>
                    <td>${this.escapeHtml(metric.bestSubject)}</td>
                    <td>${this.escapeHtml(metric.worstSubject)}</td>
                </tr>
            `;
        }).join('');
    },

    renderPeerWinsBoard(model) {
        const board = getEl('peer-wins-board');
        if (!board) return;
        const sorted = [...model.studentMetrics].sort((a, b) => b.winCount - a.winCount || b.percentage - a.percentage);
        board.innerHTML = sorted.map((metric) => `
            <div class="mini-list-item">
                <div>
                    <strong>${this.escapeHtml(metric.name)}</strong>
                    <small>${this.escapeHtml(metric.exam)} | Best: ${this.escapeHtml(metric.bestSubject)}</small>
                </div>
                <span class="score-tag" style="background:rgba(99,102,241,.18);color:#c7d2fe">${metric.winCount} wins</span>
            </div>
        `).join('');
    },

    renderMomentumSignals(model) {
        const container = getEl('momentum-signals');
        if (!container) return;
        const sorted = [...model.studentMetrics].sort((a, b) => b.momentum - a.momentum);
        container.innerHTML = sorted.map((metric) => `
            <div class="signal-pill">
                <div>
                    <strong>${this.escapeHtml(metric.name)}</strong>
                    <div style="color:#94a3b8;font-size:.83rem">${this.escapeHtml(metric.exam)} | Stability ${metric.stability.toFixed(1)}%</div>
                </div>
                <span class="score-tag" style="background:${metric.momentum >= 0 ? 'rgba(34,197,94,.16);color:#86efac' : 'rgba(248,113,113,.16);color:#fca5a5'}">
                    ${metric.momentum >= 0 ? '+' : ''}${metric.momentum.toFixed(1)}
                </span>
            </div>
        `).join('');
    },

    renderBenchmarkSummary(model) {
        const container = getEl('benchmark-summary');
        if (!container) return;
        const items = [
            ['Excellence Band', model.bandCounts.excellence, '#22c55e', 'Students above 85%'],
            ['Strong Band', model.bandCounts.strong, '#3b82f6', 'Students between 70% and 84.9%'],
            ['Developing Band', model.bandCounts.developing, '#f59e0b', 'Students between 50% and 69.9%'],
            ['Intervention Band', model.bandCounts.intervention, '#ef4444', 'Students below 50%'],
        ];
        container.innerHTML = items.map(([label, count, color, note]) => `
            <div class="mini-list-item">
                <div>
                    <strong>${label}</strong>
                    <small>${note}</small>
                </div>
                <span class="score-tag" style="background:${color}22;color:${color}">${count}</span>
            </div>
        `).join('');
    },

    renderRiskAlerts(model) {
        const container = getEl('risk-alerts');
        if (!container) return;
        const weakestStudent = [...model.studentMetrics].sort((a, b) => a.percentage - b.percentage)[0];
        const unstableStudent = [...model.studentMetrics].sort((a, b) => a.stability - b.stability)[0];
        const widestSubject = [...model.subjectStats].sort((a, b) => b.spread - a.spread)[0];
        const bestMomentum = [...model.studentMetrics].sort((a, b) => b.momentum - a.momentum)[0];

        container.innerHTML = `
            <div class="signal-pill">
                <div>
                    <strong>Lowest Current Performance</strong>
                    <div style="color:#94a3b8;font-size:.83rem">${this.escapeHtml(weakestStudent.name)} needs closer review.</div>
                </div>
                <span class="score-tag" style="background:rgba(248,113,113,.16);color:#fca5a5">${weakestStudent.percentage.toFixed(1)}%</span>
            </div>
            <div class="signal-pill">
                <div>
                    <strong>Most Unstable Trend</strong>
                    <div style="color:#94a3b8;font-size:.83rem">${this.escapeHtml(unstableStudent.name)} has the lowest stability score.</div>
                </div>
                <span class="score-tag" style="background:rgba(249,115,22,.16);color:#fdba74">${unstableStudent.stability.toFixed(1)}%</span>
            </div>
            <div class="signal-pill">
                <div>
                    <strong>Highest Subject Spread</strong>
                    <div style="color:#94a3b8;font-size:.83rem">${this.escapeHtml(widestSubject.label)} shows the largest peer gap.</div>
                </div>
                <span class="score-tag" style="background:rgba(96,165,250,.16);color:#93c5fd">${widestSubject.spread.toFixed(1)}%</span>
            </div>
            <div class="signal-pill">
                <div>
                    <strong>Best Recovery Signal</strong>
                    <div style="color:#94a3b8;font-size:.83rem">${this.escapeHtml(bestMomentum.name)} is showing the strongest positive momentum.</div>
                </div>
                <span class="score-tag" style="background:rgba(34,197,94,.16);color:#86efac">${bestMomentum.momentum >= 0 ? '+' : ''}${bestMomentum.momentum.toFixed(1)}</span>
            </div>
        `;
    },

    renderDeepInsights(model) {
        const summary = getEl('ai-summary-list');
        const stats = getEl('ai-stats-list');
        const recommendations = getEl('ai-recommendations');
        if (!summary || !stats || !recommendations) return;

        const sorted = [...model.studentMetrics].sort((a, b) => b.percentage - a.percentage);
        const leader = sorted[0];
        const tail = sorted[sorted.length - 1];
        const mostStable = [...model.studentMetrics].sort((a, b) => b.stability - a.stability)[0];
        const mostVolatile = [...model.studentMetrics].sort((a, b) => b.volatility - a.volatility)[0];

        summary.innerHTML = `
            <div class="insight-box"><strong>Alpha Leader:</strong> ${this.escapeHtml(leader.name)} is outperforming the group average by ${(leader.percentage - model.avgPct).toFixed(1)}%.</div>
            <div class="insight-box"><strong>Performance Gap:</strong> ${this.escapeHtml(tail.name)} trails the leader by ${(leader.percentage - tail.percentage).toFixed(1)}%, so targeted remediation should begin with ${this.escapeHtml(tail.worstSubject)}.</div>
            <div class="insight-box"><strong>Dominant Subject:</strong> ${this.escapeHtml(model.dominantSubject.label)} is the strongest group competency at ${model.dominantSubject.average.toFixed(1)}% average.</div>
        `;

        stats.innerHTML = `
            <div class="insight-box"><strong>Most Stable:</strong> ${this.escapeHtml(mostStable.name)} holds the best stability score at ${mostStable.stability.toFixed(1)}%.</div>
            <div class="insight-box"><strong>Most Volatile:</strong> ${this.escapeHtml(mostVolatile.name)} shows volatility of ${mostVolatile.volatility.toFixed(1)}, suggesting exam-to-exam inconsistency.</div>
            <div class="insight-box"><strong>Highest Competitive Spread:</strong> ${this.escapeHtml(model.attentionSubject.label)} is not only the weakest average area, but also a strategic teaching opportunity.</div>
        `;

        recommendations.innerHTML = `
            <div class="insight-box"><strong>1. Intervention Group:</strong> Pull students in the intervention and developing bands for focused work on ${this.escapeHtml(model.attentionSubject.label)}.</div>
            <div class="insight-box"><strong>2. Peer Modeling:</strong> Use ${this.escapeHtml(model.winLeader?.name || 'the current leader')} as a benchmark student for guided peer examples in ${this.escapeHtml(model.dominantSubject?.label || 'strong subjects')}.</div>
            <div class="insight-box"><strong>3. Trend Coaching:</strong> Any student with low stability and negative momentum should get weekly checkpoint review instead of only exam-end correction.</div>
            <div class="insight-box"><strong>4. Instruction Strategy:</strong> High-spread subjects like ${this.escapeHtml(model.subjectStats.sort((a, b) => b.spread - a.spread)[0]?.label || '-')} need differentiated teaching, not one-speed revision.</div>
        `;
    },

    getHeatColor(score) {
        if (score >= 85) return 'linear-gradient(135deg,#bbf7d0,#4ade80)';
        if (score >= 70) return 'linear-gradient(135deg,#bfdbfe,#60a5fa)';
        if (score >= 50) return 'linear-gradient(135deg,#fde68a,#f59e0b)';
        return 'linear-gradient(135deg,#fecaca,#f87171)';
    },

    escapeHtml(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    },

    escapeAttr(value) {
        return this.escapeHtml(value);
    },
};

installWorkspace(performanceEngine, fetchAPI, showToast);
window.performanceEngine = performanceEngine;
document.addEventListener('DOMContentLoaded', () => {
    performanceEngine.initStudentGrid();
    performanceEngine.init();
});
