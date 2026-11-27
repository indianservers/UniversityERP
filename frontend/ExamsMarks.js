import { getCurrentAcademicYearCached, setCurrentAcademicYearField, apiClient, API_BASE } from './common/common.js';

function showLoader() { document.getElementById('loader').classList.remove('hidden'); }
function hideLoader() { document.getElementById('loader').classList.add('hidden'); }

function showToast(message, isError = false) {
    const t = document.getElementById('toast');
    t.textContent = message;
    t.style.backgroundColor = isError ? '#ef4444' : '#10b981';
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 3000);
}

// Global data to avoid redrawing loops
let globalCourses = [];
const academicYearSelect = document.getElementById('ex-academic-year');
const academicYearBadge = document.getElementById('ex-current-year-badge');

function getAcademicYear() {
    return academicYearSelect?.value || '';
}

document.addEventListener('DOMContentLoaded', async () => {
    setupTabs();
    await loadInitialData();
    academicYearSelect?.addEventListener('change', async () => {
        if (academicYearBadge) {
            academicYearBadge.textContent = `Current Academic Year: ${getAcademicYear() || '---'}`;
        }
        document.getElementById('me-exam-list').innerHTML = '';
        document.getElementById('me-papers-card').style.display = 'none';
        document.getElementById('mm-section').innerHTML = '<option value="">Select Section</option>';
        document.getElementById('mm-exam').innerHTML = '<option value="">Select Exam</option>';
        document.getElementById('sa-exam').innerHTML = '<option value="">Select Exam</option>';
        document.getElementById('ca-exam').innerHTML = '<option value="">Select Exam</option>';
        if (document.getElementById('me-course').value) {
            await examsEngine.loadExams(document.getElementById('me-course').value);
        }
        if (document.getElementById('mm-course').value) {
            await marksEngine.updateExams(document.getElementById('mm-course').value);
        }
        if (document.getElementById('sa-course').value) {
            await analysisEngine.updateSAExams(document.getElementById('sa-course').value);
        }
        if (document.getElementById('ca-course').value) {
            await analysisEngine.updateCAExams(document.getElementById('ca-course').value);
        }
    });

    // Attach listeners
    document.getElementById('me-course').addEventListener('change', (e) => examsEngine.loadExams(e.target.value));
    
    // Marks listeners
    const mmCourse = document.getElementById('mm-course');
    const mmSection = document.getElementById('mm-section');
    mmCourse.addEventListener('change', async (e) => {
        await marksEngine.updateSections(e.target.value);
        await marksEngine.updateExams(e.target.value);
    });

    // Analysis Listeners (Student)
    const saCourse = document.getElementById('sa-course');
    saCourse.addEventListener('change', async (e) => {
        await analysisEngine.updateSASections(e.target.value);
        await analysisEngine.updateSAExams(e.target.value);
        if(document.getElementById('sa-section').value) {
            await analysisEngine.updateSAStudents(e.target.value, document.getElementById('sa-section').value);
        }
    });

    document.getElementById('sa-section').addEventListener('change', async (e) => {
        await analysisEngine.updateSAStudents(saCourse.value, e.target.value);
    });

    // Analysis Listeners (Classwise)
    const caCourse = document.getElementById('ca-course');
    caCourse.addEventListener('change', async (e) => {
        await analysisEngine.updateCAExams(e.target.value);
        await analysisEngine.updateCASections(e.target.value);
    });
});

function setupTabs() {
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            
            tab.classList.add('active');
            document.getElementById(tab.getAttribute('data-target')).classList.add('active');

            // Quick resize for grids
            if(marksEngine.gridApi && tab.getAttribute('data-target') === 'mastering-marks') {
                 setTimeout(()=> marksEngine.gridApi.sizeColumnsToFit(), 100);
            }
        });
    });
}

async function fetchAPI(url, options = {}) {
    try {
        const method = options.method || 'GET';
        if (method === 'GET') return await apiClient.get(url);
        if (method === 'POST') return await apiClient.post(url, options.body ? JSON.parse(options.body) : {});
        if (method === 'PUT') return await apiClient.put(url, options.body ? JSON.parse(options.body) : {});
        if (method === 'DELETE') return await apiClient.delete(url);
        return await apiClient.get(url);
    } catch (e) {
        throw e;
    }
}

