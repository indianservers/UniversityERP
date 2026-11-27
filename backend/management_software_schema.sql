-- Auto-generated from live management_software schema
CREATE SCHEMA IF NOT EXISTS `management_software` DEFAULT CHARACTER SET utf8;
USE `management_software`;

-- Table `academiccalenderschedule`
CREATE TABLE `academiccalenderschedule` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Day` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `academiccalenderschedule_done`
CREATE TABLE `academiccalenderschedule_done` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Day` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Remarks` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `academiccalendersubjects`
CREATE TABLE `academiccalendersubjects` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `academicyear`
CREATE TABLE `academicyear` (
  `AcademicYear` varchar(25) NOT NULL,
  PRIMARY KEY (`AcademicYear`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `academicyears`
CREATE TABLE `academicyears` (
  `AcademicYears` varchar(45) NOT NULL,
  PRIMARY KEY (`AcademicYears`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `alumini`
CREATE TABLE `alumini` (
  `id` int NOT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `PasoutYear` varchar(45) DEFAULT NULL,
  `Mobile` varchar(45) DEFAULT NULL,
  `Address` varchar(45) DEFAULT NULL,
  `Occupation` varchar(45) DEFAULT NULL,
  `Company` varchar(45) DEFAULT NULL,
  `CLG_Achivements` varchar(45) DEFAULT NULL,
  `Out_Achivements` varchar(45) DEFAULT NULL,
  `Remarks` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `assignment_tracker_master`
CREATE TABLE `assignment_tracker_master` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `description` text,
  `subject_name` varchar(100) DEFAULT NULL,
  `assignment_date` varchar(20) DEFAULT NULL,
  `course` varchar(45) NOT NULL,
  `section` varchar(45) NOT NULL,
  `academic_year` varchar(45) DEFAULT NULL,
  `due_date` varchar(20) DEFAULT NULL,
  `work_type` varchar(50) NOT NULL DEFAULT 'homework',
  `homework_text` text,
  `classwork_text` text,
  `student_notes` text,
  `status` varchar(20) NOT NULL DEFAULT 'assigned',
  `assigned_by` varchar(50) NOT NULL,
  `assigned_by_role` varchar(20) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_assignment_tracker_master_class` (`course`,`section`),
  KEY `idx_assignment_tracker_master_status` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1;

-- Table `assignment_tracker_students`
CREATE TABLE `assignment_tracker_students` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assignment_id` int NOT NULL,
  `stud_id` varchar(45) NOT NULL,
  `student_name` varchar(150) DEFAULT NULL,
  `course` varchar(45) NOT NULL,
  `section` varchar(45) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'assigned',
  `remarks` text,
  `submitted_at` datetime DEFAULT NULL,
  `completed_at` datetime DEFAULT NULL,
  `last_updated_by` varchar(50) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_assignment_tracker_student` (`assignment_id`,`stud_id`),
  KEY `idx_assignment_tracker_students_student` (`stud_id`),
  KEY `idx_assignment_tracker_students_status` (`status`),
  CONSTRAINT `fk_assignment_tracker_students_master` FOREIGN KEY (`assignment_id`) REFERENCES `assignment_tracker_master` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=latin1;

-- Table `assignments`
CREATE TABLE `assignments` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Assignment_Name` varchar(45) DEFAULT NULL,
  `Subject_Name` varchar(45) DEFAULT NULL,
  `Marks` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `attendance_audit_log`
CREATE TABLE `attendance_audit_log` (
  `id` int NOT NULL AUTO_INCREMENT,
  `acted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actor` varchar(120) NOT NULL DEFAULT '',
  `actor_ip` varchar(64) NOT NULL DEFAULT '',
  `course` varchar(80) NOT NULL DEFAULT '',
  `section` varchar(80) NOT NULL DEFAULT '',
  `on_date` varchar(20) NOT NULL DEFAULT '',
  `is_working_day` tinyint(1) NOT NULL DEFAULT '0',
  `hours` int NOT NULL DEFAULT '0',
  `absent_students` int NOT NULL DEFAULT '0',
  `absent_period_marks` int NOT NULL DEFAULT '0',
  `notes` text,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `attendance_monthlyattendance_course`
CREATE TABLE `attendance_monthlyattendance_course` (
  `id` int NOT NULL COMMENT '0',
  `Course` varchar(45) DEFAULT NULL COMMENT '1',
  `Section` varchar(45) DEFAULT NULL COMMENT '2',
  `AcademicYear` varchar(45) DEFAULT NULL COMMENT '3',
  `January` double DEFAULT '0' COMMENT '4',
  `February` double DEFAULT '0' COMMENT '5',
  `March` double DEFAULT '0' COMMENT '6',
  `April` double DEFAULT '0' COMMENT '7',
  `May` double DEFAULT '0' COMMENT '8',
  `June` double DEFAULT '0' COMMENT '9',
  `July` double DEFAULT '0' COMMENT '10',
  `August` double DEFAULT '0' COMMENT '11',
  `September` double DEFAULT '0' COMMENT '12',
  `October` double DEFAULT '0' COMMENT '13',
  `November` double DEFAULT '0' COMMENT '14',
  `December` double DEFAULT '0' COMMENT '15',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `attendance_monthlyattendance_student`
CREATE TABLE `attendance_monthlyattendance_student` (
  `id` int NOT NULL COMMENT '0',
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL COMMENT '3',
  `Stud_ID` varchar(45) DEFAULT NULL COMMENT '1',
  `January` double DEFAULT '0' COMMENT '4',
  `February` double DEFAULT '0' COMMENT '5',
  `March` double DEFAULT '0' COMMENT '6',
  `April` double DEFAULT '0' COMMENT '7',
  `May` double DEFAULT '0' COMMENT '8',
  `June` double DEFAULT '0' COMMENT '9',
  `July` double DEFAULT '0' COMMENT '10',
  `August` double DEFAULT '0' COMMENT '11',
  `September` double DEFAULT '0' COMMENT '12',
  `October` double DEFAULT '0' COMMENT '13',
  `November` double DEFAULT '0' COMMENT '14',
  `December` double DEFAULT '0' COMMENT '15',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `batcheslist`
CREATE TABLE `batcheslist` (
  `Batch` varchar(45) NOT NULL,
  PRIMARY KEY (`Batch`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biofacultyattendance`
CREATE TABLE `biofacultyattendance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `SystemNameIP` varchar(45) DEFAULT NULL,
  `FingerID` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `OnTime` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biofacultydetails`
CREATE TABLE `biofacultydetails` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `FingerValue` varchar(1000) DEFAULT NULL,
  `RecordedTime` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biomachineidalias`
CREATE TABLE `biomachineidalias` (
  `id` int NOT NULL,
  `Alias_Name` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biomachineip`
