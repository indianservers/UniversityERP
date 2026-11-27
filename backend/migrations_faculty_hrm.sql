CREATE TABLE IF NOT EXISTS faculty_leave_applications (
    id INT NOT NULL AUTO_INCREMENT,
    FacultyID VARCHAR(45) NOT NULL,
    LeaveType VARCHAR(50) NOT NULL,
    FromDate VARCHAR(20) NOT NULL,
    ToDate VARCHAR(20) NOT NULL,
    TotalDays DOUBLE NOT NULL DEFAULT 1,
    SessionMode VARCHAR(30) NOT NULL DEFAULT 'Full Day',
    Reason VARCHAR(500) NULL,
    AppliedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Status VARCHAR(20) NOT NULL DEFAULT 'Pending',
    ApproverID VARCHAR(45) NULL,
    ApproverNote VARCHAR(300) NULL,
    DecisionOn DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_faculty_leave_applications_faculty (FacultyID),
    KEY idx_faculty_leave_applications_status (Status)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE IF NOT EXISTS faculty_holidays (
    id INT NOT NULL AUTO_INCREMENT,
    HolidayDate VARCHAR(20) NOT NULL,
    Title VARCHAR(120) NOT NULL,
    HolidayType VARCHAR(45) NOT NULL DEFAULT 'Holiday',
    AppliesTo VARCHAR(80) NOT NULL DEFAULT 'All Faculty',
    Remarks VARCHAR(250) NULL,
    CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_faculty_holidays_date (HolidayDate)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE IF NOT EXISTS faculty_profile_extended (
    FacultyID VARCHAR(45) NOT NULL,
    MaritalStatus VARCHAR(45) NULL,
    AadhaarNo VARCHAR(45) NULL,
    PanNo VARCHAR(45) NULL,
    EmergencyContactName VARCHAR(80) NULL,
    EmergencyContactNo VARCHAR(45) NULL,
    AlternateMobile VARCHAR(45) NULL,
    CurrentAddress VARCHAR(200) NULL,
    PermanentAddress VARCHAR(200) NULL,
    City VARCHAR(60) NULL,
    State VARCHAR(60) NULL,
    Pincode VARCHAR(20) NULL,
    Country VARCHAR(60) NULL,
    BankName VARCHAR(80) NULL,
    BankAccountNo VARCHAR(60) NULL,
    IFSCCode VARCHAR(30) NULL,
    BranchName VARCHAR(80) NULL,
    UANNo VARCHAR(45) NULL,
    PFNo VARCHAR(45) NULL,
    ESINo VARCHAR(45) NULL,
    SalaryGrade VARCHAR(45) NULL,
    ReportingTo VARCHAR(80) NULL,
    SubjectSpecialization VARCHAR(200) NULL,
    PrimarySubject VARCHAR(80) NULL,
    SecondarySubject VARCHAR(80) NULL,
    ShiftName VARCHAR(45) NULL,
    JoiningSource VARCHAR(80) NULL,
    TransportRequired VARCHAR(20) NULL,
    HostelIncharge VARCHAR(20) NULL,
    BiometricEnrollID VARCHAR(45) NULL,
    PRIMARY KEY (FacultyID)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE IF NOT EXISTS faculty_publications (
    id INT NOT NULL AUTO_INCREMENT,
    FacultyID VARCHAR(45) NOT NULL,
    PublicationType VARCHAR(45) NOT NULL,
    Title VARCHAR(200) NOT NULL,
    PublisherOrJournal VARCHAR(120) NULL,
    PublicationYear VARCHAR(20) NULL,
    ISBN_ISSN VARCHAR(45) NULL,
    IndexedIn VARCHAR(80) NULL,
    Remarks VARCHAR(200) NULL,
    PRIMARY KEY (id),
    KEY idx_faculty_publications_faculty (FacultyID)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;
