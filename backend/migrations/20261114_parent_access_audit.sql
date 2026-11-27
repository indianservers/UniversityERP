-- Required by parent marks analysis and the parent access log.
CREATE TABLE IF NOT EXISTS Parent_Access_Audit (
    id INT AUTO_INCREMENT PRIMARY KEY,
    parent_username VARCHAR(80) NOT NULL,
    action VARCHAR(80) NOT NULL,
    stud_id VARCHAR(50) DEFAULT NULL,
    details TEXT,
    ip_address VARCHAR(80) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_parent_access_audit (parent_username, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