CREATE TABLE `biomachineip` (
  `idBioMachineIP` varchar(45) NOT NULL,
  PRIMARY KEY (`idBioMachineIP`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biometricdata`
CREATE TABLE `biometricdata` (
  `BioDataID` varchar(45) NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`BioDataID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biometricdevicetype`
CREATE TABLE `biometricdevicetype` (
  `idBiometricDeviceType` varchar(45) NOT NULL,
  PRIMARY KEY (`idBiometricDeviceType`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biometriclogs`
CREATE TABLE `biometriclogs` (
  `idBiometricLogs` double NOT NULL,
  `EnrollID` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `Time` varchar(45) DEFAULT NULL,
  `MachineID` varchar(45) DEFAULT NULL,
  `Send` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`idBiometricLogs`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `biometriclogst22`
CREATE TABLE `biometriclogst22` (
  `id` int NOT NULL,
  `EnrollID` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `OnTime` varchar(45) DEFAULT NULL,
  `MachineID` varchar(45) DEFAULT NULL,
  `VerifyMode` varchar(45) DEFAULT NULL,
  `INOutMode` varchar(45) DEFAULT NULL,
  `Send` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `bonafiedreport`
CREATE TABLE `bonafiedreport` (
  `On_Date` varchar(45) DEFAULT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Fname` varchar(45) DEFAULT NULL,
  `Reg_No` varchar(45) NOT NULL,
  `Course_Branch` varchar(100) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `YearOfJoining` varchar(45) DEFAULT NULL,
  `CoursePeriod` varchar(45) DEFAULT NULL,
  `Reason` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Reg_No`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `cbsccommon`
CREATE TABLE `cbsccommon` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Sessional` varchar(45) DEFAULT NULL,
  `Grade1` varchar(45) DEFAULT NULL,
  `Activity1` varchar(45) DEFAULT NULL,
  `DI1` varchar(45) DEFAULT NULL,
  `Grade2` varchar(45) DEFAULT NULL,
  `Activity2` varchar(45) DEFAULT NULL,
  `DI2` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `cbschealthstatus`
CREATE TABLE `cbschealthstatus` (
  `Stud_Id` varchar(45) NOT NULL COMMENT '0',
  `House` varchar(45) DEFAULT NULL COMMENT '1',
  `Height` varchar(45) DEFAULT NULL COMMENT '2',
  `weight` varchar(45) DEFAULT NULL COMMENT '3',
  `vision L` varchar(45) DEFAULT NULL COMMENT '4',
  `vision R` varchar(45) DEFAULT NULL COMMENT '5',
  `teeth` varchar(45) DEFAULT NULL COMMENT '6',
  `Oral hygine` varchar(45) DEFAULT NULL COMMENT '7',
  `specific alignment` varchar(45) DEFAULT NULL COMMENT '8',
  `BrdRegNo` varchar(45) DEFAULT NULL COMMENT '9',
  PRIMARY KEY (`Stud_Id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `cbscterm1`
CREATE TABLE `cbscterm1` (
  `id` int NOT NULL COMMENT '0',
  `Stud_ID` varchar(45) DEFAULT NULL COMMENT '1',
  `Sessional` varchar(45) DEFAULT NULL COMMENT '2',
  `LanguageIFA1` double DEFAULT NULL COMMENT '3',
  `LanguageIFA2` double DEFAULT NULL COMMENT '4',
  `LanguageISA1` double DEFAULT NULL COMMENT '5',
  `LanguageIIFA1` double DEFAULT NULL COMMENT '6',
  `LanguageIIFA2` double DEFAULT NULL COMMENT '7',
  `LanguageIISA1` double DEFAULT NULL COMMENT '8',
  `MathematicsFA1` double DEFAULT NULL COMMENT '9',
  `MathematicsFA2` double DEFAULT NULL COMMENT '10',
  `MathematicsSA1` double DEFAULT NULL COMMENT '11',
  `ScienceFA1` double DEFAULT NULL COMMENT '12',
  `ScienceFA2` double DEFAULT NULL COMMENT '13',
  `ScienceSA1` double DEFAULT NULL COMMENT '14',
  `SocialScienceFA1` double DEFAULT NULL COMMENT '15',
  `SocialScienceFA2` double DEFAULT NULL COMMENT '16',
  `SocialScienceSA1` double DEFAULT NULL COMMENT '17',
  `AddOptionalSubjectFA1` double DEFAULT NULL COMMENT '18',
  `AddOptionalSubjectFA2` double DEFAULT NULL COMMENT '19',
  `AddOptionalSubjecSA1` double DEFAULT NULL COMMENT '20',
  `WorkExpGrade` varchar(45) DEFAULT NULL COMMENT '21',
  `WorkExpGradeDI` varchar(45) DEFAULT NULL COMMENT '22',
  `ArtEducationGrade` varchar(45) DEFAULT NULL COMMENT '23',
  `ArtEducationDI` varchar(45) DEFAULT NULL COMMENT '24',
  `Physical_Health_EduGrade` varchar(45) DEFAULT NULL COMMENT '25',
  `Physical_Health_EduDI` varchar(45) DEFAULT NULL COMMENT '26',
  `ThinkingSkillsGrade` varchar(45) DEFAULT NULL COMMENT '27',
  `ThinkingSkillsDI` varchar(45) DEFAULT NULL COMMENT '28',
  `SocialSkillsGrade` varchar(45) DEFAULT NULL COMMENT '29',
  `SocialSkillsDI` varchar(45) DEFAULT NULL COMMENT '30',
  `EmotionalSkillsGrade` varchar(45) DEFAULT NULL COMMENT '31',
  `EmotionalSkillsDI` varchar(45) DEFAULT NULL COMMENT '32',
  `AttitudeTowardsGrade` varchar(45) DEFAULT NULL COMMENT '33',
  `AttitudeTowardsDI` varchar(45) DEFAULT NULL COMMENT '34',
  `TeachersGrade` varchar(45) DEFAULT NULL COMMENT '35',
  `TeachersDI` varchar(45) DEFAULT NULL COMMENT '36',
  `SchoolmatesGrade` varchar(45) DEFAULT NULL COMMENT '37',
  `SchoolmatesDI` varchar(45) DEFAULT NULL COMMENT '38',
  `SchoolProgrammesGrade` varchar(45) DEFAULT NULL,
  `SchoolProgrammesDI` varchar(45) DEFAULT NULL COMMENT '40',
  `EnvironmenGrade` varchar(45) DEFAULT NULL,
  `EnvironmentDI` varchar(45) DEFAULT NULL,
  `ValueSystemsGrade` varchar(45) DEFAULT NULL COMMENT '43',
  `ValuesSystemsDI` varchar(45) DEFAULT NULL COMMENT '44',
  `Literary_CreativeSkillsGrade` varchar(45) DEFAULT NULL,
  `Literary_CreativeSkillsDI` varchar(45) DEFAULT NULL COMMENT '46',
  `ScientificSkillsGrade` varchar(45) DEFAULT NULL,
  `ScientificSkillsGradeDI` varchar(45) DEFAULT NULL,
  `Aesthetic_PerforminArtGrade` varchar(45) DEFAULT NULL,
  `Aesthetic_PerforminArtDI` varchar(45) DEFAULT NULL COMMENT '50',
  `Clubs_Grade` varchar(45) DEFAULT NULL,
  `Clubs_DI` varchar(45) DEFAULT NULL COMMENT '52',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `cbscterm2`
CREATE TABLE `cbscterm2` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Sessional` varchar(45) DEFAULT NULL,
  `LanguageIFA1` double DEFAULT NULL,
  `LanguageIFA2` double DEFAULT NULL,
  `LanguageISA1` double DEFAULT NULL,
  `LanguageIIFA1` double DEFAULT NULL,
  `LanguageIIFA2` double DEFAULT NULL,
  `LanguageIISA1` double DEFAULT NULL,
  `MathematicsFA1` double DEFAULT NULL,
  `MathematicsFA2` double DEFAULT NULL,
  `MathematicsSA1` double DEFAULT NULL,
  `ScienceFA1` double DEFAULT NULL,
  `ScienceFA2` double DEFAULT NULL,
  `ScienceSA1` double DEFAULT NULL,
  `SocialScienceFA1` double DEFAULT NULL,
  `SocialScienceFA2` double DEFAULT NULL,
  `SocialScienceSA1` double DEFAULT NULL,
  `AddOptionalSubjectFA1` double DEFAULT NULL,
  `AddOptionalSubjectFA2` double DEFAULT NULL,
  `AddOptionalSubjecSA1` double DEFAULT NULL,
  `WorkExpGrade` varchar(45) DEFAULT NULL,
  `WorkExpGradeDI` varchar(45) DEFAULT NULL,
  `ArtEducationGrade` varchar(45) DEFAULT NULL,
  `ArtEducationDI` varchar(45) DEFAULT NULL,
  `Physical_Health_EduGrade` varchar(45) DEFAULT NULL,
  `Physical_Health_EduDI` varchar(45) DEFAULT NULL,
  `ThinkingSkillsGrade` varchar(45) DEFAULT NULL,
  `ThinkingSkillsDI` varchar(45) DEFAULT NULL,
  `SocialSkillsGrade` varchar(45) DEFAULT NULL,
  `SocialSkillsDI` varchar(45) DEFAULT NULL,
  `EmotionalSkillsGrade` varchar(45) DEFAULT NULL,
  `EmotionalSkillsDI` varchar(45) DEFAULT NULL,
  `AttitudeTowardsGrade` varchar(45) DEFAULT NULL,
  `AttitudeTowardsDI` varchar(45) DEFAULT NULL,
  `TeachersGrade` varchar(45) DEFAULT NULL,
  `TeachersDI` varchar(45) DEFAULT NULL,
  `SchoolmatesGrade` varchar(45) DEFAULT NULL,
  `SchoolmatesDI` varchar(45) DEFAULT NULL,
  `SchoolProgrammesGrade` varchar(45) DEFAULT NULL,
  `SchoolProgrammesDI` varchar(45) DEFAULT NULL,
  `EnvironmenGrade` varchar(45) DEFAULT NULL,
  `EnvironmentDI` varchar(45) DEFAULT NULL,
  `ValueSystemsGrade` varchar(45) DEFAULT NULL,
  `ValuesSystemsDI` varchar(45) DEFAULT NULL,
  `Literary_CreativeSkillsGrade` varchar(45) DEFAULT NULL,
  `Literary_CreativeSkillsDI` varchar(45) DEFAULT NULL,
  `ScientificSkillsGrade` varchar(45) DEFAULT NULL,
  `ScientificSkillsGradeDI` varchar(45) DEFAULT NULL,
  `Aesthetic_PerforminArtGrade` varchar(45) DEFAULT NULL,
  `Aesthetic_PerforminArtDI` varchar(45) DEFAULT NULL,
  `Clubs_Grade` varchar(45) DEFAULT NULL,
  `Clubs_DI` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `cbsesessionals`
CREATE TABLE `cbsesessionals` (
  `ID` int NOT NULL,
  `Courses` varchar(45) DEFAULT NULL,
  `Sessionals` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificate_printing`
CREATE TABLE `certificate_printing` (
  `CertID` varchar(45) NOT NULL,
  `HEad1` varchar(45) DEFAULT NULL,
  `Head2` varchar(45) DEFAULT NULL,
  `Head3` varchar(45) DEFAULT NULL,
  `Content1` varchar(500) DEFAULT NULL,
  `Showdate` varchar(45) DEFAULT NULL,
  `ShowPlace` varchar(45) DEFAULT NULL,
  `AuthSign` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`CertID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificate_tc`
CREATE TABLE `certificate_tc` (
  `Ates1` varchar(45) DEFAULT NULL,
  `Ates2` varchar(45) DEFAULT NULL,
  `Ates3` varchar(45) DEFAULT NULL,
  `Q1` varchar(100) DEFAULT NULL,
  `Q2` varchar(100) DEFAULT NULL,
  `Q3` varchar(100) DEFAULT NULL,
  `Q4` varchar(100) DEFAULT NULL,
  `Q5` varchar(100) DEFAULT NULL,
  `Q6` varchar(100) DEFAULT NULL,
  `Q7` varchar(100) DEFAULT NULL,
  `Q8` varchar(100) DEFAULT NULL,
  `Q9` varchar(100) DEFAULT NULL,
  `Q10` varchar(100) DEFAULT NULL,
  `Q11` varchar(100) DEFAULT NULL,
  `Q12` varchar(100) DEFAULT NULL,
  `Q13` varchar(100) DEFAULT NULL,
  `Q14` varchar(100) DEFAULT NULL,
  `Q15` varchar(100) DEFAULT NULL,
  `Q16` varchar(100) DEFAULT NULL,
  `Q17` varchar(100) DEFAULT NULL,
  `Q18` varchar(100) DEFAULT NULL,
  `Q19` varchar(100) DEFAULT NULL,
  `Q20` varchar(100) DEFAULT NULL,
  `Q21` varchar(100) DEFAULT NULL,
  `Q22` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificate_tc_all`
CREATE TABLE `certificate_tc_all` (
  `Cert_id` varchar(45) NOT NULL,
  `A1` varchar(45) DEFAULT NULL,
  `A2` varchar(45) DEFAULT NULL,
  `A3` varchar(45) DEFAULT NULL,
  `A4` varchar(45) DEFAULT NULL,
  `A5` varchar(45) DEFAULT NULL,
  `A6` varchar(45) DEFAULT NULL,
  `A7` varchar(45) DEFAULT NULL,
  `A8` varchar(45) DEFAULT NULL,
  `A9` varchar(45) DEFAULT NULL,
  `A10` varchar(45) DEFAULT NULL,
  `A11` varchar(45) DEFAULT NULL,
  `A12` varchar(45) DEFAULT NULL,
  `A13` varchar(45) DEFAULT NULL,
  `A14` varchar(45) DEFAULT NULL,
  `A15` varchar(45) DEFAULT NULL,
  `A16` varchar(45) DEFAULT NULL,
  `A17` varchar(45) DEFAULT NULL,
  `A18` varchar(45) DEFAULT NULL,
  `A19` varchar(45) DEFAULT NULL,
  `A20` varchar(45) DEFAULT NULL,
  `A21` varchar(45) DEFAULT NULL,
  `A22` varchar(45) DEFAULT NULL,
  `A23` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Cert_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificate_tc_print`
CREATE TABLE `certificate_tc_print` (
  `Cert_id` varchar(45) NOT NULL,
  `A1` varchar(45) DEFAULT NULL,
  `A2` varchar(45) DEFAULT NULL,
  `A3` varchar(45) DEFAULT NULL,
  `A4` varchar(45) DEFAULT NULL,
  `A5` varchar(45) DEFAULT NULL,
  `A6` varchar(45) DEFAULT NULL,
  `A7` varchar(45) DEFAULT NULL,
  `A8` varchar(45) DEFAULT NULL,
  `A9` varchar(45) DEFAULT NULL,
  `A10` varchar(45) DEFAULT NULL,
  `A11` varchar(45) DEFAULT NULL,
  `A12` varchar(45) DEFAULT NULL,
  `A13` varchar(45) DEFAULT NULL,
  `A14` varchar(45) DEFAULT NULL,
  `A15` varchar(45) DEFAULT NULL,
  `A16` varchar(45) DEFAULT NULL,
  `A17` varchar(45) DEFAULT NULL,
  `A18` varchar(45) DEFAULT NULL,
  `A19` varchar(45) DEFAULT NULL,
  `A20` varchar(45) DEFAULT NULL,
  `A21` varchar(45) DEFAULT NULL,
  `A22` varchar(45) DEFAULT NULL,
  `A23` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Cert_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificate_templates`
CREATE TABLE `certificate_templates` (
  `CertificateName` varchar(45) NOT NULL,
  `Head1` varchar(45) DEFAULT NULL,
  `HEad2` varchar(45) DEFAULT NULL,
  `Content1` varchar(500) DEFAULT NULL,
  `template_name` varchar(180) NOT NULL,
  `certificate_type` varchar(120) DEFAULT NULL,
  `page_size` varchar(40) DEFAULT 'A4',
  `orientation` varchar(20) DEFAULT 'portrait',
  `body_html` mediumtext,
  `placeholders_text` text,
  `header_note` varchar(500) DEFAULT NULL,
  `footer_note` varchar(500) DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`CertificateName`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `certificates`
CREATE TABLE `certificates` (
  `CertificateID` varchar(45) NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Certificate_Name` varchar(45) DEFAULT NULL,
  `examName` varchar(45) DEFAULT NULL,
  `Year_ passing` varchar(45) DEFAULT NULL,
  `Issued_Board` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  `RackNo` varchar(45) DEFAULT NULL,
  `SubmitedDate` varchar(45) DEFAULT NULL,
  `ReturnDate` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`CertificateID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `chequedetails`
CREATE TABLE `chequedetails` (
  `id` int NOT NULL,
  `From` varchar(45) DEFAULT NULL,
  `CReceivedDate` varchar(45) DEFAULT NULL,
  `CDate` varchar(45) DEFAULT NULL,
  `ChequeNo` varchar(45) DEFAULT NULL,
  `ChequeBank` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `DepositedDate` varchar(45) DEFAULT NULL,
  `DepositeID` varchar(45) DEFAULT NULL,
  `DepositedBank` varchar(45) DEFAULT NULL,
  `Status` varchar(45) DEFAULT NULL COMMENT 'Cleared\\\\nPending\\\\nBounced',
  `Purpose` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `company_employees`
CREATE TABLE `company_employees` (
  `id` int NOT NULL,
  `Company_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `company_profile`
CREATE TABLE `company_profile` (
  `id` varchar(45) NOT NULL,
  `Company_Name` varchar(45) DEFAULT NULL,
  `Head_Office_Address` varchar(45) DEFAULT NULL,
  `Est_year` varchar(15) DEFAULT NULL,
  `About_Company` varchar(1000) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `complaints`
CREATE TABLE `complaints` (
  `ID` int NOT NULL,
  `Stud_Id` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `ComplaintFrom` varchar(45) DEFAULT NULL,
  `Details` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Taken_Action` varchar(45) DEFAULT NULL,
  `Resolved` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `coursedetails`
CREATE TABLE `coursedetails` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Main_Subjects` varchar(100) DEFAULT NULL,
  `courseinwords` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `courseheads`
CREATE TABLE `courseheads` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `curricularactivities`
CREATE TABLE `curricularactivities` (
  `idCurricularActivities` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Activity` varchar(300) DEFAULT NULL,
  `ON_Date` varchar(45) DEFAULT NULL,
  `Remarks` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`idCurricularActivities`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `curricularactivitieslist`
CREATE TABLE `curricularactivitieslist` (
  `idCurricularActivitiesList` varchar(200) NOT NULL,
  PRIMARY KEY (`idCurricularActivitiesList`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `dbversion`
CREATE TABLE `dbversion` (
  `id` double NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `enquiry`
CREATE TABLE `enquiry` (
  `ID` int NOT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Query` varchar(45) DEFAULT NULL,
  `Other_Details` varchar(45) DEFAULT NULL,
  `Address` varchar(45) DEFAULT NULL,
  `Mobile-1` varchar(45) DEFAULT NULL,
  `Mobile-2` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `Remarks-1` varchar(45) DEFAULT NULL,
  `Remarks-2` varchar(45) DEFAULT NULL,
  `Remarks-3` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `erp_sessions`
CREATE TABLE `erp_sessions` (
  `username` varchar(50) DEFAULT NULL,
  `session_id` varchar(100) DEFAULT NULL,
  `expires` bigint DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- Table `erp_users`
CREATE TABLE `erp_users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) DEFAULT NULL,
  `password` varchar(255) DEFAULT NULL,
  `role` varchar(20) DEFAULT 'admin',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=107 DEFAULT CHARSET=utf8mb3;

-- Table `exams_absents`
CREATE TABLE `exams_absents` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Paper-1` tinyint(1) DEFAULT '0',
  `Paper-2` tinyint(1) DEFAULT '0',
  `Paper-3` tinyint(1) DEFAULT '0',
  `Paper-4` tinyint(1) DEFAULT '0',
  `Paper-5` tinyint(1) DEFAULT '0',
  `Paper-6` tinyint(1) DEFAULT '0',
  `Paper-7` tinyint(1) DEFAULT '0',
  `Paper-8` tinyint(1) DEFAULT '0',
  `Paper-9` tinyint(1) DEFAULT '0',
  `Paper-10` tinyint(1) DEFAULT '0',
  `Paper-11` tinyint(1) DEFAULT '0',
  `Paper-12` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_credits`
CREATE TABLE `exams_credits` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Paper-1` double DEFAULT '0',
  `Paper-2` double DEFAULT '0',
  `Paper-3` double DEFAULT '0',
  `Paper-4` double DEFAULT '0',
  `Paper-5` double DEFAULT '0',
  `Paper-6` double DEFAULT '0',
  `Paper-7` double DEFAULT '0',
  `Paper-8` double DEFAULT '0',
  `Paper-9` double DEFAULT '0',
  `Paper-10` double DEFAULT '0',
  `Paper-11` double DEFAULT '0',
  `Paper-12` double DEFAULT '0',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_grades`
CREATE TABLE `exams_grades` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Min` int DEFAULT NULL,
  `Max` int DEFAULT NULL,
  `Remark` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_marks`
CREATE TABLE `exams_marks` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Paper-1` double DEFAULT '0',
  `Paper-2` double DEFAULT '0',
  `Paper-3` double DEFAULT '0',
  `Paper-4` double DEFAULT '0',
  `Paper-5` double DEFAULT '0',
  `Paper-6` double DEFAULT '0',
  `Paper-7` double DEFAULT '0',
  `Paper-8` double DEFAULT '0',
  `Paper-9` double DEFAULT '0',
  `Paper-10` double DEFAULT '0',
  `Paper-11` double DEFAULT '0',
  `Paper-12` double DEFAULT '0',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_marks_grades`
CREATE TABLE `exams_marks_grades` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Paper-1` varchar(45) DEFAULT '0',
  `Paper-2` varchar(45) DEFAULT '0',
  `Paper-3` varchar(45) DEFAULT '0',
  `Paper-4` varchar(45) DEFAULT '0',
  `Paper-5` varchar(45) DEFAULT '0',
  `Paper-6` varchar(45) DEFAULT '0',
  `Paper-7` varchar(45) DEFAULT '0',
  `Paper-8` varchar(45) DEFAULT '0',
  `Paper-9` varchar(45) DEFAULT '0',
  `Paper-10` varchar(45) DEFAULT '0',
  `Paper-11` varchar(45) DEFAULT '0',
  `Paper-12` varchar(45) DEFAULT '0',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_pd_exams_list`
CREATE TABLE `exams_pd_exams_list` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_pd_papernamesandmaxpassmarks`
CREATE TABLE `exams_pd_papernamesandmaxpassmarks` (
  `ID` int NOT NULL COMMENT '0',
  `Course` varchar(45) DEFAULT NULL COMMENT '1',
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL COMMENT '2',
  `Paper1` varchar(45) DEFAULT '0' COMMENT '3',
  `MaxMark1` int DEFAULT '0' COMMENT '4',
  `PassMark1` int DEFAULT '0' COMMENT '5',
  `Paper2` varchar(45) DEFAULT '0' COMMENT '6',
  `MaxMark2` int DEFAULT '0' COMMENT '7',
  `PassMark2` int DEFAULT '0' COMMENT '8',
  `Paper3` varchar(45) DEFAULT '0' COMMENT '9',
  `MaxMark3` int DEFAULT '0' COMMENT '10',
  `PassMark3` int DEFAULT '0' COMMENT '11',
  `Paper4` varchar(45) DEFAULT '0' COMMENT '12',
  `MaxMark4` int DEFAULT '0' COMMENT '13',
  `PassMark4` int DEFAULT '0' COMMENT '14',
  `Paper5` varchar(45) DEFAULT '0' COMMENT '15',
  `MaxMark5` int DEFAULT '0' COMMENT '16',
  `PassMark5` int DEFAULT '0' COMMENT '17',
  `Paper6` varchar(45) DEFAULT '0' COMMENT '18',
  `MaxMark6` int DEFAULT '0' COMMENT '19',
  `PassMark6` int DEFAULT '0' COMMENT '20',
  `Paper7` varchar(45) DEFAULT '0' COMMENT '21',
  `MaxMark7` int DEFAULT '0' COMMENT '22',
  `PassMark7` int DEFAULT '0' COMMENT '23',
  `Paper8` varchar(45) DEFAULT '0' COMMENT '24',
  `MaxMark8` int DEFAULT '0' COMMENT '25',
  `PassMark8` int DEFAULT '0' COMMENT '26',
  `Paper9` varchar(45) DEFAULT '0' COMMENT '27',
  `MaxMark9` int DEFAULT '0' COMMENT '28',
  `PassMark9` int DEFAULT '0' COMMENT '29',
  `Paper10` varchar(45) DEFAULT '0' COMMENT '30',
  `MaxMark10` int DEFAULT '0' COMMENT '31',
  `PassMark10` int DEFAULT '0' COMMENT '32',
  `Paper11` varchar(45) DEFAULT '0' COMMENT '33',
  `MaxMark11` int DEFAULT '0' COMMENT '34',
  `PassMark11` int DEFAULT '0' COMMENT '35',
  `Paper12` varchar(45) DEFAULT '0' COMMENT '36',
  `MaxMark12` int DEFAULT '0' COMMENT '37',
  `PassMark12` int DEFAULT '0' COMMENT '38',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `exams_pd_total_papers`
CREATE TABLE `exams_pd_total_papers` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Total_Papers` int DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `expenses`
CREATE TABLE `expenses` (
  `ID` int NOT NULL,
  `ExpName` varchar(45) DEFAULT NULL,
  `ExpDate` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Details-1` varchar(100) DEFAULT NULL,
  `Details-2` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `expenses_receipts`
CREATE TABLE `expenses_receipts` (
  `ID` int NOT NULL,
  `ExpName` varchar(45) DEFAULT NULL,
  `ExpDate` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Details-1` varchar(100) DEFAULT NULL,
  `Details-2` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `face_attendance_daily_marks`
CREATE TABLE `face_attendance_daily_marks` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `student_id` varchar(45) NOT NULL,
  `student_name` varchar(150) NOT NULL DEFAULT '',
  `attendance_date` date NOT NULL,
  `first_seen_at` datetime NOT NULL,
  `last_seen_at` datetime NOT NULL,
  `scan_count` int NOT NULL DEFAULT '1',
  `device_id` varchar(100) NOT NULL DEFAULT '',
  `device_name` varchar(150) NOT NULL DEFAULT '',
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `gps_accuracy_meters` decimal(10,2) DEFAULT NULL,
  `location_text` varchar(255) NOT NULL DEFAULT '',
  `confidence_score` decimal(5,4) DEFAULT NULL,
  `student_exists` tinyint(1) NOT NULL DEFAULT '1',
  `latest_event_key` varchar(128) NOT NULL DEFAULT '',
  `payload_json` longtext,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_face_attendance_daily` (`student_id`,`attendance_date`),
  KEY `idx_face_attendance_daily_date` (`attendance_date`),
  KEY `idx_face_attendance_daily_device` (`device_id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `face_attendance_devices`
CREATE TABLE `face_attendance_devices` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `device_id` varchar(100) NOT NULL,
  `device_name` varchar(150) NOT NULL DEFAULT '',
  `last_seen_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_sync_ip` varchar(64) NOT NULL DEFAULT '',
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `notes` varchar(255) NOT NULL DEFAULT '',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_face_attendance_device` (`device_id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `face_attendance_records`
CREATE TABLE `face_attendance_records` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `event_key` varchar(128) NOT NULL,
  `student_id` varchar(45) NOT NULL,
  `student_name` varchar(150) NOT NULL DEFAULT '',
  `attendance_time` datetime NOT NULL,
  `attendance_date` date NOT NULL,
  `device_id` varchar(100) NOT NULL DEFAULT '',
  `device_name` varchar(150) NOT NULL DEFAULT '',
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `gps_accuracy_meters` decimal(10,2) DEFAULT NULL,
  `location_text` varchar(255) NOT NULL DEFAULT '',
  `confidence_score` decimal(5,4) DEFAULT NULL,
  `source` varchar(60) NOT NULL DEFAULT 'android_face_app',
  `remarks` varchar(255) NOT NULL DEFAULT '',
  `student_exists` tinyint(1) NOT NULL DEFAULT '1',
  `sync_status` varchar(20) NOT NULL DEFAULT 'synced',
  `payload_json` longtext,
  `sync_token` varchar(120) NOT NULL DEFAULT '',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_face_attendance_event_key` (`event_key`),
  KEY `idx_face_attendance_student_date` (`student_id`,`attendance_date`),
  KEY `idx_face_attendance_device_time` (`device_id`,`attendance_time`),
  KEY `idx_face_attendance_date` (`attendance_date`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `face_attendance_users`
CREATE TABLE `face_attendance_users` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `student_id` varchar(45) NOT NULL,
  `student_name` varchar(150) NOT NULL DEFAULT '',
  `face_embeddings` longtext NOT NULL,
  `embedding_length` int NOT NULL DEFAULT '0',
  `face_hash` varchar(128) NOT NULL DEFAULT '',
  `source_device_id` varchar(100) NOT NULL DEFAULT '',
  `source_device_name` varchar(150) NOT NULL DEFAULT '',
  `sync_token` varchar(120) NOT NULL DEFAULT '',
  `payload_json` longtext,
  `first_synced_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_synced_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_face_attendance_user_student` (`student_id`),
  KEY `idx_face_attendance_user_name` (`student_name`),
  KEY `idx_face_attendance_user_hash` (`face_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `faculty`
CREATE TABLE `faculty` (
  `Facultyid` varchar(45) NOT NULL COMMENT '0',
  `Faculty_Name` varchar(45) DEFAULT NULL COMMENT '1',
  `Last_Name` varchar(45) DEFAULT NULL COMMENT '2',
  `Designation` varchar(45) DEFAULT NULL COMMENT '3',
  `department` varchar(45) DEFAULT NULL COMMENT '4',
  `Qualification` varchar(45) DEFAULT NULL COMMENT '5',
  `Experience` varchar(45) DEFAULT NULL COMMENT '6',
  `Gender` varchar(45) DEFAULT NULL COMMENT '7',
  `DOB` varchar(45) DEFAULT NULL COMMENT '8',
  `doj` varchar(45) DEFAULT NULL COMMENT '9',
  `Address` varchar(200) DEFAULT NULL COMMENT '10',
  `Landline` varchar(45) DEFAULT NULL COMMENT '11',
  `MobileNo` varchar(45) DEFAULT NULL COMMENT '12',
  `website` varchar(45) DEFAULT NULL COMMENT '13',
  `BooksPublished` varchar(200) DEFAULT NULL COMMENT '14',
  `National Journals` varchar(200) DEFAULT NULL COMMENT '15',
  `International Journals` varchar(200) DEFAULT NULL COMMENT '16',
  `Seminars_Conference` varchar(200) DEFAULT NULL COMMENT '17',
  `Teaching_Nonteaching` varchar(45) DEFAULT NULL COMMENT '18',
  `BloodGroup` varchar(45) DEFAULT NULL COMMENT '19',
  `Employment_Type` varchar(45) DEFAULT NULL COMMENT '20',
  `Remarks` varchar(200) DEFAULT NULL COMMENT '21',
  `email` varchar(45) DEFAULT NULL COMMENT '22',
  `Active` bit(1) DEFAULT NULL,
  PRIMARY KEY (`Facultyid`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_complaints`
CREATE TABLE `faculty_complaints` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(45) DEFAULT NULL,
  `Complaint` varchar(300) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_document_vault`
CREATE TABLE `faculty_document_vault` (
  `id` int NOT NULL AUTO_INCREMENT,
  `FacultyID` varchar(45) NOT NULL,
  `DocumentType` varchar(45) NOT NULL,
  `Title` varchar(180) DEFAULT NULL,
  `FileName` varchar(255) NOT NULL,
  `MimeType` varchar(120) DEFAULT NULL,
  `FileSize` bigint DEFAULT NULL,
  `IssueDate` varchar(20) DEFAULT NULL,
  `ExpiryDate` varchar(20) DEFAULT NULL,
  `RenewalReminderDate` varchar(20) DEFAULT NULL,
  `Remarks` varchar(300) DEFAULT NULL,
  `UploadedBy` varchar(60) DEFAULT NULL,
  `UploadedOn` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ActualFile` longblob,
  PRIMARY KEY (`id`),
  KEY `idx_faculty_document_vault_faculty` (`FacultyID`),
  KEY `idx_faculty_document_vault_type` (`DocumentType`),
  KEY `idx_faculty_document_vault_expiry` (`ExpiryDate`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_general_staff_appraisal`
CREATE TABLE `faculty_general_staff_appraisal` (
  `Faculty_Id` varchar(45) NOT NULL,
  `Education` varchar(45) DEFAULT NULL,
  `Education_Remarks` varchar(45) DEFAULT NULL,
  `Experience` varchar(45) DEFAULT NULL,
  `Experience_Remarks` varchar(45) DEFAULT NULL,
  `Technical_Knowledge` varchar(45) DEFAULT NULL,
  `Technical_Knowledge_Remarks` varchar(45) DEFAULT NULL,
  `CoordinationwithCoWorker` varchar(45) DEFAULT NULL,
  `CoordinationwithCoWorker_Remarks` varchar(45) DEFAULT NULL,
  `BehaviourWithSupperiors` varchar(45) DEFAULT NULL,
  `BehaviourWithSupperiors_Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Faculty_Id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_holidays`
CREATE TABLE `faculty_holidays` (
  `id` int NOT NULL AUTO_INCREMENT,
  `HolidayDate` varchar(20) NOT NULL,
  `Title` varchar(120) NOT NULL,
  `HolidayType` varchar(45) NOT NULL DEFAULT 'Holiday',
  `AppliesTo` varchar(80) NOT NULL DEFAULT 'All Faculty',
  `Remarks` varchar(250) DEFAULT NULL,
  `CreatedOn` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_faculty_holidays_date` (`HolidayDate`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_late_register`
CREATE TABLE `faculty_late_register` (
  `id` int NOT NULL AUTO_INCREMENT,
  `FacultyID` varchar(45) NOT NULL,
  `OnDate` varchar(20) NOT NULL,
  `FirstPunch` varchar(20) DEFAULT NULL,
  `LastPunch` varchar(20) DEFAULT NULL,
  `GraceTime` varchar(10) NOT NULL DEFAULT '09:15',
  `LateMinutes` int NOT NULL DEFAULT '0',
  `Severity` varchar(20) NOT NULL DEFAULT 'On Time',
  `Notes` varchar(250) DEFAULT NULL,
  `CreatedOn` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_faculty_late_day` (`FacultyID`,`OnDate`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_leave_applications`
CREATE TABLE `faculty_leave_applications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `FacultyID` varchar(45) NOT NULL,
  `LeaveType` varchar(50) NOT NULL,
  `FromDate` varchar(20) NOT NULL,
  `ToDate` varchar(20) NOT NULL,
  `TotalDays` double NOT NULL DEFAULT '1',
  `SessionMode` varchar(30) NOT NULL DEFAULT 'Full Day',
  `Reason` varchar(500) DEFAULT NULL,
  `AppliedOn` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `Status` varchar(20) NOT NULL DEFAULT 'Pending',
  `ApproverID` varchar(50) CHARACTER SET utf8mb4 DEFAULT NULL,
  `ApproverNote` varchar(300) DEFAULT NULL,
  `DecisionOn` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_faculty_leave_applications_faculty` (`FacultyID`),
  KEY `idx_faculty_leave_applications_status` (`Status`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1;

-- Table `faculty_leave_settings`
CREATE TABLE `faculty_leave_settings` (
  `idFaculty_Leaves` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `Casual_Leaves` int DEFAULT NULL,
  `Sick_Leaves` int DEFAULT NULL,
  `Earned_Leaves` int DEFAULT NULL,
  PRIMARY KEY (`idFaculty_Leaves`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_memos`
CREATE TABLE `faculty_memos` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(45) DEFAULT NULL,
  `Memo` varchar(300) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_performance`
CREATE TABLE `faculty_performance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `SubjectTitle` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_profile_extended`
CREATE TABLE `faculty_profile_extended` (
  `FacultyID` varchar(45) NOT NULL,
  `MaritalStatus` varchar(45) DEFAULT NULL,
  `AadhaarNo` varchar(45) DEFAULT NULL,
  `PanNo` varchar(45) DEFAULT NULL,
  `EmergencyContactName` varchar(80) DEFAULT NULL,
  `EmergencyContactNo` varchar(45) DEFAULT NULL,
  `AlternateMobile` varchar(45) DEFAULT NULL,
  `CurrentAddress` varchar(200) DEFAULT NULL,
  `PermanentAddress` varchar(200) DEFAULT NULL,
  `City` varchar(60) DEFAULT NULL,
  `State` varchar(60) DEFAULT NULL,
  `Pincode` varchar(20) DEFAULT NULL,
  `Country` varchar(60) DEFAULT NULL,
  `BankName` varchar(80) DEFAULT NULL,
  `BankAccountNo` varchar(60) DEFAULT NULL,
  `IFSCCode` varchar(30) DEFAULT NULL,
  `BranchName` varchar(80) DEFAULT NULL,
  `UANNo` varchar(45) DEFAULT NULL,
  `PFNo` varchar(45) DEFAULT NULL,
  `ESINo` varchar(45) DEFAULT NULL,
  `SalaryGrade` varchar(45) DEFAULT NULL,
  `ReportingTo` varchar(80) DEFAULT NULL,
  `SubjectSpecialization` varchar(200) DEFAULT NULL,
  `PrimarySubject` varchar(80) DEFAULT NULL,
  `SecondarySubject` varchar(80) DEFAULT NULL,
  `ShiftName` varchar(45) DEFAULT NULL,
  `JoiningSource` varchar(80) DEFAULT NULL,
  `TransportRequired` varchar(20) DEFAULT NULL,
  `HostelIncharge` varchar(20) DEFAULT NULL,
  `BiometricEnrollID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`FacultyID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_publications`
CREATE TABLE `faculty_publications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `FacultyID` varchar(45) NOT NULL,
  `PublicationType` varchar(45) NOT NULL,
  `Title` varchar(200) NOT NULL,
  `PublisherOrJournal` varchar(120) DEFAULT NULL,
  `PublicationYear` varchar(20) DEFAULT NULL,
  `ISBN_ISSN` varchar(45) DEFAULT NULL,
  `IndexedIn` varchar(80) DEFAULT NULL,
  `Remarks` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_faculty_publications_faculty` (`FacultyID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `faculty_salary_slips`
CREATE TABLE `faculty_salary_slips` (
  `id` int NOT NULL AUTO_INCREMENT,
  `FacultyID` varchar(45) NOT NULL,
  `SalaryMonth` varchar(7) NOT NULL,
  `BasicPay` double NOT NULL DEFAULT '0',
  `TotalAdditions` double NOT NULL DEFAULT '0',
  `TotalDeductions` double NOT NULL DEFAULT '0',
  `TotalIncrements` double NOT NULL DEFAULT '0',
  `GrossPay` double NOT NULL DEFAULT '0',
  `NetPay` double NOT NULL DEFAULT '0',
  `Remarks` varchar(250) DEFAULT NULL,
  `BreakdownJSON` longtext,
  `GeneratedBy` varchar(60) DEFAULT NULL,
  `GeneratedOn` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_faculty_salary_month` (`FacultyID`,`SalaryMonth`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyacademicdetails`
CREATE TABLE `facultyacademicdetails` (
  `ID` varchar(45) NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Qualify_Exam` varchar(45) DEFAULT NULL,
  `Year_Of_Passing` varchar(45) DEFAULT NULL,
  `Board_Institute` varchar(45) DEFAULT NULL,
  `Class_Division` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyappraisalreports`
CREATE TABLE `facultyappraisalreports` (
  `FacultyID` varchar(45) NOT NULL,
  `Education` varchar(45) DEFAULT NULL,
  `Experience` varchar(45) DEFAULT NULL,
  `TechnicalKnowledge` varchar(45) DEFAULT NULL,
  `Punctuality` varchar(45) DEFAULT NULL,
  `CoorniationWithCoWorker` varchar(45) DEFAULT NULL,
  `BehaviorWithSuperiors` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`FacultyID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyattendance`
CREATE TABLE `facultyattendance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `OnDate` varchar(10) DEFAULT NULL,
  `Leave` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyattendancemonth`
CREATE TABLE `facultyattendancemonth` (
  `facultyID` varchar(45) NOT NULL,
  `Jan` int DEFAULT NULL,
  `Feb` int DEFAULT NULL,
  `Mar` int DEFAULT NULL,
  `Apr` int DEFAULT NULL,
  `May` int DEFAULT NULL,
  `Jun` int DEFAULT NULL,
  `Jul` int DEFAULT NULL,
  `Aug` int DEFAULT NULL,
  `Sep` int DEFAULT NULL,
  `Oct` int DEFAULT NULL,
  `Nov` int DEFAULT NULL,
  `Dec` int DEFAULT NULL,
  PRIMARY KEY (`facultyID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyimages`
CREATE TABLE `facultyimages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Photo` longblob,
  `Relation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `facultyincrements`
CREATE TABLE `facultyincrements` (
  `id` int NOT NULL,
  `Faculty_Id` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fee_consessions`
CREATE TABLE `fee_consessions` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Feetype` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `Remarks1` varchar(100) DEFAULT NULL,
  `Remarks2` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fee_counters`
CREATE TABLE `fee_counters` (
  `name` varchar(50) NOT NULL,
  `value` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fee_transportfeestrcuture`
CREATE TABLE `fee_transportfeestrcuture` (
  `id` int NOT NULL,
  `Route` varchar(45) DEFAULT NULL,
  `Stop` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `FeeType` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_account2`
CREATE TABLE `fees_account2` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_audit_log`
CREATE TABLE `fees_audit_log` (
  `id` int NOT NULL AUTO_INCREMENT,
  `action` varchar(60) NOT NULL,
  `entity_type` varchar(60) NOT NULL,
  `entity_id` varchar(80) DEFAULT NULL,
  `stud_id` varchar(45) DEFAULT NULL,
  `course` varchar(45) DEFAULT NULL,
  `section` varchar(45) DEFAULT NULL,
  `academic_year` varchar(45) DEFAULT NULL,
  `fee_type` varchar(80) DEFAULT NULL,
  `amount` double DEFAULT NULL,
  `receipt_no` varchar(45) DEFAULT NULL,
  `remarks` varchar(300) DEFAULT NULL,
  `payload_json` longtext,
  `actor_username` varchar(60) DEFAULT NULL,
  `actor_role` varchar(30) DEFAULT NULL,
  `actor_ip` varchar(80) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fees_audit_log_stud` (`stud_id`),
  KEY `idx_fees_audit_log_action` (`action`),
  KEY `idx_fees_audit_log_created` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=latin1;

-- Table `fees_feefines`
CREATE TABLE `fees_feefines` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `FeeType` varchar(45) DEFAULT NULL,
  `AfterDate` varchar(45) DEFAULT NULL,
  `Fine` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_feestransactions`
CREATE TABLE `fees_feestransactions` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL COMMENT '1',
  `ST_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Amount_Paid` double DEFAULT NULL COMMENT '5',
  `On_Date` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL COMMENT '7',
  `Details` varchar(145) DEFAULT NULL,
  `Time` varchar(45) DEFAULT NULL COMMENT '9',
  `PaidBy` varchar(145) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL COMMENT '11',
  `Fee_Reciept_No` int DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_feestructure`
CREATE TABLE `fees_feestructure` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `AddToDue` tinyint(1) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `StudSeatType` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_misli_collections`
CREATE TABLE `fees_misli_collections` (
  `id` int NOT NULL,
  `Group` varchar(45) DEFAULT NULL,
  `Sub_Group` varchar(45) DEFAULT NULL,
  `Dept_Course_Other` varchar(45) DEFAULT NULL,
  `Paid_By` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Remarks1` varchar(145) DEFAULT NULL,
  `Remarks2` varchar(145) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_misli_groupheaders`
CREATE TABLE `fees_misli_groupheaders` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_misli_subgroupheaders`
CREATE TABLE `fees_misli_subgroupheaders` (
  `id` int NOT NULL,
  `Group` varchar(45) DEFAULT NULL,
  `SubGroup` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_refunds`
CREATE TABLE `fees_refunds` (
  `id` int NOT NULL COMMENT '0',
  `Stud_ID` varchar(45) DEFAULT NULL COMMENT '1',
  `Type` varchar(45) DEFAULT NULL COMMENT '2',
  `Amount` varchar(45) DEFAULT NULL COMMENT '3',
  `On_Date` varchar(45) DEFAULT NULL COMMENT '4',
  `On_Time` varchar(45) DEFAULT NULL COMMENT '5',
  `Academic_Year` varchar(45) DEFAULT NULL COMMENT '6',
  `Purpose` varchar(100) DEFAULT NULL COMMENT '7',
  `Details` varchar(45) DEFAULT NULL COMMENT '8',
  `Remarks` varchar(45) DEFAULT NULL COMMENT '9',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `fees_studentfeesstructure`
CREATE TABLE `fees_studentfeesstructure` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `STName` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `files`
CREATE TABLE `files` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `File_name` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  `FileNamewithExt` varchar(100) DEFAULT NULL,
  `ActualFile` longblob,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `gatepass`
CREATE TABLE `gatepass` (
  `idGatePass` int NOT NULL,
  `VisitorName` varchar(45) DEFAULT NULL,
  `Purpose` varchar(45) DEFAULT NULL,
  `ToMeet` varchar(45) DEFAULT NULL,
  `VehicleDetails` varchar(45) DEFAULT NULL,
  `InDate` varchar(45) DEFAULT NULL,
  `InTime` varchar(45) DEFAULT NULL,
  `OutDate` varchar(45) DEFAULT NULL,
  `OutTime` varchar(45) DEFAULT NULL,
  `GatePassOfficer` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`idGatePass`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `gatepassofficers`
CREATE TABLE `gatepassofficers` (
  `idGatePassOfficers` varchar(25) NOT NULL,
  PRIMARY KEY (`idGatePassOfficers`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `grades_point`
CREATE TABLE `grades_point` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Points` double DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hallticketprinting1`
CREATE TABLE `hallticketprinting1` (
  `MainHeading` varchar(100) NOT NULL,
  `Subheading1` varchar(45) DEFAULT NULL,
  `Subheading2` varchar(45) DEFAULT NULL,
  `Subject1` varchar(45) DEFAULT NULL,
  `Timings1` varchar(45) DEFAULT NULL,
  `Subject2` varchar(45) DEFAULT NULL,
  `Timings2` varchar(45) DEFAULT NULL,
  `Subject3` varchar(45) DEFAULT NULL,
  `Timings3` varchar(45) DEFAULT NULL,
  `Subject4` varchar(45) DEFAULT NULL,
  `Timings4` varchar(45) DEFAULT NULL,
  `Subject5` varchar(45) DEFAULT NULL,
  `Timings5` varchar(45) DEFAULT NULL,
  `Subject6` varchar(45) DEFAULT NULL,
  `Timings6` varchar(45) DEFAULT NULL,
  `Subject7` varchar(45) DEFAULT NULL,
  `Timings7` varchar(45) DEFAULT NULL,
  `Subject8` varchar(45) DEFAULT NULL,
  `Timings8` varchar(45) DEFAULT NULL,
  `Subject9` varchar(45) DEFAULT NULL,
  `Timings9` varchar(45) DEFAULT NULL,
  `Subject10` varchar(45) DEFAULT NULL,
  `Timings10` varchar(45) DEFAULT NULL,
  `Subject11` varchar(45) DEFAULT NULL,
  `Timings11` varchar(45) DEFAULT NULL,
  `Subject12` varchar(45) DEFAULT NULL,
  `Timings12` varchar(45) DEFAULT NULL,
  `Otherdetails1` varchar(100) DEFAULT NULL,
  `Otherdetails2` varchar(100) DEFAULT NULL,
  `Otherdetails3` varchar(100) DEFAULT NULL,
  `Otherdetails4` varchar(100) DEFAULT NULL,
  `Otherdetails5` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`MainHeading`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostel_blocks_rooms_beds`
CREATE TABLE `hostel_blocks_rooms_beds` (
  `hostelid` varchar(45) DEFAULT NULL,
  `Block` varchar(45) NOT NULL,
  `Room` varchar(45) NOT NULL,
  `Beds` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Room`,`Block`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostelblocks`
CREATE TABLE `hostelblocks` (
  `idHostelBlocks` int NOT NULL,
  `Hostel` varchar(45) DEFAULT NULL,
  `Block` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`idHostelBlocks`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostelrooms`
CREATE TABLE `hostelrooms` (
  `idHostelRooms` int NOT NULL,
  `Hostel` varchar(45) DEFAULT NULL,
  `Block` varchar(45) DEFAULT NULL,
  `Room` varchar(45) DEFAULT NULL,
  `Capacity` int DEFAULT NULL,
  PRIMARY KEY (`idHostelRooms`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostelslist`
CREATE TABLE `hostelslist` (
  `HostelId` varchar(45) NOT NULL,
  PRIMARY KEY (`HostelId`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostlers`
CREATE TABLE `hostlers` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Hostel_Name` varchar(45) DEFAULT NULL,
  `BlockNo` varchar(45) DEFAULT NULL,
  `RoomNo` varchar(45) DEFAULT NULL,
  `Doj` varchar(45) DEFAULT NULL,
  `Health_Issues_1` varchar(200) DEFAULT NULL,
  `Health_Issues_2` varchar(200) DEFAULT NULL,
  `Remarks_1` varchar(200) DEFAULT NULL,
  `Remarks_2` varchar(45) DEFAULT NULL,
  `Foodhabits` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `hostlers_info`
CREATE TABLE `hostlers_info` (
  `SNo` int DEFAULT NULL COMMENT '0',
  `AcademicYear` varchar(45) DEFAULT NULL COMMENT '1',
  `Stud_ID` varchar(45) DEFAULT NULL COMMENT '2',
  `Stud_Name` varchar(45) DEFAULT NULL COMMENT '3',
  `Course` varchar(45) DEFAULT NULL COMMENT '4',
  `Hostel` varchar(45) NOT NULL COMMENT '5',
  `Block` varchar(45) NOT NULL COMMENT '6',
  `Room` varchar(45) NOT NULL COMMENT '7',
  `Bed` varchar(45) NOT NULL COMMENT '8',
  `Stud_Hostel_ID` varchar(45) DEFAULT NULL COMMENT '9',
  `On_Date` varchar(45) DEFAULT NULL COMMENT '10',
  `At_Time` varchar(45) DEFAULT NULL COMMENT '11',
  `HealthIssue1` varchar(100) DEFAULT NULL COMMENT '12',
  `HealthIssue2` varchar(100) DEFAULT NULL COMMENT '13',
  `Remark1` varchar(100) DEFAULT NULL COMMENT '14',
  `Remark2` varchar(100) DEFAULT NULL COMMENT '15',
  PRIMARY KEY (`Hostel`,`Block`,`Room`,`Bed`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `institutelogo`
CREATE TABLE `institutelogo` (
  `InstituteLogo` longblob NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `inventory_issues`
CREATE TABLE `inventory_issues` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `ItemName` varchar(45) DEFAULT NULL,
  `InvoiceNo` varchar(45) DEFAULT NULL,
  `OutVoiceNo` varchar(45) DEFAULT NULL,
  `SalesDate` varchar(45) DEFAULT NULL,
  `Issed` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `inventory_stock`
CREATE TABLE `inventory_stock` (
  `ID` int NOT NULL,
  `Name_Item` varchar(45) DEFAULT NULL,
  `InvoiceNo` varchar(45) DEFAULT NULL,
  `CP` varchar(45) DEFAULT NULL,
  `SP` varchar(45) DEFAULT NULL,
  `Quantity` varchar(45) DEFAULT NULL,
  `DOP` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `inventory_transactions`
CREATE TABLE `inventory_transactions` (
  `ID` int NOT NULL,
  `Name_Item` varchar(45) DEFAULT NULL,
  `Sold_To` varchar(45) DEFAULT NULL,
  `InvoiceNo` varchar(45) DEFAULT NULL,
  `OutVoiceNO` varchar(45) DEFAULT NULL,
  `Quantity` int DEFAULT NULL,
  `Sales_Date` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `issuedtccertificates`
CREATE TABLE `issuedtccertificates` (
  `id` int NOT NULL,
  `Stud_Id` varchar(45) DEFAULT NULL,
  `IsitDuplicate` tinyint(1) DEFAULT NULL,
  `StudName` varchar(45) DEFAULT NULL,
  `DOB` varchar(45) DEFAULT NULL,
  `Nationality` varchar(45) DEFAULT NULL,
  `Religion_caste` varchar(45) DEFAULT NULL,
  `doj` varchar(45) DEFAULT NULL,
  `dol` varchar(45) DEFAULT NULL,
  `classinwords` varchar(45) DEFAULT NULL,
  `subjects` varchar(45) DEFAULT NULL,
  `QualifiedPromotiontoHigherCLass` varchar(45) DEFAULT NULL,
  `feespaid` varchar(45) DEFAULT NULL,
  `StartingCourseYear` varchar(45) DEFAULT NULL,
  `EndingCourseYear` varchar(45) DEFAULT NULL,
  `Conduct` varchar(45) DEFAULT NULL,
  `Attendance` varchar(45) DEFAULT NULL,
  `Abilities` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `leaves`
CREATE TABLE `leaves` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(250) DEFAULT NULL,
  `FromDate` varchar(45) DEFAULT NULL,
  `ToDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `lecturerlogin`
CREATE TABLE `lecturerlogin` (
  `idLecturerLogin` int NOT NULL,
  `Username` varchar(45) DEFAULT NULL,
  `Password` varchar(45) DEFAULT NULL,
  `Department` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idLecturerLogin`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `library_bookdetails`
CREATE TABLE `library_bookdetails` (
  `AccessNo` varchar(45) NOT NULL,
  `ISBNNo` varchar(45) DEFAULT NULL,
  `Title` varchar(45) DEFAULT NULL,
  `Edition` varchar(45) DEFAULT NULL,
  `Authors` varchar(45) DEFAULT NULL,
  `Publisher` varchar(150) DEFAULT NULL,
  `Description` varchar(45) DEFAULT NULL,
  `DOP` varchar(45) DEFAULT NULL,
  `Price` double DEFAULT NULL,
  `Courses` varchar(45) DEFAULT NULL,
  `ConditionOfBook` varchar(45) DEFAULT NULL,
  `RowNo` varchar(45) DEFAULT NULL,
  `RackNo` varchar(45) DEFAULT NULL,
  `Binding` tinyint(1) DEFAULT NULL,
  `Status` tinyint(1) DEFAULT NULL,
  `Remarks` varchar(65) DEFAULT NULL,
  `TotalPages` int DEFAULT NULL,
  PRIMARY KEY (`AccessNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `library_booksissued`
CREATE TABLE `library_booksissued` (
  `ID` int NOT NULL,
  `AccessNo` varchar(45) DEFAULT NULL,
  `Stid` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `issueddate` varchar(45) DEFAULT NULL,
  `Duedate` varchar(45) DEFAULT NULL,
  `ReturnedDate` varchar(45) DEFAULT NULL,
  `Status_Returned` tinyint(1) DEFAULT NULL,
  `fine` double DEFAULT NULL,
  `condition` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `library_publishers`
CREATE TABLE `library_publishers` (
  `Publisher` varchar(45) NOT NULL,
  PRIMARY KEY (`Publisher`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `library_rackno`
CREATE TABLE `library_rackno` (
  `RackNo` varchar(45) NOT NULL,
  PRIMARY KEY (`RackNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `library_rowno`
CREATE TABLE `library_rowno` (
  `RowNo` varchar(45) NOT NULL,
  PRIMARY KEY (`RowNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `markscombination`
CREATE TABLE `markscombination` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Percent` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `medical_attributes`
CREATE TABLE `medical_attributes` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `OFType` varchar(45) DEFAULT NULL,
  `Total` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `message_templates`
CREATE TABLE `message_templates` (
  `id` int NOT NULL AUTO_INCREMENT,
  `template_name` varchar(180) NOT NULL,
  `channel_type` varchar(40) DEFAULT 'multichannel',
  `subject_line` varchar(255) DEFAULT NULL,
  `body_text` mediumtext,
  `placeholders_text` text,
  `notes` varchar(500) DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `nocreport`
CREATE TABLE `nocreport` (
  `StudentName` varchar(45) DEFAULT NULL,
  `Fname` varchar(45) DEFAULT NULL,
  `RNo` varchar(45) NOT NULL,
  `AdmYear` varchar(45) DEFAULT NULL,
  `Branch` varchar(45) DEFAULT NULL,
  `Current_Class/Year` varchar(100) DEFAULT NULL,
  `Transfer_College_From` varchar(75) DEFAULT NULL,
  `Transfer_College_To` varchar(75) DEFAULT NULL,
  `NOCSNO` varchar(45) DEFAULT NULL,
  `Affliated_University` varchar(50) DEFAULT NULL,
  `NOC_Issued` varchar(45) DEFAULT NULL,
  `Cur_AcYear_Tot_Intake` varchar(45) DEFAULT NULL,
  `DM_Of_LastEx` varchar(45) DEFAULT NULL,
  `NOCIssued` varchar(45) DEFAULT NULL,
  `Conv_Management` varchar(45) DEFAULT NULL,
  `FeePaid` varchar(45) DEFAULT NULL,
  `NewAnnualFee` varchar(45) DEFAULT NULL,
  `TransferReason` varchar(45) DEFAULT NULL,
  `Place` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `Principal` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`RNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `notification_read_status`
CREATE TABLE `notification_read_status` (
  `id` int NOT NULL AUTO_INCREMENT,
  `notification_id` int NOT NULL,
  `stud_id` varchar(50) NOT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `read_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_notif_stud` (`notification_id`,`stud_id`),
  KEY `idx_read_status_stud` (`stud_id`),
  KEY `idx_read_status_notif` (`notification_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- Table `optionalpapers`
CREATE TABLE `optionalpapers` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `OptionalPaper` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `optionalpaperstudent`
CREATE TABLE `optionalpaperstudent` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Paper_Title` varchar(45) DEFAULT NULL,
  `Optional_Title` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `p_printsearchstudent`
CREATE TABLE `p_printsearchstudent` (
  `SlNo` varchar(45) DEFAULT NULL,
  `StudID` varchar(45) DEFAULT NULL,
  `Admno` varchar(45) DEFAULT NULL,
  `Course_Section` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Father_Name` varchar(45) DEFAULT NULL,
  `dob` varchar(45) DEFAULT NULL,
  `Gender` varchar(45) DEFAULT NULL,
  `Category` varchar(45) DEFAULT NULL,
  `Phno` varchar(45) DEFAULT NULL,
  `Address` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `parent_details`
CREATE TABLE `parent_details` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) DEFAULT NULL,
  `first_name` varchar(150) DEFAULT NULL,
  `middle_name` varchar(150) DEFAULT NULL,
  `last_name` varchar(150) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `mobile1` varchar(20) DEFAULT NULL,
  `mobile2` varchar(20) DEFAULT NULL,
  `address` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb3;

-- Table `parent_login`
CREATE TABLE `parent_login` (
  `UserName` varchar(45) DEFAULT NULL COMMENT '								',
  `Password` varchar(45) DEFAULT NULL COMMENT 'The table used to store the parent details to login.																																											',
  `Stud_ID` varchar(45) NOT NULL,
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `parent_notification_read_status`
CREATE TABLE `parent_notification_read_status` (
  `id` int NOT NULL AUTO_INCREMENT,
  `notification_id` int NOT NULL,
  `parent_username` varchar(50) NOT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `read_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_notif_parent` (`notification_id`,`parent_username`),
  KEY `idx_parent_read_status_user` (`parent_username`),
  KEY `idx_parent_read_status_notif` (`notification_id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb3;

-- Table `parent_notifications`
CREATE TABLE `parent_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `sender_id` int DEFAULT '1',
  `message` text,
  `recipient_type` varchar(50) DEFAULT NULL,
  `recipient_value` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_active` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `idx_parent_notif_recipient` (`recipient_type`,`recipient_value`,`is_active`),
  KEY `idx_parent_notif_sender` (`sender_id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb3;

-- Table `parent_profiles`
CREATE TABLE `parent_profiles` (
  `username` varchar(50) NOT NULL,
  `full_name` varchar(255) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- Table `parent_student_map`
CREATE TABLE `parent_student_map` (
  `id` int NOT NULL AUTO_INCREMENT,
  `parent_username` varchar(50) DEFAULT NULL,
  `stud_id` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `parent_username` (`parent_username`,`stud_id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb3;

-- Table `payment_gateway_settings`
CREATE TABLE `payment_gateway_settings` (
  `id` tinyint NOT NULL,
  `provider_name` varchar(120) DEFAULT NULL,
  `merchant_id` varchar(255) DEFAULT NULL,
  `gateway_key` varchar(255) DEFAULT NULL,
  `secret_key` text,
  `salt_key` varchar(255) DEFAULT NULL,
  `webhook_secret` varchar(255) DEFAULT NULL,
  `webhook_url` varchar(500) DEFAULT NULL,
  `success_url` varchar(500) DEFAULT NULL,
  `cancel_url` varchar(500) DEFAULT NULL,
  `collect_fee_online` tinyint(1) DEFAULT '1',
  `test_mode` tinyint(1) DEFAULT '1',
  `currency_code` varchar(12) DEFAULT 'INR',
  `convenience_fee_mode` varchar(40) DEFAULT 'none',
  `convenience_fee_value` decimal(10,2) DEFAULT '0.00',
  `gateway_notes` varchar(500) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `payroll_additions`
CREATE TABLE `payroll_additions` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `payroll_deductions`
CREATE TABLE `payroll_deductions` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `payroll_faculty_additions`
CREATE TABLE `payroll_faculty_additions` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `AdditionsID` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `payroll_faculty_deductions`
CREATE TABLE `payroll_faculty_deductions` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `DeductionID` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_attended_exams`
CREATE TABLE `primarydata_attended_exams` (
  `Attended_Exam` varchar(45) NOT NULL,
  PRIMARY KEY (`Attended_Exam`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_bankslist`
CREATE TABLE `primarydata_bankslist` (
  `Bank` varchar(75) NOT NULL,
  PRIMARY KEY (`Bank`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_category`
CREATE TABLE `primarydata_category` (
  `ID` int NOT NULL,
  `Catogery` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_courses`
CREATE TABLE `primarydata_courses` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Show` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_departments`
CREATE TABLE `primarydata_departments` (
  `department` varchar(45) NOT NULL,
  PRIMARY KEY (`department`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_firstlanguage`
CREATE TABLE `primarydata_firstlanguage` (
  `ID` int NOT NULL,
  `FL` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_medium`
CREATE TABLE `primarydata_medium` (
  `ID` int NOT NULL,
  `Medium` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_mothertongue`
CREATE TABLE `primarydata_mothertongue` (
  `ID` int NOT NULL,
  `MT` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_nationality`
CREATE TABLE `primarydata_nationality` (
  `ID` int NOT NULL,
  `Nation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_religion`
CREATE TABLE `primarydata_religion` (
  `ID` int NOT NULL,
  `Religion` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_seattype`
CREATE TABLE `primarydata_seattype` (
  `Seattype` varchar(45) NOT NULL,
  PRIMARY KEY (`Seattype`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_secondlanguage`
CREATE TABLE `primarydata_secondlanguage` (
  `ID` int NOT NULL,
  `SL` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_sections`
CREATE TABLE `primarydata_sections` (
  `ID` int NOT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_shifts`
CREATE TABLE `primarydata_shifts` (
  `Seattype` varchar(45) NOT NULL,
  PRIMARY KEY (`Seattype`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_studleavetypes`
CREATE TABLE `primarydata_studleavetypes` (
  `id` varchar(85) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `primarydata_subcat`
CREATE TABLE `primarydata_subcat` (
  `ID` int NOT NULL,
  `Category` varchar(45) DEFAULT NULL,
  `SubCategery` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `print_exams_coursewiseprint`
CREATE TABLE `print_exams_coursewiseprint` (
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  `Total` varchar(45) DEFAULT NULL,
  `Result` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `MPaper-1` varchar(45) DEFAULT NULL,
  `MPaper-2` varchar(45) DEFAULT NULL,
  `MPaper-3` varchar(45) DEFAULT NULL,
  `MPaper-4` varchar(45) DEFAULT NULL,
  `MPaper-5` varchar(45) DEFAULT NULL,
  `MPaper-6` varchar(45) DEFAULT NULL,
  `MPaper-7` varchar(45) DEFAULT NULL,
  `MPaper-8` varchar(45) DEFAULT NULL,
  `MPaper-9` varchar(45) DEFAULT NULL,
  `MPaper-10` varchar(45) DEFAULT NULL,
  `MPaper-11` varchar(45) DEFAULT NULL,
  `MPaper-12` varchar(45) DEFAULT NULL,
  `TPaper-1` varchar(45) DEFAULT NULL,
  `TPaper-2` varchar(45) DEFAULT NULL,
  `TPaper-3` varchar(45) DEFAULT NULL,
  `TPaper-4` varchar(45) DEFAULT NULL,
  `TPaper-5` varchar(45) DEFAULT NULL,
  `TPaper-6` varchar(45) DEFAULT NULL,
  `TPaper-7` varchar(45) DEFAULT NULL,
  `TPaper-8` varchar(45) DEFAULT NULL,
  `TPaper-9` varchar(45) DEFAULT NULL,
  `TPaper-10` varchar(45) DEFAULT NULL,
  `TPaper-11` varchar(45) DEFAULT NULL,
  `TPaper-12` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `print_feereports`
CREATE TABLE `print_feereports` (
  `Slno` int NOT NULL,
  `Stud ID` varchar(45) DEFAULT NULL,
  `Student_Name` varchar(45) DEFAULT NULL,
  `PaidAmount` varchar(45) DEFAULT NULL,
  `Remaining` varchar(45) DEFAULT NULL,
  `Total` varchar(45) DEFAULT NULL,
  `Typeofpayment` varchar(45) DEFAULT NULL,
  `class` varchar(45) DEFAULT NULL,
  `section` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Slno`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `print_feereportsbydate`
CREATE TABLE `print_feereportsbydate` (
  `SlNo` varchar(45) DEFAULT NULL,
  `StudID` varchar(45) DEFAULT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL,
  `Paid Date` varchar(45) DEFAULT NULL,
  `Purpose` varchar(45) DEFAULT NULL,
  `Time` varchar(45) DEFAULT NULL,
  `PaidBy` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Details` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `print_multiplefeesreceipt_details`
CREATE TABLE `print_multiplefeesreceipt_details` (
  `Slno` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `time` varchar(45) DEFAULT NULL,
  `paidby` varchar(45) DEFAULT NULL,
  `admno` varchar(45) DEFAULT NULL,
  `course` varchar(45) DEFAULT NULL,
  `section` varchar(45) DEFAULT NULL,
  `StID` varchar(45) DEFAULT NULL,
  `StName` varchar(45) DEFAULT NULL,
  `Fname` varchar(45) DEFAULT NULL,
  `Duefees` varchar(45) DEFAULT NULL,
  `total` varchar(45) DEFAULT NULL,
  `Mobile` varchar(45) DEFAULT NULL,
  `dob` varchar(45) DEFAULT NULL,
  `CollegeName` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `print_multiplefeesreceipt_feesdetails`
CREATE TABLE `print_multiplefeesreceipt_feesdetails` (
  `Feetype` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `printallmarksreportcourse`
CREATE TABLE `printallmarksreportcourse` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `printhalltickets`
CREATE TABLE `printhalltickets` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `FathersName` varchar(45) DEFAULT NULL,
  `DOB` varchar(45) DEFAULT NULL,
  `Stud_Img` longblob,
  `Det1` varchar(45) DEFAULT NULL,
  `Det2` varchar(45) DEFAULT NULL,
  `Det3` varchar(45) DEFAULT NULL,
  `Det4` varchar(45) DEFAULT NULL,
  `Det5` varchar(45) DEFAULT NULL,
  `Det6` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `printreceipt_table1`
CREATE TABLE `printreceipt_table1` (
  `SlNo` varchar(100) DEFAULT NULL COMMENT '0',
  `Date1` varchar(45) DEFAULT NULL COMMENT '1',
  `Time1` varchar(45) DEFAULT NULL COMMENT '2',
  `PaidBy` varchar(100) DEFAULT NULL COMMENT '3',
  `AdmNo` varchar(45) DEFAULT NULL COMMENT '4',
  `Class` varchar(45) DEFAULT NULL COMMENT '5',
  `Section` varchar(45) DEFAULT NULL COMMENT '6',
  `StID` varchar(45) DEFAULT NULL,
  `StName` varchar(100) DEFAULT NULL,
  `FName` varchar(100) DEFAULT NULL,
  `DueFee` varchar(45) DEFAULT NULL,
  `Col1` varchar(100) DEFAULT NULL,
  `Col2` varchar(100) DEFAULT NULL,
  `Fld1` varchar(100) DEFAULT NULL,
  `Fld2` varchar(100) DEFAULT NULL,
  `Total` varchar(45) DEFAULT NULL,
  `Mobile` varchar(45) DEFAULT NULL,
  `DOB` varchar(45) DEFAULT NULL,
  `CollName` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `printstudentsbiodata`
CREATE TABLE `printstudentsbiodata` (
  `Stud_Id` varchar(45) NOT NULL COMMENT '0',
  `Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Gender` varchar(45) DEFAULT NULL,
  `FatherName` varchar(45) DEFAULT NULL,
  `FOccupation` varchar(45) DEFAULT NULL,
  `FQualiication` varchar(45) DEFAULT NULL,
  `MotherName` varchar(45) DEFAULT NULL,
  `MOccupation` varchar(45) DEFAULT NULL,
  `MQualification` varchar(45) DEFAULT NULL COMMENT '10',
  `ResDoorNo` varchar(45) DEFAULT NULL,
  `ResStreet` varchar(45) DEFAULT NULL,
  `ResCity` varchar(45) DEFAULT NULL,
  `ResDist` varchar(45) DEFAULT NULL,
  `Landline` varchar(45) DEFAULT NULL,
  `Mobile` varchar(45) DEFAULT NULL,
  `Caste` varchar(45) DEFAULT NULL,
  `Religion` varchar(45) DEFAULT NULL,
  `DOB` varchar(45) DEFAULT NULL,
  `DOJ` varchar(45) DEFAULT NULL,
  `LastInstitute` varchar(45) DEFAULT NULL COMMENT '20',
  `LastInstDetails` varchar(45) DEFAULT NULL,
  `IDMarks1` varchar(45) DEFAULT NULL,
  `IDMarks2` varchar(45) DEFAULT NULL,
  `Category` varchar(45) DEFAULT NULL,
  `SubCategory` varchar(45) DEFAULT NULL,
  `Feild1` varchar(45) DEFAULT NULL COMMENT '26',
  `Feild2` varchar(45) DEFAULT NULL,
  `Feild3` varchar(45) DEFAULT NULL,
  `Feild4` varchar(45) DEFAULT NULL,
  `Feild5` varchar(45) DEFAULT NULL,
  `Feild6` varchar(45) DEFAULT NULL,
  `Feild7` varchar(45) DEFAULT NULL,
  `Feild8` varchar(45) DEFAULT NULL,
  `Feild9` varchar(45) DEFAULT NULL,
  `Feild10` varchar(45) DEFAULT NULL,
  `Feild11` varchar(45) DEFAULT NULL,
  `Feild12` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Stud_Id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `progressreport_attendance`
CREATE TABLE `progressreport_attendance` (
  `Jan` varchar(45) NOT NULL,
  `Feb` varchar(45) DEFAULT NULL,
  `Mar` varchar(45) DEFAULT NULL,
  `Apr` varchar(45) DEFAULT NULL,
  `May` varchar(45) DEFAULT NULL,
  `Jun` varchar(45) DEFAULT NULL,
  `Jul` varchar(45) DEFAULT NULL,
  `Aug` varchar(45) DEFAULT NULL,
  `Sep` varchar(45) DEFAULT NULL,
  `Oct` varchar(45) DEFAULT NULL,
  `Nov` varchar(45) DEFAULT NULL,
  `Dec` varchar(45) DEFAULT NULL,
  `Jan1` varchar(45) DEFAULT NULL,
  `Feb1` varchar(45) DEFAULT NULL,
  `Mar1` varchar(45) DEFAULT NULL,
  `Apr1` varchar(45) DEFAULT NULL,
  `May1` varchar(45) DEFAULT NULL,
  `Jun1` varchar(45) DEFAULT NULL,
  `Jul1` varchar(45) DEFAULT NULL,
  `Aug1` varchar(45) DEFAULT NULL,
  `Sep1` varchar(45) DEFAULT NULL,
  `Oct1` varchar(45) DEFAULT NULL,
  `Nov1` varchar(45) DEFAULT NULL,
  `Dec1` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `progressreport_feesdetails`
CREATE TABLE `progressreport_feesdetails` (
  `TotalFees` varchar(45) DEFAULT NULL,
  `PaidFees` varchar(45) DEFAULT NULL,
  `Balance` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `progressreport_marks`
CREATE TABLE `progressreport_marks` (
  `ExamName` varchar(45) DEFAULT NULL,
  `Marks-1` varchar(45) DEFAULT NULL,
  `Marks-2` varchar(45) DEFAULT NULL,
  `Marks-3` varchar(45) DEFAULT NULL,
  `Marks-4` varchar(45) DEFAULT NULL,
  `Marks-5` varchar(45) DEFAULT NULL,
  `Marks-6` varchar(45) DEFAULT NULL,
  `Marks-7` varchar(45) DEFAULT NULL,
  `Marks-8` varchar(45) DEFAULT NULL,
  `Marks-9` varchar(45) DEFAULT NULL,
  `Marks-10` varchar(45) DEFAULT NULL,
  `Marks-11` varchar(45) DEFAULT NULL,
  `Marks-12` varchar(45) DEFAULT NULL,
  `Total` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  `Result` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `progressreport_papertitles`
CREATE TABLE `progressreport_papertitles` (
  `Paper-1` varchar(45) NOT NULL,
  `Paper-2` varchar(45) DEFAULT NULL,
  `Paper-3` varchar(45) DEFAULT NULL,
  `Paper-4` varchar(45) DEFAULT NULL,
  `Paper-5` varchar(45) DEFAULT NULL,
  `Paper-6` varchar(45) DEFAULT NULL,
  `Paper-7` varchar(45) DEFAULT NULL,
  `Paper-8` varchar(45) DEFAULT NULL,
  `Paper-9` varchar(45) DEFAULT NULL,
  `Paper-10` varchar(45) DEFAULT NULL,
  `Paper-11` varchar(45) DEFAULT NULL,
  `Paper-12` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `progressreport_primarydata`
CREATE TABLE `progressreport_primarydata` (
  `ReportHeader` varchar(75) DEFAULT NULL,
  `StudentName` varchar(45) DEFAULT NULL,
  `FatherName` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `DOB` varchar(45) DEFAULT NULL,
  `Admno` varchar(45) DEFAULT NULL,
  `Mobie` varchar(45) DEFAULT NULL,
  `PhotoURL` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `school_notifications`
CREATE TABLE `school_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `parent_username` varchar(50) DEFAULT NULL,
  `stud_id` varchar(50) DEFAULT NULL,
  `message` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `sender_id` int DEFAULT '1',
  `target_type` enum('all','class','section','student','category') DEFAULT 'all',
  `target_value` varchar(255) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_active` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `idx_notif_target` (`target_type`,`target_value`,`is_active`),
  KEY `idx_notif_sender` (`sender_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- Table `school_profile`
CREATE TABLE `school_profile` (
  `institution_profile` VARCHAR(32) NOT NULL DEFAULT 'school',
  `affiliated_university` VARCHAR(160) CHARACTER SET utf8mb4 DEFAULT NULL,
  `institution_code` VARCHAR(60) CHARACTER SET utf8mb4 DEFAULT NULL,
  `academic_calendar_type` VARCHAR(12) DEFAULT NULL,
  `id` tinyint NOT NULL,
  `school_name` varchar(255) DEFAULT NULL,
  `sub_line` varchar(255) DEFAULT NULL,
  `address_line1` varchar(255) DEFAULT NULL,
  `address_line2` varchar(255) DEFAULT NULL,
  `address_line3` varchar(255) DEFAULT NULL,
  `contact_info` varchar(255) DEFAULT NULL,
  `receipt_note` varchar(500) DEFAULT NULL,
  `signature_left` varchar(120) DEFAULT NULL,
  `signature_center` varchar(120) DEFAULT NULL,
  `signature_right` varchar(120) DEFAULT NULL,
  `logo` longblob,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `semestercurrent`
CREATE TABLE `semestercurrent` (
  `Course` varchar(45) NOT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Course`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `semesters`
CREATE TABLE `semesters` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `sms_api_settings`
CREATE TABLE `sms_api_settings` (
  `id` tinyint NOT NULL,
  `provider_name` varchar(120) DEFAULT NULL,
  `api_base_url` varchar(500) DEFAULT NULL,
  `sender_id` varchar(120) DEFAULT NULL,
  `route_name` varchar(120) DEFAULT NULL,
  `username` varchar(255) DEFAULT NULL,
  `api_key` text,
  `entity_id` varchar(255) DEFAULT NULL,
  `template_base_url` varchar(500) DEFAULT NULL,
  `supports_unicode` tinyint(1) DEFAULT '1',
  `supports_flash` tinyint(1) DEFAULT '0',
  `supports_bulk` tinyint(1) DEFAULT '1',
  `notes` varchar(500) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `sms_bridge_devices`
CREATE TABLE `sms_bridge_devices` (
  `id` int NOT NULL AUTO_INCREMENT,
  `device_key` varchar(80) NOT NULL,
  `pairing_code` varchar(20) DEFAULT NULL,
  `device_name` varchar(180) DEFAULT NULL,
  `platform` varchar(80) DEFAULT NULL,
  `app_version` varchar(80) DEFAULT NULL,
  `connection_status` varchar(40) DEFAULT 'provisioned',
  `last_seen_at` timestamp NULL DEFAULT NULL,
  `last_connected_at` timestamp NULL DEFAULT NULL,
  `last_disconnected_at` timestamp NULL DEFAULT NULL,
  `last_error` text,
  `capabilities_json` longtext,
  `metadata_json` longtext,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sms_bridge_device_key` (`device_key`),
  KEY `idx_sms_bridge_status` (`connection_status`,`last_seen_at`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `sms_bridge_messages`
CREATE TABLE `sms_bridge_messages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `message_uuid` varchar(64) NOT NULL,
  `batch_id` varchar(64) DEFAULT NULL,
  `batch_label` varchar(180) DEFAULT NULL,
  `device_key` varchar(80) DEFAULT NULL,
  `sender_id` int DEFAULT NULL,
  `sender_username` varchar(80) DEFAULT NULL,
  `recipient_name` varchar(180) DEFAULT NULL,
  `mobile_number` varchar(30) DEFAULT NULL,
  `message_body` text,
  `reference_id` varchar(120) DEFAULT NULL,
  `status` varchar(40) DEFAULT 'queued',
  `ack_code` varchar(120) DEFAULT NULL,
  `ack_message` text,
  `device_message_id` varchar(120) DEFAULT NULL,
  `retry_count` int DEFAULT '0',
  `metadata_json` longtext,
  `payload_json` longtext,
  `queued_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `accepted_at` timestamp NULL DEFAULT NULL,
  `sent_at` timestamp NULL DEFAULT NULL,
  `delivered_at` timestamp NULL DEFAULT NULL,
  `failed_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sms_bridge_message_uuid` (`message_uuid`),
  KEY `idx_sms_bridge_message_status` (`status`,`queued_at`),
  KEY `idx_sms_bridge_message_device` (`device_key`,`status`,`queued_at`),
  KEY `idx_sms_bridge_batch` (`batch_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table `smscredinals`
CREATE TABLE `smscredinals` (
  `UserNamer` varchar(45) NOT NULL,
  `Password` varchar(45) DEFAULT NULL,
  `SenderID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`UserNamer`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `splfeamt`
CREATE TABLE `splfeamt` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `FeeHeader` varchar(45) DEFAULT NULL,
  `SplFeeHeader` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stats_labelstats`
CREATE TABLE `stats_labelstats` (
  `FF1` varchar(45) NOT NULL,
  `FF2` varchar(45) DEFAULT NULL,
  `FF3` varchar(45) DEFAULT NULL,
  `FF4` varchar(45) DEFAULT NULL,
  `FF5` varchar(45) DEFAULT NULL,
  `FF6` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stats_lastadmno`
CREATE TABLE `stats_lastadmno` (
  `Admno` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stats_laststudentid`
CREATE TABLE `stats_laststudentid` (
  `idStats` varchar(45) NOT NULL,
  PRIMARY KEY (`idStats`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stud_attendance_abscents`
CREATE TABLE `stud_attendance_abscents` (
  `ID` int NOT NULL,
  `Stud_Id` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `I` tinyint(1) DEFAULT NULL,
  `II` tinyint(1) DEFAULT NULL,
  `III` tinyint(1) DEFAULT NULL,
  `IV` tinyint(1) DEFAULT NULL,
  `V` tinyint(1) DEFAULT NULL,
  `VI` tinyint(1) DEFAULT NULL,
  `VII` tinyint(1) DEFAULT NULL,
  `VIII` tinyint(1) DEFAULT NULL,
  `IX` tinyint(1) DEFAULT NULL,
  `X` tinyint(1) DEFAULT NULL,
  `XI` tinyint(1) DEFAULT NULL,
  `XII` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stud_attendance_abscents_subjectwise`
CREATE TABLE `stud_attendance_abscents_subjectwise` (
  `ID` int NOT NULL,
  `Stud_Id` varchar(45) NOT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `I` int DEFAULT NULL,
  `II` int DEFAULT NULL,
  `III` int DEFAULT NULL,
  `IV` int DEFAULT NULL,
  `V` int DEFAULT NULL,
  `VI` int DEFAULT NULL,
  `VII` int DEFAULT NULL,
  `VIII` int DEFAULT NULL,
  `IX` int DEFAULT NULL,
  `X` int DEFAULT NULL,
  `XI` int DEFAULT NULL,
  `XII` int DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stud_attendance_abscents_subjectwise_course`
CREATE TABLE `stud_attendance_abscents_subjectwise_course` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `I` int DEFAULT NULL,
  `II` int DEFAULT NULL,
  `III` int DEFAULT NULL,
  `IV` int DEFAULT NULL,
  `V` int DEFAULT NULL,
  `VI` int DEFAULT NULL,
  `VII` int DEFAULT NULL,
  `VIII` int DEFAULT NULL,
  `IX` int DEFAULT NULL,
  `X` int DEFAULT NULL,
  `XI` int DEFAULT NULL,
  `XII` int DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stud_attendance_course`
CREATE TABLE `stud_attendance_course` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Hours` int DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `stud_attendance_subjectnames`
CREATE TABLE `stud_attendance_subjectnames` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Total` int DEFAULT NULL,
  `I` varchar(45) DEFAULT NULL,
  `II` varchar(45) DEFAULT NULL,
  `III` varchar(45) DEFAULT NULL,
  `IV` varchar(45) DEFAULT NULL,
  `V` varchar(45) DEFAULT NULL,
  `VI` varchar(45) DEFAULT NULL,
  `VII` varchar(45) DEFAULT NULL,
  `VIII` varchar(45) DEFAULT NULL,
  `IX` varchar(45) DEFAULT NULL,
  `X` varchar(45) DEFAULT NULL,
  `XI` varchar(45) DEFAULT NULL,
  `XII` varchar(45) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studacademicdetails`
CREATE TABLE `studacademicdetails` (
  `ID` varchar(45) NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Qualify_Exam` varchar(45) DEFAULT NULL,
  `Year_Of_Passing` varchar(45) DEFAULT NULL,
  `Board_Institute` varchar(45) DEFAULT NULL,
  `Class_Division` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studattendanceschedules`
CREATE TABLE `studattendanceschedules` (
  `id` int NOT NULL,
  `Student_ID` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Department` varchar(45) DEFAULT NULL,
  `Schedule_Period` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studattengrpcode`
CREATE TABLE `studattengrpcode` (
  `Course` varchar(45) NOT NULL,
  `Code` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Course`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `student_categories`
CREATE TABLE `student_categories` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stud_id` varchar(50) NOT NULL,
  `category_name` varchar(100) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_stud_category` (`stud_id`,`category_name`),
  KEY `idx_student_category` (`stud_id`),
  KEY `idx_category_name` (`category_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

-- Table `studentimages`
CREATE TABLE `studentimages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Photo` longblob,
  `Relation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=latin1;

-- Table `studentlababsents`
CREATE TABLE `studentlababsents` (
  `idStudentLabAbsents` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Department` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`idStudentLabAbsents`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studfulldetails`
CREATE TABLE `studfulldetails` (
  `Stud_ID` varchar(45) NOT NULL COMMENT '0',
  `AdmnNo` varchar(45) DEFAULT NULL COMMENT '1',
  `Stud_Name` varchar(45) DEFAULT NULL COMMENT '2',
  `Sex` varchar(45) DEFAULT NULL COMMENT '3',
  `Medium` varchar(45) DEFAULT NULL COMMENT '4',
  `Father_Name` varchar(45) DEFAULT NULL COMMENT '5',
  `Mother_Name` varchar(45) DEFAULT NULL COMMENT '6',
  `Father_Qualification` varchar(45) DEFAULT NULL COMMENT '7',
  `Father_Occupation` varchar(45) DEFAULT NULL COMMENT '8',
  `Mother_Qualification` varchar(45) DEFAULT NULL COMMENT '9',
  `Mother_Occupation` varchar(45) DEFAULT NULL COMMENT '10',
  `Annual_Income` double DEFAULT '0' COMMENT '11',
  `Mother_Tongue` varchar(45) DEFAULT NULL COMMENT '12',
  `Nationality` varchar(45) DEFAULT NULL COMMENT '13',
  `Religion` varchar(45) DEFAULT NULL COMMENT '14',
  `Caste` varchar(45) DEFAULT NULL COMMENT '15',
  `Category` varchar(45) DEFAULT NULL COMMENT '16',
  `SubCategory` varchar(45) DEFAULT NULL COMMENT '17',
  `Res_Door_no` varchar(265) DEFAULT NULL COMMENT '18',
  `Res_Street` varchar(265) DEFAULT NULL COMMENT '19',
  `Res_City` varchar(65) DEFAULT NULL COMMENT '20',
  `Res_Dist` varchar(65) DEFAULT NULL COMMENT '21',
  `Res_Phone_Number` varchar(45) DEFAULT NULL COMMENT '22',
  `Office_Door_no` varchar(265) DEFAULT NULL COMMENT '23',
  `Office_Street` varchar(265) DEFAULT NULL COMMENT '24',
  `Office_City` varchar(65) DEFAULT NULL COMMENT '25',
  `Office_Dist` varchar(65) DEFAULT NULL COMMENT '26',
  `OfficePhone_Number` varchar(45) DEFAULT NULL COMMENT '27',
  `DOB` varchar(45) DEFAULT NULL COMMENT '28',
  `Prev_Institute_Name` varchar(45) DEFAULT NULL COMMENT '29',
  `Prev_Institute_classStudied` varchar(45) DEFAULT NULL COMMENT '30',
  `BloodGroup` varchar(45) DEFAULT NULL COMMENT '31',
  `Doj` varchar(45) DEFAULT NULL COMMENT '32',
  `Pvt` varchar(45) DEFAULT NULL COMMENT '33',
  `Identification_Marks_1` varchar(45) DEFAULT NULL COMMENT '34',
  `Identification_Marks_2` varchar(45) DEFAULT NULL COMMENT '35',
  `Rating` int DEFAULT '0' COMMENT '36',
  `Photo_URL` varchar(45) DEFAULT NULL COMMENT '37',
  `EmegencyName` varchar(45) DEFAULT NULL COMMENT '38',
  `EmegencyNameNumber` varchar(45) DEFAULT NULL COMMENT '39',
  `EmegencyPhysician` varchar(45) DEFAULT NULL COMMENT '40',
  `EmegencyPhysicianNum` varchar(45) DEFAULT NULL COMMENT '41',
  `EmailId` varchar(45) DEFAULT NULL COMMENT '42',
  `First_Language` varchar(45) DEFAULT NULL COMMENT '43',
  `Second_Language` varchar(45) DEFAULT NULL COMMENT '44',
  `MobileNumber` varchar(45) DEFAULT NULL COMMENT '45',
  `SecondName` varchar(45) DEFAULT NULL COMMENT '46',
  `SurName` varchar(45) DEFAULT NULL COMMENT '47',
  `Course` varchar(45) DEFAULT NULL COMMENT '48',
  `Section` varchar(45) DEFAULT NULL COMMENT '49',
  `Hostler` tinyint(1) DEFAULT NULL COMMENT '50',
  `Remarks` varchar(45) DEFAULT NULL COMMENT '51',
  `Seattype` varchar(45) DEFAULT NULL COMMENT '52',
  `Attended_Exam` varchar(45) DEFAULT NULL COMMENT '53',
  `Secured_Rank` varchar(45) DEFAULT NULL COMMENT '54',
  `Date_Of_Leaving` varchar(45) DEFAULT NULL COMMENT '55',
  `Batch` varchar(45) DEFAULT NULL COMMENT '56',
  `PEN` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL COMMENT '57',
  `APAAR_Number` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL COMMENT '58',
  `Student_Aadhar_Number` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL COMMENT '59',
  `Father_Aadhar_Number` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL COMMENT '60',
  `Mother_Aadhar_Number` varchar(45) CHARACTER SET latin1 COLLATE latin1_swedish_ci DEFAULT NULL COMMENT '61',
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studlabdetails`
CREATE TABLE `studlabdetails` (
  `idStudLabDetails` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `Department` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idStudLabDetails`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `studycertificatereport`
CREATE TABLE `studycertificatereport` (
  `Name` varchar(45) NOT NULL,
  `Fname` varchar(45) DEFAULT NULL,
  `Regd_No` varchar(45) DEFAULT NULL,
  `Course_Branch` varchar(45) DEFAULT NULL,
  `AcYear` varchar(45) DEFAULT NULL,
  `Conduct` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Name`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `suppexamdetails`
CREATE TABLE `suppexamdetails` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Title` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `Marks` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `supplimentaryexams`
CREATE TABLE `supplimentaryexams` (
  `SupplimentaryExam` varchar(45) NOT NULL,
  PRIMARY KEY (`SupplimentaryExam`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `table1`
CREATE TABLE `table1` (
  `ACYear` varchar(25) DEFAULT NULL COMMENT '0\\\\n0',
  `Block` varchar(45) DEFAULT NULL COMMENT '1',
  `RoomNo` varchar(45) DEFAULT NULL COMMENT '2',
  `BedNo` varchar(45) DEFAULT NULL COMMENT '3',
  `On_Date` varchar(45) DEFAULT NULL COMMENT '4',
  `At_Time` varchar(45) DEFAULT NULL COMMENT '5',
  `Student_HostelID` varchar(45) NOT NULL COMMENT '6',
  `Student_ID` varchar(45) DEFAULT NULL COMMENT '7',
  `Student_Name` varchar(45) DEFAULT NULL COMMENT '8',
  `Course` varchar(45) DEFAULT NULL COMMENT '9',
  `Section` varchar(45) DEFAULT NULL COMMENT '10',
  `Address` varchar(500) DEFAULT NULL COMMENT '11',
  PRIMARY KEY (`Student_HostelID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tcreport`
CREATE TABLE `tcreport` (
  `ID` varchar(45) NOT NULL COMMENT '0',
  `Stud_Name` varchar(45) DEFAULT NULL COMMENT '1',
  `AdmnNo` varchar(45) DEFAULT NULL COMMENT '2',
  `Branch` varchar(45) DEFAULT NULL COMMENT '3',
  `Sex` varchar(10) DEFAULT NULL COMMENT '4',
  `Fname` varchar(45) DEFAULT NULL COMMENT '5',
  `Nation_Religion` varchar(50) DEFAULT NULL COMMENT '6',
  `CasteSubCat` varchar(50) DEFAULT NULL COMMENT '7',
  `DOB` varchar(45) DEFAULT NULL COMMENT '8',
  `DOAdm` varchar(45) DEFAULT NULL COMMENT '9',
  `Class_Joined` varchar(45) DEFAULT NULL COMMENT '10',
  `Class_Leaved_Reason` varchar(45) DEFAULT NULL COMMENT '11',
  `Promote` varchar(45) DEFAULT 'YES' COMMENT '12',
  `FeeDue` varchar(45) DEFAULT 'NO' COMMENT '13',
  `DOL` varchar(45) DEFAULT NULL COMMENT '14',
  `DOTCApp` varchar(45) DEFAULT NULL COMMENT '15',
  `DOTransCert` varchar(45) DEFAULT NULL COMMENT '16',
  `Conduct` varchar(45) DEFAULT 'Satisfactory' COMMENT '17\\\\n',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tcreport_copy1`
CREATE TABLE `tcreport_copy1` (
  `ID` varchar(45) NOT NULL COMMENT '0',
  `Stud_Name` varchar(45) DEFAULT NULL COMMENT '1',
  `AdmnNo` varchar(45) DEFAULT NULL COMMENT '2',
  `Branch` varchar(45) DEFAULT NULL COMMENT '3',
  `Sex` varchar(10) DEFAULT NULL COMMENT '4',
  `Fname` varchar(45) DEFAULT NULL COMMENT '5',
  `Nation_Religion` varchar(50) DEFAULT NULL COMMENT '6',
  `CasteSubCat` varchar(50) DEFAULT NULL COMMENT '7',
  `DOB` varchar(45) DEFAULT NULL COMMENT '8',
  `DOAdm` varchar(45) DEFAULT NULL COMMENT '9',
  `Class_Joined` varchar(45) DEFAULT NULL COMMENT '10',
  `Class_Leaved_Reason` varchar(45) DEFAULT NULL COMMENT '11',
  `Promote` varchar(45) DEFAULT 'YES' COMMENT '12',
  `FeeDue` varchar(45) DEFAULT 'NO' COMMENT '13',
  `DOL` varchar(45) DEFAULT NULL COMMENT '14',
  `DOTCApp` varchar(45) DEFAULT NULL COMMENT '15',
  `DOTransCert` varchar(45) DEFAULT NULL COMMENT '16',
  `Conduct` varchar(45) DEFAULT 'Satisfactory' COMMENT '17\\\\n',
  `IsDuplicate` varchar(45) DEFAULT NULL,
  `CertificateID` varchar(45) NOT NULL,
  PRIMARY KEY (`CertificateID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempfees_misli_collections_print`
CREATE TABLE `tempfees_misli_collections_print` (
  `sno` int NOT NULL,
  `Group` varchar(45) DEFAULT NULL,
  `SubGroup` varchar(45) DEFAULT NULL,
  `DeptCourseOther` varchar(45) DEFAULT NULL,
  `PaidBy` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Remarks1` varchar(145) DEFAULT NULL,
  `Remarks2` varchar(145) DEFAULT NULL,
  PRIMARY KEY (`sno`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `temporaryprinttable`
CREATE TABLE `temporaryprinttable` (
  `studid` varchar(45) NOT NULL,
  `sname` varchar(45) DEFAULT NULL,
  `fname` varchar(45) DEFAULT NULL,
  `course` varchar(45) DEFAULT NULL,
  `section` varchar(45) DEFAULT NULL,
  `admnno` varchar(45) DEFAULT NULL,
  `mobile` varchar(45) DEFAULT NULL,
  `image` longblob,
  `date` varchar(45) DEFAULT NULL,
  `ename` varchar(45) DEFAULT NULL,
  `m1` double DEFAULT '0',
  `m2` double DEFAULT '0',
  `m3` double DEFAULT '0',
  `m4` double DEFAULT '0',
  `m5` double DEFAULT '0',
  `m6` double DEFAULT '0',
  `m7` double DEFAULT '0',
  `m8` double DEFAULT '0',
  `m9` double DEFAULT '0',
  `m10` double DEFAULT '0',
  `m11` double DEFAULT '0',
  `m12` double DEFAULT '0',
  `tot` double DEFAULT '0',
  `marksinwrds` varchar(500) DEFAULT NULL,
  `per` int DEFAULT '0',
  `grade` varchar(10) DEFAULT NULL,
  `rank` int DEFAULT '0',
  `stm1` varchar(45) DEFAULT NULL,
  `stm2` varchar(45) DEFAULT NULL,
  `stm3` varchar(45) DEFAULT NULL,
  `stm4` varchar(45) DEFAULT NULL,
  `stm5` varchar(45) DEFAULT NULL,
  `stm6` varchar(45) DEFAULT NULL,
  `stm7` varchar(45) DEFAULT NULL,
  `stm8` varchar(45) DEFAULT NULL,
  `stm9` varchar(45) DEFAULT NULL,
  `stm10` varchar(45) DEFAULT NULL,
  `stm11` varchar(45) DEFAULT NULL,
  `stm12` varchar(45) DEFAULT NULL,
  `remark` varchar(45) DEFAULT NULL,
  `result` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressgrades`
CREATE TABLE `tempprogressgrades` (
  `g1` varchar(45) DEFAULT NULL,
  `desc1` varchar(45) DEFAULT NULL,
  `g2` varchar(45) DEFAULT NULL,
  `desc2` varchar(45) DEFAULT NULL,
  `g3` varchar(45) DEFAULT NULL,
  `desc3` varchar(45) DEFAULT NULL,
  `g4` varchar(45) DEFAULT NULL,
  `desc4` varchar(45) DEFAULT NULL,
  `g5` varchar(45) DEFAULT NULL,
  `desc5` varchar(45) DEFAULT NULL,
  `g6` varchar(45) DEFAULT NULL,
  `desc6` varchar(45) DEFAULT NULL,
  `g7` varchar(45) DEFAULT NULL,
  `desc7` varchar(45) DEFAULT NULL,
  `g8` varchar(45) DEFAULT NULL,
  `desc8` varchar(45) DEFAULT NULL,
  `g9` varchar(45) DEFAULT NULL,
  `desc9` varchar(45) DEFAULT NULL,
  `g10` varchar(45) DEFAULT NULL,
  `desc10` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressmultiplemaxmarks`
CREATE TABLE `tempprogressmultiplemaxmarks` (
  `s11` int DEFAULT NULL,
  `s12` int DEFAULT NULL,
  `s13` int DEFAULT NULL,
  `s14` int DEFAULT NULL,
  `s15` int DEFAULT NULL,
  `s16` int DEFAULT NULL,
  `s17` int DEFAULT NULL,
  `s18` int DEFAULT NULL,
  `s19` int DEFAULT NULL,
  `s110` int DEFAULT NULL,
  `s111` int DEFAULT NULL,
  `s112` int DEFAULT NULL,
  `s21` int DEFAULT NULL,
  `s22` int DEFAULT NULL,
  `s23` int DEFAULT NULL,
  `s24` int DEFAULT NULL,
  `s25` int DEFAULT NULL,
  `s26` int DEFAULT NULL,
  `s27` int DEFAULT NULL,
  `s28` int DEFAULT NULL,
  `s29` int DEFAULT NULL,
  `s210` int DEFAULT NULL,
  `s211` int DEFAULT NULL,
  `s212` int DEFAULT NULL,
  `s31` int DEFAULT NULL,
  `s32` int DEFAULT NULL,
  `s33` int DEFAULT NULL,
  `s34` int DEFAULT NULL,
  `s35` int DEFAULT NULL,
  `s36` int DEFAULT NULL,
  `s37` int DEFAULT NULL,
  `s38` int DEFAULT NULL,
  `s39` int DEFAULT NULL,
  `s310` int DEFAULT NULL,
  `s311` int DEFAULT NULL,
  `s312` int DEFAULT NULL,
  `s41` int DEFAULT NULL,
  `s42` int DEFAULT NULL,
  `s43` int DEFAULT NULL,
  `s44` int DEFAULT NULL,
  `s45` int DEFAULT NULL,
  `s46` int DEFAULT NULL,
  `s47` int DEFAULT NULL,
  `s48` int DEFAULT NULL,
  `s49` int DEFAULT NULL,
  `s410` int DEFAULT NULL,
  `s411` int DEFAULT NULL,
  `s412` int DEFAULT NULL,
  `s51` int DEFAULT NULL,
  `s52` int DEFAULT NULL,
  `s53` int DEFAULT NULL,
  `s54` int DEFAULT NULL,
  `s55` int DEFAULT NULL,
  `s56` int DEFAULT NULL,
  `s57` int DEFAULT NULL,
  `s58` int DEFAULT NULL,
  `s59` int DEFAULT NULL,
  `s510` int DEFAULT NULL,
  `s511` int DEFAULT NULL,
  `s512` int DEFAULT NULL,
  `s61` int DEFAULT NULL,
  `s62` int DEFAULT NULL,
  `s63` int DEFAULT NULL,
  `s64` int DEFAULT NULL,
  `s65` int DEFAULT NULL,
  `s66` int DEFAULT NULL,
  `s67` int DEFAULT NULL,
  `s68` int DEFAULT NULL,
  `s69` int DEFAULT NULL,
  `s610` int DEFAULT NULL,
  `s611` int DEFAULT NULL,
  `s612` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressmultiplepassmarks`
CREATE TABLE `tempprogressmultiplepassmarks` (
  `s11` int DEFAULT NULL,
  `s12` int DEFAULT NULL,
  `s13` int DEFAULT NULL,
  `s14` int DEFAULT NULL,
  `s15` int DEFAULT NULL,
  `s16` int DEFAULT NULL,
  `s17` int DEFAULT NULL,
  `s18` int DEFAULT NULL,
  `s19` int DEFAULT NULL,
  `s110` int DEFAULT NULL,
  `s111` int DEFAULT NULL,
  `s112` int DEFAULT NULL,
  `p1` int DEFAULT NULL,
  `s21` int DEFAULT NULL,
  `s22` int DEFAULT NULL,
  `s23` int DEFAULT NULL,
  `s24` int DEFAULT NULL,
  `s25` int DEFAULT NULL,
  `s26` int DEFAULT NULL,
  `s27` int DEFAULT NULL,
  `s28` int DEFAULT NULL,
  `s29` int DEFAULT NULL,
  `s210` int DEFAULT NULL,
  `s211` int DEFAULT NULL,
  `s212` int DEFAULT NULL,
  `p2` int DEFAULT NULL,
  `s31` int DEFAULT NULL,
  `s32` int DEFAULT NULL,
  `s33` int DEFAULT NULL,
  `s34` int DEFAULT NULL,
  `s35` int DEFAULT NULL,
  `s36` int DEFAULT NULL,
  `s37` int DEFAULT NULL,
  `s38` int DEFAULT NULL,
  `s39` int DEFAULT NULL,
  `s310` int DEFAULT NULL,
  `s311` int DEFAULT NULL,
  `s312` int DEFAULT NULL,
  `p3` int DEFAULT NULL,
  `s41` int DEFAULT NULL,
  `s42` int DEFAULT NULL,
  `s43` int DEFAULT NULL,
  `s44` int DEFAULT NULL,
  `s45` int DEFAULT NULL,
  `s46` int DEFAULT NULL,
  `s47` int DEFAULT NULL,
  `s48` int DEFAULT NULL,
  `s49` int DEFAULT NULL,
  `s410` int DEFAULT NULL,
  `s411` int DEFAULT NULL,
  `s412` int DEFAULT NULL,
  `p4` int DEFAULT NULL,
  `s51` int DEFAULT NULL,
  `s52` int DEFAULT NULL,
  `s53` int DEFAULT NULL,
  `s54` int DEFAULT NULL,
  `s55` int DEFAULT NULL,
  `s56` int DEFAULT NULL,
  `s57` int DEFAULT NULL,
  `s58` int DEFAULT NULL,
  `s59` int DEFAULT NULL,
  `s510` int DEFAULT NULL,
  `s511` int DEFAULT NULL,
  `s512` int DEFAULT NULL,
  `p5` int DEFAULT NULL,
  `s61` int DEFAULT NULL,
  `s62` int DEFAULT NULL,
  `s63` int DEFAULT NULL,
  `s64` int DEFAULT NULL,
  `s65` int DEFAULT NULL,
  `s66` int DEFAULT NULL,
  `s67` int DEFAULT NULL,
  `s68` int DEFAULT NULL,
  `s69` int DEFAULT NULL,
  `s610` int DEFAULT NULL,
  `s611` int DEFAULT NULL,
  `s612` int DEFAULT NULL,
  `p6` int DEFAULT NULL,
  `s71` int DEFAULT NULL,
  `s72` int DEFAULT NULL,
  `s73` int DEFAULT NULL,
  `s74` int DEFAULT NULL,
  `s75` int DEFAULT NULL,
  `s76` int DEFAULT NULL,
  `s77` int DEFAULT NULL,
  `s78` int DEFAULT NULL,
  `s79` int DEFAULT NULL,
  `s710` int DEFAULT NULL,
  `s711` int DEFAULT NULL,
  `s712` int DEFAULT NULL,
  `p7` int DEFAULT NULL,
  `s82` int DEFAULT NULL,
  `s83` int DEFAULT NULL,
  `s84` int DEFAULT NULL,
  `s85` int DEFAULT NULL,
  `s86` int DEFAULT NULL,
  `s87` int DEFAULT NULL,
  `s88` int DEFAULT NULL,
  `s89` int DEFAULT NULL,
  `s810` int DEFAULT NULL,
  `s811` int DEFAULT NULL,
  `s812` int DEFAULT NULL,
  `p8` int DEFAULT NULL,
  `e1` varchar(45) DEFAULT NULL,
  `e2` varchar(45) DEFAULT NULL,
  `e3` varchar(45) DEFAULT NULL,
  `e4` varchar(45) DEFAULT NULL,
  `e5` varchar(45) DEFAULT NULL,
  `e6` varchar(45) DEFAULT NULL,
  `e7` varchar(45) DEFAULT NULL,
  `e8` varchar(45) DEFAULT NULL,
  `e9` varchar(45) DEFAULT NULL,
  `e10` varchar(45) DEFAULT NULL,
  `e11` varchar(45) DEFAULT NULL,
  `e12` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreport_attendance`
CREATE TABLE `tempprogressreport_attendance` (
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Jan` double DEFAULT '0',
  `Feb` double DEFAULT '0',
  `Mar` double DEFAULT '0',
  `Apr` double DEFAULT '0',
  `May` double DEFAULT '0',
  `Jun` double DEFAULT '0',
  `Jul` double DEFAULT '0',
  `Aug` double DEFAULT '0',
  `Sep` double DEFAULT '0',
  `Oct` double DEFAULT '0',
  `Nov` double DEFAULT '0',
  `Dec` double DEFAULT '0',
  `totalworkingdays` double DEFAULT '0',
  `Jan1` double DEFAULT '0',
  `Feb1` double DEFAULT '0',
  `Mar1` double DEFAULT '0',
  `Apr1` double DEFAULT '0',
  `May1` double DEFAULT '0',
  `Jun1` double DEFAULT '0',
  `Jul1` double DEFAULT '0',
  `Aug1` double DEFAULT '0',
  `Sep1` double DEFAULT '0',
  `Oct1` double DEFAULT '0',
  `Nov1` double DEFAULT '0',
  `Dec1` double DEFAULT '0',
  `totalpresentdays` double DEFAULT '0',
  `percentage` double DEFAULT '0',
  `grade` varchar(45) DEFAULT '0',
  `ef1` varchar(45) DEFAULT '0',
  `ef2` varchar(45) DEFAULT '0',
  `ef3` varchar(45) DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreport_feesdetails`
CREATE TABLE `tempprogressreport_feesdetails` (
  `Stud_ID` varchar(45) DEFAULT NULL,
  `TotalFees` varchar(45) DEFAULT NULL,
  `PaidFees` varchar(45) DEFAULT NULL,
  `Balance` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreport_papertitles`
CREATE TABLE `tempprogressreport_papertitles` (
  `Paper1` varchar(45) NOT NULL,
  `Paper2` varchar(45) DEFAULT NULL,
  `Paper3` varchar(45) DEFAULT NULL,
  `Paper4` varchar(45) DEFAULT NULL,
  `Paper5` varchar(45) DEFAULT NULL,
  `Paper6` varchar(45) DEFAULT NULL,
  `Paper7` varchar(45) DEFAULT NULL,
  `Paper8` varchar(45) DEFAULT NULL,
  `Paper9` varchar(45) DEFAULT NULL,
  `Paper10` varchar(45) DEFAULT NULL,
  `Paper11` varchar(45) DEFAULT NULL,
  `Paper12` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreportclassmaxmar`
CREATE TABLE `tempprogressreportclassmaxmar` (
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Paper1` double DEFAULT '0',
  `Paper2` double DEFAULT '0',
  `Paper3` double DEFAULT '0',
  `Paper4` double DEFAULT '0',
  `Paper5` double DEFAULT '0',
  `Paper6` double DEFAULT '0',
  `Paper7` double DEFAULT '0',
  `Paper8` double DEFAULT '0',
  `Paper9` double DEFAULT '0',
  `Paper10` double DEFAULT '0',
  `Paper11` double DEFAULT '0',
  `Paper12` double DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreportmarks`
CREATE TABLE `tempprogressreportmarks` (
  `studid` varchar(45) DEFAULT NULL COMMENT '0',
  `name` varchar(45) DEFAULT NULL COMMENT '1',
  `fathername` varchar(45) DEFAULT NULL COMMENT '2',
  `course` varchar(45) DEFAULT NULL COMMENT '3',
  `section` varchar(45) DEFAULT NULL COMMENT '4',
  `admnno` varchar(45) DEFAULT NULL COMMENT '5',
  `dob` varchar(45) DEFAULT NULL COMMENT '6',
  `mobile` varchar(45) DEFAULT NULL,
  `maxmar1` varchar(45) DEFAULT NULL,
  `gainmark1` varchar(45) DEFAULT NULL,
  `maxmar2` varchar(45) DEFAULT NULL,
  `gainmark2` varchar(45) DEFAULT NULL,
  `maxmar3` varchar(45) DEFAULT NULL,
  `gainmark3` varchar(45) DEFAULT NULL,
  `maxmar4` varchar(45) DEFAULT NULL,
  `gainmark4` varchar(45) DEFAULT NULL,
  `maxmar5` varchar(45) DEFAULT NULL,
  `gainmark5` varchar(45) DEFAULT NULL,
  `maxmar6` varchar(45) DEFAULT NULL,
  `gainmark6` varchar(45) DEFAULT NULL,
  `maxmar7` varchar(45) DEFAULT NULL,
  `gainmark7` varchar(45) DEFAULT NULL,
  `maxmar8` varchar(45) DEFAULT NULL,
  `gainmark8` varchar(45) DEFAULT NULL,
  `maxmar9` varchar(45) DEFAULT NULL,
  `gainmark9` varchar(45) DEFAULT NULL,
  `maxmar10` varchar(45) DEFAULT NULL,
  `gainmark10` varchar(45) DEFAULT NULL,
  `maxmar11` varchar(45) DEFAULT NULL,
  `gainmark11` varchar(45) DEFAULT NULL,
  `maxmar12` varchar(45) DEFAULT NULL,
  `gainmark12` varchar(45) DEFAULT NULL,
  `TotalText` varchar(45) DEFAULT NULL,
  `gainmartot` varchar(45) DEFAULT NULL,
  `maxmartot` varchar(45) DEFAULT NULL,
  `grade` varchar(45) DEFAULT NULL,
  `percentage` varchar(45) DEFAULT NULL,
  `result` varchar(45) DEFAULT NULL,
  `marksinwords` varchar(500) DEFAULT NULL,
  `jan` varchar(45) DEFAULT NULL,
  `feb` varchar(45) DEFAULT NULL,
  `mar` varchar(45) DEFAULT NULL,
  `apr` varchar(45) DEFAULT NULL,
  `may` varchar(45) DEFAULT NULL,
  `jun` varchar(45) DEFAULT NULL,
  `jul` varchar(45) DEFAULT NULL,
  `aug` varchar(45) DEFAULT NULL,
  `sep` varchar(45) DEFAULT NULL,
  `oct` varchar(45) DEFAULT NULL,
  `nov` varchar(45) DEFAULT NULL,
  `dec` varchar(45) DEFAULT NULL,
  `totalworkingdays` varchar(45) DEFAULT NULL,
  `jan1` varchar(45) DEFAULT NULL,
  `feb1` varchar(45) DEFAULT NULL,
  `mar1` varchar(45) DEFAULT NULL,
  `apr1` varchar(45) DEFAULT NULL,
  `may1` varchar(45) DEFAULT NULL,
  `jun1` varchar(45) DEFAULT NULL,
  `jul1` varchar(45) DEFAULT NULL,
  `aug1` varchar(45) DEFAULT NULL,
  `sep1` varchar(45) DEFAULT NULL,
  `oct1` varchar(45) DEFAULT NULL,
  `nov1` varchar(45) DEFAULT NULL,
  `dec1` varchar(45) DEFAULT NULL,
  `totalpresentdays` varchar(45) DEFAULT NULL,
  `attendancepercentage` varchar(45) DEFAULT NULL,
  `attendancegrade` varchar(45) DEFAULT NULL,
  `totalfee` varchar(45) DEFAULT NULL,
  `paidfee` varchar(45) DEFAULT NULL,
  `remainingfee` varchar(45) DEFAULT NULL,
  `ef1` longblob,
  `ef2` varchar(45) DEFAULT NULL,
  `ef3` varchar(500) DEFAULT NULL,
  `ef4` varchar(45) DEFAULT NULL,
  `ef5` varchar(45) DEFAULT NULL,
  `ef6` varchar(45) DEFAULT NULL,
  `ef7` varchar(45) DEFAULT NULL,
  `ef8` varchar(45) DEFAULT NULL,
  `ef9` varchar(45) DEFAULT NULL,
  `ef10` varchar(45) DEFAULT NULL,
  `ef11` varchar(45) DEFAULT NULL,
  `ef12` varchar(45) DEFAULT NULL,
  `chr1` double DEFAULT NULL,
  `chr2` double DEFAULT NULL,
  `chr3` double DEFAULT NULL,
  `chr4` double DEFAULT NULL,
  `chr5` double DEFAULT NULL,
  `chr6` double DEFAULT NULL,
  `chr7` double DEFAULT NULL,
  `chr8` double DEFAULT NULL,
  `chr9` double DEFAULT NULL,
  `chr10` double DEFAULT NULL,
  `chr11` double DEFAULT NULL,
  `chr12` double DEFAULT NULL,
  `schoolname` varchar(500) DEFAULT NULL,
  `schooladdr1` varchar(500) DEFAULT NULL,
  `schooladdr2` varchar(500) DEFAULT NULL,
  `p1` double DEFAULT '0',
  `p2` double DEFAULT '0',
  `p3` double DEFAULT '0',
  `p4` double DEFAULT '0',
  `p5` double DEFAULT '0',
  `p6` double DEFAULT '0',
  `p7` double DEFAULT '0',
  `p8` double DEFAULT '0',
  `p9` double DEFAULT '0',
  `p10` double DEFAULT '0',
  `en1` varchar(45) DEFAULT NULL,
  `en2` varchar(45) DEFAULT NULL,
  `en3` varchar(45) DEFAULT NULL,
  `en4` varchar(45) DEFAULT NULL,
  `en5` varchar(45) DEFAULT NULL,
  `en6` varchar(45) DEFAULT NULL,
  `en7` varchar(45) DEFAULT NULL,
  `en8` varchar(45) DEFAULT NULL,
  `en9` varchar(45) DEFAULT NULL,
  `en10` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreportmarksold`
CREATE TABLE `tempprogressreportmarksold` (
  `studid` varchar(45) DEFAULT NULL COMMENT '0',
  `name` varchar(45) DEFAULT NULL COMMENT '1',
  `fathername` varchar(45) DEFAULT NULL COMMENT '2',
  `course` varchar(45) DEFAULT NULL COMMENT '3',
  `section` varchar(45) DEFAULT NULL COMMENT '4',
  `admnno` varchar(45) DEFAULT NULL COMMENT '5',
  `dob` varchar(45) DEFAULT NULL COMMENT '6',
  `mobile` varchar(45) DEFAULT NULL,
  `maxmar1` varchar(45) DEFAULT NULL,
  `gainmark1` varchar(45) DEFAULT NULL,
  `maxmar2` varchar(45) DEFAULT NULL,
  `gainmark2` varchar(45) DEFAULT NULL,
  `maxmar3` varchar(45) DEFAULT NULL,
  `gainmark3` varchar(45) DEFAULT NULL,
  `maxmar4` varchar(45) DEFAULT NULL,
  `gainmark4` varchar(45) DEFAULT NULL,
  `maxmar5` varchar(45) DEFAULT NULL,
  `gainmark5` varchar(45) DEFAULT NULL,
  `maxmar6` varchar(45) DEFAULT NULL,
  `gainmark6` varchar(45) DEFAULT NULL,
  `maxmar7` varchar(45) DEFAULT NULL,
  `gainmark7` varchar(45) DEFAULT NULL,
  `maxmar8` varchar(45) DEFAULT NULL,
  `gainmark8` varchar(45) DEFAULT NULL,
  `maxmar9` varchar(45) DEFAULT NULL,
  `gainmark9` varchar(45) DEFAULT NULL,
  `maxmar10` varchar(45) DEFAULT NULL,
  `gainmark10` varchar(45) DEFAULT NULL,
  `maxmar11` varchar(45) DEFAULT NULL,
  `gainmark11` varchar(45) DEFAULT NULL,
  `maxmar12` varchar(45) DEFAULT NULL,
  `gainmark12` varchar(45) DEFAULT NULL,
  `TotalText` varchar(45) DEFAULT NULL,
  `gainmartot` varchar(45) DEFAULT NULL,
  `maxmartot` varchar(45) DEFAULT NULL,
  `grade` varchar(45) DEFAULT NULL,
  `percentage` varchar(45) DEFAULT NULL,
  `result` varchar(45) DEFAULT NULL,
  `marksinwords` varchar(500) DEFAULT NULL,
  `jan` varchar(45) DEFAULT NULL,
  `feb` varchar(45) DEFAULT NULL,
  `mar` varchar(45) DEFAULT NULL,
  `apr` varchar(45) DEFAULT NULL,
  `may` varchar(45) DEFAULT NULL,
  `jun` varchar(45) DEFAULT NULL,
  `jul` varchar(45) DEFAULT NULL,
  `aug` varchar(45) DEFAULT NULL,
  `sep` varchar(45) DEFAULT NULL,
  `oct` varchar(45) DEFAULT NULL,
  `nov` varchar(45) DEFAULT NULL,
  `dec` varchar(45) DEFAULT NULL,
  `totalworkingdays` varchar(45) DEFAULT NULL,
  `jan1` varchar(45) DEFAULT NULL,
  `feb1` varchar(45) DEFAULT NULL,
  `mar1` varchar(45) DEFAULT NULL,
  `apr1` varchar(45) DEFAULT NULL,
  `may1` varchar(45) DEFAULT NULL,
  `jun1` varchar(45) DEFAULT NULL,
  `jul1` varchar(45) DEFAULT NULL,
  `aug1` varchar(45) DEFAULT NULL,
  `sep1` varchar(45) DEFAULT NULL,
  `oct1` varchar(45) DEFAULT NULL,
  `nov1` varchar(45) DEFAULT NULL,
  `dec1` varchar(45) DEFAULT NULL,
  `totalpresentdays` varchar(45) DEFAULT NULL,
  `attendancepercentage` varchar(45) DEFAULT NULL,
  `attendancegrade` varchar(45) DEFAULT NULL,
  `totalfee` varchar(45) DEFAULT NULL,
  `paidfee` varchar(45) DEFAULT NULL,
  `remainingfee` varchar(45) DEFAULT NULL,
  `ef1` longblob,
  `ef2` varchar(45) DEFAULT NULL,
  `ef3` varchar(45) DEFAULT NULL,
  `ef4` varchar(45) DEFAULT NULL,
  `ef5` varchar(45) DEFAULT NULL,
  `ef6` varchar(45) DEFAULT NULL,
  `ef7` varchar(45) DEFAULT NULL,
  `ef8` varchar(45) DEFAULT NULL,
  `ef9` varchar(45) DEFAULT NULL,
  `ef10` varchar(45) DEFAULT NULL,
  `ef11` varchar(45) DEFAULT NULL,
  `ef12` varchar(45) DEFAULT NULL,
  `chr1` double DEFAULT NULL,
  `chr2` double DEFAULT NULL,
  `chr3` double DEFAULT NULL,
  `chr4` double DEFAULT NULL,
  `chr5` double DEFAULT NULL,
  `chr6` double DEFAULT NULL,
  `chr7` double DEFAULT NULL,
  `chr8` double DEFAULT NULL,
  `chr9` double DEFAULT NULL,
  `chr10` double DEFAULT NULL,
  `chr11` double DEFAULT NULL,
  `chr12` double DEFAULT NULL,
  `schoolname` varchar(500) DEFAULT NULL,
  `schooladdr1` varchar(500) DEFAULT NULL,
  `schooladdr2` varchar(500) DEFAULT NULL,
  `en1` varchar(45) DEFAULT NULL,
  `en2` varchar(45) DEFAULT NULL,
  `en3` varchar(45) DEFAULT NULL,
  `en4` varchar(45) DEFAULT NULL,
  `en5` varchar(45) DEFAULT NULL,
  `en6` varchar(45) DEFAULT NULL,
  `en7` varchar(45) DEFAULT NULL,
  `en8` varchar(45) DEFAULT NULL,
  `en9` varchar(45) DEFAULT NULL,
  `en10` varchar(45) DEFAULT NULL,
  `e1P1` double DEFAULT '0',
  `e1P2` double DEFAULT '0',
  `e1P3` double DEFAULT '0',
  `e1P4` double DEFAULT '0',
  `e1P5` double DEFAULT '0',
  `e1P6` double DEFAULT '0',
  `e1P7` double DEFAULT '0',
  `e1P8` double DEFAULT '0',
  `e1P9` double DEFAULT '0',
  `e1P10` double DEFAULT '0',
  `e1P11` double DEFAULT '0',
  `e1P12` double DEFAULT '0',
  `p1` double DEFAULT '0',
  `e2P1` double DEFAULT '0',
  `e2P2` double DEFAULT '0',
  `e2P3` double DEFAULT '0',
  `e2P4` double DEFAULT '0',
  `e2P5` double DEFAULT '0',
  `e2P6` double DEFAULT '0',
  `e2P7` double DEFAULT '0',
  `e2P8` double DEFAULT '0',
  `e2P9` double DEFAULT '0',
  `e2P10` double DEFAULT '0',
  `e2P11` double DEFAULT '0',
  `e2P12` double DEFAULT '0',
  `p2` double DEFAULT '0',
  `e3P1` double DEFAULT '0',
  `e3P2` double DEFAULT '0',
  `e3P3` double DEFAULT '0',
  `e3P4` double DEFAULT '0',
  `e3P5` double DEFAULT '0',
  `e3P6` double DEFAULT '0',
  `e3P7` double DEFAULT '0',
  `e3P8` double DEFAULT '0',
  `e3P9` double DEFAULT '0',
  `e3P10` double DEFAULT '0',
  `e3P11` double DEFAULT '0',
  `e3P12` double DEFAULT '0',
  `p3` double DEFAULT '0',
  `e4P1` double DEFAULT '0',
  `e4P2` double DEFAULT '0',
  `e4P3` double DEFAULT '0',
  `e4P4` double DEFAULT '0',
  `e4P5` double DEFAULT '0',
  `e4P6` double DEFAULT '0',
  `e4P7` double DEFAULT '0',
  `e4P8` double DEFAULT '0',
  `e4P9` double DEFAULT '0',
  `e4P10` double DEFAULT '0',
  `e4P11` double DEFAULT '0',
  `e4P12` double DEFAULT '0',
  `p4` double DEFAULT '0',
  `e5P1` double DEFAULT '0',
  `e5P2` double DEFAULT '0',
  `e5P3` double DEFAULT '0',
  `e5P4` double DEFAULT '0',
  `e5P5` double DEFAULT '0',
  `e5P6` double DEFAULT '0',
  `e5P7` double DEFAULT '0',
  `e5P8` double DEFAULT '0',
  `e5P9` double DEFAULT '0',
  `e5P10` double DEFAULT '0',
  `e5P11` double DEFAULT '0',
  `e5P12` double DEFAULT '0',
  `p5` double DEFAULT '0',
  `e6P1` double DEFAULT '0',
  `e6P2` double DEFAULT '0',
  `e6P3` double DEFAULT '0',
  `e6P4` double DEFAULT '0',
  `e6P5` double DEFAULT '0',
  `e6P6` double DEFAULT '0',
  `e6P7` double DEFAULT '0',
  `e6P8` double DEFAULT '0',
  `e6P9` double DEFAULT '0',
  `e6P10` double DEFAULT '0',
  `e6P11` double DEFAULT '0',
  `e6P12` double DEFAULT '0',
  `p6` double DEFAULT '0',
  `e7P1` double DEFAULT '0',
  `e7P2` double DEFAULT '0',
  `e7P3` double DEFAULT '0',
  `e7P4` double DEFAULT '0',
  `e7P5` double DEFAULT '0',
  `e7P6` double DEFAULT '0',
  `e7P7` double DEFAULT '0',
  `e7P8` double DEFAULT '0',
  `e7P9` double DEFAULT '0',
  `e7P10` double DEFAULT '0',
  `e7P11` double DEFAULT '0',
  `e7P12` double DEFAULT '0',
  `p7` double DEFAULT '0',
  `e8P1` double DEFAULT '0',
  `e8P2` double DEFAULT '0',
  `e8P3` double DEFAULT '0',
  `e8P4` double DEFAULT '0',
  `e8P5` double DEFAULT '0',
  `e8P6` double DEFAULT '0',
  `e8P7` double DEFAULT '0',
  `e8P8` double DEFAULT '0',
  `e8P9` double DEFAULT '0',
  `e8P10` double DEFAULT '0',
  `e8P11` double DEFAULT '0',
  `e8P12` double DEFAULT '0',
  `p8` double DEFAULT '0',
  `e9P1` double DEFAULT '0',
  `e9P2` double DEFAULT '0',
  `e9P3` double DEFAULT '0',
  `e9P4` double DEFAULT '0',
  `e9P5` double DEFAULT '0',
  `e9P6` double DEFAULT '0',
  `e9P7` double DEFAULT '0',
  `e9P8` double DEFAULT '0',
  `e9P9` double DEFAULT '0',
  `e9P10` double DEFAULT '0',
  `e9P11` double DEFAULT '0',
  `e9P12` double DEFAULT '0',
  `p9` double DEFAULT '0',
  `e10P1` double DEFAULT '0',
  `e10P2` double DEFAULT '0',
  `e10P3` double DEFAULT '0',
  `e10P4` double DEFAULT '0',
  `e10P5` double DEFAULT '0',
  `e10P6` double DEFAULT '0',
  `e10P7` double DEFAULT '0',
  `e10P8` double DEFAULT '0',
  `e10P9` double DEFAULT '0',
  `e10P10` double DEFAULT '0',
  `e10P11` double DEFAULT '0',
  `e10P12` double DEFAULT '0',
  `p10` double DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `tempprogressreportmultipleexams`
CREATE TABLE `tempprogressreportmultipleexams` (
  `studid` varchar(45) DEFAULT NULL COMMENT '0',
  `name` varchar(45) DEFAULT NULL COMMENT '1',
  `fathername` varchar(45) DEFAULT NULL COMMENT '2',
  `course` varchar(45) DEFAULT NULL COMMENT '3',
  `section` varchar(45) DEFAULT NULL COMMENT '4',
  `admnno` varchar(45) DEFAULT NULL COMMENT '5',
  `dob` varchar(45) DEFAULT NULL COMMENT '6',
  `mobile` varchar(45) DEFAULT NULL,
  `maxmar1` varchar(45) DEFAULT NULL,
  `gainmark1` varchar(45) DEFAULT NULL,
  `maxmar2` varchar(45) DEFAULT NULL,
  `gainmark2` varchar(45) DEFAULT NULL,
  `maxmar3` varchar(45) DEFAULT NULL,
  `gainmark3` varchar(45) DEFAULT NULL,
  `maxmar4` varchar(45) DEFAULT NULL,
  `gainmark4` varchar(45) DEFAULT NULL,
  `maxmar5` varchar(45) DEFAULT NULL,
  `gainmark5` varchar(45) DEFAULT NULL,
  `maxmar6` varchar(45) DEFAULT NULL,
  `gainmark6` varchar(45) DEFAULT NULL,
  `maxmar7` varchar(45) DEFAULT NULL,
  `gainmark7` varchar(45) DEFAULT NULL,
  `maxmar8` varchar(45) DEFAULT NULL,
  `gainmark8` varchar(45) DEFAULT NULL,
  `maxmar9` varchar(45) DEFAULT NULL,
  `gainmark9` varchar(45) DEFAULT NULL,
  `maxmar10` varchar(45) DEFAULT NULL,
  `gainmark10` varchar(45) DEFAULT NULL,
  `maxmar11` varchar(45) DEFAULT NULL,
  `gainmark11` varchar(45) DEFAULT NULL,
  `maxmar12` varchar(45) DEFAULT NULL,
  `gainmark12` varchar(45) DEFAULT NULL,
  `TotalText` varchar(45) DEFAULT NULL,
  `gainmartot` varchar(45) DEFAULT NULL,
  `maxmartot` varchar(45) DEFAULT NULL,
  `grade` varchar(45) DEFAULT NULL,
  `percentage` varchar(45) DEFAULT NULL,
  `result` varchar(45) DEFAULT NULL,
  `marksinwords` varchar(500) DEFAULT NULL,
  `jan` varchar(45) DEFAULT NULL,
  `feb` varchar(45) DEFAULT NULL,
  `mar` varchar(45) DEFAULT NULL,
  `apr` varchar(45) DEFAULT NULL,
  `may` varchar(45) DEFAULT NULL,
  `jun` varchar(45) DEFAULT NULL,
  `jul` varchar(45) DEFAULT NULL,
  `aug` varchar(45) DEFAULT NULL,
  `sep` varchar(45) DEFAULT NULL,
  `oct` varchar(45) DEFAULT NULL,
  `nov` varchar(45) DEFAULT NULL,
  `dec` varchar(45) DEFAULT NULL,
  `totalworkingdays` varchar(45) DEFAULT NULL,
  `jan1` varchar(45) DEFAULT NULL,
  `feb1` varchar(45) DEFAULT NULL,
  `mar1` varchar(45) DEFAULT NULL,
  `apr1` varchar(45) DEFAULT NULL,
  `may1` varchar(45) DEFAULT NULL,
  `jun1` varchar(45) DEFAULT NULL,
  `jul1` varchar(45) DEFAULT NULL,
  `aug1` varchar(45) DEFAULT NULL,
  `sep1` varchar(45) DEFAULT NULL,
  `oct1` varchar(45) DEFAULT NULL,
  `nov1` varchar(45) DEFAULT NULL,
  `dec1` varchar(45) DEFAULT NULL,
  `totalpresentdays` varchar(45) DEFAULT NULL,
  `attendancepercentage` varchar(45) DEFAULT NULL,
  `attendancegrade` varchar(45) DEFAULT NULL,
  `totalfee` varchar(45) DEFAULT NULL,
  `paidfee` varchar(45) DEFAULT NULL,
  `remainingfee` varchar(45) DEFAULT NULL,
  `ef1` longblob,
  `ef2` varchar(45) DEFAULT NULL,
  `ef3` varchar(45) DEFAULT NULL,
  `ef4` varchar(45) DEFAULT NULL,
  `ef5` varchar(45) DEFAULT NULL,
  `ef6` varchar(45) DEFAULT NULL,
  `ef7` varchar(45) DEFAULT NULL,
  `ef8` varchar(45) DEFAULT NULL,
  `ef9` varchar(45) DEFAULT NULL,
  `ef10` varchar(45) DEFAULT NULL,
  `ef11` varchar(45) DEFAULT NULL,
  `ef12` varchar(45) DEFAULT NULL,
  `chr1` double DEFAULT NULL,
  `chr2` double DEFAULT NULL,
  `chr3` double DEFAULT NULL,
  `chr4` double DEFAULT NULL,
  `chr5` double DEFAULT NULL,
  `chr6` double DEFAULT NULL,
  `chr7` double DEFAULT NULL,
  `chr8` double DEFAULT NULL,
  `chr9` double DEFAULT NULL,
  `chr10` double DEFAULT NULL,
  `chr11` double DEFAULT NULL,
  `chr12` double DEFAULT NULL,
  `schoolname` varchar(500) DEFAULT NULL,
  `schooladdr1` varchar(500) DEFAULT NULL,
  `schooladdr2` varchar(500) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `temptable1`
CREATE TABLE `temptable1` (
  `id` varchar(100) DEFAULT NULL,
  `Col1` varchar(100) DEFAULT NULL,
  `Col2` varchar(100) DEFAULT NULL,
  `Col3` varchar(100) DEFAULT NULL,
  `Col4` varchar(100) DEFAULT NULL,
  `Col5` varchar(100) DEFAULT NULL,
  `Col6` varchar(100) DEFAULT NULL,
  `Col7` varchar(100) DEFAULT NULL,
  `Col8` varchar(100) DEFAULT NULL,
  `Col9` varchar(100) DEFAULT NULL,
  `Col10` varchar(100) DEFAULT NULL,
  `Col11` varchar(100) DEFAULT NULL,
  `Col12` varchar(100) DEFAULT NULL,
  `Col13` varchar(100) DEFAULT NULL,
  `Col14` varchar(100) DEFAULT NULL,
  `Col15` varchar(100) DEFAULT NULL,
  `Col16` varchar(100) DEFAULT NULL,
  `Col17` varchar(100) DEFAULT NULL,
  `Col18` varchar(100) DEFAULT NULL,
  `Col19` varchar(100) DEFAULT NULL,
  `Col20` varchar(100) DEFAULT NULL,
  `Col21` varchar(100) DEFAULT NULL,
  `Col22` varchar(100) DEFAULT NULL,
  `Col23` varchar(100) DEFAULT NULL,
  `Col24` varchar(100) DEFAULT NULL,
  `Col25` varchar(100) DEFAULT NULL,
  `Col26` varchar(100) DEFAULT NULL,
  `Col27` varchar(100) DEFAULT NULL,
  `Col28` varchar(100) DEFAULT NULL,
  `Col29` varchar(100) DEFAULT NULL,
  `Col30` varchar(100) DEFAULT NULL,
  `Col31` varchar(100) DEFAULT NULL,
  `Col32` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `totalperiods`
CREATE TABLE `totalperiods` (
  `id` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `transport_routeno`
CREATE TABLE `transport_routeno` (
  `Route` varchar(45) NOT NULL,
  PRIMARY KEY (`Route`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `transport_stoppings`
CREATE TABLE `transport_stoppings` (
  `ID` int NOT NULL AUTO_INCREMENT,
  `RouteNo` varchar(45) DEFAULT NULL,
  `Stop` varchar(100) DEFAULT NULL,
  `StopOrder` int DEFAULT NULL,
  `PickupTime` varchar(10) DEFAULT NULL,
  `DropTime` varchar(10) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=latin1;

-- Table `transport_transport`
CREATE TABLE `transport_transport` (
  `Stud_ID` varchar(45) NOT NULL,
  `InRouteNo` varchar(45) DEFAULT NULL,
  `InStop` varchar(100) DEFAULT NULL,
  `OutRouteNo` varchar(45) DEFAULT NULL,
  `OutStop` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `transport_vehicledetails`
CREATE TABLE `transport_vehicledetails` (
  `VIN` varchar(45) NOT NULL,
  `Model` varchar(45) DEFAULT NULL,
  `Model_Year` varchar(45) DEFAULT NULL,
  `Make` varchar(45) DEFAULT NULL,
  `Odometer` varchar(45) DEFAULT NULL,
  `Color` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Plate_tag` varchar(45) DEFAULT NULL,
  `Renewal` varchar(45) DEFAULT NULL,
  `Company` varchar(45) DEFAULT NULL,
  `Account` varchar(45) DEFAULT NULL,
  `Premium` varchar(45) DEFAULT NULL,
  `Due` varchar(45) DEFAULT NULL,
  `Engine` varchar(45) DEFAULT NULL,
  `Transmission` varchar(45) DEFAULT NULL,
  `TeirSize` varchar(45) DEFAULT NULL,
  `Current_Driver` varchar(45) DEFAULT NULL,
  `Notes` varchar(105) DEFAULT NULL,
  `Route` varchar(45) DEFAULT NULL,
  `Capacity` int DEFAULT NULL,
  `Mobile` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`VIN`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `transportdrivers`
CREATE TABLE `transportdrivers` (
  `id` varchar(45) NOT NULL,
  `First_Name` varchar(45) DEFAULT NULL,
  `Last_Name` varchar(45) DEFAULT NULL,
  `Home_phone` varchar(45) DEFAULT NULL,
  `Mobile` varchar(45) DEFAULT NULL,
  `Address` varchar(45) DEFAULT NULL,
  `City_State` varchar(45) DEFAULT NULL,
  `Zip` varchar(45) DEFAULT NULL,
  `Hire_Date` varchar(45) DEFAULT NULL,
  `Emergency_contacts` varchar(45) DEFAULT NULL,
  `Licence_Number` varchar(45) DEFAULT NULL,
  `Licencse_Expires` varchar(45) DEFAULT NULL,
  `Certifications` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `transportfuellogs`
CREATE TABLE `transportfuellogs` (
  `id` int NOT NULL,
  `VIN` varchar(45) DEFAULT NULL,
  `Fill_up_Date` varchar(45) DEFAULT NULL,
  `Gallons` double DEFAULT NULL,
  `Total_Cost` double DEFAULT NULL,
  `Starting_odometer` double DEFAULT NULL,
  `Ending_Odometer` double DEFAULT NULL,
  `Notes` varchar(145) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `userlogs`
CREATE TABLE `userlogs` (
  `idUserLogs` int NOT NULL,
  `UserID` varchar(45) DEFAULT NULL,
  `Logintime` varchar(45) DEFAULT NULL,
  `Ipaddress` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idUserLogs`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `userroles`
CREATE TABLE `userroles` (
  `ID` int NOT NULL,
  `UserName` varchar(45) DEFAULT NULL,
  `Role` varchar(45) DEFAULT NULL,
  `Allow` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `userroleslist`
CREATE TABLE `userroleslist` (
  `UserRolesList` varchar(45) NOT NULL,
  PRIMARY KEY (`UserRolesList`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `users`
CREATE TABLE `users` (
  `UserName` varchar(45) NOT NULL,
  `Password` varchar(45) NOT NULL,
  PRIMARY KEY (`UserName`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `usersattendance`
CREATE TABLE `usersattendance` (
  `ID` int NOT NULL,
  `UserName` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `I` tinyint(1) DEFAULT NULL,
  `II` tinyint(1) DEFAULT NULL,
  `III` tinyint(1) DEFAULT NULL,
  `IV` tinyint(1) DEFAULT NULL,
  `V` tinyint(1) DEFAULT NULL,
  `VI` tinyint(1) DEFAULT NULL,
  `VII` tinyint(1) DEFAULT NULL,
  `VIII` tinyint(1) DEFAULT NULL,
  `IX` tinyint(1) DEFAULT NULL,
  `X` tinyint(1) DEFAULT NULL,
  `XI` tinyint(1) DEFAULT NULL,
  `XII` tinyint(1) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `whatsapp_api_settings`
CREATE TABLE `whatsapp_api_settings` (
  `id` tinyint NOT NULL,
  `provider_name` varchar(120) DEFAULT NULL,
  `api_base_url` varchar(500) DEFAULT NULL,
  `instance_id` varchar(255) DEFAULT NULL,
  `business_account_id` varchar(255) DEFAULT NULL,
  `sender_phone` varchar(60) DEFAULT NULL,
  `access_token` text,
  `webhook_url` varchar(500) DEFAULT NULL,
  `status_callback_url` varchar(500) DEFAULT NULL,
  `default_country_code` varchar(12) DEFAULT NULL,
  `template_namespace` varchar(255) DEFAULT NULL,
  `allow_text` tinyint(1) DEFAULT '1',
  `allow_image` tinyint(1) DEFAULT '1',
  `allow_pdf` tinyint(1) DEFAULT '1',
  `media_notes` varchar(500) DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `deleted_student_archive`
CREATE TABLE IF NOT EXISTS `deleted_student_archive` (
            Archive_ID BIGINT NOT NULL AUTO_INCREMENT,
            Stud_ID VARCHAR(100) NOT NULL,
            Stud_Name VARCHAR(255) NULL,
            Deleted_At TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Restored_At TIMESTAMP NULL DEFAULT NULL,
            Is_Restored TINYINT(1) NOT NULL DEFAULT 0,
            Payload_JSON LONGTEXT NOT NULL,
            PRIMARY KEY (Archive_ID),
            KEY idx_deleted_student_archive_stud_id (Stud_ID),
            KEY idx_deleted_student_archive_restored (Is_Restored, Deleted_At)
        ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `admissions_pipeline_leads`
CREATE TABLE IF NOT EXISTS admissions_pipeline_leads (
                id INT NOT NULL AUTO_INCREMENT,
                lead_code VARCHAR(30) DEFAULT NULL,
                student_name VARCHAR(180) NOT NULL,
                parent_name VARCHAR(180) DEFAULT NULL,
                primary_phone VARCHAR(20) DEFAULT NULL,
                alternate_phone VARCHAR(20) DEFAULT NULL,
                email VARCHAR(180) DEFAULT NULL,
                class_interest VARCHAR(80) DEFAULT NULL,
                academic_year VARCHAR(45) DEFAULT NULL,
                source VARCHAR(80) DEFAULT NULL,
                stage VARCHAR(40) DEFAULT 'new',
                priority VARCHAR(20) DEFAULT 'medium',
                status VARCHAR(30) DEFAULT 'open',
                assigned_to VARCHAR(120) DEFAULT NULL,
                follow_up_date DATE DEFAULT NULL,
                next_action VARCHAR(255) DEFAULT NULL,
                address TEXT,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_admission_stage (stage, status),
                KEY idx_admission_followup (follow_up_date, status),
                KEY idx_admission_class (class_interest, academic_year)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `admissions_pipeline_followups`
CREATE TABLE IF NOT EXISTS admissions_pipeline_followups (
                id INT NOT NULL AUTO_INCREMENT,
                lead_id INT NOT NULL,
                follow_up_date DATE DEFAULT NULL,
                interaction_mode VARCHAR(40) DEFAULT NULL,
                outcome VARCHAR(120) DEFAULT NULL,
                remarks TEXT,
                next_stage VARCHAR(40) DEFAULT NULL,
                next_follow_up_date DATE DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lead_followups (lead_id, follow_up_date),
                CONSTRAINT fk_admission_followups_lead FOREIGN KEY (lead_id)
                    REFERENCES admissions_pipeline_leads(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `grievance_tickets`
CREATE TABLE IF NOT EXISTS grievance_tickets (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) DEFAULT NULL,
                parent_username VARCHAR(90) DEFAULT NULL,
                course VARCHAR(60) DEFAULT NULL,
                section VARCHAR(30) DEFAULT NULL,
                complainant_name VARCHAR(180) DEFAULT NULL,
                complainant_type VARCHAR(40) DEFAULT 'student',
                category VARCHAR(90) DEFAULT NULL,
                priority VARCHAR(30) DEFAULT 'medium',
                title VARCHAR(180) NOT NULL,
                description TEXT,
                assigned_to VARCHAR(180) DEFAULT NULL,
                status VARCHAR(40) DEFAULT 'open',
                source_channel VARCHAR(40) DEFAULT 'manual',
                resolution_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP NULL DEFAULT NULL,
                PRIMARY KEY (id),
                KEY idx_grievance_student (stud_id, status),
                KEY idx_grievance_status (status, priority, category),
                KEY idx_grievance_assignee (assigned_to, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `hall_ticket_batches`
CREATE TABLE IF NOT EXISTS hall_ticket_batches (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_code VARCHAR(80) NOT NULL UNIQUE,
                exam_name VARCHAR(120) NOT NULL,
                academic_year VARCHAR(45) NOT NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) DEFAULT NULL,
                exam_date VARCHAR(45) DEFAULT NULL,
                exam_time VARCHAR(45) DEFAULT NULL,
                exam_center VARCHAR(255) DEFAULT NULL,
                hall_ticket_prefix VARCHAR(45) DEFAULT 'HT',
                instructions_json MEDIUMTEXT,
                generated_by VARCHAR(50) DEFAULT NULL,
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                status VARCHAR(20) DEFAULT 'generated',
                KEY idx_hall_ticket_batch_exam (exam_name, academic_year),
                KEY idx_hall_ticket_batch_course (course, section)
            );

-- Table `hall_ticket_records`
CREATE TABLE IF NOT EXISTS hall_ticket_records (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_id INT NOT NULL,
                stud_id VARCHAR(50) NOT NULL,
                stud_name VARCHAR(255) DEFAULT NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) DEFAULT NULL,
                hall_ticket_no VARCHAR(80) NOT NULL UNIQUE,
                seat_no VARCHAR(45) DEFAULT NULL,
                roll_no VARCHAR(45) DEFAULT NULL,
                father_name VARCHAR(255) DEFAULT NULL,
                dob VARCHAR(45) DEFAULT NULL,
                gender VARCHAR(45) DEFAULT NULL,
                exam_name VARCHAR(120) NOT NULL,
                academic_year VARCHAR(45) NOT NULL,
                exam_date VARCHAR(45) DEFAULT NULL,
                exam_time VARCHAR(45) DEFAULT NULL,
                exam_center VARCHAR(255) DEFAULT NULL,
                instructions_json MEDIUMTEXT,
                photo_blob LONGBLOB,
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_batch_student (batch_id, stud_id),
                KEY idx_ticket_student (stud_id),
                KEY idx_ticket_exam (exam_name, academic_year),
                CONSTRAINT fk_ticket_batch FOREIGN KEY (batch_id) REFERENCES hall_ticket_batches(id) ON DELETE CASCADE
            );

-- Table `hostel_profiles`
CREATE TABLE IF NOT EXISTS hostel_profiles (
                stud_id VARCHAR(45) NOT NULL,
                hostel_status VARCHAR(30) DEFAULT 'active',
                hostel_name VARCHAR(120) DEFAULT NULL,
                block_name VARCHAR(120) DEFAULT NULL,
                room_number VARCHAR(50) DEFAULT NULL,
                bed_number VARCHAR(50) DEFAULT NULL,
                admission_date DATE DEFAULT NULL,
                checkout_date DATE DEFAULT NULL,
                guardian_contact VARCHAR(20) DEFAULT NULL,
                local_guardian VARCHAR(180) DEFAULT NULL,
                warden_name VARCHAR(180) DEFAULT NULL,
                mess_plan VARCHAR(80) DEFAULT NULL,
                fee_plan_status VARCHAR(80) DEFAULT NULL,
                medical_notes TEXT,
                emergency_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (stud_id),
                KEY idx_hostel_status (hostel_status, hostel_name, room_number)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `lesson_plan_master`
CREATE TABLE IF NOT EXISTS lesson_plan_master (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                FacultyName VARCHAR(140) NULL,
                AcademicYear VARCHAR(45) NULL,
                LessonDate VARCHAR(20) NOT NULL,
                Course VARCHAR(45) NOT NULL,
                Section VARCHAR(45) NOT NULL,
                SubjectName VARCHAR(100) NOT NULL,
                ChapterName VARCHAR(160) NULL,
                Topic VARCHAR(200) NOT NULL,
                PeriodNo INT NULL,
                PlannedStartTime VARCHAR(15) NULL,
                PlannedEndTime VARCHAR(15) NULL,
                ActualStartTime DATETIME NULL,
                ActualEndTime DATETIME NULL,
                PlanStatus VARCHAR(30) NOT NULL DEFAULT 'planned',
                ExecutionStatus VARCHAR(30) NOT NULL DEFAULT 'pending',
                TeachingMethod VARCHAR(80) NULL,
                DeliveryMode VARCHAR(45) NULL,
                LearningObjective TEXT NULL,
                PlannedActivity TEXT NULL,
                TeachingAids VARCHAR(500) NULL,
                AssessmentMode VARCHAR(250) NULL,
                Homework TEXT NULL,
                CoveragePercent DOUBLE NOT NULL DEFAULT 0,
                Remarks TEXT NULL,
                NextAction VARCHAR(500) NULL,
                LastExecutionNote TEXT NULL,
                CreatedBy VARCHAR(60) NULL,
                UpdatedBy VARCHAR(60) NULL,
                CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_faculty_date (FacultyID, LessonDate),
                KEY idx_lesson_plan_class_date (Course, Section, LessonDate),
                KEY idx_lesson_plan_exec (ExecutionStatus),
                KEY idx_lesson_plan_subject (SubjectName)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `lesson_plan_execution_log`
CREATE TABLE IF NOT EXISTS lesson_plan_execution_log (
                id INT NOT NULL AUTO_INCREMENT,
                LessonPlanID INT NOT NULL,
                ExecutionStatus VARCHAR(30) NOT NULL,
                CoveragePercent DOUBLE NULL,
                ProgressNote TEXT NULL,
                HomeworkSnapshot TEXT NULL,
                RemarksSnapshot TEXT NULL,
                NextActionSnapshot VARCHAR(500) NULL,
                UpdatedBy VARCHAR(60) NULL,
                LoggedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_execution_log_plan (LessonPlanID),
                KEY idx_lesson_plan_execution_log_status (ExecutionStatus),
                CONSTRAINT fk_lesson_plan_execution_log_plan
                    FOREIGN KEY (LessonPlanID) REFERENCES lesson_plan_master(id)
                    ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `mega_communication_queue`
CREATE TABLE IF NOT EXISTS mega_communication_queue (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_id VARCHAR(64) NOT NULL,
                campaign_type VARCHAR(50) NOT NULL,
                audience VARCHAR(20) NOT NULL,
                channel VARCHAR(20) NOT NULL,
                subject VARCHAR(255) NULL,
                template_message TEXT NULL,
                rendered_message TEXT NOT NULL,
                stud_id VARCHAR(50) NULL,
                stud_name VARCHAR(255) NULL,
                course VARCHAR(100) NULL,
                section VARCHAR(50) NULL,
                exam_name VARCHAR(150) NULL,
                recipient_name VARCHAR(255) NULL,
                recipient_role VARCHAR(50) NULL,
                parent_username VARCHAR(100) NULL,
                mobile_number VARCHAR(30) NULL,
                email VARCHAR(255) NULL,
                info_note TEXT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'draft',
                error_message TEXT NULL,
                created_by VARCHAR(100) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                sent_at DATETIME NULL,
                INDEX idx_mega_queue_status (status),
                INDEX idx_mega_queue_stud (stud_id),
                INDEX idx_mega_queue_batch (batch_id),
                INDEX idx_mega_queue_audience (audience)
            );

-- Table `school_event_planner`
CREATE TABLE IF NOT EXISTS school_event_planner (
                id INT NOT NULL AUTO_INCREMENT,
                title VARCHAR(180) NOT NULL,
                event_type VARCHAR(80) DEFAULT NULL,
                audience VARCHAR(120) DEFAULT NULL,
                start_date DATE DEFAULT NULL,
                end_date DATE DEFAULT NULL,
                venue VARCHAR(180) DEFAULT NULL,
                coordinator VARCHAR(180) DEFAULT NULL,
                budget DECIMAL(12,2) DEFAULT 0,
                status VARCHAR(30) DEFAULT 'planning',
                description TEXT,
                checklist_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_events_dates (start_date, end_date, status),
                KEY idx_events_type (event_type, audience)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `school_event_tasks`
CREATE TABLE IF NOT EXISTS school_event_tasks (
                id INT NOT NULL AUTO_INCREMENT,
                event_id INT NOT NULL,
                task_title VARCHAR(180) NOT NULL,
                owner_name VARCHAR(180) DEFAULT NULL,
                due_date DATE DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'pending',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_event_tasks (event_id, status, due_date),
                CONSTRAINT fk_event_tasks_event FOREIGN KEY (event_id)
                    REFERENCES school_event_planner(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `school_visitors`
CREATE TABLE IF NOT EXISTS school_visitors (
                id INT NOT NULL AUTO_INCREMENT,
                visitor_name VARCHAR(180) NOT NULL,
                mobile_number VARCHAR(20) DEFAULT NULL,
                visitor_date DATE DEFAULT NULL,
                in_time VARCHAR(10) DEFAULT NULL,
                out_time VARCHAR(10) DEFAULT NULL,
                purpose VARCHAR(120) DEFAULT NULL,
                person_to_meet VARCHAR(180) DEFAULT NULL,
                department VARCHAR(120) DEFAULT NULL,
                id_type VARCHAR(60) DEFAULT NULL,
                id_number VARCHAR(120) DEFAULT NULL,
                vehicle_number VARCHAR(40) DEFAULT NULL,
                badge_number VARCHAR(40) DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'expected',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_visitors_date (visitor_date, status),
                KEY idx_visitors_host (person_to_meet, department)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `student_health_profiles`
CREATE TABLE IF NOT EXISTS student_health_profiles (
                stud_id VARCHAR(45) NOT NULL,
                blood_group VARCHAR(30) DEFAULT NULL,
                medical_history TEXT,
                allergies TEXT,
                chronic_conditions TEXT,
                doctor_name VARCHAR(180) DEFAULT NULL,
                last_checkup_date DATE DEFAULT NULL,
                emergency_medications TEXT,
                vaccination_notes TEXT,
                general_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `student_sickroom_visits`
CREATE TABLE IF NOT EXISTS student_sickroom_visits (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) NOT NULL,
                visit_date DATE DEFAULT NULL,
                in_time VARCHAR(10) DEFAULT NULL,
                out_time VARCHAR(10) DEFAULT NULL,
                reason VARCHAR(180) DEFAULT NULL,
                temperature VARCHAR(30) DEFAULT NULL,
                action_taken VARCHAR(180) DEFAULT NULL,
                staff_name VARCHAR(180) DEFAULT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_sickroom_student (stud_id, visit_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `student_vaccination_records`
CREATE TABLE IF NOT EXISTS student_vaccination_records (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) NOT NULL,
                vaccine_name VARCHAR(160) NOT NULL,
                dose_label VARCHAR(80) DEFAULT NULL,
                date_administered DATE DEFAULT NULL,
                next_due_date DATE DEFAULT NULL,
                status VARCHAR(40) DEFAULT 'completed',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_vaccination_student (stud_id, date_administered)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Table `timetable2_classes`
CREATE TABLE IF NOT EXISTS timetable2_classes (
                client_id VARCHAR(80) NOT NULL,
                class_name VARCHAR(100) NOT NULL,
                section_name VARCHAR(60) NULL,
                periods_per_day INT NOT NULL DEFAULT 6,
                student_strength INT NOT NULL DEFAULT 40,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_classes_name (class_name, section_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_constraints`
CREATE TABLE IF NOT EXISTS timetable2_constraints (
                singleton_id TINYINT(1) NOT NULL,
                break_periods_json TEXT NULL,
                default_lab_block INT NOT NULL DEFAULT 3,
                max_faculty_consecutive INT NOT NULL DEFAULT 3,
                avoid_lab_first_period TINYINT(1) NOT NULL DEFAULT 1,
                avoid_lab_last_period TINYINT(1) NOT NULL DEFAULT 1,
                avoid_class_gaps TINYINT(1) NOT NULL DEFAULT 1,
                optimizer_mode VARCHAR(30) NOT NULL DEFAULT 'greedy',
                optimizer_passes INT NOT NULL DEFAULT 30,
                current_step INT NOT NULL DEFAULT 1,
                generation_class_ids_json TEXT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (singleton_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_rooms`
CREATE TABLE IF NOT EXISTS timetable2_rooms (
                client_id VARCHAR(80) NOT NULL,
                room_name VARCHAR(120) NOT NULL,
                room_type VARCHAR(30) NOT NULL DEFAULT 'classroom',
                capacity INT NOT NULL DEFAULT 40,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_rooms_type (room_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_subjects`
CREATE TABLE IF NOT EXISTS timetable2_subjects (
                client_id VARCHAR(80) NOT NULL,
                subject_name VARCHAR(120) NOT NULL,
                subject_type VARCHAR(20) NOT NULL DEFAULT 'theory',
                priority_name VARCHAR(20) NOT NULL DEFAULT 'flexible',
                weekly_min INT NOT NULL DEFAULT 1,
                weekly_max INT NOT NULL DEFAULT 1,
                per_day_limit INT NOT NULL DEFAULT 1,
                block_size INT NOT NULL DEFAULT 1,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_subjects_name (subject_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_teachers`
CREATE TABLE IF NOT EXISTS timetable2_teachers (
                client_id VARCHAR(80) NOT NULL,
                faculty_ref_id VARCHAR(45) NULL,
                teacher_name VARCHAR(140) NOT NULL,
                max_day_load INT NOT NULL DEFAULT 6,
                PRIMARY KEY (client_id),
                KEY idx_timetable2_teachers_ref (faculty_ref_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_mappings`
CREATE TABLE IF NOT EXISTS timetable2_mappings (
                client_id VARCHAR(80) NOT NULL,
                class_client_id VARCHAR(80) NOT NULL,
                subject_client_id VARCHAR(80) NOT NULL,
                teacher_client_id VARCHAR(80) NOT NULL,
                room_client_id VARCHAR(80) NULL,
                is_primary TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (client_id),
                UNIQUE KEY uq_timetable2_mapping_pair (class_client_id, subject_client_id),
                KEY idx_timetable2_mappings_class (class_client_id),
                KEY idx_timetable2_mappings_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_schedule_days`
CREATE TABLE IF NOT EXISTS timetable2_schedule_days (
                day_id VARCHAR(40) NOT NULL,
                sort_order INT NOT NULL DEFAULT 1,
                day_label VARCHAR(60) NOT NULL,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (day_id),
                KEY idx_timetable2_schedule_days_order (sort_order)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_teacher_subjects`
CREATE TABLE IF NOT EXISTS timetable2_teacher_subjects (
                id INT NOT NULL AUTO_INCREMENT,
                teacher_client_id VARCHAR(80) NOT NULL,
                subject_client_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_teacher_subject (teacher_client_id, subject_name),
                KEY idx_timetable2_teacher_subjects_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_teacher_unavailability`
CREATE TABLE IF NOT EXISTS timetable2_teacher_unavailability (
                id INT NOT NULL AUTO_INCREMENT,
                teacher_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_no INT NOT NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_teacher_unavailability (teacher_client_id, day_label, period_no),
                KEY idx_timetable2_teacher_unavailability_teacher (teacher_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_draft_slots`
CREATE TABLE IF NOT EXISTS timetable2_draft_slots (
                id INT NOT NULL AUTO_INCREMENT,
                class_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_index INT NOT NULL,
                subject_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NULL,
                teacher_id VARCHAR(80) NULL,
                teacher_name VARCHAR(140) NULL,
                room_id VARCHAR(80) NULL,
                room_name VARCHAR(120) NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_draft_slot (class_client_id, day_label, period_index),
                KEY idx_timetable2_draft_slots_class (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_saved_master`
CREATE TABLE IF NOT EXISTS timetable2_saved_master (
                class_client_id VARCHAR(80) NOT NULL,
                class_label VARCHAR(140) NULL,
                saved_at DATETIME NULL,
                PRIMARY KEY (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Table `timetable2_saved_slots`
CREATE TABLE IF NOT EXISTS timetable2_saved_slots (
                id INT NOT NULL AUTO_INCREMENT,
                class_client_id VARCHAR(80) NOT NULL,
                day_label VARCHAR(60) NOT NULL,
                period_index INT NOT NULL,
                subject_id VARCHAR(80) NULL,
                subject_name VARCHAR(120) NULL,
                teacher_id VARCHAR(80) NULL,
                teacher_name VARCHAR(140) NULL,
                room_id VARCHAR(80) NULL,
                room_name VARCHAR(120) NULL,
                PRIMARY KEY (id),
                UNIQUE KEY uq_timetable2_saved_slot (class_client_id, day_label, period_index),
                KEY idx_timetable2_saved_slots_class (class_client_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1;

-- Faculty leave workflow extensions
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


-- Attendance Intelligence additive workflows (initialize using the maintenance migration)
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


-- Faculty attendance correction/concurrency metadata (additive).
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
