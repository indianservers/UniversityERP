import { apiClient } from './common/common.js';

document.addEventListener('DOMContentLoaded', () => aiAcademicIntelligence.init());

const aiAcademicIntelligence = {
    async init() {
        document.getElementById('ai-intel-refresh').addEventListener('click', () => this.load());
        await this.load();
    },

    async load() {
        if (this.loading) return;
        this.loading = true;
        const button = document.getElementById('ai-intel-refresh');
        button.disabled = true;
        document.getElementById('ai-error').hidden = true;
        document.querySelector('.ai-executive').setAttribute('aria-busy', 'true');
        if (!this.hasData) {
            ['ai-priorities', 'ai-roadmap', 'ai-lead-watchlist', 'ai-event-watchlist', 'ai-visitor-watchlist', 'ai-hostel-split'].forEach(id => {
                document.getElementById(id).innerHTML = '<div class="ai-skeleton" aria-label="Loading"></div>';
            });
        }
        try {
            const res = await apiClient.get('/ai-academic-intelligence/overview');
            if (!res?.data || typeof res.data !== 'object') throw new Error('Overview unavailable');
            const data = res.data || {};
            this.renderSummary(data);
            this.renderPriorities(data.priorities || []);
            this.renderRoadmap(data.roadmap || []);
            this.renderWatchlist('ai-lead-watchlist', data.lead_watchlist || [], (row) => `
                <div class="ai-record">
                    <h4>${escapeHtml(row.lead_code || row.student_name || 'Lead')}</h4>
                    <p>${escapeHtml(row.student_name || '')} | ${escapeHtml(row.class_interest || '--')} | ${escapeHtml(row.follow_up_date || '--')}</p><p>${escapeHtml(row.stage || 'Open')} · Owner: ${escapeHtml(row.assigned_to || 'Unassigned')}</p>
                </div>
            `);
            this.renderWatchlist('ai-event-watchlist', (data.upcoming_event_rows || []).filter(row => String(row.start_date || '').slice(0, 10) >= localDateKey()), (row) => `
                <div class="ai-record">
                    <h4>${escapeHtml(row.title || 'Event')}</h4>
                    <p>${escapeHtml(row.event_type || '--')} | ${escapeHtml(row.start_date || '--')} | ${escapeHtml(row.coordinator || '--')}</p><p>${escapeHtml(row.status || '')}</p>
                </div>
            `);
            this.renderWatchlist('ai-visitor-watchlist', data.visitor_watchlist || [], (row) => `
                <div class="ai-record">
                    <h4>${escapeHtml(row.visitor_name || 'Visitor')}</h4>
                    <p>${escapeHtml(row.visitor_date || '--')} | ${escapeHtml(row.purpose || '--')} | ${escapeHtml(row.person_to_meet || '--')}</p><p>${escapeHtml(row.status || '')}</p>
                </div>
            `);
            this.renderHostelSplit(data.hostel_split || []);
            this.hasData = true;
            document.querySelectorAll('.ai-loading').forEach(node => node.classList.remove('ai-loading'));
            setText('ai-updated', `Updated ${new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`);
        } catch (error) {
            const host = document.getElementById('ai-error');
            host.hidden = false;
            host.replaceChildren(document.createTextNode(this.hasData ? 'Refresh failed. Showing the last successful data. ' : 'Could not load the intelligence overview. '));
            const retry = document.createElement('button');
            retry.type = 'button'; retry.textContent = 'Retry';
            retry.addEventListener('click', () => this.load(), {once: true}); host.append(retry);
            setText('ai-updated', this.hasData ? 'Refresh failed · Previous snapshot retained' : 'Overview unavailable');
            if (!this.hasData) {
                document.querySelectorAll('.ai-skeleton').forEach(node => { node.className = 'ai-empty'; node.textContent = 'Data unavailable. Retry to load.'; });
                document.querySelectorAll('.ai-loading').forEach(node => { node.classList.remove('ai-loading'); node.textContent = '—'; });
            }
        } finally {
            this.loading = false; button.disabled = false;
            document.querySelector('.ai-executive').setAttribute('aria-busy', 'false');
        }
    },

    renderSummary(data) {
        const dashboard = data.dashboard || {};
        const counts = data.counts || {};
        setText('ai-students', formatNumber(dashboard.total_students || 0));
        setText('ai-hostlers', formatNumber(dashboard.total_hostlers || 0));
        setText('ai-fee-realized', formatCurrency(dashboard.fee_realized || 0));
        setText('ai-leads', formatNumber(counts.leads_total || 0));
        setText('ai-visitors', formatNumber(counts.visitors_today || 0));
        setText('ai-events', formatNumber(counts.upcoming_events || 0));
        setText('ai-readiness', `${formatNumber(data.readiness_score || 0)}%`);
        document.getElementById('ai-ring').style.setProperty('--score', Math.max(0, Math.min(100, Number(data.readiness_score) || 0)));
        setText('ai-readiness-breakdown', `Current inputs: ${counts.leads_total || 0} leads · ${counts.active_hostel_profiles || 0} active hostel profiles · ${counts.upcoming_events || 0} upcoming events.`);
        setText('ai-readiness-copy', `Overdue leads: ${counts.overdue_leads || 0} | Overdue event tasks: ${counts.overdue_event_tasks || 0}`);
    },

    renderPriorities(rows) {
        const routes = [
            ['AdmissionsPipeline.html', 'target'],
            ['SchoolEventPlanner.html', 'calendar-dots'],
            ['VisitorManagement.html', 'users-three'],
        ];
        document.getElementById('ai-priorities').innerHTML = rows.length ? rows.map((row, index) => {
            const [url, icon] = routes[index] || ['index.html', 'sparkle'];
            const severity = ['critical', 'high', 'medium', 'low'].includes(row.severity) ? row.severity : 'low';
            return `<a class="ai-priority" href="${url}"><div class="ai-priority-top"><i class="ph ph-${icon}"></i><h3>${escapeHtml(row.title)}</h3></div><p>${escapeHtml(row.detail)}</p><div class="ai-priority-foot"><span class="ai-pill ${severity}">${severity[0].toUpperCase() + severity.slice(1)} Priority · ${escapeHtml(row.value ?? 0)}</span><i class="ph ph-arrow-right"></i></div></a>`;
        }).join('') : emptyState('check-circle', 'No priorities available.', 'Operational priorities will appear here.');
    },

    renderRoadmap(rows) {
        const metadata = [
            ['Admissions Conversion Prediction', 'graduation-cap', 'Requires lead source quality, follow-up history, and recorded conversion outcomes. Planned output: conversion likelihood.'],
            ['Hostel Risk Detection', 'bed', 'Requires health notes, room density, and fee-plan status. Planned output: hostel risk indicators.'],
            ['Visitor Peak Forecasting', 'users-three', 'Requires historical visitor volume and the school calendar. Planned output: peak arrival windows.'],
            ['Event Staffing Recommendations', 'calendar-dots', 'Requires staffing availability, checklists, and event schedules. Planned output: staffing suggestions.'],
            ['Blended Student Support Signals', 'stack', 'Requires linked marks, attendance, and fee history. Planned output: explainable support signals.'],
        ];
        document.getElementById('ai-roadmap').innerHTML = rows.length ? rows.map((item, index) => {
            const [title, icon, requirement] = metadata[index] || ['Future intelligence layer', 'sparkle', 'Data requirements have not yet been specified.'];
            return `<details><summary><i class="ph ph-${icon}"></i><div><h3>${title}</h3><p>${escapeHtml(item)}</p></div><span class="ai-planned">Planned +</span></summary><div class="ai-roadmap-detail"><p>${requirement} This capability is not yet available.</p></div></details>`;
        }).join('') : emptyState('path', 'No roadmap items found.', 'Planned capabilities will appear here.');
    },

    renderWatchlist(hostId, rows, renderFn) {
        const metadata = {
            'ai-lead-watchlist': ['AdmissionsPipeline.html', 'clipboard-text', 'All leads are up to date.'],
            'ai-event-watchlist': ['SchoolEventPlanner.html', 'calendar-dots', 'No event records are available.'],
            'ai-visitor-watchlist': ['VisitorManagement.html', 'users-three', 'No scheduled visitor records.'],
        };
        const [url, icon, copy] = metadata[hostId];
        // The overview has no record IDs; navigate to the existing module rather than inventing record URLs.
        document.getElementById(hostId).innerHTML = rows.length ? rows.slice(0, 3).map(row => `<a href="${url}" aria-label="Open ${escapeHtml(row.student_name || row.title || row.visitor_name || 'record')} in source module">${renderFn(row)}</a>`).join('') : emptyState(icon, 'Nothing in this watchlist right now.', copy);
    },

    renderHostelSplit(rows) {
        const host = document.getElementById('ai-hostel-split');
        if (!rows.length) {
            host.innerHTML = emptyState('buildings', 'No active hostel split available yet.', 'Distribution will appear when active hostel profiles are available.');
            return;
        }
        const maxValue = Math.max(...rows.map((row) => Number(row.total || 0)), 1);
        host.innerHTML = rows.map((row) => {
            const width = Math.max(0, Math.round((Number(row.total || 0) / maxValue) * 100));
            return `
                <div class="ops-chart-row">
                    <header><span>${escapeHtml(row.hostel_name || 'Unassigned')}</span><strong>${formatNumber(row.total || 0)}</strong></header>
                    <div class="ops-chart-track"><div class="ops-chart-fill" style="width:${width}%"></div></div>
                </div>
            `;
        }).join('');
    },
};

function localDateKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function emptyState(icon, title, copy) {
    return `<div class="ai-empty"><i class="ph ph-${icon}" aria-hidden="true"></i><strong>${escapeHtml(title)}</strong>${escapeHtml(copy)}</div>`;
}

function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
}

function formatNumber(value) {
    return new Intl.NumberFormat('en-IN').format(Number(value || 0));
}

function formatCurrency(value) {
    return `Rs ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(value || 0))}`;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.aiAcademicIntelligence = aiAcademicIntelligence;
