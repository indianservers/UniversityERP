import { apiClient, showToast, API_BASE } from './common/common.js';

window.parentNotifManager = {
    parentsList: [],
    studentsList: [],
    currentRecipientType: 'all_parents',
    notifications: [],

    init: async function() {
        console.log('ParentNotificationsManager initializing...');
        console.log('API_BASE:', API_BASE);
        this.setupEventListeners();
        this.setupSectionNavigation();
        try {
            await Promise.all([
                this.loadParentsList(),
                this.loadStudentsList(),
                this.loadHistory(),
                this.loadAnalytics()
            ]);
            console.log('ParentNotificationsManager initialized successfully');
        } catch (error) {
            console.error('Error during initialization:', error);
        }
    },

    setupEventListeners: function() {
        const form = document.getElementById('composeForm');
        if (form) {
            form.addEventListener('submit', (e) => this.handleFormSubmit(e));
        }
    },

    setupSectionNavigation: function() {
        const buttons = document.querySelectorAll('.sidebar-btn');
        buttons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const section = e.currentTarget.getAttribute('data-section');
                this.showSection(section);
            });
        });
    },

    showSection: function(sectionId) {
        // Hide all sections
        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        
        // Remove active from all buttons
        document.querySelectorAll('.sidebar-btn').forEach(btn => btn.classList.remove('active'));
        
        // Show selected section
        const section = document.getElementById(sectionId);
        if (section) {
            section.classList.add('active');
        }
        
        // Mark button as active
        const activeBtn = document.querySelector(`[data-section="${sectionId}"]`);
        if (activeBtn) {
            activeBtn.classList.add('active');
        }
        
        // Refresh data if needed
        if (sectionId === 'history') {
            this.loadHistory();
        } else if (sectionId === 'analytics') {
            this.loadAnalytics();
        }
    },

    setRecipientType: function(type) {
        this.currentRecipientType = type;
        
        // Update active tab
        document.querySelectorAll('.recipient-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelector(`[data-type="${type}"]`).classList.add('active');
        
        // Update control section
        const controlDiv = document.getElementById('recipientControl');
        const controlContent = document.getElementById('controlContent');
        
        let html = '';
        
        switch(type) {
            case 'all_parents':
                controlDiv.style.display = 'none';
                break;
                
            case 'by_student':
                html = `
                    <label for="select-student">Select Student (parents of this student will receive message)</label>
                    <select id="select-student" style="width: 100%; padding: 8px; border: 1px solid #ddd; border-radius: 4px; margin-top: 8px;">
                        <option value="">Choose a student...</option>
                `;
                this.studentsList.forEach(student => {
                    html += `<option value="${student.Stud_ID}">${student.Stud_Name} (${student.Stud_ID}) - ${student.Course} ${student.Section}</option>`;
                });
                html += '</select>';
                controlContent.innerHTML = html;
                controlDiv.style.display = 'block';
                break;
                
            case 'by_username':
                html = `
                    <label for="select-parent">Select Parent</label>
                    <select id="select-parent" style="width: 100%; padding: 8px; border: 1px solid #ddd; border-radius: 4px; margin-top: 8px;">
                        <option value="">Choose a parent...</option>
                `;
                this.parentsList.forEach(parent => {
                    const name = `${parent.first_name} ${parent.last_name}`.trim() || parent.username;
                    const studentCount = parent.assigned_students.length;
                    html += `<option value="${parent.username}">${name} (${parent.username}) - ${studentCount} student(s)</option>`;
                });
                html += '</select>';
                controlContent.innerHTML = html;
                controlDiv.style.display = 'block';
                break;
        }
    },

    loadParentsList: async function() {
        try {
            const response = await apiClient.get('/admin/notifications/parent/parents-list');
            if (response.status === 'success') {
                this.parentsList = response.parents || [];
            }
        } catch (error) {
            console.error('Error loading parents list:', error);
        }
    },

    loadStudentsList: async function() {
        try {
            const response = await apiClient.get('/parent/admin/students');
            if (response.status === 'success') {
                this.studentsList = response.students || [];
            }
        } catch (error) {
            console.error('Error loading students list:', error);
        }
    },

    handleFormSubmit: async function(e) {
        e.preventDefault();
        
        const message = document.getElementById('msg-content').value.trim();
        if (!message) {
            showToast('Please enter a message', 'error');
            return;
        }
        
        if (message.length > 1000) {
            showToast('Message cannot exceed 1000 characters', 'error');
            return;
        }
        
        let recipientValue = null;
        
        if (this.currentRecipientType === 'by_student') {
            recipientValue = document.getElementById('select-student').value;
            if (!recipientValue) {
                showToast('Please select a student', 'error');
                return;
            }
        } else if (this.currentRecipientType === 'by_username') {
            recipientValue = document.getElementById('select-parent').value;
            if (!recipientValue) {
                showToast('Please select a parent', 'error');
                return;
            }
        }
        
        try {
            this.showLoading(true);
            
            const payload = {
                message: message,
                recipient_type: this.currentRecipientType,
                recipient_value: recipientValue
            };
            
            console.log('Sending payload:', payload);
            console.log('API Endpoint:', `${API_BASE}/admin/notifications/parent`);
            
            const response = await apiClient.post(
                '/admin/notifications/parent',
                payload
            );
            
            console.log('API Response:', response);
            
            if (response && response.status === 'success') {
                showToast(`Message sent successfully to ${response.recipient_count} parent(s)!`, 'success');
                document.getElementById('composeForm').reset();
                this.setRecipientType('all_parents');
                await this.loadHistory();
                await this.loadAnalytics();
            } else {
                const errorMsg = response?.message || response?.detail || 'Failed to send message';
                showToast(errorMsg, 'error');
                console.error('Error response:', response);
            }
        } catch (error) {
            console.error('Exception in handleFormSubmit:', error);
            console.error('Error stack:', error.stack);
            showToast(`Error: ${error.message || 'Failed to send message'}`, 'error');
        } finally {
            this.showLoading(false);
        }
    },

    loadHistory: async function() {
        try {
            const response = await apiClient.get('/admin/notifications/parent?limit=50');
            if (response.status === 'success') {
                this.notifications = response.notifications || [];
                this.renderHistory();
            }
        } catch (error) {
            console.error('Error loading history:', error);
            document.getElementById('historyList').innerHTML = '<p style="color: #ef4444;">Failed to load message history</p>';
        }
    },

    renderHistory: function() {
        const listContainer = document.getElementById('historyList');
        
        if (!this.notifications || this.notifications.length === 0) {
            listContainer.innerHTML = '<p style="color: #999; text-align: center; padding: 30px;">No messages sent yet.</p>';
            return;
        }
        
        let html = '<div style="display: grid; gap: 12px;">';
        
        this.notifications.forEach(notif => {
            const sentDate = new Date(notif.created_at).toLocaleString();
            const readPercent = notif.recipient_count > 0 
                ? Math.round((notif.read_count / notif.recipient_count) * 100) 
                : 0;
            const badge = this.getRecipientBadge(notif.recipient_type);
            
            html += `
                <div class="history-item">
                    <div class="history-header">
                        <div class="history-title">${this.escapeHtml(notif.message.substring(0, 100))}</div>
                        <span class="history-badge badge-${notif.recipient_type.split('_')[1] || 'all'}" style="white-space: nowrap;">
                            ${badge}
                        </span>
                    </div>
                    <div class="history-meta">
                        <span><i class="ph ph-users"></i> ${notif.recipient_count} recipients</span>
                        <span><i class="ph ph-eye"></i> ${notif.read_count || 0} read (${readPercent}%)</span>
                        <span><i class="ph ph-calendar"></i> ${sentDate}</span>
                    </div>
                    <div class="history-actions">
                        <button class="btn btn-sm btn-edit" onclick="parentNotifManager.editNotification(${notif.id})" title="Edit">
                            <i class="ph ph-pencil"></i> Edit
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="parentNotifManager.deleteNotification(${notif.id})" title="Delete">
                            <i class="ph ph-trash"></i> Delete
                        </button>
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
        listContainer.innerHTML = html;
    },

    getRecipientBadge: function(recipient_type) {
        switch(recipient_type) {
            case 'all_parents': return 'All Parents';
            case 'by_student': return 'By Student';
            case 'by_username': return 'Individual';
            default: return recipient_type;
        }
    },

    editNotification: async function(notificationId) {
        try {
            const notif = this.notifications.find(n => n.id === notificationId);
            if (!notif) return;
            
            document.getElementById('msg-content').value = notif.message;
            
            if (notif.recipient_type === 'all_parents') {
                this.setRecipientType('all_parents');
            } else if (notif.recipient_type === 'by_student') {
                this.setRecipientType('by_student');
                setTimeout(() => {
                    const select = document.getElementById('select-student');
                    if (select) select.value = notif.recipient_value || '';
                }, 100);
            } else if (notif.recipient_type === 'by_username') {
                this.setRecipientType('by_username');
                setTimeout(() => {
                    const select = document.getElementById('select-parent');
                    if (select) select.value = notif.recipient_value || '';
                }, 100);
            }
            
            this.showSection('compose');
            showToast('Updating message. Make changes and resend.', 'info');
            
        } catch (error) {
            showToast('Error loading message details', 'error');
            console.error(error);
        }
    },

    deleteNotification: async function(notificationId) {
        if (!confirm('Delete this message? This cannot be undone.')) {
            return;
        }
        
        try {
            this.showLoading(true);
            
            const response = await apiClient.delete(
                `/admin/notifications/parent/${notificationId}`
            );
            
            if (response.status === 'success') {
                showToast('Message deleted successfully', 'success');
                await this.loadHistory();
                await this.loadAnalytics();
            } else {
                showToast(response.message || 'Failed to delete message', 'error');
            }
        } catch (error) {
            showToast('Error deleting message', 'error');
            console.error(error);
        } finally {
            this.showLoading(false);
        }
    },

    loadAnalytics: async function() {
        try {
            const response = await apiClient.get('/admin/notifications/parent?limit=100');
            if (response.status === 'success') {
                this.updateAnalytics(response.notifications || []);
            }
        } catch (error) {
            console.error('Error loading analytics:', error);
        }
    },

    updateAnalytics: function(notifications) {
        let totalSent = notifications.length;
        let totalRead = 0;
        let totalRecipients = 0;
        
        notifications.forEach(notif => {
            totalRecipients += notif.recipient_count || 0;
            totalRead += notif.read_count || 0;
        });
        
        const readRate = totalRecipients > 0 ? Math.round((totalRead / totalRecipients) * 100) : 0;
        
        document.getElementById('stat-total').textContent = totalSent;
        document.getElementById('stat-read').textContent = totalRead;
        document.getElementById('stat-parents').textContent = this.parentsList.length;
        document.getElementById('stat-rate').textContent = readRate + '%';
        
        // Update analytics table
        const tbody = document.getElementById('analyticsBody');
        
        if (notifications.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="padding: 20px; text-align: center; color: #999;">No analytics data available.</td></tr>';
            return;
        }
        
        let html = '';
        notifications.forEach(notif => {
            const sentDate = new Date(notif.created_at).toLocaleDateString();
            const readPercent = notif.recipient_count > 0 
                ? Math.round((notif.read_count / notif.recipient_count) * 100) 
                : 0;
            const badge = this.getRecipientBadge(notif.recipient_type);
            
            html += `
                <tr>
                    <td style="padding: 12px; border-bottom: 1px solid #eee;">${this.escapeHtml(notif.message.substring(0, 50))}</td>
                    <td style="padding: 12px; border-bottom: 1px solid #eee;">${notif.recipient_count}</td>
                    <td style="padding: 12px; border-bottom: 1px solid #eee;">${notif.read_count || 0}</td>
                    <td style="padding: 12px; border-bottom: 1px solid #eee;"><strong>${readPercent}%</strong></td>
                    <td style="padding: 12px; border-bottom: 1px solid #eee;">${sentDate}</td>
                    <td style="padding: 12px; border-bottom: 1px solid #eee; text-align: center;">
                        <button class="btn btn-sm btn-edit" onclick="parentNotifManager.editNotification(${notif.id})" title="Edit">
                            <i class="ph ph-pencil"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        
        tbody.innerHTML = html;
    },

    showLoading: function(show) {
        const overlay = document.getElementById('loadingOverlay');
        if (show) {
            overlay.classList.remove('hidden');
        } else {
            overlay.classList.add('hidden');
        }
    },

    escapeHtml: function(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    logout: function() {
        if (confirm('Are you sure you want to logout?')) {
            window.location.href = 'Login.html';
        }
    }
};

// Initialize when page loads
document.addEventListener('DOMContentLoaded', () => {
    window.parentNotifManager.init();
});
