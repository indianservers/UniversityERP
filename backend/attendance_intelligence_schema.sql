-- Additive workflow storage. Attendance remains in the existing register tables.
CREATE TABLE IF NOT EXISTS attendance_intelligence_settings (
 id TINYINT PRIMARY KEY, regular DECIMAL(5,2) NOT NULL DEFAULT 95,
 watch DECIMAL(5,2) NOT NULL DEFAULT 90, critical DECIMAL(5,2) NOT NULL DEFAULT 75,
 version INT NOT NULL DEFAULT 1, updated_by VARCHAR(50), updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS attendance_intelligence_scopes (
 username VARCHAR(50) NOT NULL, academic_year VARCHAR(45) NOT NULL,
 course VARCHAR(45) NOT NULL, section VARCHAR(45) NOT NULL,
 PRIMARY KEY(username, academic_year, course, section)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS attendance_intelligence_followups (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, student_id VARCHAR(45) NOT NULL,
 academic_year VARCHAR(45) NOT NULL, course VARCHAR(45) NOT NULL, section VARCHAR(45) NOT NULL,
 status VARCHAR(20) NOT NULL, note TEXT NOT NULL, assigned_to VARCHAR(50) NOT NULL DEFAULT '',
 due_date DATE NULL, actor VARCHAR(50) NOT NULL, created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
 KEY idx_ai_followup_scope(academic_year, course, section, student_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS attendance_intelligence_corrections (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, academic_year VARCHAR(45) NOT NULL,
 course VARCHAR(45) NOT NULL, section VARCHAR(45) NOT NULL, on_date DATE NOT NULL,
 student_id VARCHAR(45) NOT NULL, before_json LONGTEXT NOT NULL, after_json LONGTEXT NOT NULL,
 fingerprint CHAR(64) NOT NULL, reason TEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending',
 requested_by VARCHAR(50) NOT NULL, requested_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
 reviewed_by VARCHAR(50), reviewed_at DATETIME(6), review_note TEXT,
 KEY idx_ai_correction_scope(academic_year, course, section, status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS attendance_intelligence_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, academic_year VARCHAR(45) NOT NULL,
 course VARCHAR(45) NOT NULL DEFAULT '', section VARCHAR(45) NOT NULL DEFAULT '',
 student_id VARCHAR(45) NOT NULL DEFAULT '', action VARCHAR(40) NOT NULL,
 actor VARCHAR(50) NOT NULL, on_date DATE NULL, before_json LONGTEXT, after_json LONGTEXT,
 reason TEXT NOT NULL, reference_id BIGINT, created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
 KEY idx_ai_event_scope(academic_year, course, section, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS attendance_intelligence_calendar (
 academic_year VARCHAR(45) NOT NULL, course VARCHAR(45) NOT NULL, section VARCHAR(45) NOT NULL,
 on_date DATE NOT NULL, periods_json TEXT NOT NULL, reason VARCHAR(500) NOT NULL,
 updated_by VARCHAR(50) NOT NULL, updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
 PRIMARY KEY(academic_year, course, section, on_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
