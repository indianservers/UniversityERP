-- Apply per tenant before enabling upgraded modules in production-safe mode.
-- Additive only; legacy Library data is not imported or modified.

CREATE TABLE IF NOT EXISTS campus_operation_locks (
        name VARCHAR(40) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS campus_operation_audit (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, module VARCHAR(30) NOT NULL,
        record_key VARCHAR(180) NOT NULL, action VARCHAR(60) NOT NULL,
        actor VARCHAR(180) NOT NULL, details TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_campus_audit(module,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hostel_rooms (
        id INT AUTO_INCREMENT PRIMARY KEY, hostel_name VARCHAR(120) NOT NULL,
        block_name VARCHAR(120) NOT NULL DEFAULT '', room_number VARCHAR(50) NOT NULL,
        bed_labels TEXT NOT NULL, blocked_beds TEXT NOT NULL,
        UNIQUE KEY uq_hostel_room(hostel_name,block_name,room_number)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_policy (
 id INT PRIMARY KEY, loan_days INT NOT NULL DEFAULT 14, max_loans INT NOT NULL DEFAULT 3,
 max_renewals INT NOT NULL DEFAULT 2) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_racks (
 id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE,
 name VARCHAR(180) NOT NULL, location VARCHAR(180) NOT NULL DEFAULT '') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_titles (
 id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(255) NOT NULL, authors VARCHAR(255) NOT NULL DEFAULT '',
 isbn VARCHAR(32) NOT NULL DEFAULT '', publisher VARCHAR(180) NOT NULL DEFAULT '', category VARCHAR(100) NOT NULL DEFAULT '',
 edition VARCHAR(80) NOT NULL DEFAULT '', description TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_library_title(title)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_copies (
 id INT AUTO_INCREMENT PRIMARY KEY, title_id INT NOT NULL, accession VARCHAR(80) NOT NULL UNIQUE,
 rack_id INT NULL, price DECIMAL(12,2) NOT NULL DEFAULT 0, condition_name VARCHAR(30) NOT NULL DEFAULT 'Good',
 status VARCHAR(30) NOT NULL DEFAULT 'Available', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_lib_copy_title FOREIGN KEY(title_id) REFERENCES library_v2_titles(id),
 CONSTRAINT fk_lib_copy_rack FOREIGN KEY(rack_id) REFERENCES library_v2_racks(id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_loans (
 id INT AUTO_INCREMENT PRIMARY KEY, copy_id INT NOT NULL, stud_id VARCHAR(45) NOT NULL,
 issued_on DATE NOT NULL, due_on DATE NOT NULL, returned_on DATETIME NULL,
 active_copy_id INT NULL UNIQUE, renewals INT NOT NULL DEFAULT 0, renewal_limit INT NOT NULL,
 loan_days INT NOT NULL, issued_by VARCHAR(180) NOT NULL, returned_by VARCHAR(180) NULL,
 return_condition VARCHAR(30) NULL, notes TEXT, request_key VARCHAR(80) NOT NULL UNIQUE,
 CONSTRAINT fk_lib_loan_copy FOREIGN KEY(copy_id) REFERENCES library_v2_copies(id),
 KEY idx_lib_loan_student(stud_id,returned_on),KEY idx_lib_loan_due(returned_on,due_on)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS library_v2_audit (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, action VARCHAR(40) NOT NULL, record_key VARCHAR(80) NOT NULL,
 actor VARCHAR(180) NOT NULL, details TEXT, request_key VARCHAR(80) NULL UNIQUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO campus_operation_locks(name) VALUES ('hostel');
INSERT IGNORE INTO library_v2_policy(id) VALUES (1);
