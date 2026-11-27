-- Existing installations: run scripts/migrate-class-attendance.py --database <school_database>
-- The maintenance command preserves existing rows and upgrades both master tables idempotently.
CREATE TABLE IF NOT EXISTS institute_working_days (
    on_date DATE NOT NULL,
    course VARCHAR(45) NOT NULL DEFAULT '',
    section VARCHAR(45) NOT NULL DEFAULT '',
    details_json JSON NULL,
    status VARCHAR(12) NOT NULL,
    note VARCHAR(250) NOT NULL DEFAULT '',
    updated_by VARCHAR(120) NOT NULL DEFAULT '',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (on_date, course, section)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
