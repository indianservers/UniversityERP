-- ============================================
-- SCHOOL NOTIFICATIONS FEATURE
-- Database Migration Script
-- ============================================

-- 1. Expand School_Notifications table with new columns
-- Drop existing one if you want fresh start, or ALTER to add columns
ALTER TABLE School_Notifications ADD COLUMN IF NOT EXISTS sender_id INT DEFAULT 1;
ALTER TABLE School_Notifications ADD COLUMN IF NOT EXISTS target_type ENUM('all', 'class', 'section', 'student', 'category') DEFAULT 'all';
ALTER TABLE School_Notifications ADD COLUMN IF NOT EXISTS target_value VARCHAR(255);
ALTER TABLE School_Notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE School_Notifications ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT 1;

-- 2. Create Notification_Read_Status table for tracking read/unread per student
CREATE TABLE IF NOT EXISTS Notification_Read_Status (
    id INT AUTO_INCREMENT PRIMARY KEY,
    notification_id INT NOT NULL,
    stud_id VARCHAR(50) NOT NULL,
    is_read BOOLEAN DEFAULT 0,
    read_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_notif_stud (notification_id, stud_id),
    FOREIGN KEY (notification_id) REFERENCES School_Notifications(id) ON DELETE CASCADE
);

-- 3. Create Student_Categories table for category membership
CREATE TABLE IF NOT EXISTS Student_Categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    stud_id VARCHAR(50) NOT NULL,
    category_name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_stud_category (stud_id, category_name),
    FOREIGN KEY (stud_id) REFERENCES studfulldetails(Stud_ID) ON DELETE CASCADE
);

-- 4. Create Category_Master for valid category options (optional)
CREATE TABLE IF NOT EXISTS Category_Master (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_notif_target ON School_Notifications(target_type, target_value, is_active);
CREATE INDEX IF NOT EXISTS idx_notif_sender ON School_Notifications(sender_id);
CREATE INDEX IF NOT EXISTS idx_read_status_stud ON Notification_Read_Status(stud_id);
CREATE INDEX IF NOT EXISTS idx_read_status_notif ON Notification_Read_Status(notification_id);
CREATE INDEX IF NOT EXISTS idx_student_category ON Student_Categories(stud_id);
CREATE INDEX IF NOT EXISTS idx_category_name ON Student_Categories(category_name);
