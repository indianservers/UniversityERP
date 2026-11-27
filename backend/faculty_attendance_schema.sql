-- Additive workflow metadata. Attendance and punches remain in existing tables.
CREATE TABLE IF NOT EXISTS faculty_attendance_write_lock (
 id INT PRIMARY KEY, Revision BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB;
INSERT IGNORE INTO faculty_attendance_write_lock(id) VALUES(1);
CREATE TABLE IF NOT EXISTS faculty_attendance_corrections (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, FacultyID VARCHAR(45) NOT NULL, OnDate DATE NOT NULL,
 Revision INT NOT NULL DEFAULT 1, Status VARCHAR(30) NOT NULL DEFAULT 'Pending',
 OriginalJSON JSON NOT NULL, ProposedJSON JSON NOT NULL, Reason VARCHAR(500) NOT NULL,
 RequestedBy VARCHAR(50) NOT NULL, DecidedBy VARCHAR(50) NULL, DecisionReason VARCHAR(500) NULL,
 CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), DecidedOn DATETIME(6) NULL,
 PayrollReview TINYINT NOT NULL DEFAULT 0, PayrollResolution VARCHAR(500) NULL,
 PayrollResolvedBy VARCHAR(50) NULL, PayrollResolvedOn DATETIME(6) NULL,
 ClientKey VARCHAR(80) NOT NULL, UNIQUE KEY attendance_request_retry(RequestedBy,ClientKey),
 KEY attendance_pending(Status,OnDate), KEY attendance_employee(FacultyID,OnDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Effective date exceptions supplement existing faculty_hr_policies, not salary rules.
CREATE TABLE IF NOT EXISTS faculty_attendance_schedule_overrides (
 FacultyID VARCHAR(45) NOT NULL, OnDate DATE NOT NULL, SettingsJSON JSON NOT NULL,
 Reason VARCHAR(500) NOT NULL, UpdatedBy VARCHAR(50) NOT NULL,
 PRIMARY KEY(FacultyID,OnDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
