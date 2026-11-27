import { apiClient, logFrontendEvent, showToast } from './common/common.js';

const state = {
    routes: [],
    stops: [],
    buses: [],
    assignments: [],
    students: [],
    editingStopId: null,
    sorts: {
        routes: { key: 'Route', dir: 'asc' },
        stops: { key: 'StopOrder', dir: 'asc' },
        buses: { key: 'VIN', dir: 'asc' },
        assignments: { key: 'Course', dir: 'asc' },
    },
};

document.addEventListener('DOMContentLoaded', () => transportModule.init());

const transportModule = {
    async init() {
        try {
            this.bindEvents();
            this.bindSortHeaders();
            await this.refreshAll();
        } catch (error) {
            console.error('Transport module init failed', error);
            showToast(error.message || 'Failed to initialize transport module', 'error');
        }
    },

    bindEvents() {
        document.getElementById('btn-add-route').addEventListener('click', () => this.addRoute());
        document.getElementById('btn-add-stop').addEventListener('click', () => this.saveStop());
        document.getElementById('btn-reset-stop').addEventListener('click', () => this.resetStopForm());
        document.getElementById('btn-save-bus').addEventListener('click', () => this.saveBus());
        document.getElementById('btn-refresh-assignments').addEventListener('click', () => this.loadAssignments());
        document.getElementById('stop-route').addEventListener('change', () => this.loadStops());
        document.getElementById('assignment-course').addEventListener('change', () => {
            this.renderAssignmentSections();
            this.loadAssignments();
        });
        document.getElementById('assignment-section').addEventListener('change', () => this.loadAssignments());
        document.getElementById('assignment-query').addEventListener('keydown', (event) => {
            if (event.key === 'Enter') this.loadAssignments();
        });
    },

    bindSortHeaders() {
        document.querySelectorAll('.data-grid th[data-sort]').forEach((header) => {
            header.addEventListener('click', () => {
                const grid = header.dataset.grid;
                const key = header.dataset.sort;
                if (!grid || !key) return;
                const current = state.sorts[grid] || { key, dir: 'asc' };
                state.sorts[grid] = {
                    key,
                    dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc',
                };
                this.updateSortIndicators();
                this.renderGrid(grid);
            });
        });
        this.updateSortIndicators();
    },

    updateSortIndicators() {
        document.querySelectorAll('.data-grid th[data-sort]').forEach((header) => {
            header.classList.remove('sort-asc', 'sort-desc');
            const grid = header.dataset.grid;
            const key = header.dataset.sort;
            const current = state.sorts[grid];
            if (current && current.key === key) {
                header.classList.add(current.dir === 'asc' ? 'sort-asc' : 'sort-desc');
            }
        });
    },

    async refreshAll() {
        const results = await Promise.allSettled([
            this.loadMeta(),
            this.loadRoutes(),
            this.loadStops(),
            this.loadBuses(),
            this.loadAssignments(),
        ]);
        const failures = results.filter((item) => item.status === 'rejected');
        if (failures.length) {
            console.warn('Transport refresh completed with failures', failures);
            this.setCountsFallback();
        }
    },

    setCountsFallback() {
        ['tm-route-count', 'tm-stop-count', 'tm-bus-count', 'tm-assignment-count'].forEach((id) => {
            const node = document.getElementById(id);
            if (node && !node.textContent.trim()) node.textContent = '0';
        });
    },

    async loadMeta() {
        const res = await apiClient.get('/transport/meta');
        const data = res.data || {};
        state.students = data.students || [];
        document.getElementById('tm-route-count').textContent = data.counts?.routes ?? 0;
        document.getElementById('tm-stop-count').textContent = data.counts?.stops ?? 0;
        document.getElementById('tm-bus-count').textContent = data.counts?.buses ?? 0;
        document.getElementById('tm-assignment-count').textContent = data.counts?.assignments ?? 0;
        this.renderRouteSelectors(data.routes || []);
        this.renderAssignmentCourses();
        logFrontendEvent('transport_meta_loaded', 'Transport meta loaded', {
            routes: data.counts?.routes ?? 0,
            stops: data.counts?.stops ?? 0,
            buses: data.counts?.buses ?? 0,
            assignments: data.counts?.assignments ?? 0,
        });
    },

    async loadRoutes() {
        const res = await apiClient.get('/transport/routes');
        state.routes = res.routes || [];
        this.renderGrid('routes');
    },

    async loadStops() {
        const route = document.getElementById('stop-route').value || '';
        const res = await apiClient.get('/transport/stops');
        state.stops = res.stops || [];
        this.renderGrid('stops', { route });
    },

    async loadBuses() {
        const res = await apiClient.get('/transport/buses');
        state.buses = res.buses || [];
        this.renderGrid('buses');
    },

    async loadAssignments() {
        const query = document.getElementById('assignment-query').value.trim();
        const course = document.getElementById('assignment-course').value.trim();
        const section = document.getElementById('assignment-section').value.trim();
        const params = new URLSearchParams({ query, course, section });
        const res = await apiClient.get(`/transport/assignments?${params.toString()}`);
        state.assignments = res.assignments || [];
        this.renderGrid('assignments');
    },

    renderGrid(grid, options = {}) {
        if (grid === 'routes') {
            const rows = sortRows(state.routes, state.sorts.routes);
            document.getElementById('routes-body').innerHTML = rows.length ? rows.map((row) => `
                <tr>
                    <td>${escapeHtml(row.Route)}</td>
                    <td>${Number(row.stop_count || 0)}</td>
                    <td>${Number(row.student_count || 0)}</td>
                    <td>${Number(row.bus_count || 0)}</td>
                    <td>
                        <div class="stop-meta">
                            ${buildTimingCell(row.first_pickup_time, 'First pickup')}
                            ${buildTimingCell(row.last_drop_time, 'Last drop')}
                        </div>
                    </td>
                    <td><button class="btn btn-danger" onclick="transportModule.deleteRoute('${escapeJs(row.Route)}')"><i class="ph ph-trash"></i> Delete</button></td>
                </tr>
            `).join('') : `<tr><td colspan="6" class="empty-row">No routes added yet.</td></tr>`;
            return;
        }

        if (grid === 'stops') {
            const visibleStops = options.route ? state.stops.filter((row) => row.RouteNo === options.route) : state.stops;
            const rows = sortRows(visibleStops, state.sorts.stops);
            document.getElementById('stops-body').innerHTML = rows.length ? rows.map((row) => `
                <tr>
                    <td>${escapeHtml(row.RouteNo)}</td>
                    <td><span class="stop-order-badge">${Number(row.StopOrder || 0)}</span></td>
                    <td>${escapeHtml(row.Stop)}</td>
                    <td>${buildTimingCell(row.PickupTime, 'Pickup')}</td>
                    <td>${buildTimingCell(row.DropTime, 'Drop')}</td>
                    <td>${Number(row.student_count || 0)}</td>
                    <td class="inline-actions">
                        <button class="btn btn-secondary" onclick="transportModule.editStop(${Number(row.ID)})"><i class="ph ph-pencil-simple"></i> Edit</button>
                        <button class="btn btn-danger" onclick="transportModule.deleteStop(${Number(row.ID)})"><i class="ph ph-trash"></i> Delete</button>
                    </td>
                </tr>
            `).join('') : `<tr><td colspan="7" class="empty-row">No stops found for this route.</td></tr>`;
            return;
        }

        if (grid === 'buses') {
            const rows = sortRows(state.buses, state.sorts.buses);
            document.getElementById('buses-body').innerHTML = rows.length ? rows.map((row) => `
                <tr>
                    <td>${escapeHtml(row.VIN)}</td>
                    <td>${escapeHtml(row.Plate_tag)}</td>
                    <td>${escapeHtml(row.Route || '')}</td>
                    <td>${escapeHtml(row.Current_Driver || '')}${row.Mobile ? `<br><span class="subtle">${escapeHtml(row.Mobile)}</span>` : ''}</td>
                    <td>${escapeHtml(row.Capacity ?? '')}</td>
                    <td>${escapeHtml([row.Make, row.Model, row.Model_Year].filter(Boolean).join(' '))}</td>
                    <td class="inline-actions">
                        <button class="btn btn-secondary" onclick="transportModule.editBus('${escapeJs(row.VIN)}')"><i class="ph ph-pencil-simple"></i> Edit</button>
                        <button class="btn btn-danger" onclick="transportModule.deleteBus('${escapeJs(row.VIN)}')"><i class="ph ph-trash"></i> Delete</button>
                    </td>
                </tr>
            `).join('') : `<tr><td colspan="7" class="empty-row">No buses added yet.</td></tr>`;
            return;
        }

        if (grid === 'assignments') {
            const routeNames = state.routes.map((row) => row.Route);
            const rows = sortRows(state.assignments, state.sorts.assignments);
            document.getElementById('assignments-body').innerHTML = rows.length ? rows.map((row) => `
                <tr>
                    <td>${escapeHtml(row.Stud_ID)}</td>
                    <td>${escapeHtml(row.Stud_Name || '')}</td>
                    <td>${escapeHtml(row.Course || '')}</td>
                    <td>${escapeHtml(row.Section || '')}</td>
                    <td>${buildRouteSelect(`pickup-route-${escapeAttr(row.Stud_ID)}`, routeNames, row.InRouteNo)}</td>
                    <td>${buildStopSelect(`pickup-stop-${escapeAttr(row.Stud_ID)}`, row.InRouteNo, row.InStop)}</td>
                    <td>${buildRouteSelect(`drop-route-${escapeAttr(row.Stud_ID)}`, routeNames, row.OutRouteNo)}</td>
                    <td>${buildStopSelect(`drop-stop-${escapeAttr(row.Stud_ID)}`, row.OutRouteNo, row.OutStop)}</td>
                    <td class="inline-actions">
                        <button class="btn btn-primary" onclick="transportModule.saveAssignment('${escapeJs(row.Stud_ID)}')"><i class="ph ph-floppy-disk"></i> Save</button>
                        <button class="btn btn-danger" onclick="transportModule.deleteAssignment('${escapeJs(row.Stud_ID)}')"><i class="ph ph-x"></i> Clear</button>
                    </td>
                </tr>
            `).join('') : `<tr><td colspan="9" class="empty-row">No students matched the filter.</td></tr>`;

            rows.forEach((row) => {
                const pickupRoute = document.getElementById(`pickup-route-${row.Stud_ID}`);
                const dropRoute = document.getElementById(`drop-route-${row.Stud_ID}`);
                pickupRoute?.addEventListener('change', () => this.updateStopSelect(`pickup-stop-${row.Stud_ID}`, pickupRoute.value));
                dropRoute?.addEventListener('change', () => this.updateStopSelect(`drop-stop-${row.Stud_ID}`, dropRoute.value));
            });
        }
    },

    renderRouteSelectors(routes) {
        const options = ['<option value="">Select Route</option>']
            .concat(routes.map((route) => `<option value="${escapeHtml(route)}">${escapeHtml(route)}</option>`))
            .join('');
        ['stop-route', 'bus-route'].forEach((id) => {
            const select = document.getElementById(id);
            const prev = select.value;
            select.innerHTML = options;
            if (routes.includes(prev)) select.value = prev;
        });
    },

    renderAssignmentCourses() {
        const courseSelect = document.getElementById('assignment-course');
        const currentValue = courseSelect.value;
        const courses = [...new Set(state.students.map((row) => row.Course).filter(Boolean))].sort(localeSort);
        courseSelect.innerHTML = ['<option value="">All Classes</option>']
            .concat(courses.map((course) => `<option value="${escapeHtml(course)}">${escapeHtml(course)}</option>`))
            .join('');
        if (courses.includes(currentValue)) courseSelect.value = currentValue;
        this.renderAssignmentSections();
    },

    renderAssignmentSections() {
        const course = document.getElementById('assignment-course').value;
        const sectionSelect = document.getElementById('assignment-section');
        const currentValue = sectionSelect.value;
        const sections = [...new Set(
            state.students
                .filter((row) => !course || row.Course === course)
                .map((row) => row.Section)
                .filter(Boolean)
        )].sort(localeSort);
        sectionSelect.innerHTML = ['<option value="">All Sections</option>']
            .concat(sections.map((section) => `<option value="${escapeHtml(section)}">${escapeHtml(section)}</option>`))
            .join('');
        if (sections.includes(currentValue)) sectionSelect.value = currentValue;
    },

    updateStopSelect(selectId, route, selectedStop = '') {
        const select = document.getElementById(selectId);
        if (!select) return;
        const options = getStopsByRoute(route);
        select.innerHTML = ['<option value="">Select Stop</option>']
            .concat(options.map((stop) => `<option value="${escapeHtml(stop.Stop)}"${stop.Stop === selectedStop ? ' selected' : ''}>${escapeHtml(formatStopLabel(stop))}</option>`))
            .join('');
    },

    editStop(stopId) {
        const stop = state.stops.find((row) => Number(row.ID) === Number(stopId));
        if (!stop) return;
        state.editingStopId = Number(stopId);
        document.getElementById('stop-route').value = stop.RouteNo || '';
        document.getElementById('stop-order').value = stop.StopOrder || '';
        document.getElementById('stop-name').value = stop.Stop || '';
        document.getElementById('stop-pickup-time').value = normalizeTimeInput(stop.PickupTime);
        document.getElementById('stop-drop-time').value = normalizeTimeInput(stop.DropTime);
        document.getElementById('stop-form-status').textContent = `Editing stop "${stop.Stop}"`;
        document.getElementById('btn-add-stop').innerHTML = '<i class="ph ph-floppy-disk"></i> Update Stop';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    resetStopForm() {
        state.editingStopId = null;
        ['stop-order', 'stop-name', 'stop-pickup-time', 'stop-drop-time'].forEach((id) => {
            document.getElementById(id).value = '';
        });
        document.getElementById('stop-form-status').textContent = '';
        document.getElementById('btn-add-stop').innerHTML = '<i class="ph ph-plus-circle"></i> Save Stop';
    },

    editBus(vin) {
        const bus = state.buses.find((row) => row.VIN === vin);
        if (!bus) return;
        document.getElementById('bus-vin').value = bus.VIN || '';
        document.getElementById('bus-plate').value = bus.Plate_tag || '';
        document.getElementById('bus-route').value = bus.Route || '';
        document.getElementById('bus-capacity').value = bus.Capacity || '';
        document.getElementById('bus-model').value = bus.Model || '';
        document.getElementById('bus-year').value = bus.Model_Year || '';
        document.getElementById('bus-make').value = bus.Make || '';
        document.getElementById('bus-color').value = bus.Color || '';
        document.getElementById('bus-type').value = bus.Type || '';
        document.getElementById('bus-driver').value = bus.Current_Driver || '';
        document.getElementById('bus-mobile').value = bus.Mobile || '';
        document.getElementById('bus-notes').value = bus.Notes || '';
        document.getElementById('bus-form-status').textContent = `Editing ${vin}`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    async addRoute() {
        const route = document.getElementById('route-name').value.trim();
        if (!route) return showToast('Enter a route name', 'error');
        try {
            await apiClient.post('/transport/routes', { route });
            document.getElementById('route-name').value = '';
            await this.refreshAll();
        } catch (error) {
            console.error('Add route failed', error);
        }
    },

    async deleteRoute(route) {
        if (!confirm(`Delete route ${route}?`)) return;
        try {
            await apiClient.delete(`/transport/routes/${encodeURIComponent(route)}`);
            await this.refreshAll();
        } catch (error) {
            console.error('Delete route failed', error);
        }
    },

    async saveStop() {
        const payload = {
            route_no: document.getElementById('stop-route').value.trim(),
            stop_order: toNullableInt(document.getElementById('stop-order').value),
            stop: document.getElementById('stop-name').value.trim(),
            pickup_time: document.getElementById('stop-pickup-time').value.trim(),
            drop_time: document.getElementById('stop-drop-time').value.trim(),
        };

        if (!payload.route_no || !payload.stop) {
            return showToast('Select route and enter stop name', 'error');
        }

        try {
            if (state.editingStopId) {
                await apiClient.put(`/transport/stops/${state.editingStopId}`, payload);
                showToast('Stop updated successfully');
            } else {
                await apiClient.post('/transport/stops', payload);
                showToast('Stop added successfully');
            }
            this.resetStopForm();
            await this.refreshAll();
        } catch (error) {
            console.error('Save stop failed', error);
        }
    },

    async deleteStop(stopId) {
        if (!confirm('Delete this stop?')) return;
        try {
            await apiClient.delete(`/transport/stops/${stopId}`);
            if (state.editingStopId === Number(stopId)) this.resetStopForm();
            await this.refreshAll();
        } catch (error) {
            console.error('Delete stop failed', error);
        }
    },

    async saveBus() {
        const payload = {
            vin: document.getElementById('bus-vin').value.trim(),
            plate_tag: document.getElementById('bus-plate').value.trim(),
            route: document.getElementById('bus-route').value.trim(),
            capacity: toNullableInt(document.getElementById('bus-capacity').value),
            model: document.getElementById('bus-model').value.trim(),
            model_year: document.getElementById('bus-year').value.trim(),
            make: document.getElementById('bus-make').value.trim(),
            color: document.getElementById('bus-color').value.trim(),
            type: document.getElementById('bus-type').value.trim(),
            current_driver: document.getElementById('bus-driver').value.trim(),
            mobile: document.getElementById('bus-mobile').value.trim(),
            notes: document.getElementById('bus-notes').value.trim(),
        };
        if (!payload.vin) return showToast('Bus ID / VIN is required', 'error');
        try {
            await apiClient.post('/transport/buses', payload);
            this.resetBusForm();
            await this.refreshAll();
        } catch (error) {
            console.error('Save bus failed', error);
        }
    },

    async deleteBus(vin) {
        if (!confirm(`Delete bus ${vin}?`)) return;
        try {
            await apiClient.delete(`/transport/buses/${encodeURIComponent(vin)}`);
            await this.refreshAll();
        } catch (error) {
            console.error('Delete bus failed', error);
        }
    },

    resetBusForm() {
        ['bus-vin', 'bus-plate', 'bus-route', 'bus-capacity', 'bus-model', 'bus-year', 'bus-make', 'bus-color', 'bus-type', 'bus-driver', 'bus-mobile', 'bus-notes'].forEach((id) => {
            document.getElementById(id).value = '';
        });
        document.getElementById('bus-form-status').textContent = '';
    },

    async saveAssignment(studId) {
        try {
            await apiClient.post('/transport/assignments', {
                stud_id: studId,
                in_route_no: document.getElementById(`pickup-route-${studId}`)?.value || '',
                in_stop: document.getElementById(`pickup-stop-${studId}`)?.value || '',
                out_route_no: document.getElementById(`drop-route-${studId}`)?.value || '',
                out_stop: document.getElementById(`drop-stop-${studId}`)?.value || '',
            });
            showToast(`Saved transport for ${studId}`);
            await this.refreshAll();
        } catch (error) {
            console.error('Save assignment failed', error);
        }
    },

    async deleteAssignment(studId) {
        if (!confirm(`Clear transport assignment for ${studId}?`)) return;
        try {
            await apiClient.delete(`/transport/assignments/${encodeURIComponent(studId)}`);
            await this.refreshAll();
        } catch (error) {
            console.error('Delete assignment failed', error);
        }
    },
};

function getStopsByRoute(route) {
    return state.stops
        .filter((row) => row.RouteNo === route)
        .sort((a, b) => compareValues(a.StopOrder, b.StopOrder) || compareValues(a.Stop, b.Stop));
}

function buildRouteSelect(id, routes, selected) {
    return `<select id="${escapeAttr(id)}" class="add-input inline-select"><option value="">Select Route</option>${routes.map((route) => `<option value="${escapeHtml(route)}"${route === selected ? ' selected' : ''}>${escapeHtml(route)}</option>`).join('')}</select>`;
}

function buildStopSelect(id, route, selected) {
    const stops = getStopsByRoute(route);
    return `<select id="${escapeAttr(id)}" class="add-input inline-select"><option value="">Select Stop</option>${stops.map((stop) => `<option value="${escapeHtml(stop.Stop)}"${stop.Stop === selected ? ' selected' : ''}>${escapeHtml(formatStopLabel(stop))}</option>`).join('')}</select>`;
}

function buildTimingCell(value, label) {
    if (!value) return `<span class="stop-time-chip is-muted">${escapeHtml(label)}: --</span>`;
    return `<span class="stop-time-chip">${escapeHtml(label)}: ${escapeHtml(value)}</span>`;
}

function formatStopLabel(stop) {
    const pieces = [`#${Number(stop.StopOrder || 0)}`, stop.Stop || ''];
    if (stop.PickupTime) pieces.push(`PU ${stop.PickupTime}`);
    if (stop.DropTime) pieces.push(`DR ${stop.DropTime}`);
    return pieces.filter(Boolean).join(' | ');
}

function sortRows(rows, sortState) {
    const list = [...rows];
    const dir = sortState?.dir === 'desc' ? -1 : 1;
    const key = sortState?.key;
    if (!key) return list;
    return list.sort((a, b) => compareValues(a?.[key], b?.[key]) * dir);
}

function compareValues(a, b) {
    const numA = Number(a);
    const numB = Number(b);
    const bothNumeric = a !== '' && b !== '' && Number.isFinite(numA) && Number.isFinite(numB);
    if (bothNumeric) return numA - numB;
    return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
}

function localeSort(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function toNullableInt(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}

function normalizeTimeInput(value) {
    const raw = String(value || '').trim();
    return /^\d{2}:\d{2}$/.test(raw) ? raw : '';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
    return String(value ?? '').replace(/"/g, '&quot;');
}

function escapeJs(value) {
    return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

window.transportModule = transportModule;
