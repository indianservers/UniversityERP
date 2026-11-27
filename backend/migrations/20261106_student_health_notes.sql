-- Apply per tenant before enabling dated student health notes in production-safe mode.
CREATE TABLE IF NOT EXISTS student_health_notes (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, stud_id VARCHAR(45) NOT NULL,
 recorded_on DATE NOT NULL, category VARCHAR(40) NOT NULL DEFAULT 'Observation',
 notes TEXT NOT NULL, follow_up_on DATE NULL, recorded_by VARCHAR(180) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_health_notes_student(stud_id,recorded_on,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