async function loadInitialData() {
    showLoader();
    try {
        const data = await fetchAPI('/exams/courses');
        globalCourses = data.courses || [];
        const currentAcademicYear = await getCurrentAcademicYearCached();

        if (academicYearSelect) {
            setCurrentAcademicYearField(academicYearSelect, currentAcademicYear);
        }
        if (academicYearBadge) {
            academicYearBadge.textContent = `Current Academic Year: ${currentAcademicYear || '---'}`;
        }
        
        // Populate all course dropdowns
        ['me-course', 'mm-course', 'sa-course', 'ca-course'].forEach(id => {
            const el = document.getElementById(id);
            if(el) {
                el.innerHTML = '<option value="">Select Course</option>' + globalCourses.map(c => `<option value="${c}">${c}</option>`).join('');
            }
        });

    } catch (e) {
        showToast(e.message, true);
    } finally {
        hideLoader();
    }
}


/* =========================================================
   EXAMS ENGINE (Mastering Exams)
========================================================= */
const examsEngine = {
    selectedExam: null,

    loadExams: async function(course) {
        const list = document.getElementById('me-exam-list');
        list.innerHTML = '';
        document.getElementById('me-papers-card').style.display = 'none';
        this.selectedExam = null;

        if(!course) return;

        showLoader();
        try {
            const data = await fetchAPI(`/exams/list?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            if(data.exams && data.exams.length > 0) {
                data.exams.forEach(ex => {
                    const li = document.createElement('li');
                    li.innerHTML = `<span>${ex.Exam}</span> 
                        <button class="btn btn-sm" style="color:red; background:none; border:none;" onclick="examsEngine.deleteExam('${ex.Exam}')"><i class="ph ph-trash"></i></button>`;
                    li.onclick = (e) => {
                        if(e.target.closest('button')) return; // ignore delete click
                        Array.from(list.children).forEach(c=>c.classList.remove('selected'));
                        li.classList.add('selected');
                        this.selectExam(ex.Exam);
                    };
                    list.appendChild(li);
                });
            } else {
                list.innerHTML = '<li><span style="color:#666">No exams found. Add one below.</span></li>';
            }

            // Sync Total papers for this course
            const tpData = await fetchAPI(`/exams/total-papers?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            document.getElementById('me-total-papers').value = tpData.total_papers || 1;

        } catch (e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    },

    addExam: async function() {
        const course = document.getElementById('me-course').value;
        const examName = document.getElementById('me-new-exam-name').value.trim();
        if(!course || !examName) {
            showToast('Course and Exam name required', true);
            return;
        }

        showLoader();
        try {
            await fetchAPI(`/exams/add`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({course, academic_year: getAcademicYear(), exam: examName})
            });
            document.getElementById('me-new-exam-name').value = '';
            showToast('Exam added');
            this.loadExams(course);
        } catch(e) {
            showToast(e.message, true);
        } finally {
            hideLoader();
        }
    },

    deleteExam: async function(examName) {
        if(!confirm(`Delete Exam '${examName}'? All associated marks will be lost.`)) return;
        const course = document.getElementById('me-course').value;
        
        showLoader();
        try {
            await fetchAPI(`/exams/delete?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}&exam=${encodeURIComponent(examName)}`, { method: 'DELETE' });
            showToast('Exam deleted');
            this.loadExams(course);
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    selectExam: async function(examName) {
        this.selectedExam = examName;
        const course = document.getElementById('me-course').value;
        document.getElementById('me-papers-card').style.display = 'block';
        document.getElementById('me-papers-title').innerHTML = `<i class="ph ph-table"></i> Papers for ${examName}`;

        showLoader();
        try {
            const data = await fetchAPI(`/exams/papers?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}&exam=${encodeURIComponent(examName)}`);
            const tbody = document.getElementById('me-papers-tbody');
            tbody.innerHTML = '';
            
            for(let i=1; i<=12; i++) {
                const p = data.papers.find(x => x.index === i) || {name: '', max: 0, pass: 0};
                tbody.innerHTML += `
                    <tr>
                        <td>${i}</td>
                        <td><input type="text" id="me-pname-${i}" value="${p.name}" class="form-control" /></td>
                        <td><input type="number" id="me-pmax-${i}" value="${p.max}" class="form-control" style="width:80px"/></td>
                        <td><input type="number" id="me-ppass-${i}" value="${p.pass}" class="form-control" style="width:80px"/></td>
                    </tr>
                `;
            }

            this.updatePaperVisibilty();
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    setTotalPapers: async function() {
        const course = document.getElementById('me-course').value;
        const tp = parseInt(document.getElementById('me-total-papers').value);
        if(!course) return;

        try {
            await fetchAPI(`/exams/set-total-papers`, {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({course, academic_year: getAcademicYear(), total_papers: tp})
            });
            showToast('Total papers updated');
            this.updatePaperVisibilty();
        } catch(e) { showToast(e.message, true); }
    },

    updatePaperVisibilty: function() {
        const tp = parseInt(document.getElementById('me-total-papers').value) || 12;
        const tbody = document.getElementById('me-papers-tbody');
        if(!tbody) return;
        Array.from(tbody.children).forEach((tr, index) => {
            tr.style.display = (index < tp) ? 'table-row' : 'none';
        });
    },

    savePapers: async function() { this._doSave(false); },
    savePapersToAll: async function() { this._doSave(true); },

    _doSave: async function(applyAll) {
        if(!this.selectedExam) return;
        const course = document.getElementById('me-course').value;
        const tp = parseInt(document.getElementById('me-total-papers').value) || 12;
        
        let papers = [];
        for(let i=1; i<=12; i++) {
            papers.push({
                index: i,
                name: document.getElementById(`me-pname-${i}`).value || ' ',
                max: parseInt(document.getElementById(`me-pmax-${i}`).value) || 0,
                pass_mark: parseInt(document.getElementById(`me-ppass-${i}`).value) || 0
            });
        }

        showLoader();
        try {
            await fetchAPI(`/exams/save-papers`, {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    course,
                    exam: this.selectedExam,
                    academic_year: getAcademicYear(),
                    papers,
                    apply_to_all: applyAll
                })
            });
            showToast('Papers configuration saved');
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    }
};


/* =========================================================
   MARKS ENGINE (Mastering Marks)
========================================================= */
const marksEngine = {
    gridApi: null,
    totalPapers: 12,

    updateSections: async function(course) {
        const sec = document.getElementById('mm-section');
        sec.innerHTML = '<option value="">Select Section</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/exams/sections?course=${encodeURIComponent(course)}`);
            sec.innerHTML += data.sections.map(s => `<option value="${s}">${s}</option>`).join('');
        } catch(e) { showToast(e.message, true); }
    },

    updateExams: async function(course) {
        const ex = document.getElementById('mm-exam');
        ex.innerHTML = '<option value="">Select Exam</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/exams/list?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            ex.innerHTML += data.exams.map(e => `<option value="${e.Exam}">${e.Exam}</option>`).join('');
        } catch(e) { showToast(e.message, true); }
    },

    loadMarks: async function() {
        const course = document.getElementById('mm-course').value;
        const section = document.getElementById('mm-section').value;
        const exam = document.getElementById('mm-exam').value;

        if(!course || !section || !exam) {
            showToast('Please select course, section and exam first', true);
            return;
        }

        showLoader();
        try {
            const data = await fetchAPI(`/marks/list?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&exam=${encodeURIComponent(exam)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            this.totalPapers = data.total_papers;
            this.initGrid(data.papers, data.marks);
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    provisionMarks: async function() {
        const course = document.getElementById('mm-course').value;
        const section = document.getElementById('mm-section').value;
        const exam = document.getElementById('mm-exam').value;
        if(!course || !section || !exam) return;

        showLoader();
        try {
            const res = await fetchAPI(`/marks/provision?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}&exam=${encodeURIComponent(exam)}&academic_year=${encodeURIComponent(getAcademicYear())}`, { method: 'POST' });
            showToast(`Provisioned missing rows. Inserted ${res.inserted}.`);
            await this.loadMarks();
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    saveMarks: async function() {
        if(!this.gridApi) return;
        
        let entries = [];
        this.gridApi.forEachNode(node => {
            const d = node.data;
            let md = {};
            for(let i=1; i<=this.totalPapers; i++) {
                if(d[`mark${i}`] !== undefined) {
                    md[`mark${i}`] = parseFloat(d[`mark${i}`]) || 0;
                }
            }
            if(Object.keys(md).length > 0) {
                entries.push({ id: d.id, marks: md });
            }
        });

        if(entries.length === 0) return;

        showLoader();
        try {
            await fetchAPI(`/marks/save`, {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ entries })
            });
            showToast('Marks saved successfully');
            await this.loadMarks(); // reload calc totals
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    initGrid: function(papersMeta, rowData) {
        const gridDiv = document.querySelector('#mm-grid');
        gridDiv.innerHTML = '';

        let columns = [
            { field: "stud_id", headerName: "ID", width: 100, pinned: 'left' },
            { field: "name", headerName: "Student Name", width: 220, pinned: 'left' }
        ];

        for(let i=1; i<=this.totalPapers; i++) {
            const pm = papersMeta.find(p => p.index === i);
            const header = pm && pm.name.trim() !== '' ? pm.name : `Paper ${i}`;
            const maxMsg = pm ? ` (Max: ${pm.max})` : '';

            columns.push({
                field: `mark${i}`,
                headerName: header + maxMsg,
                width: 130,
                editable: true,
                valueParser: params => Number(params.newValue)
            });
        }

        columns.push({
            headerName: "Total", valueGetter: params => params.data.total, width: 100, pinned: 'right',
            cellStyle: {'font-weight': 'bold', 'background-color': '#f8fafc'}
        });
        columns.push({
            headerName: "%", field: "percentage", width: 90, pinned: 'right',
            cellStyle: {'font-weight': 'bold', 'background-color': '#f8fafc'}
        });
        columns.push({
            headerName: "Overall Grade", field: "grade", width: 130, pinned: 'right',
            cellStyle: {'font-weight': 'bold', 'background-color': '#f8fafc', 'color': '#4338ca'}
        });
        columns.push({
            headerName: "Result", field: "result", width: 100, pinned: 'right',
            cellStyle: params => params.value === 'Fail' ? {color: 'red', fontWeight: 'bold'} : {color: '#10b981', fontWeight: 'bold'}
        });

        const gridOptions = {
            columnDefs: columns,
            rowData: rowData,
            defaultColDef: { resizable: true },
            stopEditingWhenCellsLoseFocus: true
        };

        this.gridApi = agGrid.createGrid(gridDiv, gridOptions);
    }
};

/* =========================================================
   ANALYSIS ENGINE
========================================================= */
const analysisEngine = {
    chartInstance: null,

    updateSASections: async function(course) {
        const sec = document.getElementById('sa-section');
        sec.innerHTML = '<option value="">Select Section</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/exams/sections?course=${encodeURIComponent(course)}`);
            sec.innerHTML += data.sections.map(s => `<option value="${s}">${s}</option>`).join('');
        } catch(e) {}
    },

    updateSAExams: async function(course) {
        const ex = document.getElementById('sa-exam');
        ex.innerHTML = '<option value="">Select Exam</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/marks/exams-for-course?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            ex.innerHTML += data.exams.map(e => `<option value="${e}">${e}</option>`).join('');
        } catch(e) {}
    },

    updateSAStudents: async function(course, section) {
        const st = document.getElementById('sa-student');
        st.innerHTML = '<option value="">Select Student</option>';
        if(!course || !section) return;
        try {
            const data = await fetchAPI(`/exams/students?course=${encodeURIComponent(course)}&section=${encodeURIComponent(section)}`);
            st.innerHTML += data.students.map(s => `<option value="${s.Stud_ID}">${s.Stud_Name} (${s.Stud_ID})</option>`).join('');
        } catch(e) {}
    },

    loadStudentAnalysis: async function() {
        const c = document.getElementById('sa-course').value;
        const s = document.getElementById('sa-section').value;
        const st = document.getElementById('sa-student').value;
        const ex = document.getElementById('sa-exam').value;
        if(!c || !s || !st || !ex) return;

        showLoader();
        try {
            // Detailed exam analysis
            const dData = await fetchAPI(`/marks/student-analysis?course=${encodeURIComponent(c)}&section=${encodeURIComponent(s)}&stud_id=${encodeURIComponent(st)}&exam=${encodeURIComponent(ex)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            document.getElementById('sa-results').style.display = 'grid';
            
            document.getElementById('sa-total').innerText = `${dData.total} / ${dData.total_max}`;
            document.getElementById('sa-percentage').innerText = `${dData.percentage}%`;
            document.getElementById('sa-result').innerText = dData.result;
            document.getElementById('sa-result').style.color = dData.result === 'Pass' ? '#10b981' : '#ef4444';

            const tb = document.getElementById('sa-papers-tbody');
            tb.innerHTML = '';
            dData.papers.forEach(p => {
                tb.innerHTML += `
                    <tr>
                        <td>${p.name}</td>
                        <td>${p.max}</td>
                        <td>${p.pass}</td>
                        <td><strong>${p.mark}</strong></td>
                        <td style="color:${p.status === 'Pass' ? '#10b981' : '#ef4444'}">${p.status}</td>
                    </tr>
                `;
            });

            // Trend analysis over all exams
            const aData = await fetchAPI(`/marks/student-all-exams?course=${encodeURIComponent(c)}&section=${encodeURIComponent(s)}&stud_id=${encodeURIComponent(st)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            this.renderChart(aData.data);

        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    renderChart: function(dataArray) {
        const ctx = document.getElementById('sa-chart').getContext('2d');
        if(this.chartInstance) this.chartInstance.destroy();

        if(!dataArray || dataArray.length === 0) return;

        this.chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: dataArray.map(d => d.exam),
                datasets: [{
                    label: 'Percentage (%)',
                    data: dataArray.map(d => d.percentage),
                    borderColor: '#4F46E5',
                    backgroundColor: 'rgba(79, 70, 229, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                }]
            },
            options: {
                responsive: true,
                scales: {
                    y: { beginAtZero: true, max: 100 }
                }
            }
        });
    },

    updateCAExams: async function(course) {
        const ex = document.getElementById('ca-exam');
        ex.innerHTML = '<option value="">Select Exam</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/marks/exams-for-course?course=${encodeURIComponent(course)}&academic_year=${encodeURIComponent(getAcademicYear())}`);
            ex.innerHTML += data.exams.map(e => `<option value="${e}">${e}</option>`).join('');
        } catch(e) {}
    },

    updateCASections: async function(course) {
        const sec = document.getElementById('ca-section');
        sec.innerHTML = '<option value="">ALL SECTIONS</option>';
        if(!course) return;
        try {
            const data = await fetchAPI(`/exams/sections?course=${encodeURIComponent(course)}`);
            sec.innerHTML += data.sections.map(s => `<option value="${s}">${s}</option>`).join('');
        } catch(e) {}
    },

    loadClasswiseAnalysis: async function() {
        const c = document.getElementById('ca-course').value;
        const ex = document.getElementById('ca-exam').value;
        const sec = document.getElementById('ca-section').value;
        if(!c || !ex) return;

        showLoader();
        try {
            let url = `/marks/classwise-analysis?course=${encodeURIComponent(c)}&exam=${encodeURIComponent(ex)}&academic_year=${encodeURIComponent(getAcademicYear())}`;
            if(sec) url += `&section=${encodeURIComponent(sec)}`;
            
            const data = await fetchAPI(url);
            
            document.getElementById('ca-results').style.display = 'flex';
            document.getElementById('ca-total-students').innerText = data.summary.total_students;
            document.getElementById('ca-pass-percentage').innerText = `${data.summary.pass_percentage}%`;
            document.getElementById('ca-avg-percentage').innerText = `${data.summary.avg_percentage}%`;
            document.getElementById('ca-pass').innerText = data.summary.pass_count;
            document.getElementById('ca-fail').innerText = data.summary.fail_count;

            this.initCAGrid(data.papers, data.students, data.total_papers);
        } catch(e) { showToast(e.message, true); }
        finally { hideLoader(); }
    },

    caGridApi: null,
    initCAGrid: function(papersMeta, rowData, tp) {
        const gridDiv = document.querySelector('#ca-grid');
        gridDiv.innerHTML = '';

        let columns = [
            { field: "stud_id", headerName: "ID", width: 100, pinned: 'left' },
            { field: "name", headerName: "Student Name", width: 200, pinned: 'left' },
            { field: "section", headerName: "Section", width: 100, filter: true }
        ];

        for(let i=1; i<=tp; i++) {
            const pm = papersMeta.find(p => p.index === i);
            const header = pm && pm.name.trim() !== '' ? pm.name : `Paper ${i}`;
            columns.push({
                field: `mark${i}`,
                headerName: header,
                width: 100
            });
        }

        columns.push({ field: "total", headerName: "Score", width: 100, cellStyle: {'font-weight':'bold'} });
        columns.push({ field: "percentage", headerName: "%", width: 80, cellStyle: {'font-weight':'bold'} });
        columns.push({ 
            field: "result", headerName: "Result", width: 100, pinned: 'right',
            cellStyle: params => params.value === 'Fail' ? {color: '#ef4444', fontWeight: 'bold'} : {color: '#10b981', fontWeight: 'bold'}
        });

        const gridOptions = {
            columnDefs: columns,
            rowData: rowData,
            defaultColDef: { sortable: true, filter: true, resizable: true },
            pagination: true,
            paginationPageSize: 50
        };

        this.caGridApi = agGrid.createGrid(gridDiv, gridOptions);
    }
};
