-- Ensure existing metadata tables on installations predating HRM configuration.
CREATE TABLE IF NOT EXISTS faculty_leave_types (
                id INT NOT NULL AUTO_INCREMENT,
                LeaveType VARCHAR(50) NOT NULL,
                DefaultDays DOUBLE NOT NULL DEFAULT 0,
                IsPaid TINYINT(1) NOT NULL DEFAULT 1,
                CarryForward TINYINT(1) NOT NULL DEFAULT 0,
                RequiresApproval TINYINT(1) NOT NULL DEFAULT 1,
                Active TINYINT(1) NOT NULL DEFAULT 1,
                Description VARCHAR(250) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_leave_types_name (LeaveType)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;
CREATE TABLE IF NOT EXISTS faculty_leave_allotments (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                LeaveType VARCHAR(50) NOT NULL,
                AcademicYear VARCHAR(20) NOT NULL DEFAULT '',
                AllottedDays DOUBLE NOT NULL DEFAULT 0,
                ValidFrom VARCHAR(20) NULL,
                ValidTo VARCHAR(20) NULL,
                Reason VARCHAR(250) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_leave_allotment (FacultyID, LeaveType, AcademicYear),
                KEY idx_faculty_leave_allotments_faculty (FacultyID),
                KEY idx_faculty_leave_allotments_type (LeaveType)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;
-- Additive migration: run with the company's schema-maintenance credentials.
-- No historical leave, attendance, allotment, or salary row is rewritten.
CREATE TABLE IF NOT EXISTS faculty_leave_policies (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, EffectiveFrom DATE NOT NULL, EffectiveTo DATE NULL,
 LeaveType VARCHAR(50) NOT NULL, Department VARCHAR(100) NOT NULL DEFAULT '',
 Designation VARCHAR(100) NOT NULL DEFAULT '', PolicyJSON JSON NOT NULL,
 Actor VARCHAR(50) NOT NULL, CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 INDEX leave_policy_effective(LeaveType,EffectiveFrom,EffectiveTo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_identity (
 Username VARCHAR(50) PRIMARY KEY, FacultyID VARCHAR(45) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_request_state (
 ApplicationID INT PRIMARY KEY, Revision INT NOT NULL DEFAULT 1,
 AcademicYear VARCHAR(20) NOT NULL,
 PolicyID BIGINT NULL, PolicyJSON JSON NOT NULL, DaysJSON JSON NOT NULL,
 CurrentLevel INT NOT NULL DEFAULT 0, LevelStarted DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 SubmittedBy VARCHAR(50) NOT NULL, OwnerUsername VARCHAR(50) NULL,
 ClientKey VARCHAR(80) NULL, NeedsClarification TINYINT NOT NULL DEFAULT 0,
 UNIQUE KEY leave_request_retry(SubmittedBy,ClientKey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_audit (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, ApplicationID INT NULL, FacultyID VARCHAR(45) NULL,
 Actor VARCHAR(50) NOT NULL, Action VARCHAR(50) NOT NULL, Reason VARCHAR(500) NOT NULL,
 PreviousJSON JSON NULL, UpdatedJSON JSON NULL,
 CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 INDEX leave_audit_application(ApplicationID,id), INDEX leave_audit_faculty(FacultyID,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_adjustments (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, FacultyID VARCHAR(45) NOT NULL, LeaveType VARCHAR(50) NOT NULL,
 AcademicYear VARCHAR(20) NOT NULL, Days DECIMAL(9,2) NOT NULL,
 Kind VARCHAR(30) NOT NULL, EffectiveOn DATE NOT NULL, ExpiresOn DATE NULL,
 ReversesID BIGINT NULL UNIQUE, ClientKey VARCHAR(80) NOT NULL,
 Reason VARCHAR(500) NOT NULL, Actor VARCHAR(50) NOT NULL,
 CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY leave_adjustment_retry(Actor,ClientKey),
 INDEX leave_adjustment_balance(FacultyID,AcademicYear,LeaveType)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_delegations (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, Approver VARCHAR(50) NOT NULL, Delegate VARCHAR(50) NOT NULL,
 ValidFrom DATE NOT NULL, ValidTo DATE NOT NULL, Department VARCHAR(100) NOT NULL DEFAULT '',
 Active TINYINT NOT NULL DEFAULT 1, INDEX leave_delegation_actor(Delegate,ValidFrom,ValidTo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_payroll_reviews (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, ApplicationID INT NOT NULL, FacultyID VARCHAR(45) NOT NULL,
 SalaryMonth VARCHAR(7) NOT NULL, Revision INT NOT NULL, Reason VARCHAR(500) NOT NULL,
 Status VARCHAR(20) NOT NULL DEFAULT 'Pending', Resolution VARCHAR(500) NULL,
 ResolvedBy VARCHAR(50) NULL, CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY leave_payroll_event(ApplicationID,Revision,SalaryMonth)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS faculty_leave_notifications (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, ApplicationID INT NOT NULL, Recipient VARCHAR(50) NOT NULL,
 Event VARCHAR(30) NOT NULL, Revision INT NOT NULL, ReadOn DATETIME NULL,
 CreatedOn DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY leave_notification_once(ApplicationID,Recipient,Event,Revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
