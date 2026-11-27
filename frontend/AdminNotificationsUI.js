import { apiClient, showToast, API_BASE } from './common/common.js';

window.notificationsUI = {
    classesList: [],
    categoriesList: [],
    studentsList: [],
    currentEditingId: null,

    init: async function() {
        this.setupEventListeners();
        await Promise.all([
            this.loadClasses(),
            this.loadCategories(),
            this.loadStudents(),
            this.loadNotifications()
        ]);
    },

    setupEventListeners: function() {
        const form = document.getElementById('notificationForm');
        if (form) {
            form.addEventListener('submit', (e) => this.handleFormSubmit(e));
        }
    },

    handleTargetTypeChange: function() {
        const targetType = document.getElementById('notif-target-type').value;
        const targetValueContainer = document.getElementById('target-value-container');
        const targetValueInput = document.getElementById('notif-target-value');
        
        targetValueContainer.innerHTML = '<label for="notif-target-value">Target Value</label>';
        
        switch(targetType) {
            case 'all':
                targetValueContainer.innerHTML += '<input type="text" id="notif-target-value" placeholder="All students selected" disabled />';
                break;
            case 'class':
                targetValueContainer.innerHTML += this.generateClassSelect();
                break;
            case 'section':
                targetValueContainer.innerHTML += this.generateSectionSelect();
                break;
            case 'student':
                targetValueContainer.innerHTML += this.generateStudentSelect();
                break;
            case 'category':
                targetValueContainer.innerHTML += this.generateCategorySelect();
                break;
        }
    },

    generateClassSelect: function() {
        const uniqueClasses = [...new Set(this.classesList.map(c => c.Course))];
        let html = '<select id="notif-target-value" required><option value="">Select Class...</option>';
        uniqueClasses.forEach(cls => {
            html += `<option value="${cls}">${cls}</option>`;
        });
        html += '</select>';
        return html;
    },

    generateSectionSelect: function() {
        let html = '<select id="notif-target-value" required onchange="window.notificationsUI.updateSectionSelect()"><option value="">Select Class & Section...</option>';
        
        const uniqueClasses = [...new Set(this.classesList.map(c => c.Course))];
        uniqueClasses.forEach(cls => {
            const sections = this.classesList.filter(c => c.Course === cls).map(c => c.Section);
            html += `<optgroup label="${cls}">`;
            sections.forEach(sec => {
                html += `<option value="${cls}|${sec}">${cls} - ${sec}</option>`;
            });
            html += '</optgroup>';
        });
        html += '</select>';
        return html;
    },

    generateStudentSelect: function() {
        let html = '<select id="notif-target-value" required><option value="">Select Student...</option>';
        this.studentsList.forEach(stud => {
            html += `<option value="${stud.Stud_ID}">${stud.Stud_Name} (${stud.Stud_ID})</option>`;
        });
        html += '</select>';
        return html;
    },

    generateCategorySelect: function() {
        let html = '<select id="notif-target-value" required><option value="">Select Category...</option>';
        this.categoriesList.forEach(cat => {
            html += `<option value="${cat}">${cat}</option>`;
        });
        html += '</select>';
        return html;
    },

    loadClasses: async function() {
        try {
            const response = await apiClient.get('/admin/notifications/classes');
            if (response.status === 'success') {
                this.classesList = response.classes || [];
            }
        } catch (error) {
            console.error('Error loading classes:', error);
        }
    },

    loadCategories: async function() {
        try {
            const response = await apiClient.get('/admin/notifications/categories');
            if (response.status === 'success') {
                this.categoriesList = response.categories || [];
            }
        } catch (error) {
            console.error('Error loading categories:', error);
        }
    },

    loadStudents: async function() {
        try {
            const response = await apiClient.get('/parent/admin/students');
            if (response.status === 'success') {
                this.studentsList = response.students || [];
            }
        } catch (error) {
            console.error('Error loading students:', error);
        }
    },

    loadNotifications: async function() {
        try {
            const response = await apiClient.get('/admin/notifications?limit=50');
            if (response.status === 'success') {
                this.renderNotificationsList(response.notifications);
            }
        } catch (error) {
            showToast('Error loading notifications', 'error');
            console.error(error);
        }
    },

    renderNotificationsList: function(notifications) {
        const listContainer = document.getElementById('notifications-list');
        if (!notifications || notifications.length === 0) {
            listContainer.innerHTML = '<p class="text-gray">No notifications yet.</p>';
            return;
        }

        let html = '<div style="display: grid; gap: 15px;">';
        notifications.forEach(notif => {
            const targetLabel = this.getTargetLabel(notif.target_type, notif.target_value);
            const createdDate = new Date(notif.created_at).toLocaleString();
            const readPercent = notif.target_count > 0 
                ? Math.round((notif.read_count / notif.target_count) * 100) 
                : 0;

            html += `
                <div style="border: 1px solid #e0e0e0; border-radius: 8px; padding: 12px; background: #fafafa;">
                    <div style="display: flex; justify-content: space-between; align-items: start;">
                        <div style="flex: 1;">
                            <p style="margin: 0; font-weight: 600; color: #333;">${this.escapeHtml(notif.message.substring(0, 100))}</p>
                            <p style="margin: 5px 0 0 0; font-size: 13px; color: #666;">
                                <i class="ph ph-target" style="font-size: 13px;"></i> ${targetLabel} 
                                <span style="margin-left: 15px;">
                                    <i class="ph ph-eye" style="font-size: 13px;"></i> ${notif.read_count || 0}/${notif.target_count || 0} read (${readPercent}%)
                                </span>
                            </p>
                            <p style="margin: 3px 0 0 0; font-size: 12px; color: #999;">
                                <i class="ph ph-calendar" style="font-size: 12px;"></i> ${createdDate}
                            </p>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <button class="btn btn-sm btn-edit" onclick="window.notificationsUI.editNotification(${notif.id})" title="Edit">
                                <i class="ph ph-pencil"></i>
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="window.notificationsUI.deleteNotification(${notif.id})" title="Delete">
                                <i class="ph ph-trash"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        });
        html += '</div>';
        listContainer.innerHTML = html;
    },

    getTargetLabel: function(targetType, targetValue) {
        switch(targetType) {
            case 'all': return 'All Students';
            case 'class': return `Class: ${targetValue}`;
            case 'section': return `Section: ${targetValue}`;
            case 'student': return `Student ID: ${targetValue}`;
            case 'category': return `Category: ${targetValue}`;
            default: return targetType;
        }
    },

    handleFormSubmit: async function(e) {
        e.preventDefault();
        
        const message = document.getElementById('notif-message').value.trim();
        const targetType = document.getElementById('notif-target-type').value;
        const targetValueInput = document.getElementById('notif-target-value');
        let targetValue = targetValueInput?.value?.trim() || null;

        if (!message || !targetType) {
            showToast('Please fill in all required fields', 'error');
            return;
        }

        if (targetType !== 'all' && !targetValue) {
            showToast('Please select a target value', 'error');
            return;
        }

        try {
            const payload = {
                message,
                target_type: targetType,
                target_value: targetType === 'all' ? null : targetValue
            };

            let response;
            if (this.currentEditingId) {
                response = await apiClient.put(
                    `/admin/notifications/${this.currentEditingId}`,
                    payload
                );
            } else {
                response = await apiClient.post(
                    '/admin/notifications',
                    payload
                );
            }

            if (response.status === 'success') {
                const action = this.currentEditingId ? 'updated' : 'sent';
                showToast(`Notification ${action} successfully to ${response.target_count || 'all'} students!`, 'success');
                document.getElementById('notificationForm').reset();
                this.currentEditingId = null;
                this.handleTargetTypeChange(); // Reset target type UI
                await this.loadNotifications();
            } else {
                showToast(response.message || 'Failed to send notification', 'error');
            }
        } catch (error) {
            showToast('Error sending notification', 'error');
            console.error(error);
        }
    },

    editNotification: async function(notificationId) {
        try {
            // Load full notification details from list
            const response = await apiClient(`${API_BASE}/admin/notifications?limit=100`);
            if (response.status === 'success') {
                const notif = response.notifications.find(n => n.id === notificationId);
                if (notif) {
                    document.getElementById('notif-message').value = notif.message;
                    document.getElementById('notif-target-type').value = notif.target_type;
                    this.handleTargetTypeChange();
                    
                    // Set target value after UI update
                    setTimeout(() => {
                        const targetInput = document.getElementById('notif-target-value');
                        if (targetInput && !targetInput.disabled) {
                            targetInput.value = notif.target_value || '';
                        }
                    }, 100);
                    
                    this.currentEditingId = notificationId;
                    document.querySelector('.btn-primary').innerHTML = '<i class="ph ph-check"></i> Update Notification';
                    
                    // Scroll to form
                    document.getElementById('notificationForm').scrollIntoView({ behavior: 'smooth' });
                }
            }
        } catch (error) {
            showToast('Error loading notification details', 'error');
            console.error(error);
        }
    },

    deleteNotification: async function(notificationId) {
        if (!confirm('Are you sure you want to delete this notification? This cannot be undone.')) {
            return;
        }

        try {
            const response = await apiClient(
                `${API_BASE}/admin/notifications/${notificationId}`,
                { method: 'DELETE' }
            );

            if (response.status === 'success') {
                showToast('Notification deleted successfully', 'success');
                await this.loadNotifications();
            } else {
                showToast(response.message || 'Failed to delete notification', 'error');
            }
        } catch (error) {
            showToast('Error deleting notification', 'error');
            console.error(error);
        }
    },

    escapeHtml: function(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

// Initialize when page loads
document.addEventListener('DOMContentLoaded', () => {
    window.notificationsUI.init();
});
