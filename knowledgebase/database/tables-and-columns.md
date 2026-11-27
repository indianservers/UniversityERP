# Database Knowledge Base

This document is reverse-engineered from the current MySQL schema snapshots in `backend/database_columns_snapshot.json` and `backend/database_schema_snapshot.json`.

- Total tables: `199`
- Snapshot source: `backend/database_columns_snapshot.json`
- Create-table source: `backend/database_schema_snapshot.json`

## Table Index

- [academiccalenderschedule](#academiccalenderschedule)
- [academiccalenderschedule_done](#academiccalenderschedule_done)
- [academiccalendersubjects](#academiccalendersubjects)
- [academicyear](#academicyear)
- [academicyears](#academicyears)
- [alumini](#alumini)
- [assignment_tracker_master](#assignment_tracker_master)
- [assignment_tracker_students](#assignment_tracker_students)
- [assignments](#assignments)
- [attendance_monthlyattendance_course](#attendance_monthlyattendance_course)
- [attendance_monthlyattendance_student](#attendance_monthlyattendance_student)
- [batcheslist](#batcheslist)
- [biofacultyattendance](#biofacultyattendance)
- [biofacultydetails](#biofacultydetails)
- [biomachineidalias](#biomachineidalias)
- [biomachineip](#biomachineip)
- [biometricdata](#biometricdata)
- [biometricdevicetype](#biometricdevicetype)
- [biometriclogs](#biometriclogs)
- [biometriclogst22](#biometriclogst22)
- [bonafiedreport](#bonafiedreport)
- [cbsccommon](#cbsccommon)
- [cbschealthstatus](#cbschealthstatus)
- [cbscterm1](#cbscterm1)
- [cbscterm2](#cbscterm2)
- [cbsesessionals](#cbsesessionals)
- [certificate_printing](#certificate_printing)
- [certificate_tc](#certificate_tc)
- [certificate_tc_all](#certificate_tc_all)
- [certificate_tc_print](#certificate_tc_print)
- [certificate_templates](#certificate_templates)
- [certificates](#certificates)
- [chequedetails](#chequedetails)
- [company_employees](#company_employees)
- [company_profile](#company_profile)
- [complaints](#complaints)
- [coursedetails](#coursedetails)
- [courseheads](#courseheads)
- [curricularactivities](#curricularactivities)
- [curricularactivitieslist](#curricularactivitieslist)
- [dbversion](#dbversion)
- [enquiry](#enquiry)
- [erp_sessions](#erp_sessions)
- [erp_users](#erp_users)
- [exams_absents](#exams_absents)
- [exams_credits](#exams_credits)
- [exams_grades](#exams_grades)
- [exams_marks](#exams_marks)
- [exams_marks_grades](#exams_marks_grades)
- [exams_pd_exams_list](#exams_pd_exams_list)
- [exams_pd_papernamesandmaxpassmarks](#exams_pd_papernamesandmaxpassmarks)
- [exams_pd_total_papers](#exams_pd_total_papers)
- [expenses](#expenses)
- [expenses_receipts](#expenses_receipts)
- [faculty](#faculty)
- [faculty_complaints](#faculty_complaints)
- [faculty_general_staff_appraisal](#faculty_general_staff_appraisal)
- [faculty_leave_settings](#faculty_leave_settings)
- [faculty_memos](#faculty_memos)
- [faculty_performance](#faculty_performance)
- [facultyacademicdetails](#facultyacademicdetails)
- [facultyappraisalreports](#facultyappraisalreports)
- [facultyattendance](#facultyattendance)
- [facultyattendancemonth](#facultyattendancemonth)
- [facultyimages](#facultyimages)
- [facultyincrements](#facultyincrements)
- [fee_consessions](#fee_consessions)
- [fee_transportfeestrcuture](#fee_transportfeestrcuture)
- [fees_account2](#fees_account2)
- [fees_feefines](#fees_feefines)
- [fees_feestransactions](#fees_feestransactions)
- [fees_feestructure](#fees_feestructure)
- [fees_misli_collections](#fees_misli_collections)
- [fees_misli_groupheaders](#fees_misli_groupheaders)
- [fees_misli_subgroupheaders](#fees_misli_subgroupheaders)
- [fees_refunds](#fees_refunds)
- [fees_studentfeesstructure](#fees_studentfeesstructure)
- [files](#files)
- [gatepass](#gatepass)
- [gatepassofficers](#gatepassofficers)
- [grades_point](#grades_point)
- [hallticketprinting1](#hallticketprinting1)
- [hostel_blocks_rooms_beds](#hostel_blocks_rooms_beds)
- [hostelblocks](#hostelblocks)
- [hostelrooms](#hostelrooms)
- [hostelslist](#hostelslist)
- [hostlers](#hostlers)
- [hostlers_info](#hostlers_info)
- [institutelogo](#institutelogo)
- [inventory_issues](#inventory_issues)
- [inventory_stock](#inventory_stock)
- [inventory_transactions](#inventory_transactions)
- [issuedtccertificates](#issuedtccertificates)
- [leaves](#leaves)
- [lecturerlogin](#lecturerlogin)
- [library_bookdetails](#library_bookdetails)
- [library_booksissued](#library_booksissued)
- [library_publishers](#library_publishers)
- [library_rackno](#library_rackno)
- [library_rowno](#library_rowno)
- [markscombination](#markscombination)
- [medical_attributes](#medical_attributes)
- [nocreport](#nocreport)
- [notification_read_status](#notification_read_status)
- [optionalpapers](#optionalpapers)
- [optionalpaperstudent](#optionalpaperstudent)
- [p_printsearchstudent](#p_printsearchstudent)
- [parent_details](#parent_details)
- [parent_login](#parent_login)
- [parent_notification_read_status](#parent_notification_read_status)
- [parent_notifications](#parent_notifications)
- [parent_profiles](#parent_profiles)
- [parent_student_map](#parent_student_map)
- [payroll_additions](#payroll_additions)
- [payroll_deductions](#payroll_deductions)
- [payroll_faculty_additions](#payroll_faculty_additions)
- [payroll_faculty_deductions](#payroll_faculty_deductions)
- [primarydata_attended_exams](#primarydata_attended_exams)
- [primarydata_bankslist](#primarydata_bankslist)
- [primarydata_category](#primarydata_category)
- [primarydata_courses](#primarydata_courses)
- [primarydata_departments](#primarydata_departments)
- [primarydata_firstlanguage](#primarydata_firstlanguage)
- [primarydata_medium](#primarydata_medium)
- [primarydata_mothertongue](#primarydata_mothertongue)
- [primarydata_nationality](#primarydata_nationality)
- [primarydata_religion](#primarydata_religion)
- [primarydata_seattype](#primarydata_seattype)
- [primarydata_secondlanguage](#primarydata_secondlanguage)
- [primarydata_sections](#primarydata_sections)
- [primarydata_shifts](#primarydata_shifts)
- [primarydata_studleavetypes](#primarydata_studleavetypes)
- [primarydata_subcat](#primarydata_subcat)
- [print_exams_coursewiseprint](#print_exams_coursewiseprint)
- [print_feereports](#print_feereports)
- [print_feereportsbydate](#print_feereportsbydate)
- [print_multiplefeesreceipt_details](#print_multiplefeesreceipt_details)
- [print_multiplefeesreceipt_feesdetails](#print_multiplefeesreceipt_feesdetails)
- [printallmarksreportcourse](#printallmarksreportcourse)
- [printhalltickets](#printhalltickets)
- [printreceipt_table1](#printreceipt_table1)
- [printstudentsbiodata](#printstudentsbiodata)
- [progressreport_attendance](#progressreport_attendance)
- [progressreport_feesdetails](#progressreport_feesdetails)
- [progressreport_marks](#progressreport_marks)
- [progressreport_papertitles](#progressreport_papertitles)
- [progressreport_primarydata](#progressreport_primarydata)
- [school_notifications](#school_notifications)
- [semestercurrent](#semestercurrent)
- [semesters](#semesters)
- [smscredinals](#smscredinals)
- [splfeamt](#splfeamt)
- [stats_labelstats](#stats_labelstats)
- [stats_lastadmno](#stats_lastadmno)
- [stats_laststudentid](#stats_laststudentid)
- [stud_attendance_abscents](#stud_attendance_abscents)
- [stud_attendance_abscents_subjectwise](#stud_attendance_abscents_subjectwise)
- [stud_attendance_abscents_subjectwise_course](#stud_attendance_abscents_subjectwise_course)
- [stud_attendance_course](#stud_attendance_course)
- [stud_attendance_subjectnames](#stud_attendance_subjectnames)
- [studacademicdetails](#studacademicdetails)
- [studattendanceschedules](#studattendanceschedules)
- [studattengrpcode](#studattengrpcode)
- [student_categories](#student_categories)
- [studentimages](#studentimages)
- [studentlababsents](#studentlababsents)
- [studfulldetails](#studfulldetails)
- [studlabdetails](#studlabdetails)
- [studycertificatereport](#studycertificatereport)
- [suppexamdetails](#suppexamdetails)
- [supplimentaryexams](#supplimentaryexams)
- [table1](#table1)
- [tcreport](#tcreport)
- [tcreport_copy1](#tcreport_copy1)
- [tempfees_misli_collections_print](#tempfees_misli_collections_print)
- [temporaryprinttable](#temporaryprinttable)
- [tempprogressgrades](#tempprogressgrades)
- [tempprogressmultiplemaxmarks](#tempprogressmultiplemaxmarks)
- [tempprogressmultiplepassmarks](#tempprogressmultiplepassmarks)
- [tempprogressreport_attendance](#tempprogressreport_attendance)
- [tempprogressreport_feesdetails](#tempprogressreport_feesdetails)
- [tempprogressreport_papertitles](#tempprogressreport_papertitles)
- [tempprogressreportclassmaxmar](#tempprogressreportclassmaxmar)
- [tempprogressreportmarks](#tempprogressreportmarks)
- [tempprogressreportmarksold](#tempprogressreportmarksold)
- [tempprogressreportmultipleexams](#tempprogressreportmultipleexams)
- [temptable1](#temptable1)
- [totalperiods](#totalperiods)
- [transport_routeno](#transport_routeno)
- [transport_stoppings](#transport_stoppings)
- [transport_transport](#transport_transport)
- [transport_vehicledetails](#transport_vehicledetails)
- [transportdrivers](#transportdrivers)
- [transportfuellogs](#transportfuellogs)
- [userlogs](#userlogs)
- [userroles](#userroles)
- [userroleslist](#userroleslist)
- [users](#users)
- [usersattendance](#usersattendance)

## academiccalenderschedule

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Day` | ``Day` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Period` | ``Period` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject` | ``Subject` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## academiccalenderschedule_done

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Day` | ``Day` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Period` | ``Period` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject` | ``Subject` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## academiccalendersubjects

**Create Table**
```sql
CREATE TABLE `academiccalendersubjects` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject` | ``Subject` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## academicyear

**Create Table**
```sql
CREATE TABLE `academicyear` (
  `AcademicYear` varchar(25) NOT NULL,
  PRIMARY KEY (`AcademicYear`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `AcademicYear` | ``AcademicYear` varchar(25) COLLATE latin1_swedish_ci NOT NULL` |

## academicyears

**Create Table**
```sql
CREATE TABLE `academicyears` (
  `AcademicYears` varchar(45) NOT NULL,
  PRIMARY KEY (`AcademicYears`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `AcademicYears` | ``AcademicYears` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## alumini

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PasoutYear` | ``PasoutYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile` | ``Mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Address` | ``Address` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Occupation` | ``Occupation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Company` | ``Company` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CLG_Achivements` | ``CLG_Achivements` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Out_Achivements` | ``Out_Achivements` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## assignment_tracker_master

**Create Table**
```sql
CREATE TABLE `assignment_tracker_master` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `description` text,
  `subject_name` varchar(100) DEFAULT NULL,
  `course` varchar(45) NOT NULL,
  `section` varchar(45) NOT NULL,
  `academic_year` varchar(45) DEFAULT NULL,
  `due_date` varchar(20) DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'assigned',
  `assigned_by` varchar(50) NOT NULL,
  `assigned_by_role` varchar(20) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_assignment_tracker_master_class` (`course`,`section`),
  KEY `idx_assignment_tracker_master_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL AUTO_INCREMENT` |
| `title` | ``title` varchar(200) COLLATE latin1_swedish_ci NOT NULL` |
| `description` | ``description` text COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `subject_name` | ``subject_name` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `academic_year` | ``academic_year` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `due_date` | ``due_date` varchar(20) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `status` | ``status` varchar(20) COLLATE latin1_swedish_ci NOT NULL DEFAULT 'assigned'` |
| `assigned_by` | ``assigned_by` varchar(50) COLLATE latin1_swedish_ci NOT NULL` |
| `assigned_by_role` | ``assigned_by_role` varchar(20) COLLATE latin1_swedish_ci NOT NULL` |
| `created_at` | ``created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP` |
| `updated_at` | ``updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED on update CURRENT_TIMESTAMP` |

## assignment_tracker_students

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL AUTO_INCREMENT` |
| `assignment_id` | ``assignment_id` int NOT NULL` |
| `stud_id` | ``stud_id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `student_name` | ``student_name` varchar(150) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `status` | ``status` varchar(20) COLLATE latin1_swedish_ci NOT NULL DEFAULT 'assigned'` |
| `remarks` | ``remarks` text COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `submitted_at` | ``submitted_at` datetime NULL DEFAULT NULL` |
| `completed_at` | ``completed_at` datetime NULL DEFAULT NULL` |
| `last_updated_by` | ``last_updated_by` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `created_at` | ``created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP` |
| `updated_at` | ``updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED on update CURRENT_TIMESTAMP` |

## assignments

**Create Table**
```sql
CREATE TABLE `assignments` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Assignment_Name` varchar(45) DEFAULT NULL,
  `Subject_Name` varchar(45) DEFAULT NULL,
  `Marks` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Assignment_Name` | ``Assignment_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject_Name` | ``Subject_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks` | ``Marks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## attendance_monthlyattendance_course

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL COMMENT '0'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `January` | ``January` double NULL DEFAULT '0' COMMENT '4'` |
| `February` | ``February` double NULL DEFAULT '0' COMMENT '5'` |
| `March` | ``March` double NULL DEFAULT '0' COMMENT '6'` |
| `April` | ``April` double NULL DEFAULT '0' COMMENT '7'` |
| `May` | ``May` double NULL DEFAULT '0' COMMENT '8'` |
| `June` | ``June` double NULL DEFAULT '0' COMMENT '9'` |
| `July` | ``July` double NULL DEFAULT '0' COMMENT '10'` |
| `August` | ``August` double NULL DEFAULT '0' COMMENT '11'` |
| `September` | ``September` double NULL DEFAULT '0' COMMENT '12'` |
| `October` | ``October` double NULL DEFAULT '0' COMMENT '13'` |
| `November` | ``November` double NULL DEFAULT '0' COMMENT '14'` |
| `December` | ``December` double NULL DEFAULT '0' COMMENT '15'` |

## attendance_monthlyattendance_student

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL COMMENT '0'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `January` | ``January` double NULL DEFAULT '0' COMMENT '4'` |
| `February` | ``February` double NULL DEFAULT '0' COMMENT '5'` |
| `March` | ``March` double NULL DEFAULT '0' COMMENT '6'` |
| `April` | ``April` double NULL DEFAULT '0' COMMENT '7'` |
| `May` | ``May` double NULL DEFAULT '0' COMMENT '8'` |
| `June` | ``June` double NULL DEFAULT '0' COMMENT '9'` |
| `July` | ``July` double NULL DEFAULT '0' COMMENT '10'` |
| `August` | ``August` double NULL DEFAULT '0' COMMENT '11'` |
| `September` | ``September` double NULL DEFAULT '0' COMMENT '12'` |
| `October` | ``October` double NULL DEFAULT '0' COMMENT '13'` |
| `November` | ``November` double NULL DEFAULT '0' COMMENT '14'` |
| `December` | ``December` double NULL DEFAULT '0' COMMENT '15'` |

## batcheslist

**Create Table**
```sql
CREATE TABLE `batcheslist` (
  `Batch` varchar(45) NOT NULL,
  PRIMARY KEY (`Batch`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Batch` | ``Batch` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## biofacultyattendance

**Create Table**
```sql
CREATE TABLE `biofacultyattendance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `SystemNameIP` varchar(45) DEFAULT NULL,
  `FingerID` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `OnTime` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SystemNameIP` | ``SystemNameIP` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FingerID` | ``FingerID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnTime` | ``OnTime` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## biofacultydetails

**Create Table**
```sql
CREATE TABLE `biofacultydetails` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `FingerValue` varchar(1000) DEFAULT NULL,
  `RecordedTime` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FingerValue` | ``FingerValue` varchar(1000) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RecordedTime` | ``RecordedTime` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## biomachineidalias

**Create Table**
```sql
CREATE TABLE `biomachineidalias` (
  `id` int NOT NULL,
  `Alias_Name` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Alias_Name` | ``Alias_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## biomachineip

**Create Table**
```sql
CREATE TABLE `biomachineip` (
  `idBioMachineIP` varchar(45) NOT NULL,
  PRIMARY KEY (`idBioMachineIP`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idBioMachineIP` | ``idBioMachineIP` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## biometricdata

**Create Table**
```sql
CREATE TABLE `biometricdata` (
  `BioDataID` varchar(45) NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`BioDataID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `BioDataID` | ``BioDataID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## biometricdevicetype

**Create Table**
```sql
CREATE TABLE `biometricdevicetype` (
  `idBiometricDeviceType` varchar(45) NOT NULL,
  PRIMARY KEY (`idBiometricDeviceType`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idBiometricDeviceType` | ``idBiometricDeviceType` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## biometriclogs

**Create Table**
```sql
CREATE TABLE `biometriclogs` (
  `idBiometricLogs` double NOT NULL,
  `EnrollID` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `Time` varchar(45) DEFAULT NULL,
  `MachineID` varchar(45) DEFAULT NULL,
  `Send` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`idBiometricLogs`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idBiometricLogs` | ``idBiometricLogs` double NOT NULL` |
| `EnrollID` | ``EnrollID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Date` | ``Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Time` | ``Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MachineID` | ``MachineID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Send` | ``Send` tinyint(1) NULL DEFAULT NULL` |

## biometriclogst22

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `EnrollID` | ``EnrollID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnTime` | ``OnTime` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MachineID` | ``MachineID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `VerifyMode` | ``VerifyMode` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `INOutMode` | ``INOutMode` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Send` | ``Send` tinyint(1) NULL DEFAULT NULL` |

## bonafiedreport

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Reg_No` | ``Reg_No` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Course_Branch` | ``Course_Branch` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `YearOfJoining` | ``YearOfJoining` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CoursePeriod` | ``CoursePeriod` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Reason` | ``Reason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## cbsccommon

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sessional` | ``Sessional` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade1` | ``Grade1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Activity1` | ``Activity1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DI1` | ``DI1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade2` | ``Grade2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Activity2` | ``Activity2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DI2` | ``DI2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## cbschealthstatus

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `House` | ``House` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Height` | ``Height` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `weight` | ``weight` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `vision L` | ``vision L` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `vision R` | ``vision R` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `teeth` | ``teeth` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `Oral hygine` | ``Oral hygine` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `specific alignment` | ``specific alignment` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `BrdRegNo` | ``BrdRegNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |

## cbscterm1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL COMMENT '0'` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Sessional` | ``Sessional` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `LanguageIFA1` | ``LanguageIFA1` double NULL DEFAULT NULL COMMENT '3'` |
| `LanguageIFA2` | ``LanguageIFA2` double NULL DEFAULT NULL COMMENT '4'` |
| `LanguageISA1` | ``LanguageISA1` double NULL DEFAULT NULL COMMENT '5'` |
| `LanguageIIFA1` | ``LanguageIIFA1` double NULL DEFAULT NULL COMMENT '6'` |
| `LanguageIIFA2` | ``LanguageIIFA2` double NULL DEFAULT NULL COMMENT '7'` |
| `LanguageIISA1` | ``LanguageIISA1` double NULL DEFAULT NULL COMMENT '8'` |
| `MathematicsFA1` | ``MathematicsFA1` double NULL DEFAULT NULL COMMENT '9'` |
| `MathematicsFA2` | ``MathematicsFA2` double NULL DEFAULT NULL COMMENT '10'` |
| `MathematicsSA1` | ``MathematicsSA1` double NULL DEFAULT NULL COMMENT '11'` |
| `ScienceFA1` | ``ScienceFA1` double NULL DEFAULT NULL COMMENT '12'` |
| `ScienceFA2` | ``ScienceFA2` double NULL DEFAULT NULL COMMENT '13'` |
| `ScienceSA1` | ``ScienceSA1` double NULL DEFAULT NULL COMMENT '14'` |
| `SocialScienceFA1` | ``SocialScienceFA1` double NULL DEFAULT NULL COMMENT '15'` |
| `SocialScienceFA2` | ``SocialScienceFA2` double NULL DEFAULT NULL COMMENT '16'` |
| `SocialScienceSA1` | ``SocialScienceSA1` double NULL DEFAULT NULL COMMENT '17'` |
| `AddOptionalSubjectFA1` | ``AddOptionalSubjectFA1` double NULL DEFAULT NULL COMMENT '18'` |
| `AddOptionalSubjectFA2` | ``AddOptionalSubjectFA2` double NULL DEFAULT NULL COMMENT '19'` |
| `AddOptionalSubjecSA1` | ``AddOptionalSubjecSA1` double NULL DEFAULT NULL COMMENT '20'` |
| `WorkExpGrade` | ``WorkExpGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '21'` |
| `WorkExpGradeDI` | ``WorkExpGradeDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '22'` |
| `ArtEducationGrade` | ``ArtEducationGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '23'` |
| `ArtEducationDI` | ``ArtEducationDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '24'` |
| `Physical_Health_EduGrade` | ``Physical_Health_EduGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '25'` |
| `Physical_Health_EduDI` | ``Physical_Health_EduDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '26'` |
| `ThinkingSkillsGrade` | ``ThinkingSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '27'` |
| `ThinkingSkillsDI` | ``ThinkingSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '28'` |
| `SocialSkillsGrade` | ``SocialSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '29'` |
| `SocialSkillsDI` | ``SocialSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '30'` |
| `EmotionalSkillsGrade` | ``EmotionalSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '31'` |
| `EmotionalSkillsDI` | ``EmotionalSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '32'` |
| `AttitudeTowardsGrade` | ``AttitudeTowardsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '33'` |
| `AttitudeTowardsDI` | ``AttitudeTowardsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '34'` |
| `TeachersGrade` | ``TeachersGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '35'` |
| `TeachersDI` | ``TeachersDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '36'` |
| `SchoolmatesGrade` | ``SchoolmatesGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '37'` |
| `SchoolmatesDI` | ``SchoolmatesDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '38'` |
| `SchoolProgrammesGrade` | ``SchoolProgrammesGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SchoolProgrammesDI` | ``SchoolProgrammesDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '40'` |
| `EnvironmenGrade` | ``EnvironmenGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EnvironmentDI` | ``EnvironmentDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ValueSystemsGrade` | ``ValueSystemsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '43'` |
| `ValuesSystemsDI` | ``ValuesSystemsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '44'` |
| `Literary_CreativeSkillsGrade` | ``Literary_CreativeSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Literary_CreativeSkillsDI` | ``Literary_CreativeSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '46'` |
| `ScientificSkillsGrade` | ``ScientificSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ScientificSkillsGradeDI` | ``ScientificSkillsGradeDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aesthetic_PerforminArtGrade` | ``Aesthetic_PerforminArtGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aesthetic_PerforminArtDI` | ``Aesthetic_PerforminArtDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '50'` |
| `Clubs_Grade` | ``Clubs_Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Clubs_DI` | ``Clubs_DI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '52'` |

## cbscterm2

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sessional` | ``Sessional` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `LanguageIFA1` | ``LanguageIFA1` double NULL DEFAULT NULL` |
| `LanguageIFA2` | ``LanguageIFA2` double NULL DEFAULT NULL` |
| `LanguageISA1` | ``LanguageISA1` double NULL DEFAULT NULL` |
| `LanguageIIFA1` | ``LanguageIIFA1` double NULL DEFAULT NULL` |
| `LanguageIIFA2` | ``LanguageIIFA2` double NULL DEFAULT NULL` |
| `LanguageIISA1` | ``LanguageIISA1` double NULL DEFAULT NULL` |
| `MathematicsFA1` | ``MathematicsFA1` double NULL DEFAULT NULL` |
| `MathematicsFA2` | ``MathematicsFA2` double NULL DEFAULT NULL` |
| `MathematicsSA1` | ``MathematicsSA1` double NULL DEFAULT NULL` |
| `ScienceFA1` | ``ScienceFA1` double NULL DEFAULT NULL` |
| `ScienceFA2` | ``ScienceFA2` double NULL DEFAULT NULL` |
| `ScienceSA1` | ``ScienceSA1` double NULL DEFAULT NULL` |
| `SocialScienceFA1` | ``SocialScienceFA1` double NULL DEFAULT NULL` |
| `SocialScienceFA2` | ``SocialScienceFA2` double NULL DEFAULT NULL` |
| `SocialScienceSA1` | ``SocialScienceSA1` double NULL DEFAULT NULL` |
| `AddOptionalSubjectFA1` | ``AddOptionalSubjectFA1` double NULL DEFAULT NULL` |
| `AddOptionalSubjectFA2` | ``AddOptionalSubjectFA2` double NULL DEFAULT NULL` |
| `AddOptionalSubjecSA1` | ``AddOptionalSubjecSA1` double NULL DEFAULT NULL` |
| `WorkExpGrade` | ``WorkExpGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `WorkExpGradeDI` | ``WorkExpGradeDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ArtEducationGrade` | ``ArtEducationGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ArtEducationDI` | ``ArtEducationDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Physical_Health_EduGrade` | ``Physical_Health_EduGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Physical_Health_EduDI` | ``Physical_Health_EduDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ThinkingSkillsGrade` | ``ThinkingSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ThinkingSkillsDI` | ``ThinkingSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SocialSkillsGrade` | ``SocialSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SocialSkillsDI` | ``SocialSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EmotionalSkillsGrade` | ``EmotionalSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EmotionalSkillsDI` | ``EmotionalSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AttitudeTowardsGrade` | ``AttitudeTowardsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AttitudeTowardsDI` | ``AttitudeTowardsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TeachersGrade` | ``TeachersGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TeachersDI` | ``TeachersDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SchoolmatesGrade` | ``SchoolmatesGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SchoolmatesDI` | ``SchoolmatesDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SchoolProgrammesGrade` | ``SchoolProgrammesGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SchoolProgrammesDI` | ``SchoolProgrammesDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EnvironmenGrade` | ``EnvironmenGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EnvironmentDI` | ``EnvironmentDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ValueSystemsGrade` | ``ValueSystemsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ValuesSystemsDI` | ``ValuesSystemsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Literary_CreativeSkillsGrade` | ``Literary_CreativeSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Literary_CreativeSkillsDI` | ``Literary_CreativeSkillsDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ScientificSkillsGrade` | ``ScientificSkillsGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ScientificSkillsGradeDI` | ``ScientificSkillsGradeDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aesthetic_PerforminArtGrade` | ``Aesthetic_PerforminArtGrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aesthetic_PerforminArtDI` | ``Aesthetic_PerforminArtDI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Clubs_Grade` | ``Clubs_Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Clubs_DI` | ``Clubs_DI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## cbsesessionals

**Create Table**
```sql
CREATE TABLE `cbsesessionals` (
  `ID` int NOT NULL,
  `Courses` varchar(45) DEFAULT NULL,
  `Sessionals` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Courses` | ``Courses` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sessionals` | ``Sessionals` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificate_printing

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `CertID` | ``CertID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `HEad1` | ``HEad1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Head2` | ``Head2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Head3` | ``Head3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Content1` | ``Content1` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Showdate` | ``Showdate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ShowPlace` | ``ShowPlace` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AuthSign` | ``AuthSign` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificate_tc

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Ates1` | ``Ates1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Ates2` | ``Ates2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Ates3` | ``Ates3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q1` | ``Q1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q2` | ``Q2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q3` | ``Q3` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q4` | ``Q4` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q5` | ``Q5` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q6` | ``Q6` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q7` | ``Q7` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q8` | ``Q8` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q9` | ``Q9` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q10` | ``Q10` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q11` | ``Q11` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q12` | ``Q12` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q13` | ``Q13` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q14` | ``Q14` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q15` | ``Q15` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q16` | ``Q16` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q17` | ``Q17` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q18` | ``Q18` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q19` | ``Q19` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q20` | ``Q20` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q21` | ``Q21` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Q22` | ``Q22` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificate_tc_all

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Cert_id` | ``Cert_id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `A1` | ``A1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A2` | ``A2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A3` | ``A3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A4` | ``A4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A5` | ``A5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A6` | ``A6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A7` | ``A7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A8` | ``A8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A9` | ``A9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A10` | ``A10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A11` | ``A11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A12` | ``A12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A13` | ``A13` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A14` | ``A14` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A15` | ``A15` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A16` | ``A16` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A17` | ``A17` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A18` | ``A18` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A19` | ``A19` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A20` | ``A20` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A21` | ``A21` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A22` | ``A22` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A23` | ``A23` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificate_tc_print

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Cert_id` | ``Cert_id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `A1` | ``A1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A2` | ``A2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A3` | ``A3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A4` | ``A4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A5` | ``A5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A6` | ``A6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A7` | ``A7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A8` | ``A8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A9` | ``A9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A10` | ``A10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A11` | ``A11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A12` | ``A12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A13` | ``A13` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A14` | ``A14` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A15` | ``A15` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A16` | ``A16` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A17` | ``A17` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A18` | ``A18` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A19` | ``A19` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A20` | ``A20` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A21` | ``A21` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A22` | ``A22` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `A23` | ``A23` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificate_templates

**Create Table**
```sql
CREATE TABLE `certificate_templates` (
  `CertificateName` varchar(45) NOT NULL,
  `Head1` varchar(45) DEFAULT NULL,
  `HEad2` varchar(45) DEFAULT NULL,
  `Content1` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`CertificateName`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `CertificateName` | ``CertificateName` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Head1` | ``Head1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `HEad2` | ``HEad2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Content1` | ``Content1` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## certificates

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `CertificateID` | ``CertificateID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Certificate_Name` | ``Certificate_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `examName` | ``examName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Year_ passing` | ``Year_ passing` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Issued_Board` | ``Issued_Board` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade` | ``Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percentage` | ``Percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RackNo` | ``RackNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubmitedDate` | ``SubmitedDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ReturnDate` | ``ReturnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## chequedetails

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `From` | ``From` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CReceivedDate` | ``CReceivedDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CDate` | ``CDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ChequeNo` | ``ChequeNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ChequeBank` | ``ChequeBank` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `DepositedDate` | ``DepositedDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DepositeID` | ``DepositeID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DepositedBank` | ``DepositedBank` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Status` | ``Status` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT 'Cleared\\nPending\\nBounced'` |
| `Purpose` | ``Purpose` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## company_employees

**Create Table**
```sql
CREATE TABLE `company_employees` (
  `id` int NOT NULL,
  `Company_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Company_ID` | ``Company_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## company_profile

**Create Table**
```sql
CREATE TABLE `company_profile` (
  `id` varchar(45) NOT NULL,
  `Company_Name` varchar(45) DEFAULT NULL,
  `Head_Office_Address` varchar(45) DEFAULT NULL,
  `Est_year` varchar(15) DEFAULT NULL,
  `About_Company` varchar(1000) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Company_Name` | ``Company_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Head_Office_Address` | ``Head_Office_Address` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Est_year` | ``Est_year` varchar(15) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `About_Company` | ``About_Company` varchar(1000) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## complaints

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ComplaintFrom` | ``ComplaintFrom` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Details` | ``Details` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Taken_Action` | ``Taken_Action` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Resolved` | ``Resolved` tinyint(1) NULL DEFAULT NULL` |

## coursedetails

**Create Table**
```sql
CREATE TABLE `coursedetails` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Main_Subjects` varchar(100) DEFAULT NULL,
  `courseinwords` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Main_Subjects` | ``Main_Subjects` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `courseinwords` | ``courseinwords` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## courseheads

**Create Table**
```sql
CREATE TABLE `courseheads` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## curricularactivities

**Create Table**
```sql
CREATE TABLE `curricularactivities` (
  `idCurricularActivities` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Activity` varchar(300) DEFAULT NULL,
  `ON_Date` varchar(45) DEFAULT NULL,
  `Remarks` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`idCurricularActivities`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idCurricularActivities` | ``idCurricularActivities` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Activity` | ``Activity` varchar(300) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ON_Date` | ``ON_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## curricularactivitieslist

**Create Table**
```sql
CREATE TABLE `curricularactivitieslist` (
  `idCurricularActivitiesList` varchar(200) NOT NULL,
  PRIMARY KEY (`idCurricularActivitiesList`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idCurricularActivitiesList` | ``idCurricularActivitiesList` varchar(200) COLLATE latin1_swedish_ci NOT NULL` |

## dbversion

**Create Table**
```sql
CREATE TABLE `dbversion` (
  `id` double NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` double NOT NULL` |

## enquiry

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Query` | ``Query` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Other_Details` | ``Other_Details` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Address` | ``Address` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile-1` | ``Mobile-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile-2` | ``Mobile-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks-1` | ``Remarks-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks-2` | ``Remarks-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks-3` | ``Remarks-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## erp_sessions

**Create Table**
```sql
CREATE TABLE `erp_sessions` (
  `username` varchar(50) DEFAULT NULL,
  `session_id` varchar(100) DEFAULT NULL,
  `expires` bigint DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `username` | ``username` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `session_id` | ``session_id` varchar(100) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `expires` | ``expires` bigint NULL DEFAULT NULL` |

## erp_users

**Create Table**
```sql
CREATE TABLE `erp_users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) DEFAULT NULL,
  `password` varchar(255) DEFAULT NULL,
  `role` varchar(20) DEFAULT 'admin',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=18 DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `username` | ``username` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `password` | ``password` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `role` | ``role` varchar(20) COLLATE utf8mb3_general_ci NULL DEFAULT 'admin'` |

## exams_absents

**Create Table**
```sql
CREATE TABLE `exams_absents` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-1` | ``Paper-1` tinyint(1) NULL DEFAULT '0'` |
| `Paper-2` | ``Paper-2` tinyint(1) NULL DEFAULT '0'` |
| `Paper-3` | ``Paper-3` tinyint(1) NULL DEFAULT '0'` |
| `Paper-4` | ``Paper-4` tinyint(1) NULL DEFAULT '0'` |
| `Paper-5` | ``Paper-5` tinyint(1) NULL DEFAULT '0'` |
| `Paper-6` | ``Paper-6` tinyint(1) NULL DEFAULT '0'` |
| `Paper-7` | ``Paper-7` tinyint(1) NULL DEFAULT '0'` |
| `Paper-8` | ``Paper-8` tinyint(1) NULL DEFAULT '0'` |
| `Paper-9` | ``Paper-9` tinyint(1) NULL DEFAULT '0'` |
| `Paper-10` | ``Paper-10` tinyint(1) NULL DEFAULT '0'` |
| `Paper-11` | ``Paper-11` tinyint(1) NULL DEFAULT '0'` |
| `Paper-12` | ``Paper-12` tinyint(1) NULL DEFAULT '0'` |

## exams_credits

**Create Table**
```sql
CREATE TABLE `exams_credits` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-1` | ``Paper-1` double NULL DEFAULT '0'` |
| `Paper-2` | ``Paper-2` double NULL DEFAULT '0'` |
| `Paper-3` | ``Paper-3` double NULL DEFAULT '0'` |
| `Paper-4` | ``Paper-4` double NULL DEFAULT '0'` |
| `Paper-5` | ``Paper-5` double NULL DEFAULT '0'` |
| `Paper-6` | ``Paper-6` double NULL DEFAULT '0'` |
| `Paper-7` | ``Paper-7` double NULL DEFAULT '0'` |
| `Paper-8` | ``Paper-8` double NULL DEFAULT '0'` |
| `Paper-9` | ``Paper-9` double NULL DEFAULT '0'` |
| `Paper-10` | ``Paper-10` double NULL DEFAULT '0'` |
| `Paper-11` | ``Paper-11` double NULL DEFAULT '0'` |
| `Paper-12` | ``Paper-12` double NULL DEFAULT '0'` |

## exams_grades

**Create Table**
```sql
CREATE TABLE `exams_grades` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Min` int DEFAULT NULL,
  `Max` int DEFAULT NULL,
  `Remark` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade` | ``Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Min` | ``Min` int NULL DEFAULT NULL` |
| `Max` | ``Max` int NULL DEFAULT NULL` |
| `Remark` | ``Remark` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## exams_marks

**Create Table**
```sql
CREATE TABLE `exams_marks` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-1` | ``Paper-1` double NULL DEFAULT '0'` |
| `Paper-2` | ``Paper-2` double NULL DEFAULT '0'` |
| `Paper-3` | ``Paper-3` double NULL DEFAULT '0'` |
| `Paper-4` | ``Paper-4` double NULL DEFAULT '0'` |
| `Paper-5` | ``Paper-5` double NULL DEFAULT '0'` |
| `Paper-6` | ``Paper-6` double NULL DEFAULT '0'` |
| `Paper-7` | ``Paper-7` double NULL DEFAULT '0'` |
| `Paper-8` | ``Paper-8` double NULL DEFAULT '0'` |
| `Paper-9` | ``Paper-9` double NULL DEFAULT '0'` |
| `Paper-10` | ``Paper-10` double NULL DEFAULT '0'` |
| `Paper-11` | ``Paper-11` double NULL DEFAULT '0'` |
| `Paper-12` | ``Paper-12` double NULL DEFAULT '0'` |

## exams_marks_grades

**Create Table**
```sql
CREATE TABLE `exams_marks_grades` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Stud_Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-1` | ``Paper-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-2` | ``Paper-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-3` | ``Paper-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-4` | ``Paper-4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-5` | ``Paper-5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-6` | ``Paper-6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-7` | ``Paper-7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-8` | ``Paper-8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-9` | ``Paper-9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-10` | ``Paper-10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-11` | ``Paper-11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `Paper-12` | ``Paper-12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |

## exams_pd_exams_list

**Create Table**
```sql
CREATE TABLE `exams_pd_exams_list` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## exams_pd_papernamesandmaxpassmarks

**Create Table**
```sql
CREATE TABLE `exams_pd_papernamesandmaxpassmarks` (
  `ID` int NOT NULL COMMENT '0',
  `Course` varchar(45) DEFAULT NULL COMMENT '1',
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL COMMENT '0'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Paper1` | ``Paper1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '3'` |
| `MaxMark1` | ``MaxMark1` int NULL DEFAULT '0' COMMENT '4'` |
| `PassMark1` | ``PassMark1` int NULL DEFAULT '0' COMMENT '5'` |
| `Paper2` | ``Paper2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '6'` |
| `MaxMark2` | ``MaxMark2` int NULL DEFAULT '0' COMMENT '7'` |
| `PassMark2` | ``PassMark2` int NULL DEFAULT '0' COMMENT '8'` |
| `Paper3` | ``Paper3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '9'` |
| `MaxMark3` | ``MaxMark3` int NULL DEFAULT '0' COMMENT '10'` |
| `PassMark3` | ``PassMark3` int NULL DEFAULT '0' COMMENT '11'` |
| `Paper4` | ``Paper4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '12'` |
| `MaxMark4` | ``MaxMark4` int NULL DEFAULT '0' COMMENT '13'` |
| `PassMark4` | ``PassMark4` int NULL DEFAULT '0' COMMENT '14'` |
| `Paper5` | ``Paper5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '15'` |
| `MaxMark5` | ``MaxMark5` int NULL DEFAULT '0' COMMENT '16'` |
| `PassMark5` | ``PassMark5` int NULL DEFAULT '0' COMMENT '17'` |
| `Paper6` | ``Paper6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '18'` |
| `MaxMark6` | ``MaxMark6` int NULL DEFAULT '0' COMMENT '19'` |
| `PassMark6` | ``PassMark6` int NULL DEFAULT '0' COMMENT '20'` |
| `Paper7` | ``Paper7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '21'` |
| `MaxMark7` | ``MaxMark7` int NULL DEFAULT '0' COMMENT '22'` |
| `PassMark7` | ``PassMark7` int NULL DEFAULT '0' COMMENT '23'` |
| `Paper8` | ``Paper8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '24'` |
| `MaxMark8` | ``MaxMark8` int NULL DEFAULT '0' COMMENT '25'` |
| `PassMark8` | ``PassMark8` int NULL DEFAULT '0' COMMENT '26'` |
| `Paper9` | ``Paper9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '27'` |
| `MaxMark9` | ``MaxMark9` int NULL DEFAULT '0' COMMENT '28'` |
| `PassMark9` | ``PassMark9` int NULL DEFAULT '0' COMMENT '29'` |
| `Paper10` | ``Paper10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '30'` |
| `MaxMark10` | ``MaxMark10` int NULL DEFAULT '0' COMMENT '31'` |
| `PassMark10` | ``PassMark10` int NULL DEFAULT '0' COMMENT '32'` |
| `Paper11` | ``Paper11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '33'` |
| `MaxMark11` | ``MaxMark11` int NULL DEFAULT '0' COMMENT '34'` |
| `PassMark11` | ``PassMark11` int NULL DEFAULT '0' COMMENT '35'` |
| `Paper12` | ``Paper12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0' COMMENT '36'` |
| `MaxMark12` | ``MaxMark12` int NULL DEFAULT '0' COMMENT '37'` |
| `PassMark12` | ``PassMark12` int NULL DEFAULT '0' COMMENT '38'` |

## exams_pd_total_papers

**Create Table**
```sql
CREATE TABLE `exams_pd_total_papers` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Total_Papers` int DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total_Papers` | ``Total_Papers` int NULL DEFAULT NULL` |

## expenses

**Create Table**
```sql
CREATE TABLE `expenses` (
  `ID` int NOT NULL,
  `ExpName` varchar(45) DEFAULT NULL,
  `ExpDate` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Details-1` varchar(100) DEFAULT NULL,
  `Details-2` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `ExpName` | ``ExpName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ExpDate` | ``ExpDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `Details-1` | ``Details-1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Details-2` | ``Details-2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## expenses_receipts

**Create Table**
```sql
CREATE TABLE `expenses_receipts` (
  `ID` int NOT NULL,
  `ExpName` varchar(45) DEFAULT NULL,
  `ExpDate` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `Details-1` varchar(100) DEFAULT NULL,
  `Details-2` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `ExpName` | ``ExpName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ExpDate` | ``ExpDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `Details-1` | ``Details-1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Details-2` | ``Details-2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## faculty

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Facultyid` | ``Facultyid` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `Faculty_Name` | ``Faculty_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Last_Name` | ``Last_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Designation` | ``Designation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `department` | ``department` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Qualification` | ``Qualification` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Experience` | ``Experience` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `Gender` | ``Gender` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `doj` | ``doj` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `Address` | ``Address` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `Landline` | ``Landline` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |
| `MobileNo` | ``MobileNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '12'` |
| `website` | ``website` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '13'` |
| `BooksPublished` | ``BooksPublished` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '14'` |
| `National Journals` | ``National Journals` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '15'` |
| `International Journals` | ``International Journals` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '16'` |
| `Seminars_Conference` | ``Seminars_Conference` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '17'` |
| `Teaching_Nonteaching` | ``Teaching_Nonteaching` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '18'` |
| `BloodGroup` | ``BloodGroup` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '19'` |
| `Employment_Type` | ``Employment_Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '20'` |
| `Remarks` | ``Remarks` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '21'` |
| `email` | ``email` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '22'` |
| `Active` | ``Active` bit(1) NULL DEFAULT NULL` |

## faculty_complaints

**Create Table**
```sql
CREATE TABLE `faculty_complaints` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(45) DEFAULT NULL,
  `Complaint` varchar(300) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Reason` | ``Reason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Complaint` | ``Complaint` varchar(300) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## faculty_general_staff_appraisal

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Faculty_Id` | ``Faculty_Id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Education` | ``Education` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Education_Remarks` | ``Education_Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Experience` | ``Experience` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Experience_Remarks` | ``Experience_Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Technical_Knowledge` | ``Technical_Knowledge` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Technical_Knowledge_Remarks` | ``Technical_Knowledge_Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CoordinationwithCoWorker` | ``CoordinationwithCoWorker` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CoordinationwithCoWorker_Remarks` | ``CoordinationwithCoWorker_Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `BehaviourWithSupperiors` | ``BehaviourWithSupperiors` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `BehaviourWithSupperiors_Remarks` | ``BehaviourWithSupperiors_Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## faculty_leave_settings

**Create Table**
```sql
CREATE TABLE `faculty_leave_settings` (
  `idFaculty_Leaves` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `Casual_Leaves` int DEFAULT NULL,
  `Sick_Leaves` int DEFAULT NULL,
  `Earned_Leaves` int DEFAULT NULL,
  PRIMARY KEY (`idFaculty_Leaves`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idFaculty_Leaves` | ``idFaculty_Leaves` int NOT NULL` |
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Casual_Leaves` | ``Casual_Leaves` int NULL DEFAULT NULL` |
| `Sick_Leaves` | ``Sick_Leaves` int NULL DEFAULT NULL` |
| `Earned_Leaves` | ``Earned_Leaves` int NULL DEFAULT NULL` |

## faculty_memos

**Create Table**
```sql
CREATE TABLE `faculty_memos` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(45) DEFAULT NULL,
  `Memo` varchar(300) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Reason` | ``Reason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Memo` | ``Memo` varchar(300) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## faculty_performance

**Create Table**
```sql
CREATE TABLE `faculty_performance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `SubjectTitle` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubjectTitle` | ``SubjectTitle` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## facultyacademicdetails

**Create Table**
```sql
CREATE TABLE `facultyacademicdetails` (
  `ID` varchar(45) NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Qualify_Exam` varchar(45) DEFAULT NULL,
  `Year_Of_Passing` varchar(45) DEFAULT NULL,
  `Board_Institute` varchar(45) DEFAULT NULL,
  `Class_Division` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Qualify_Exam` | ``Qualify_Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Year_Of_Passing` | ``Year_Of_Passing` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Board_Institute` | ``Board_Institute` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Class_Division` | ``Class_Division` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percentage` | ``Percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## facultyappraisalreports

**Create Table**
```sql
CREATE TABLE `facultyappraisalreports` (
  `FacultyID` varchar(45) NOT NULL,
  `Education` varchar(45) DEFAULT NULL,
  `Experience` varchar(45) DEFAULT NULL,
  `TechnicalKnowledge` varchar(45) DEFAULT NULL,
  `Punctuality` varchar(45) DEFAULT NULL,
  `CoorniationWithCoWorker` varchar(45) DEFAULT NULL,
  `BehaviorWithSuperiors` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`FacultyID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Education` | ``Education` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Experience` | ``Experience` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TechnicalKnowledge` | ``TechnicalKnowledge` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Punctuality` | ``Punctuality` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CoorniationWithCoWorker` | ``CoorniationWithCoWorker` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `BehaviorWithSuperiors` | ``BehaviorWithSuperiors` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## facultyattendance

**Create Table**
```sql
CREATE TABLE `facultyattendance` (
  `ID` int NOT NULL,
  `FacultyID` varchar(45) DEFAULT NULL,
  `OnDate` varchar(10) DEFAULT NULL,
  `Leave` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `FacultyID` | ``FacultyID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(10) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Leave` | ``Leave` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## facultyattendancemonth

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `facultyID` | ``facultyID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Jan` | ``Jan` int NULL DEFAULT NULL` |
| `Feb` | ``Feb` int NULL DEFAULT NULL` |
| `Mar` | ``Mar` int NULL DEFAULT NULL` |
| `Apr` | ``Apr` int NULL DEFAULT NULL` |
| `May` | ``May` int NULL DEFAULT NULL` |
| `Jun` | ``Jun` int NULL DEFAULT NULL` |
| `Jul` | ``Jul` int NULL DEFAULT NULL` |
| `Aug` | ``Aug` int NULL DEFAULT NULL` |
| `Sep` | ``Sep` int NULL DEFAULT NULL` |
| `Oct` | ``Oct` int NULL DEFAULT NULL` |
| `Nov` | ``Nov` int NULL DEFAULT NULL` |
| `Dec` | ``Dec` int NULL DEFAULT NULL` |

## facultyimages

**Create Table**
```sql
CREATE TABLE `facultyimages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Photo` longblob,
  `Relation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Photo` | ``Photo` longblob NULL DEFAULT NULL` |
| `Relation` | ``Relation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## facultyincrements

**Create Table**
```sql
CREATE TABLE `facultyincrements` (
  `id` int NOT NULL,
  `Faculty_Id` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_Id` | ``Faculty_Id` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |

## fee_consessions

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feetype` | ``Feetype` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks1` | ``Remarks1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks2` | ``Remarks2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## fee_transportfeestrcuture

**Create Table**
```sql
CREATE TABLE `fee_transportfeestrcuture` (
  `id` int NOT NULL,
  `Route` varchar(45) DEFAULT NULL,
  `Stop` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `FeeType` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Route` | ``Route` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stop` | ``Stop` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FeeType` | ``FeeType` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |

## fees_account2

**Create Table**
```sql
CREATE TABLE `fees_account2` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## fees_feefines

**Create Table**
```sql
CREATE TABLE `fees_feefines` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `FeeType` varchar(45) DEFAULT NULL,
  `AfterDate` varchar(45) DEFAULT NULL,
  `Fine` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FeeType` | ``FeeType` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AfterDate` | ``AfterDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fine` | ``Fine` double NULL DEFAULT NULL` |

## fees_feestransactions

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `ST_Name` | ``ST_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount_Paid` | ``Amount_Paid` double NULL DEFAULT NULL COMMENT '5'` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `Details` | ``Details` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Time` | ``Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `PaidBy` | ``PaidBy` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |
| `Fee_Reciept_No` | ``Fee_Reciept_No` int NULL DEFAULT NULL` |

## fees_feestructure

**Create Table**
```sql
CREATE TABLE `fees_feestructure` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Type` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  `AddToDue` tinyint(1) DEFAULT NULL,
  `AcademicYear` varchar(45) DEFAULT NULL,
  `StudSeatType` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `AddToDue` | ``AddToDue` tinyint(1) NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StudSeatType` | ``StudSeatType` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## fees_misli_collections

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Group` | ``Group` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sub_Group` | ``Sub_Group` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Dept_Course_Other` | ``Dept_Course_Other` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paid_By` | ``Paid_By` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `Remarks1` | ``Remarks1` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks2` | ``Remarks2` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## fees_misli_groupheaders

**Create Table**
```sql
CREATE TABLE `fees_misli_groupheaders` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## fees_misli_subgroupheaders

**Create Table**
```sql
CREATE TABLE `fees_misli_subgroupheaders` (
  `id` int NOT NULL,
  `Group` varchar(45) DEFAULT NULL,
  `SubGroup` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Group` | ``Group` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubGroup` | ``SubGroup` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## fees_refunds

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL COMMENT '0'` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Amount` | ``Amount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `On_Time` | ``On_Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Academic_Year` | ``Academic_Year` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `Purpose` | ``Purpose` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `Details` | ``Details` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |

## fees_studentfeesstructure

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `STName` | ``STName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## files

**Create Table**
```sql
CREATE TABLE `files` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `File_name` varchar(45) DEFAULT NULL,
  `Remarks` varchar(45) DEFAULT NULL,
  `FileNamewithExt` varchar(100) DEFAULT NULL,
  `ActualFile` longblob,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `File_name` | ``File_name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FileNamewithExt` | ``FileNamewithExt` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ActualFile` | ``ActualFile` longblob NULL DEFAULT NULL` |

## gatepass

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idGatePass` | ``idGatePass` int NOT NULL` |
| `VisitorName` | ``VisitorName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Purpose` | ``Purpose` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ToMeet` | ``ToMeet` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `VehicleDetails` | ``VehicleDetails` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InDate` | ``InDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InTime` | ``InTime` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutDate` | ``OutDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutTime` | ``OutTime` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `GatePassOfficer` | ``GatePassOfficer` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## gatepassofficers

**Create Table**
```sql
CREATE TABLE `gatepassofficers` (
  `idGatePassOfficers` varchar(25) NOT NULL,
  PRIMARY KEY (`idGatePassOfficers`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idGatePassOfficers` | ``idGatePassOfficers` varchar(25) COLLATE latin1_swedish_ci NOT NULL` |

## grades_point

**Create Table**
```sql
CREATE TABLE `grades_point` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Subject` varchar(45) DEFAULT NULL,
  `Grade` varchar(45) DEFAULT NULL,
  `Points` double DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject` | ``Subject` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade` | ``Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Points` | ``Points` double NULL DEFAULT NULL` |

## hallticketprinting1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `MainHeading` | ``MainHeading` varchar(100) COLLATE latin1_swedish_ci NOT NULL` |
| `Subheading1` | ``Subheading1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subheading2` | ``Subheading2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject1` | ``Subject1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings1` | ``Timings1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject2` | ``Subject2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings2` | ``Timings2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject3` | ``Subject3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings3` | ``Timings3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject4` | ``Subject4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings4` | ``Timings4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject5` | ``Subject5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings5` | ``Timings5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject6` | ``Subject6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings6` | ``Timings6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject7` | ``Subject7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings7` | ``Timings7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject8` | ``Subject8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings8` | ``Timings8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject9` | ``Subject9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings9` | ``Timings9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject10` | ``Subject10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings10` | ``Timings10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject11` | ``Subject11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings11` | ``Timings11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Subject12` | ``Subject12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Timings12` | ``Timings12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Otherdetails1` | ``Otherdetails1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Otherdetails2` | ``Otherdetails2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Otherdetails3` | ``Otherdetails3` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Otherdetails4` | ``Otherdetails4` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Otherdetails5` | ``Otherdetails5` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## hostel_blocks_rooms_beds

**Create Table**
```sql
CREATE TABLE `hostel_blocks_rooms_beds` (
  `hostelid` varchar(45) DEFAULT NULL,
  `Block` varchar(45) NOT NULL,
  `Room` varchar(45) NOT NULL,
  `Beds` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Room`,`Block`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `hostelid` | ``hostelid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Block` | ``Block` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Room` | ``Room` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Beds` | ``Beds` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## hostelblocks

**Create Table**
```sql
CREATE TABLE `hostelblocks` (
  `idHostelBlocks` int NOT NULL,
  `Hostel` varchar(45) DEFAULT NULL,
  `Block` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`idHostelBlocks`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idHostelBlocks` | ``idHostelBlocks` int NOT NULL` |
| `Hostel` | ``Hostel` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Block` | ``Block` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## hostelrooms

**Create Table**
```sql
CREATE TABLE `hostelrooms` (
  `idHostelRooms` int NOT NULL,
  `Hostel` varchar(45) DEFAULT NULL,
  `Block` varchar(45) DEFAULT NULL,
  `Room` varchar(45) DEFAULT NULL,
  `Capacity` int DEFAULT NULL,
  PRIMARY KEY (`idHostelRooms`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idHostelRooms` | ``idHostelRooms` int NOT NULL` |
| `Hostel` | ``Hostel` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Block` | ``Block` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Room` | ``Room` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Capacity` | ``Capacity` int NULL DEFAULT NULL` |

## hostelslist

**Create Table**
```sql
CREATE TABLE `hostelslist` (
  `HostelId` varchar(45) NOT NULL,
  PRIMARY KEY (`HostelId`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `HostelId` | ``HostelId` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## hostlers

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Hostel_Name` | ``Hostel_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `BlockNo` | ``BlockNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RoomNo` | ``RoomNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Doj` | ``Doj` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Health_Issues_1` | ``Health_Issues_1` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Health_Issues_2` | ``Health_Issues_2` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks_1` | ``Remarks_1` varchar(200) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks_2` | ``Remarks_2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Foodhabits` | ``Foodhabits` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## hostlers_info

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `SNo` | ``SNo` int NULL DEFAULT NULL COMMENT '0'` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Hostel` | ``Hostel` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '5'` |
| `Block` | ``Block` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '6'` |
| `Room` | ``Room` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '7'` |
| `Bed` | ``Bed` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '8'` |
| `Stud_Hostel_ID` | ``Stud_Hostel_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `At_Time` | ``At_Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |
| `HealthIssue1` | ``HealthIssue1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '12'` |
| `HealthIssue2` | ``HealthIssue2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '13'` |
| `Remark1` | ``Remark1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '14'` |
| `Remark2` | ``Remark2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '15'` |

## institutelogo

**Create Table**
```sql
CREATE TABLE `institutelogo` (
  `InstituteLogo` longblob NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `InstituteLogo` | ``InstituteLogo` longblob NOT NULL` |

## inventory_issues

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ItemName` | ``ItemName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InvoiceNo` | ``InvoiceNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutVoiceNo` | ``OutVoiceNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SalesDate` | ``SalesDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Issed` | ``Issed` tinyint(1) NULL DEFAULT NULL` |

## inventory_stock

**Create Table**
```sql
CREATE TABLE `inventory_stock` (
  `ID` int NOT NULL,
  `Name_Item` varchar(45) DEFAULT NULL,
  `InvoiceNo` varchar(45) DEFAULT NULL,
  `CP` varchar(45) DEFAULT NULL,
  `SP` varchar(45) DEFAULT NULL,
  `Quantity` varchar(45) DEFAULT NULL,
  `DOP` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Name_Item` | ``Name_Item` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InvoiceNo` | ``InvoiceNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CP` | ``CP` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SP` | ``SP` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Quantity` | ``Quantity` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOP` | ``DOP` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## inventory_transactions

**Create Table**
```sql
CREATE TABLE `inventory_transactions` (
  `ID` int NOT NULL,
  `Name_Item` varchar(45) DEFAULT NULL,
  `Sold_To` varchar(45) DEFAULT NULL,
  `InvoiceNo` varchar(45) DEFAULT NULL,
  `OutVoiceNO` varchar(45) DEFAULT NULL,
  `Quantity` int DEFAULT NULL,
  `Sales_Date` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Name_Item` | ``Name_Item` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sold_To` | ``Sold_To` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InvoiceNo` | ``InvoiceNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutVoiceNO` | ``OutVoiceNO` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Quantity` | ``Quantity` int NULL DEFAULT NULL` |
| `Sales_Date` | ``Sales_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## issuedtccertificates

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `IsitDuplicate` | ``IsitDuplicate` tinyint(1) NULL DEFAULT NULL` |
| `StudName` | ``StudName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Nationality` | ``Nationality` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Religion_caste` | ``Religion_caste` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `doj` | ``doj` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dol` | ``dol` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `classinwords` | ``classinwords` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `subjects` | ``subjects` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `QualifiedPromotiontoHigherCLass` | ``QualifiedPromotiontoHigherCLass` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feespaid` | ``feespaid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StartingCourseYear` | ``StartingCourseYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `EndingCourseYear` | ``EndingCourseYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Conduct` | ``Conduct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Attendance` | ``Attendance` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Abilities` | ``Abilities` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## leaves

**Create Table**
```sql
CREATE TABLE `leaves` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Reason` varchar(250) DEFAULT NULL,
  `FromDate` varchar(45) DEFAULT NULL,
  `ToDate` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Reason` | ``Reason` varchar(250) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FromDate` | ``FromDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ToDate` | ``ToDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## lecturerlogin

**Create Table**
```sql
CREATE TABLE `lecturerlogin` (
  `idLecturerLogin` int NOT NULL,
  `Username` varchar(45) DEFAULT NULL,
  `Password` varchar(45) DEFAULT NULL,
  `Department` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idLecturerLogin`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idLecturerLogin` | ``idLecturerLogin` int NOT NULL` |
| `Username` | ``Username` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Password` | ``Password` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Department` | ``Department` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## library_bookdetails

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `AccessNo` | ``AccessNo` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `ISBNNo` | ``ISBNNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Title` | ``Title` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Edition` | ``Edition` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Authors` | ``Authors` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Publisher` | ``Publisher` varchar(150) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Description` | ``Description` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOP` | ``DOP` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Price` | ``Price` double NULL DEFAULT NULL` |
| `Courses` | ``Courses` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ConditionOfBook` | ``ConditionOfBook` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RowNo` | ``RowNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RackNo` | ``RackNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Binding` | ``Binding` tinyint(1) NULL DEFAULT NULL` |
| `Status` | ``Status` tinyint(1) NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(65) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TotalPages` | ``TotalPages` int NULL DEFAULT NULL` |

## library_booksissued

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `AccessNo` | ``AccessNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stid` | ``Stid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `issueddate` | ``issueddate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Duedate` | ``Duedate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ReturnedDate` | ``ReturnedDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Status_Returned` | ``Status_Returned` tinyint(1) NULL DEFAULT NULL` |
| `fine` | ``fine` double NULL DEFAULT NULL` |
| `condition` | ``condition` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## library_publishers

**Create Table**
```sql
CREATE TABLE `library_publishers` (
  `Publisher` varchar(45) NOT NULL,
  PRIMARY KEY (`Publisher`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Publisher` | ``Publisher` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## library_rackno

**Create Table**
```sql
CREATE TABLE `library_rackno` (
  `RackNo` varchar(45) NOT NULL,
  PRIMARY KEY (`RackNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `RackNo` | ``RackNo` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## library_rowno

**Create Table**
```sql
CREATE TABLE `library_rowno` (
  `RowNo` varchar(45) NOT NULL,
  PRIMARY KEY (`RowNo`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `RowNo` | ``RowNo` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## markscombination

**Create Table**
```sql
CREATE TABLE `markscombination` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Percent` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percent` | ``Percent` double NULL DEFAULT NULL` |

## medical_attributes

**Create Table**
```sql
CREATE TABLE `medical_attributes` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `Date` varchar(45) DEFAULT NULL,
  `OFType` varchar(45) DEFAULT NULL,
  `Total` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Date` | ``Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OFType` | ``OFType` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` int NULL DEFAULT NULL` |

## nocreport

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `StudentName` | ``StudentName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `RNo` | ``RNo` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `AdmYear` | ``AdmYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Branch` | ``Branch` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Current_Class/Year` | ``Current_Class/Year` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Transfer_College_From` | ``Transfer_College_From` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Transfer_College_To` | ``Transfer_College_To` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `NOCSNO` | ``NOCSNO` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Affliated_University` | ``Affliated_University` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `NOC_Issued` | ``NOC_Issued` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Cur_AcYear_Tot_Intake` | ``Cur_AcYear_Tot_Intake` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DM_Of_LastEx` | ``DM_Of_LastEx` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `NOCIssued` | ``NOCIssued` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Conv_Management` | ``Conv_Management` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FeePaid` | ``FeePaid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `NewAnnualFee` | ``NewAnnualFee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TransferReason` | ``TransferReason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Place` | ``Place` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Date` | ``Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Principal` | ``Principal` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## notification_read_status

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `notification_id` | ``notification_id` int NOT NULL` |
| `stud_id` | ``stud_id` varchar(50) COLLATE utf8mb3_general_ci NOT NULL` |
| `is_read` | ``is_read` tinyint(1) NULL DEFAULT '0'` |
| `read_at` | ``read_at` timestamp NULL DEFAULT NULL` |
| `created_at` | ``created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED` |

## optionalpapers

**Create Table**
```sql
CREATE TABLE `optionalpapers` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `OptionalPaper` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OptionalPaper` | ``OptionalPaper` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## optionalpaperstudent

**Create Table**
```sql
CREATE TABLE `optionalpaperstudent` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Paper_Title` varchar(45) DEFAULT NULL,
  `Optional_Title` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper_Title` | ``Paper_Title` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Optional_Title` | ``Optional_Title` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## p_printsearchstudent

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `SlNo` | ``SlNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StudID` | ``StudID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Admno` | ``Admno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course_Section` | ``Course_Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Father_Name` | ``Father_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dob` | ``dob` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Gender` | ``Gender` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Category` | ``Category` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Phno` | ``Phno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Address` | ``Address` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## parent_details

**Create Table**
```sql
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
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `username` | ``username` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `first_name` | ``first_name` varchar(150) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `middle_name` | ``middle_name` varchar(150) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `last_name` | ``last_name` varchar(150) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `email` | ``email` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `mobile1` | ``mobile1` varchar(20) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `mobile2` | ``mobile2` varchar(20) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `address` | ``address` text COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |

## parent_login

**Create Table**
```sql
CREATE TABLE `parent_login` (
  `UserName` varchar(45) DEFAULT NULL COMMENT '								',
  `Password` varchar(45) DEFAULT NULL COMMENT 'The table used to store the parent details to login.																																											',
  `Stud_ID` varchar(45) NOT NULL,
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `UserName` | ``UserName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '								'` |
| `Password` | ``Password` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT 'The table used to store the parent details to login.																																											'` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## parent_notification_read_status

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `notification_id` | ``notification_id` int NOT NULL` |
| `parent_username` | ``parent_username` varchar(50) COLLATE utf8mb3_general_ci NOT NULL` |
| `is_read` | ``is_read` tinyint(1) NULL DEFAULT '0'` |
| `read_at` | ``read_at` timestamp NULL DEFAULT NULL` |
| `created_at` | ``created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED` |

## parent_notifications

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `sender_id` | ``sender_id` int NULL DEFAULT '1'` |
| `message` | ``message` text COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `recipient_type` | ``recipient_type` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `recipient_value` | ``recipient_value` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `created_at` | ``created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED` |
| `updated_at` | ``updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED on update CURRENT_TIMESTAMP` |
| `is_active` | ``is_active` tinyint(1) NULL DEFAULT '1'` |

## parent_profiles

**Create Table**
```sql
CREATE TABLE `parent_profiles` (
  `username` varchar(50) NOT NULL,
  `full_name` varchar(255) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `username` | ``username` varchar(50) COLLATE utf8mb3_general_ci NOT NULL` |
| `full_name` | ``full_name` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `email` | ``email` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |

## parent_student_map

**Create Table**
```sql
CREATE TABLE `parent_student_map` (
  `id` int NOT NULL AUTO_INCREMENT,
  `parent_username` varchar(50) DEFAULT NULL,
  `stud_id` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `parent_username` (`parent_username`,`stud_id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `parent_username` | ``parent_username` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `stud_id` | ``stud_id` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |

## payroll_additions

**Create Table**
```sql
CREATE TABLE `payroll_additions` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## payroll_deductions

**Create Table**
```sql
CREATE TABLE `payroll_deductions` (
  `id` varchar(45) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## payroll_faculty_additions

**Create Table**
```sql
CREATE TABLE `payroll_faculty_additions` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `AdditionsID` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AdditionsID` | ``AdditionsID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |

## payroll_faculty_deductions

**Create Table**
```sql
CREATE TABLE `payroll_faculty_deductions` (
  `id` int NOT NULL,
  `Faculty_ID` varchar(45) DEFAULT NULL,
  `DeductionID` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Faculty_ID` | ``Faculty_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DeductionID` | ``DeductionID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |

## primarydata_attended_exams

**Create Table**
```sql
CREATE TABLE `primarydata_attended_exams` (
  `Attended_Exam` varchar(45) NOT NULL,
  PRIMARY KEY (`Attended_Exam`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Attended_Exam` | ``Attended_Exam` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_bankslist

**Create Table**
```sql
CREATE TABLE `primarydata_bankslist` (
  `Bank` varchar(75) NOT NULL,
  PRIMARY KEY (`Bank`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Bank` | ``Bank` varchar(75) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_category

**Create Table**
```sql
CREATE TABLE `primarydata_category` (
  `ID` int NOT NULL,
  `Catogery` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Catogery` | ``Catogery` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_courses

**Create Table**
```sql
CREATE TABLE `primarydata_courses` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Show` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Show` | ``Show` tinyint(1) NULL DEFAULT '1'` |

## primarydata_departments

**Create Table**
```sql
CREATE TABLE `primarydata_departments` (
  `department` varchar(45) NOT NULL,
  PRIMARY KEY (`department`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `department` | ``department` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_firstlanguage

**Create Table**
```sql
CREATE TABLE `primarydata_firstlanguage` (
  `ID` int NOT NULL,
  `FL` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `FL` | ``FL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_medium

**Create Table**
```sql
CREATE TABLE `primarydata_medium` (
  `ID` int NOT NULL,
  `Medium` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Medium` | ``Medium` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_mothertongue

**Create Table**
```sql
CREATE TABLE `primarydata_mothertongue` (
  `ID` int NOT NULL,
  `MT` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `MT` | ``MT` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_nationality

**Create Table**
```sql
CREATE TABLE `primarydata_nationality` (
  `ID` int NOT NULL,
  `Nation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Nation` | ``Nation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_religion

**Create Table**
```sql
CREATE TABLE `primarydata_religion` (
  `ID` int NOT NULL,
  `Religion` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Religion` | ``Religion` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_seattype

**Create Table**
```sql
CREATE TABLE `primarydata_seattype` (
  `Seattype` varchar(45) NOT NULL,
  PRIMARY KEY (`Seattype`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Seattype` | ``Seattype` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_secondlanguage

**Create Table**
```sql
CREATE TABLE `primarydata_secondlanguage` (
  `ID` int NOT NULL,
  `SL` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `SL` | ``SL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_sections

**Create Table**
```sql
CREATE TABLE `primarydata_sections` (
  `ID` int NOT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## primarydata_shifts

**Create Table**
```sql
CREATE TABLE `primarydata_shifts` (
  `Seattype` varchar(45) NOT NULL,
  PRIMARY KEY (`Seattype`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Seattype` | ``Seattype` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_studleavetypes

**Create Table**
```sql
CREATE TABLE `primarydata_studleavetypes` (
  `id` varchar(85) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(85) COLLATE latin1_swedish_ci NOT NULL` |

## primarydata_subcat

**Create Table**
```sql
CREATE TABLE `primarydata_subcat` (
  `ID` int NOT NULL,
  `Category` varchar(45) DEFAULT NULL,
  `SubCategery` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Category` | ``Category` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubCategery` | ``SubCategery` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## print_exams_coursewiseprint

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percentage` | ``Percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Result` | ``Result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade` | ``Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-1` | ``MPaper-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-2` | ``MPaper-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-3` | ``MPaper-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-4` | ``MPaper-4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-5` | ``MPaper-5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-6` | ``MPaper-6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-7` | ``MPaper-7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-8` | ``MPaper-8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-9` | ``MPaper-9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-10` | ``MPaper-10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-11` | ``MPaper-11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MPaper-12` | ``MPaper-12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-1` | ``TPaper-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-2` | ``TPaper-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-3` | ``TPaper-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-4` | ``TPaper-4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-5` | ``TPaper-5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-6` | ``TPaper-6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-7` | ``TPaper-7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-8` | ``TPaper-8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-9` | ``TPaper-9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-10` | ``TPaper-10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-11` | ``TPaper-11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TPaper-12` | ``TPaper-12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## print_feereports

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Slno` | ``Slno` int NOT NULL` |
| `Stud ID` | ``Stud ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Student_Name` | ``Student_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PaidAmount` | ``PaidAmount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remaining` | ``Remaining` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Typeofpayment` | ``Typeofpayment` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `class` | ``class` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## print_feereportsbydate

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `SlNo` | ``SlNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StudID` | ``StudID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paid Date` | ``Paid Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Purpose` | ``Purpose` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Time` | ``Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PaidBy` | ``PaidBy` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Details` | ``Details` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## print_multiplefeesreceipt_details

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Slno` | ``Slno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Date` | ``Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `time` | ``time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `paidby` | ``paidby` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `admno` | ``admno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StID` | ``StID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StName` | ``StName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Duefees` | ``Duefees` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `total` | ``total` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile` | ``Mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dob` | ``dob` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CollegeName` | ``CollegeName` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## print_multiplefeesreceipt_feesdetails

**Create Table**
```sql
CREATE TABLE `print_multiplefeesreceipt_feesdetails` (
  `Feetype` varchar(45) DEFAULT NULL,
  `Amount` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Feetype` | ``Feetype` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## printallmarksreportcourse

**Create Table**
```sql
CREATE TABLE `printallmarksreportcourse` (
  `ID` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Name` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## printhalltickets

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FathersName` | ``FathersName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Img` | ``Stud_Img` longblob NULL DEFAULT NULL` |
| `Det1` | ``Det1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Det2` | ``Det2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Det3` | ``Det3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Det4` | ``Det4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Det5` | ``Det5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Det6` | ``Det6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## printreceipt_table1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `SlNo` | ``SlNo` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '0'` |
| `Date1` | ``Date1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Time1` | ``Time1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `PaidBy` | ``PaidBy` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `AdmNo` | ``AdmNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Class` | ``Class` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `StID` | ``StID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StName` | ``StName` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FName` | ``FName` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DueFee` | ``DueFee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col1` | ``Col1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col2` | ``Col2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fld1` | ``Fld1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fld2` | ``Fld2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile` | ``Mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CollName` | ``CollName` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## printstudentsbiodata

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Gender` | ``Gender` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FatherName` | ``FatherName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FOccupation` | ``FOccupation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FQualiication` | ``FQualiication` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MotherName` | ``MotherName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MOccupation` | ``MOccupation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `MQualification` | ``MQualification` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `ResDoorNo` | ``ResDoorNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ResStreet` | ``ResStreet` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ResCity` | ``ResCity` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ResDist` | ``ResDist` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Landline` | ``Landline` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile` | ``Mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Caste` | ``Caste` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Religion` | ``Religion` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOJ` | ``DOJ` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `LastInstitute` | ``LastInstitute` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '20'` |
| `LastInstDetails` | ``LastInstDetails` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `IDMarks1` | ``IDMarks1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `IDMarks2` | ``IDMarks2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Category` | ``Category` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubCategory` | ``SubCategory` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild1` | ``Feild1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '26'` |
| `Feild2` | ``Feild2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild3` | ``Feild3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild4` | ``Feild4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild5` | ``Feild5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild6` | ``Feild6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild7` | ``Feild7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild8` | ``Feild8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild9` | ``Feild9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild10` | ``Feild10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild11` | ``Feild11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feild12` | ``Feild12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## progressreport_attendance

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Jan` | ``Jan` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Feb` | ``Feb` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mar` | ``Mar` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Apr` | ``Apr` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `May` | ``May` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jun` | ``Jun` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jul` | ``Jul` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aug` | ``Aug` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sep` | ``Sep` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Oct` | ``Oct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Nov` | ``Nov` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Dec` | ``Dec` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jan1` | ``Jan1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Feb1` | ``Feb1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mar1` | ``Mar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Apr1` | ``Apr1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `May1` | ``May1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jun1` | ``Jun1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jul1` | ``Jul1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Aug1` | ``Aug1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Sep1` | ``Sep1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Oct1` | ``Oct1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Nov1` | ``Nov1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Dec1` | ``Dec1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## progressreport_feesdetails

**Create Table**
```sql
CREATE TABLE `progressreport_feesdetails` (
  `TotalFees` varchar(45) DEFAULT NULL,
  `PaidFees` varchar(45) DEFAULT NULL,
  `Balance` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `TotalFees` | ``TotalFees` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PaidFees` | ``PaidFees` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Balance` | ``Balance` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## progressreport_marks

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ExamName` | ``ExamName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-1` | ``Marks-1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-2` | ``Marks-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-3` | ``Marks-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-4` | ``Marks-4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-5` | ``Marks-5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-6` | ``Marks-6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-7` | ``Marks-7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-8` | ``Marks-8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-9` | ``Marks-9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-10` | ``Marks-10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-11` | ``Marks-11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks-12` | ``Marks-12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Grade` | ``Grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percentage` | ``Percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Result` | ``Result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## progressreport_papertitles

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Paper-1` | ``Paper-1` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Paper-2` | ``Paper-2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-3` | ``Paper-3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-4` | ``Paper-4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-5` | ``Paper-5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-6` | ``Paper-6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-7` | ``Paper-7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-8` | ``Paper-8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-9` | ``Paper-9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-10` | ``Paper-10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-11` | ``Paper-11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper-12` | ``Paper-12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## progressreport_primarydata

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ReportHeader` | ``ReportHeader` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `StudentName` | ``StudentName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FatherName` | ``FatherName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Admno` | ``Admno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobie` | ``Mobie` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PhotoURL` | ``PhotoURL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## school_notifications

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `parent_username` | ``parent_username` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `stud_id` | ``stud_id` varchar(50) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `message` | ``message` text COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `created_at` | ``created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED` |
| `sender_id` | ``sender_id` int NULL DEFAULT '1'` |
| `target_type` | ``target_type` enum('all','class','section','student','category') COLLATE utf8mb3_general_ci NULL DEFAULT 'all'` |
| `target_value` | ``target_value` varchar(255) COLLATE utf8mb3_general_ci NULL DEFAULT NULL` |
| `updated_at` | ``updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED on update CURRENT_TIMESTAMP` |
| `is_active` | ``is_active` tinyint(1) NULL DEFAULT '1'` |

## semestercurrent

**Create Table**
```sql
CREATE TABLE `semestercurrent` (
  `Course` varchar(45) NOT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Course`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## semesters

**Create Table**
```sql
CREATE TABLE `semesters` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Semester` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## smscredinals

**Create Table**
```sql
CREATE TABLE `smscredinals` (
  `UserNamer` varchar(45) NOT NULL,
  `Password` varchar(45) DEFAULT NULL,
  `SenderID` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`UserNamer`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `UserNamer` | ``UserNamer` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Password` | ``Password` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SenderID` | ``SenderID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## splfeamt

**Create Table**
```sql
CREATE TABLE `splfeamt` (
  `id` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `FeeHeader` varchar(45) DEFAULT NULL,
  `SplFeeHeader` varchar(45) DEFAULT NULL,
  `Amount` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FeeHeader` | ``FeeHeader` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SplFeeHeader` | ``SplFeeHeader` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |

## stats_labelstats

**Create Table**
```sql
CREATE TABLE `stats_labelstats` (
  `FF1` varchar(45) NOT NULL,
  `FF2` varchar(45) DEFAULT NULL,
  `FF3` varchar(45) DEFAULT NULL,
  `FF4` varchar(45) DEFAULT NULL,
  `FF5` varchar(45) DEFAULT NULL,
  `FF6` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `FF1` | ``FF1` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `FF2` | ``FF2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FF3` | ``FF3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FF4` | ``FF4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FF5` | ``FF5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `FF6` | ``FF6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## stats_lastadmno

**Create Table**
```sql
CREATE TABLE `stats_lastadmno` (
  `Admno` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Admno` | ``Admno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## stats_laststudentid

**Create Table**
```sql
CREATE TABLE `stats_laststudentid` (
  `idStats` varchar(45) NOT NULL,
  PRIMARY KEY (`idStats`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idStats` | ``idStats` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## stud_attendance_abscents

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `I` | ``I` tinyint(1) NULL DEFAULT NULL` |
| `II` | ``II` tinyint(1) NULL DEFAULT NULL` |
| `III` | ``III` tinyint(1) NULL DEFAULT NULL` |
| `IV` | ``IV` tinyint(1) NULL DEFAULT NULL` |
| `V` | ``V` tinyint(1) NULL DEFAULT NULL` |
| `VI` | ``VI` tinyint(1) NULL DEFAULT NULL` |
| `VII` | ``VII` tinyint(1) NULL DEFAULT NULL` |
| `VIII` | ``VIII` tinyint(1) NULL DEFAULT NULL` |
| `IX` | ``IX` tinyint(1) NULL DEFAULT NULL` |
| `X` | ``X` tinyint(1) NULL DEFAULT NULL` |
| `XI` | ``XI` tinyint(1) NULL DEFAULT NULL` |
| `XII` | ``XII` tinyint(1) NULL DEFAULT NULL` |

## stud_attendance_abscents_subjectwise

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Stud_Id` | ``Stud_Id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `I` | ``I` int NULL DEFAULT NULL` |
| `II` | ``II` int NULL DEFAULT NULL` |
| `III` | ``III` int NULL DEFAULT NULL` |
| `IV` | ``IV` int NULL DEFAULT NULL` |
| `V` | ``V` int NULL DEFAULT NULL` |
| `VI` | ``VI` int NULL DEFAULT NULL` |
| `VII` | ``VII` int NULL DEFAULT NULL` |
| `VIII` | ``VIII` int NULL DEFAULT NULL` |
| `IX` | ``IX` int NULL DEFAULT NULL` |
| `X` | ``X` int NULL DEFAULT NULL` |
| `XI` | ``XI` int NULL DEFAULT NULL` |
| `XII` | ``XII` int NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## stud_attendance_abscents_subjectwise_course

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `I` | ``I` int NULL DEFAULT NULL` |
| `II` | ``II` int NULL DEFAULT NULL` |
| `III` | ``III` int NULL DEFAULT NULL` |
| `IV` | ``IV` int NULL DEFAULT NULL` |
| `V` | ``V` int NULL DEFAULT NULL` |
| `VI` | ``VI` int NULL DEFAULT NULL` |
| `VII` | ``VII` int NULL DEFAULT NULL` |
| `VIII` | ``VIII` int NULL DEFAULT NULL` |
| `IX` | ``IX` int NULL DEFAULT NULL` |
| `X` | ``X` int NULL DEFAULT NULL` |
| `XI` | ``XI` int NULL DEFAULT NULL` |
| `XII` | ``XII` int NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## stud_attendance_course

**Create Table**
```sql
CREATE TABLE `stud_attendance_course` (
  `ID` int NOT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Section` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Hours` int DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Hours` | ``Hours` int NULL DEFAULT NULL` |

## stud_attendance_subjectnames

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Total` | ``Total` int NULL DEFAULT NULL` |
| `I` | ``I` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `II` | ``II` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `III` | ``III` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `IV` | ``IV` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `V` | ``V` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `VI` | ``VI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `VII` | ``VII` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `VIII` | ``VIII` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `IX` | ``IX` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `X` | ``X` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `XI` | ``XI` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `XII` | ``XII` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studacademicdetails

**Create Table**
```sql
CREATE TABLE `studacademicdetails` (
  `ID` varchar(45) NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Qualify_Exam` varchar(45) DEFAULT NULL,
  `Year_Of_Passing` varchar(45) DEFAULT NULL,
  `Board_Institute` varchar(45) DEFAULT NULL,
  `Class_Division` varchar(45) DEFAULT NULL,
  `Percentage` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Qualify_Exam` | ``Qualify_Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Year_Of_Passing` | ``Year_Of_Passing` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Board_Institute` | ``Board_Institute` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Class_Division` | ``Class_Division` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Percentage` | ``Percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studattendanceschedules

**Create Table**
```sql
CREATE TABLE `studattendanceschedules` (
  `id` int NOT NULL,
  `Student_ID` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Department` varchar(45) DEFAULT NULL,
  `Schedule_Period` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Student_ID` | ``Student_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Department` | ``Department` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Schedule_Period` | ``Schedule_Period` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studattengrpcode

**Create Table**
```sql
CREATE TABLE `studattengrpcode` (
  `Course` varchar(45) NOT NULL,
  `Code` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Course`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Code` | ``Code` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## student_categories

**Create Table**
```sql
CREATE TABLE `student_categories` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stud_id` varchar(50) NOT NULL,
  `category_name` varchar(100) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_stud_category` (`stud_id`,`category_name`),
  KEY `idx_student_category` (`stud_id`),
  KEY `idx_category_name` (`category_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `stud_id` | ``stud_id` varchar(50) COLLATE utf8mb3_general_ci NOT NULL` |
| `category_name` | ``category_name` varchar(100) COLLATE utf8mb3_general_ci NOT NULL` |
| `created_at` | ``created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP DEFAULT_GENERATED` |

## studentimages

**Create Table**
```sql
CREATE TABLE `studentimages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Photo` longblob,
  `Relation` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL auto_increment` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Photo` | ``Photo` longblob NULL DEFAULT NULL` |
| `Relation` | ``Relation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studentlababsents

**Create Table**
```sql
CREATE TABLE `studentlababsents` (
  `idStudentLabAbsents` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Department` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`idStudentLabAbsents`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idStudentLabAbsents` | ``idStudentLabAbsents` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Period` | ``Period` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Department` | ``Department` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studfulldetails

**Create Table**
```sql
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
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `AdmnNo` | ``AdmnNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Sex` | ``Sex` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `Medium` | ``Medium` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Father_Name` | ``Father_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Mother_Name` | ``Mother_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `Father_Qualification` | ``Father_Qualification` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `Father_Occupation` | ``Father_Occupation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `Mother_Qualification` | ``Mother_Qualification` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `Mother_Occupation` | ``Mother_Occupation` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `Annual_Income` | ``Annual_Income` double NULL DEFAULT '0' COMMENT '11'` |
| `Mother_Tongue` | ``Mother_Tongue` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '12'` |
| `Nationality` | ``Nationality` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '13'` |
| `Religion` | ``Religion` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '14'` |
| `Caste` | ``Caste` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '15'` |
| `Category` | ``Category` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '16'` |
| `SubCategory` | ``SubCategory` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '17'` |
| `Res_Door_no` | ``Res_Door_no` varchar(265) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '18'` |
| `Res_Street` | ``Res_Street` varchar(265) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '19'` |
| `Res_City` | ``Res_City` varchar(65) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '20'` |
| `Res_Dist` | ``Res_Dist` varchar(65) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '21'` |
| `Res_Phone_Number` | ``Res_Phone_Number` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '22'` |
| `Office_Door_no` | ``Office_Door_no` varchar(265) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '23'` |
| `Office_Street` | ``Office_Street` varchar(265) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '24'` |
| `Office_City` | ``Office_City` varchar(65) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '25'` |
| `Office_Dist` | ``Office_Dist` varchar(65) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '26'` |
| `OfficePhone_Number` | ``OfficePhone_Number` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '27'` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '28'` |
| `Prev_Institute_Name` | ``Prev_Institute_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '29'` |
| `Prev_Institute_classStudied` | ``Prev_Institute_classStudied` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '30'` |
| `BloodGroup` | ``BloodGroup` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '31'` |
| `Doj` | ``Doj` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '32'` |
| `Pvt` | ``Pvt` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '33'` |
| `Identification_Marks_1` | ``Identification_Marks_1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '34'` |
| `Identification_Marks_2` | ``Identification_Marks_2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '35'` |
| `Rating` | ``Rating` int NULL DEFAULT '0' COMMENT '36'` |
| `Photo_URL` | ``Photo_URL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '37'` |
| `EmegencyName` | ``EmegencyName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '38'` |
| `EmegencyNameNumber` | ``EmegencyNameNumber` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '39'` |
| `EmegencyPhysician` | ``EmegencyPhysician` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '40'` |
| `EmegencyPhysicianNum` | ``EmegencyPhysicianNum` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '41'` |
| `EmailId` | ``EmailId` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '42'` |
| `First_Language` | ``First_Language` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '43'` |
| `Second_Language` | ``Second_Language` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '44'` |
| `MobileNumber` | ``MobileNumber` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '45'` |
| `SecondName` | ``SecondName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '46'` |
| `SurName` | ``SurName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '47'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '48'` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '49'` |
| `Hostler` | ``Hostler` tinyint(1) NULL DEFAULT NULL COMMENT '50'` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '51'` |
| `Seattype` | ``Seattype` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '52'` |
| `Attended_Exam` | ``Attended_Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '53'` |
| `Secured_Rank` | ``Secured_Rank` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '54'` |
| `Date_Of_Leaving` | ``Date_Of_Leaving` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '55'` |
| `Batch` | ``Batch` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '56'` |

## studlabdetails

**Create Table**
```sql
CREATE TABLE `studlabdetails` (
  `idStudLabDetails` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `On_Date` varchar(45) DEFAULT NULL,
  `Period` varchar(45) DEFAULT NULL,
  `Department` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idStudLabDetails`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idStudLabDetails` | ``idStudLabDetails` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Period` | ``Period` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Department` | ``Department` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## studycertificatereport

**Create Table**
```sql
CREATE TABLE `studycertificatereport` (
  `Name` varchar(45) NOT NULL,
  `Fname` varchar(45) DEFAULT NULL,
  `Regd_No` varchar(45) DEFAULT NULL,
  `Course_Branch` varchar(45) DEFAULT NULL,
  `AcYear` varchar(45) DEFAULT NULL,
  `Conduct` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Name`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Name` | ``Name` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Regd_No` | ``Regd_No` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course_Branch` | ``Course_Branch` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcYear` | ``AcYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Conduct` | ``Conduct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## suppexamdetails

**Create Table**
```sql
CREATE TABLE `suppexamdetails` (
  `id` int NOT NULL,
  `Stud_ID` varchar(45) DEFAULT NULL,
  `Course` varchar(45) DEFAULT NULL,
  `Exam` varchar(45) DEFAULT NULL,
  `Title` varchar(45) DEFAULT NULL,
  `OnDate` varchar(45) DEFAULT NULL,
  `Marks` double DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Title` | ``Title` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Marks` | ``Marks` double NULL DEFAULT NULL` |

## supplimentaryexams

**Create Table**
```sql
CREATE TABLE `supplimentaryexams` (
  `SupplimentaryExam` varchar(45) NOT NULL,
  PRIMARY KEY (`SupplimentaryExam`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `SupplimentaryExam` | ``SupplimentaryExam` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## table1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ACYear` | ``ACYear` varchar(25) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '0\\n0'` |
| `Block` | ``Block` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `RoomNo` | ``RoomNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `BedNo` | ``BedNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `On_Date` | ``On_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `At_Time` | ``At_Time` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Student_HostelID` | ``Student_HostelID` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '6'` |
| `Student_ID` | ``Student_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `Student_Name` | ``Student_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `Address` | ``Address` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |

## tcreport

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `AdmnNo` | ``AdmnNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Branch` | ``Branch` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `Sex` | ``Sex` varchar(10) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Nation_Religion` | ``Nation_Religion` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `CasteSubCat` | ``CasteSubCat` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `DOAdm` | ``DOAdm` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `Class_Joined` | ``Class_Joined` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `Class_Leaved_Reason` | ``Class_Leaved_Reason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |
| `Promote` | ``Promote` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'YES' COMMENT '12'` |
| `FeeDue` | ``FeeDue` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'NO' COMMENT '13'` |
| `DOL` | ``DOL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '14'` |
| `DOTCApp` | ``DOTCApp` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '15'` |
| `DOTransCert` | ``DOTransCert` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '16'` |
| `Conduct` | ``Conduct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'Satisfactory' COMMENT '17\\n'` |

## tcreport_copy1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL COMMENT '0'` |
| `Stud_Name` | ``Stud_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `AdmnNo` | ``AdmnNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `Branch` | ``Branch` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `Sex` | ``Sex` varchar(10) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `Fname` | ``Fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `Nation_Religion` | ``Nation_Religion` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `CasteSubCat` | ``CasteSubCat` varchar(50) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '7'` |
| `DOB` | ``DOB` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '8'` |
| `DOAdm` | ``DOAdm` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '9'` |
| `Class_Joined` | ``Class_Joined` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '10'` |
| `Class_Leaved_Reason` | ``Class_Leaved_Reason` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '11'` |
| `Promote` | ``Promote` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'YES' COMMENT '12'` |
| `FeeDue` | ``FeeDue` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'NO' COMMENT '13'` |
| `DOL` | ``DOL` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '14'` |
| `DOTCApp` | ``DOTCApp` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '15'` |
| `DOTransCert` | ``DOTransCert` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '16'` |
| `Conduct` | ``Conduct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT 'Satisfactory' COMMENT '17\\n'` |
| `IsDuplicate` | ``IsDuplicate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `CertificateID` | ``CertificateID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## tempfees_misli_collections_print

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `sno` | ``sno` int NOT NULL` |
| `Group` | ``Group` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `SubGroup` | ``SubGroup` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `DeptCourseOther` | ``DeptCourseOther` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PaidBy` | ``PaidBy` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OnDate` | ``OnDate` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Amount` | ``Amount` double NULL DEFAULT NULL` |
| `Remarks1` | ``Remarks1` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks2` | ``Remarks2` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## temporaryprinttable

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `studid` | ``studid` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `sname` | ``sname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `fname` | ``fname` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `admnno` | ``admnno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mobile` | ``mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `image` | ``image` longblob NULL DEFAULT NULL` |
| `date` | ``date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ename` | ``ename` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `m1` | ``m1` double NULL DEFAULT '0'` |
| `m2` | ``m2` double NULL DEFAULT '0'` |
| `m3` | ``m3` double NULL DEFAULT '0'` |
| `m4` | ``m4` double NULL DEFAULT '0'` |
| `m5` | ``m5` double NULL DEFAULT '0'` |
| `m6` | ``m6` double NULL DEFAULT '0'` |
| `m7` | ``m7` double NULL DEFAULT '0'` |
| `m8` | ``m8` double NULL DEFAULT '0'` |
| `m9` | ``m9` double NULL DEFAULT '0'` |
| `m10` | ``m10` double NULL DEFAULT '0'` |
| `m11` | ``m11` double NULL DEFAULT '0'` |
| `m12` | ``m12` double NULL DEFAULT '0'` |
| `tot` | ``tot` double NULL DEFAULT '0'` |
| `marksinwrds` | ``marksinwrds` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `per` | ``per` int NULL DEFAULT '0'` |
| `grade` | ``grade` varchar(10) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `rank` | ``rank` int NULL DEFAULT '0'` |
| `stm1` | ``stm1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm2` | ``stm2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm3` | ``stm3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm4` | ``stm4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm5` | ``stm5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm6` | ``stm6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm7` | ``stm7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm8` | ``stm8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm9` | ``stm9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm10` | ``stm10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm11` | ``stm11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `stm12` | ``stm12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `remark` | ``remark` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `result` | ``result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressgrades

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `g1` | ``g1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc1` | ``desc1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g2` | ``g2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc2` | ``desc2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g3` | ``g3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc3` | ``desc3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g4` | ``g4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc4` | ``desc4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g5` | ``g5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc5` | ``desc5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g6` | ``g6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc6` | ``desc6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g7` | ``g7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc7` | ``desc7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g8` | ``g8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc8` | ``desc8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g9` | ``g9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc9` | ``desc9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `g10` | ``g10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `desc10` | ``desc10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressmultiplemaxmarks

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `s11` | ``s11` int NULL DEFAULT NULL` |
| `s12` | ``s12` int NULL DEFAULT NULL` |
| `s13` | ``s13` int NULL DEFAULT NULL` |
| `s14` | ``s14` int NULL DEFAULT NULL` |
| `s15` | ``s15` int NULL DEFAULT NULL` |
| `s16` | ``s16` int NULL DEFAULT NULL` |
| `s17` | ``s17` int NULL DEFAULT NULL` |
| `s18` | ``s18` int NULL DEFAULT NULL` |
| `s19` | ``s19` int NULL DEFAULT NULL` |
| `s110` | ``s110` int NULL DEFAULT NULL` |
| `s111` | ``s111` int NULL DEFAULT NULL` |
| `s112` | ``s112` int NULL DEFAULT NULL` |
| `s21` | ``s21` int NULL DEFAULT NULL` |
| `s22` | ``s22` int NULL DEFAULT NULL` |
| `s23` | ``s23` int NULL DEFAULT NULL` |
| `s24` | ``s24` int NULL DEFAULT NULL` |
| `s25` | ``s25` int NULL DEFAULT NULL` |
| `s26` | ``s26` int NULL DEFAULT NULL` |
| `s27` | ``s27` int NULL DEFAULT NULL` |
| `s28` | ``s28` int NULL DEFAULT NULL` |
| `s29` | ``s29` int NULL DEFAULT NULL` |
| `s210` | ``s210` int NULL DEFAULT NULL` |
| `s211` | ``s211` int NULL DEFAULT NULL` |
| `s212` | ``s212` int NULL DEFAULT NULL` |
| `s31` | ``s31` int NULL DEFAULT NULL` |
| `s32` | ``s32` int NULL DEFAULT NULL` |
| `s33` | ``s33` int NULL DEFAULT NULL` |
| `s34` | ``s34` int NULL DEFAULT NULL` |
| `s35` | ``s35` int NULL DEFAULT NULL` |
| `s36` | ``s36` int NULL DEFAULT NULL` |
| `s37` | ``s37` int NULL DEFAULT NULL` |
| `s38` | ``s38` int NULL DEFAULT NULL` |
| `s39` | ``s39` int NULL DEFAULT NULL` |
| `s310` | ``s310` int NULL DEFAULT NULL` |
| `s311` | ``s311` int NULL DEFAULT NULL` |
| `s312` | ``s312` int NULL DEFAULT NULL` |
| `s41` | ``s41` int NULL DEFAULT NULL` |
| `s42` | ``s42` int NULL DEFAULT NULL` |
| `s43` | ``s43` int NULL DEFAULT NULL` |
| `s44` | ``s44` int NULL DEFAULT NULL` |
| `s45` | ``s45` int NULL DEFAULT NULL` |
| `s46` | ``s46` int NULL DEFAULT NULL` |
| `s47` | ``s47` int NULL DEFAULT NULL` |
| `s48` | ``s48` int NULL DEFAULT NULL` |
| `s49` | ``s49` int NULL DEFAULT NULL` |
| `s410` | ``s410` int NULL DEFAULT NULL` |
| `s411` | ``s411` int NULL DEFAULT NULL` |
| `s412` | ``s412` int NULL DEFAULT NULL` |
| `s51` | ``s51` int NULL DEFAULT NULL` |
| `s52` | ``s52` int NULL DEFAULT NULL` |
| `s53` | ``s53` int NULL DEFAULT NULL` |
| `s54` | ``s54` int NULL DEFAULT NULL` |
| `s55` | ``s55` int NULL DEFAULT NULL` |
| `s56` | ``s56` int NULL DEFAULT NULL` |
| `s57` | ``s57` int NULL DEFAULT NULL` |
| `s58` | ``s58` int NULL DEFAULT NULL` |
| `s59` | ``s59` int NULL DEFAULT NULL` |
| `s510` | ``s510` int NULL DEFAULT NULL` |
| `s511` | ``s511` int NULL DEFAULT NULL` |
| `s512` | ``s512` int NULL DEFAULT NULL` |
| `s61` | ``s61` int NULL DEFAULT NULL` |
| `s62` | ``s62` int NULL DEFAULT NULL` |
| `s63` | ``s63` int NULL DEFAULT NULL` |
| `s64` | ``s64` int NULL DEFAULT NULL` |
| `s65` | ``s65` int NULL DEFAULT NULL` |
| `s66` | ``s66` int NULL DEFAULT NULL` |
| `s67` | ``s67` int NULL DEFAULT NULL` |
| `s68` | ``s68` int NULL DEFAULT NULL` |
| `s69` | ``s69` int NULL DEFAULT NULL` |
| `s610` | ``s610` int NULL DEFAULT NULL` |
| `s611` | ``s611` int NULL DEFAULT NULL` |
| `s612` | ``s612` int NULL DEFAULT NULL` |

## tempprogressmultiplepassmarks

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `s11` | ``s11` int NULL DEFAULT NULL` |
| `s12` | ``s12` int NULL DEFAULT NULL` |
| `s13` | ``s13` int NULL DEFAULT NULL` |
| `s14` | ``s14` int NULL DEFAULT NULL` |
| `s15` | ``s15` int NULL DEFAULT NULL` |
| `s16` | ``s16` int NULL DEFAULT NULL` |
| `s17` | ``s17` int NULL DEFAULT NULL` |
| `s18` | ``s18` int NULL DEFAULT NULL` |
| `s19` | ``s19` int NULL DEFAULT NULL` |
| `s110` | ``s110` int NULL DEFAULT NULL` |
| `s111` | ``s111` int NULL DEFAULT NULL` |
| `s112` | ``s112` int NULL DEFAULT NULL` |
| `p1` | ``p1` int NULL DEFAULT NULL` |
| `s21` | ``s21` int NULL DEFAULT NULL` |
| `s22` | ``s22` int NULL DEFAULT NULL` |
| `s23` | ``s23` int NULL DEFAULT NULL` |
| `s24` | ``s24` int NULL DEFAULT NULL` |
| `s25` | ``s25` int NULL DEFAULT NULL` |
| `s26` | ``s26` int NULL DEFAULT NULL` |
| `s27` | ``s27` int NULL DEFAULT NULL` |
| `s28` | ``s28` int NULL DEFAULT NULL` |
| `s29` | ``s29` int NULL DEFAULT NULL` |
| `s210` | ``s210` int NULL DEFAULT NULL` |
| `s211` | ``s211` int NULL DEFAULT NULL` |
| `s212` | ``s212` int NULL DEFAULT NULL` |
| `p2` | ``p2` int NULL DEFAULT NULL` |
| `s31` | ``s31` int NULL DEFAULT NULL` |
| `s32` | ``s32` int NULL DEFAULT NULL` |
| `s33` | ``s33` int NULL DEFAULT NULL` |
| `s34` | ``s34` int NULL DEFAULT NULL` |
| `s35` | ``s35` int NULL DEFAULT NULL` |
| `s36` | ``s36` int NULL DEFAULT NULL` |
| `s37` | ``s37` int NULL DEFAULT NULL` |
| `s38` | ``s38` int NULL DEFAULT NULL` |
| `s39` | ``s39` int NULL DEFAULT NULL` |
| `s310` | ``s310` int NULL DEFAULT NULL` |
| `s311` | ``s311` int NULL DEFAULT NULL` |
| `s312` | ``s312` int NULL DEFAULT NULL` |
| `p3` | ``p3` int NULL DEFAULT NULL` |
| `s41` | ``s41` int NULL DEFAULT NULL` |
| `s42` | ``s42` int NULL DEFAULT NULL` |
| `s43` | ``s43` int NULL DEFAULT NULL` |
| `s44` | ``s44` int NULL DEFAULT NULL` |
| `s45` | ``s45` int NULL DEFAULT NULL` |
| `s46` | ``s46` int NULL DEFAULT NULL` |
| `s47` | ``s47` int NULL DEFAULT NULL` |
| `s48` | ``s48` int NULL DEFAULT NULL` |
| `s49` | ``s49` int NULL DEFAULT NULL` |
| `s410` | ``s410` int NULL DEFAULT NULL` |
| `s411` | ``s411` int NULL DEFAULT NULL` |
| `s412` | ``s412` int NULL DEFAULT NULL` |
| `p4` | ``p4` int NULL DEFAULT NULL` |
| `s51` | ``s51` int NULL DEFAULT NULL` |
| `s52` | ``s52` int NULL DEFAULT NULL` |
| `s53` | ``s53` int NULL DEFAULT NULL` |
| `s54` | ``s54` int NULL DEFAULT NULL` |
| `s55` | ``s55` int NULL DEFAULT NULL` |
| `s56` | ``s56` int NULL DEFAULT NULL` |
| `s57` | ``s57` int NULL DEFAULT NULL` |
| `s58` | ``s58` int NULL DEFAULT NULL` |
| `s59` | ``s59` int NULL DEFAULT NULL` |
| `s510` | ``s510` int NULL DEFAULT NULL` |
| `s511` | ``s511` int NULL DEFAULT NULL` |
| `s512` | ``s512` int NULL DEFAULT NULL` |
| `p5` | ``p5` int NULL DEFAULT NULL` |
| `s61` | ``s61` int NULL DEFAULT NULL` |
| `s62` | ``s62` int NULL DEFAULT NULL` |
| `s63` | ``s63` int NULL DEFAULT NULL` |
| `s64` | ``s64` int NULL DEFAULT NULL` |
| `s65` | ``s65` int NULL DEFAULT NULL` |
| `s66` | ``s66` int NULL DEFAULT NULL` |
| `s67` | ``s67` int NULL DEFAULT NULL` |
| `s68` | ``s68` int NULL DEFAULT NULL` |
| `s69` | ``s69` int NULL DEFAULT NULL` |
| `s610` | ``s610` int NULL DEFAULT NULL` |
| `s611` | ``s611` int NULL DEFAULT NULL` |
| `s612` | ``s612` int NULL DEFAULT NULL` |
| `p6` | ``p6` int NULL DEFAULT NULL` |
| `s71` | ``s71` int NULL DEFAULT NULL` |
| `s72` | ``s72` int NULL DEFAULT NULL` |
| `s73` | ``s73` int NULL DEFAULT NULL` |
| `s74` | ``s74` int NULL DEFAULT NULL` |
| `s75` | ``s75` int NULL DEFAULT NULL` |
| `s76` | ``s76` int NULL DEFAULT NULL` |
| `s77` | ``s77` int NULL DEFAULT NULL` |
| `s78` | ``s78` int NULL DEFAULT NULL` |
| `s79` | ``s79` int NULL DEFAULT NULL` |
| `s710` | ``s710` int NULL DEFAULT NULL` |
| `s711` | ``s711` int NULL DEFAULT NULL` |
| `s712` | ``s712` int NULL DEFAULT NULL` |
| `p7` | ``p7` int NULL DEFAULT NULL` |
| `s82` | ``s82` int NULL DEFAULT NULL` |
| `s83` | ``s83` int NULL DEFAULT NULL` |
| `s84` | ``s84` int NULL DEFAULT NULL` |
| `s85` | ``s85` int NULL DEFAULT NULL` |
| `s86` | ``s86` int NULL DEFAULT NULL` |
| `s87` | ``s87` int NULL DEFAULT NULL` |
| `s88` | ``s88` int NULL DEFAULT NULL` |
| `s89` | ``s89` int NULL DEFAULT NULL` |
| `s810` | ``s810` int NULL DEFAULT NULL` |
| `s811` | ``s811` int NULL DEFAULT NULL` |
| `s812` | ``s812` int NULL DEFAULT NULL` |
| `p8` | ``p8` int NULL DEFAULT NULL` |
| `e1` | ``e1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e2` | ``e2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e3` | ``e3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e4` | ``e4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e5` | ``e5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e6` | ``e6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e7` | ``e7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e8` | ``e8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e9` | ``e9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e10` | ``e10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e11` | ``e11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e12` | ``e12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressreport_attendance

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Jan` | ``Jan` double NULL DEFAULT '0'` |
| `Feb` | ``Feb` double NULL DEFAULT '0'` |
| `Mar` | ``Mar` double NULL DEFAULT '0'` |
| `Apr` | ``Apr` double NULL DEFAULT '0'` |
| `May` | ``May` double NULL DEFAULT '0'` |
| `Jun` | ``Jun` double NULL DEFAULT '0'` |
| `Jul` | ``Jul` double NULL DEFAULT '0'` |
| `Aug` | ``Aug` double NULL DEFAULT '0'` |
| `Sep` | ``Sep` double NULL DEFAULT '0'` |
| `Oct` | ``Oct` double NULL DEFAULT '0'` |
| `Nov` | ``Nov` double NULL DEFAULT '0'` |
| `Dec` | ``Dec` double NULL DEFAULT '0'` |
| `totalworkingdays` | ``totalworkingdays` double NULL DEFAULT '0'` |
| `Jan1` | ``Jan1` double NULL DEFAULT '0'` |
| `Feb1` | ``Feb1` double NULL DEFAULT '0'` |
| `Mar1` | ``Mar1` double NULL DEFAULT '0'` |
| `Apr1` | ``Apr1` double NULL DEFAULT '0'` |
| `May1` | ``May1` double NULL DEFAULT '0'` |
| `Jun1` | ``Jun1` double NULL DEFAULT '0'` |
| `Jul1` | ``Jul1` double NULL DEFAULT '0'` |
| `Aug1` | ``Aug1` double NULL DEFAULT '0'` |
| `Sep1` | ``Sep1` double NULL DEFAULT '0'` |
| `Oct1` | ``Oct1` double NULL DEFAULT '0'` |
| `Nov1` | ``Nov1` double NULL DEFAULT '0'` |
| `Dec1` | ``Dec1` double NULL DEFAULT '0'` |
| `totalpresentdays` | ``totalpresentdays` double NULL DEFAULT '0'` |
| `percentage` | ``percentage` double NULL DEFAULT '0'` |
| `grade` | ``grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `ef1` | ``ef1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `ef2` | ``ef2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |
| `ef3` | ``ef3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT '0'` |

## tempprogressreport_feesdetails

**Create Table**
```sql
CREATE TABLE `tempprogressreport_feesdetails` (
  `Stud_ID` varchar(45) DEFAULT NULL,
  `TotalFees` varchar(45) DEFAULT NULL,
  `PaidFees` varchar(45) DEFAULT NULL,
  `Balance` varchar(45) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TotalFees` | ``TotalFees` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `PaidFees` | ``PaidFees` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Balance` | ``Balance` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressreport_papertitles

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Paper1` | ``Paper1` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Paper2` | ``Paper2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper3` | ``Paper3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper4` | ``Paper4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper5` | ``Paper5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper6` | ``Paper6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper7` | ``Paper7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper8` | ``Paper8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper9` | ``Paper9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper10` | ``Paper10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper11` | ``Paper11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper12` | ``Paper12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressreportclassmaxmar

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Exam` | ``Exam` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Paper1` | ``Paper1` double NULL DEFAULT '0'` |
| `Paper2` | ``Paper2` double NULL DEFAULT '0'` |
| `Paper3` | ``Paper3` double NULL DEFAULT '0'` |
| `Paper4` | ``Paper4` double NULL DEFAULT '0'` |
| `Paper5` | ``Paper5` double NULL DEFAULT '0'` |
| `Paper6` | ``Paper6` double NULL DEFAULT '0'` |
| `Paper7` | ``Paper7` double NULL DEFAULT '0'` |
| `Paper8` | ``Paper8` double NULL DEFAULT '0'` |
| `Paper9` | ``Paper9` double NULL DEFAULT '0'` |
| `Paper10` | ``Paper10` double NULL DEFAULT '0'` |
| `Paper11` | ``Paper11` double NULL DEFAULT '0'` |
| `Paper12` | ``Paper12` double NULL DEFAULT '0'` |

## tempprogressreportmarks

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `studid` | ``studid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '0'` |
| `name` | ``name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `fathername` | ``fathername` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `admnno` | ``admnno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `dob` | ``dob` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `mobile` | ``mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar1` | ``maxmar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark1` | ``gainmark1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar2` | ``maxmar2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark2` | ``gainmark2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar3` | ``maxmar3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark3` | ``gainmark3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar4` | ``maxmar4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark4` | ``gainmark4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar5` | ``maxmar5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark5` | ``gainmark5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar6` | ``maxmar6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark6` | ``gainmark6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar7` | ``maxmar7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark7` | ``gainmark7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar8` | ``maxmar8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark8` | ``gainmark8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar9` | ``maxmar9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark9` | ``gainmark9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar10` | ``maxmar10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark10` | ``gainmark10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar11` | ``maxmar11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark11` | ``gainmark11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar12` | ``maxmar12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark12` | ``gainmark12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TotalText` | ``TotalText` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmartot` | ``gainmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmartot` | ``maxmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `grade` | ``grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `percentage` | ``percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `result` | ``result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `marksinwords` | ``marksinwords` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan` | ``jan` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb` | ``feb` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar` | ``mar` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr` | ``apr` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may` | ``may` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun` | ``jun` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul` | ``jul` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug` | ``aug` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep` | ``sep` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct` | ``oct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov` | ``nov` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec` | ``dec` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalworkingdays` | ``totalworkingdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan1` | ``jan1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb1` | ``feb1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar1` | ``mar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr1` | ``apr1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may1` | ``may1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun1` | ``jun1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul1` | ``jul1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug1` | ``aug1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep1` | ``sep1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct1` | ``oct1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov1` | ``nov1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec1` | ``dec1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalpresentdays` | ``totalpresentdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancepercentage` | ``attendancepercentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancegrade` | ``attendancegrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalfee` | ``totalfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `paidfee` | ``paidfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `remainingfee` | ``remainingfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef1` | ``ef1` longblob NULL DEFAULT NULL` |
| `ef2` | ``ef2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef3` | ``ef3` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef4` | ``ef4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef5` | ``ef5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef6` | ``ef6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef7` | ``ef7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef8` | ``ef8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef9` | ``ef9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef10` | ``ef10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef11` | ``ef11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef12` | ``ef12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `chr1` | ``chr1` double NULL DEFAULT NULL` |
| `chr2` | ``chr2` double NULL DEFAULT NULL` |
| `chr3` | ``chr3` double NULL DEFAULT NULL` |
| `chr4` | ``chr4` double NULL DEFAULT NULL` |
| `chr5` | ``chr5` double NULL DEFAULT NULL` |
| `chr6` | ``chr6` double NULL DEFAULT NULL` |
| `chr7` | ``chr7` double NULL DEFAULT NULL` |
| `chr8` | ``chr8` double NULL DEFAULT NULL` |
| `chr9` | ``chr9` double NULL DEFAULT NULL` |
| `chr10` | ``chr10` double NULL DEFAULT NULL` |
| `chr11` | ``chr11` double NULL DEFAULT NULL` |
| `chr12` | ``chr12` double NULL DEFAULT NULL` |
| `schoolname` | ``schoolname` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr1` | ``schooladdr1` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr2` | ``schooladdr2` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `p1` | ``p1` double NULL DEFAULT '0'` |
| `p2` | ``p2` double NULL DEFAULT '0'` |
| `p3` | ``p3` double NULL DEFAULT '0'` |
| `p4` | ``p4` double NULL DEFAULT '0'` |
| `p5` | ``p5` double NULL DEFAULT '0'` |
| `p6` | ``p6` double NULL DEFAULT '0'` |
| `p7` | ``p7` double NULL DEFAULT '0'` |
| `p8` | ``p8` double NULL DEFAULT '0'` |
| `p9` | ``p9` double NULL DEFAULT '0'` |
| `p10` | ``p10` double NULL DEFAULT '0'` |
| `en1` | ``en1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en2` | ``en2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en3` | ``en3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en4` | ``en4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en5` | ``en5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en6` | ``en6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en7` | ``en7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en8` | ``en8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en9` | ``en9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en10` | ``en10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## tempprogressreportmarksold

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `studid` | ``studid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '0'` |
| `name` | ``name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `fathername` | ``fathername` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `admnno` | ``admnno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `dob` | ``dob` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `mobile` | ``mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar1` | ``maxmar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark1` | ``gainmark1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar2` | ``maxmar2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark2` | ``gainmark2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar3` | ``maxmar3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark3` | ``gainmark3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar4` | ``maxmar4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark4` | ``gainmark4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar5` | ``maxmar5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark5` | ``gainmark5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar6` | ``maxmar6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark6` | ``gainmark6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar7` | ``maxmar7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark7` | ``gainmark7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar8` | ``maxmar8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark8` | ``gainmark8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar9` | ``maxmar9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark9` | ``gainmark9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar10` | ``maxmar10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark10` | ``gainmark10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar11` | ``maxmar11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark11` | ``gainmark11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar12` | ``maxmar12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark12` | ``gainmark12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TotalText` | ``TotalText` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmartot` | ``gainmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmartot` | ``maxmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `grade` | ``grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `percentage` | ``percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `result` | ``result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `marksinwords` | ``marksinwords` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan` | ``jan` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb` | ``feb` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar` | ``mar` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr` | ``apr` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may` | ``may` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun` | ``jun` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul` | ``jul` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug` | ``aug` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep` | ``sep` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct` | ``oct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov` | ``nov` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec` | ``dec` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalworkingdays` | ``totalworkingdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan1` | ``jan1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb1` | ``feb1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar1` | ``mar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr1` | ``apr1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may1` | ``may1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun1` | ``jun1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul1` | ``jul1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug1` | ``aug1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep1` | ``sep1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct1` | ``oct1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov1` | ``nov1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec1` | ``dec1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalpresentdays` | ``totalpresentdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancepercentage` | ``attendancepercentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancegrade` | ``attendancegrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalfee` | ``totalfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `paidfee` | ``paidfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `remainingfee` | ``remainingfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef1` | ``ef1` longblob NULL DEFAULT NULL` |
| `ef2` | ``ef2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef3` | ``ef3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef4` | ``ef4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef5` | ``ef5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef6` | ``ef6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef7` | ``ef7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef8` | ``ef8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef9` | ``ef9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef10` | ``ef10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef11` | ``ef11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef12` | ``ef12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `chr1` | ``chr1` double NULL DEFAULT NULL` |
| `chr2` | ``chr2` double NULL DEFAULT NULL` |
| `chr3` | ``chr3` double NULL DEFAULT NULL` |
| `chr4` | ``chr4` double NULL DEFAULT NULL` |
| `chr5` | ``chr5` double NULL DEFAULT NULL` |
| `chr6` | ``chr6` double NULL DEFAULT NULL` |
| `chr7` | ``chr7` double NULL DEFAULT NULL` |
| `chr8` | ``chr8` double NULL DEFAULT NULL` |
| `chr9` | ``chr9` double NULL DEFAULT NULL` |
| `chr10` | ``chr10` double NULL DEFAULT NULL` |
| `chr11` | ``chr11` double NULL DEFAULT NULL` |
| `chr12` | ``chr12` double NULL DEFAULT NULL` |
| `schoolname` | ``schoolname` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr1` | ``schooladdr1` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr2` | ``schooladdr2` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en1` | ``en1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en2` | ``en2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en3` | ``en3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en4` | ``en4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en5` | ``en5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en6` | ``en6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en7` | ``en7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en8` | ``en8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en9` | ``en9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `en10` | ``en10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `e1P1` | ``e1P1` double NULL DEFAULT '0'` |
| `e1P2` | ``e1P2` double NULL DEFAULT '0'` |
| `e1P3` | ``e1P3` double NULL DEFAULT '0'` |
| `e1P4` | ``e1P4` double NULL DEFAULT '0'` |
| `e1P5` | ``e1P5` double NULL DEFAULT '0'` |
| `e1P6` | ``e1P6` double NULL DEFAULT '0'` |
| `e1P7` | ``e1P7` double NULL DEFAULT '0'` |
| `e1P8` | ``e1P8` double NULL DEFAULT '0'` |
| `e1P9` | ``e1P9` double NULL DEFAULT '0'` |
| `e1P10` | ``e1P10` double NULL DEFAULT '0'` |
| `e1P11` | ``e1P11` double NULL DEFAULT '0'` |
| `e1P12` | ``e1P12` double NULL DEFAULT '0'` |
| `p1` | ``p1` double NULL DEFAULT '0'` |
| `e2P1` | ``e2P1` double NULL DEFAULT '0'` |
| `e2P2` | ``e2P2` double NULL DEFAULT '0'` |
| `e2P3` | ``e2P3` double NULL DEFAULT '0'` |
| `e2P4` | ``e2P4` double NULL DEFAULT '0'` |
| `e2P5` | ``e2P5` double NULL DEFAULT '0'` |
| `e2P6` | ``e2P6` double NULL DEFAULT '0'` |
| `e2P7` | ``e2P7` double NULL DEFAULT '0'` |
| `e2P8` | ``e2P8` double NULL DEFAULT '0'` |
| `e2P9` | ``e2P9` double NULL DEFAULT '0'` |
| `e2P10` | ``e2P10` double NULL DEFAULT '0'` |
| `e2P11` | ``e2P11` double NULL DEFAULT '0'` |
| `e2P12` | ``e2P12` double NULL DEFAULT '0'` |
| `p2` | ``p2` double NULL DEFAULT '0'` |
| `e3P1` | ``e3P1` double NULL DEFAULT '0'` |
| `e3P2` | ``e3P2` double NULL DEFAULT '0'` |
| `e3P3` | ``e3P3` double NULL DEFAULT '0'` |
| `e3P4` | ``e3P4` double NULL DEFAULT '0'` |
| `e3P5` | ``e3P5` double NULL DEFAULT '0'` |
| `e3P6` | ``e3P6` double NULL DEFAULT '0'` |
| `e3P7` | ``e3P7` double NULL DEFAULT '0'` |
| `e3P8` | ``e3P8` double NULL DEFAULT '0'` |
| `e3P9` | ``e3P9` double NULL DEFAULT '0'` |
| `e3P10` | ``e3P10` double NULL DEFAULT '0'` |
| `e3P11` | ``e3P11` double NULL DEFAULT '0'` |
| `e3P12` | ``e3P12` double NULL DEFAULT '0'` |
| `p3` | ``p3` double NULL DEFAULT '0'` |
| `e4P1` | ``e4P1` double NULL DEFAULT '0'` |
| `e4P2` | ``e4P2` double NULL DEFAULT '0'` |
| `e4P3` | ``e4P3` double NULL DEFAULT '0'` |
| `e4P4` | ``e4P4` double NULL DEFAULT '0'` |
| `e4P5` | ``e4P5` double NULL DEFAULT '0'` |
| `e4P6` | ``e4P6` double NULL DEFAULT '0'` |
| `e4P7` | ``e4P7` double NULL DEFAULT '0'` |
| `e4P8` | ``e4P8` double NULL DEFAULT '0'` |
| `e4P9` | ``e4P9` double NULL DEFAULT '0'` |
| `e4P10` | ``e4P10` double NULL DEFAULT '0'` |
| `e4P11` | ``e4P11` double NULL DEFAULT '0'` |
| `e4P12` | ``e4P12` double NULL DEFAULT '0'` |
| `p4` | ``p4` double NULL DEFAULT '0'` |
| `e5P1` | ``e5P1` double NULL DEFAULT '0'` |
| `e5P2` | ``e5P2` double NULL DEFAULT '0'` |
| `e5P3` | ``e5P3` double NULL DEFAULT '0'` |
| `e5P4` | ``e5P4` double NULL DEFAULT '0'` |
| `e5P5` | ``e5P5` double NULL DEFAULT '0'` |
| `e5P6` | ``e5P6` double NULL DEFAULT '0'` |
| `e5P7` | ``e5P7` double NULL DEFAULT '0'` |
| `e5P8` | ``e5P8` double NULL DEFAULT '0'` |
| `e5P9` | ``e5P9` double NULL DEFAULT '0'` |
| `e5P10` | ``e5P10` double NULL DEFAULT '0'` |
| `e5P11` | ``e5P11` double NULL DEFAULT '0'` |
| `e5P12` | ``e5P12` double NULL DEFAULT '0'` |
| `p5` | ``p5` double NULL DEFAULT '0'` |
| `e6P1` | ``e6P1` double NULL DEFAULT '0'` |
| `e6P2` | ``e6P2` double NULL DEFAULT '0'` |
| `e6P3` | ``e6P3` double NULL DEFAULT '0'` |
| `e6P4` | ``e6P4` double NULL DEFAULT '0'` |
| `e6P5` | ``e6P5` double NULL DEFAULT '0'` |
| `e6P6` | ``e6P6` double NULL DEFAULT '0'` |
| `e6P7` | ``e6P7` double NULL DEFAULT '0'` |
| `e6P8` | ``e6P8` double NULL DEFAULT '0'` |
| `e6P9` | ``e6P9` double NULL DEFAULT '0'` |
| `e6P10` | ``e6P10` double NULL DEFAULT '0'` |
| `e6P11` | ``e6P11` double NULL DEFAULT '0'` |
| `e6P12` | ``e6P12` double NULL DEFAULT '0'` |
| `p6` | ``p6` double NULL DEFAULT '0'` |
| `e7P1` | ``e7P1` double NULL DEFAULT '0'` |
| `e7P2` | ``e7P2` double NULL DEFAULT '0'` |
| `e7P3` | ``e7P3` double NULL DEFAULT '0'` |
| `e7P4` | ``e7P4` double NULL DEFAULT '0'` |
| `e7P5` | ``e7P5` double NULL DEFAULT '0'` |
| `e7P6` | ``e7P6` double NULL DEFAULT '0'` |
| `e7P7` | ``e7P7` double NULL DEFAULT '0'` |
| `e7P8` | ``e7P8` double NULL DEFAULT '0'` |
| `e7P9` | ``e7P9` double NULL DEFAULT '0'` |
| `e7P10` | ``e7P10` double NULL DEFAULT '0'` |
| `e7P11` | ``e7P11` double NULL DEFAULT '0'` |
| `e7P12` | ``e7P12` double NULL DEFAULT '0'` |
| `p7` | ``p7` double NULL DEFAULT '0'` |
| `e8P1` | ``e8P1` double NULL DEFAULT '0'` |
| `e8P2` | ``e8P2` double NULL DEFAULT '0'` |
| `e8P3` | ``e8P3` double NULL DEFAULT '0'` |
| `e8P4` | ``e8P4` double NULL DEFAULT '0'` |
| `e8P5` | ``e8P5` double NULL DEFAULT '0'` |
| `e8P6` | ``e8P6` double NULL DEFAULT '0'` |
| `e8P7` | ``e8P7` double NULL DEFAULT '0'` |
| `e8P8` | ``e8P8` double NULL DEFAULT '0'` |
| `e8P9` | ``e8P9` double NULL DEFAULT '0'` |
| `e8P10` | ``e8P10` double NULL DEFAULT '0'` |
| `e8P11` | ``e8P11` double NULL DEFAULT '0'` |
| `e8P12` | ``e8P12` double NULL DEFAULT '0'` |
| `p8` | ``p8` double NULL DEFAULT '0'` |
| `e9P1` | ``e9P1` double NULL DEFAULT '0'` |
| `e9P2` | ``e9P2` double NULL DEFAULT '0'` |
| `e9P3` | ``e9P3` double NULL DEFAULT '0'` |
| `e9P4` | ``e9P4` double NULL DEFAULT '0'` |
| `e9P5` | ``e9P5` double NULL DEFAULT '0'` |
| `e9P6` | ``e9P6` double NULL DEFAULT '0'` |
| `e9P7` | ``e9P7` double NULL DEFAULT '0'` |
| `e9P8` | ``e9P8` double NULL DEFAULT '0'` |
| `e9P9` | ``e9P9` double NULL DEFAULT '0'` |
| `e9P10` | ``e9P10` double NULL DEFAULT '0'` |
| `e9P11` | ``e9P11` double NULL DEFAULT '0'` |
| `e9P12` | ``e9P12` double NULL DEFAULT '0'` |
| `p9` | ``p9` double NULL DEFAULT '0'` |
| `e10P1` | ``e10P1` double NULL DEFAULT '0'` |
| `e10P2` | ``e10P2` double NULL DEFAULT '0'` |
| `e10P3` | ``e10P3` double NULL DEFAULT '0'` |
| `e10P4` | ``e10P4` double NULL DEFAULT '0'` |
| `e10P5` | ``e10P5` double NULL DEFAULT '0'` |
| `e10P6` | ``e10P6` double NULL DEFAULT '0'` |
| `e10P7` | ``e10P7` double NULL DEFAULT '0'` |
| `e10P8` | ``e10P8` double NULL DEFAULT '0'` |
| `e10P9` | ``e10P9` double NULL DEFAULT '0'` |
| `e10P10` | ``e10P10` double NULL DEFAULT '0'` |
| `e10P11` | ``e10P11` double NULL DEFAULT '0'` |
| `e10P12` | ``e10P12` double NULL DEFAULT '0'` |
| `p10` | ``p10` double NULL DEFAULT '0'` |

## tempprogressreportmultipleexams

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `studid` | ``studid` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '0'` |
| `name` | ``name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '1'` |
| `fathername` | ``fathername` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '2'` |
| `course` | ``course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '3'` |
| `section` | ``section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '4'` |
| `admnno` | ``admnno` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '5'` |
| `dob` | ``dob` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL COMMENT '6'` |
| `mobile` | ``mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar1` | ``maxmar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark1` | ``gainmark1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar2` | ``maxmar2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark2` | ``gainmark2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar3` | ``maxmar3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark3` | ``gainmark3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar4` | ``maxmar4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark4` | ``gainmark4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar5` | ``maxmar5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark5` | ``gainmark5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar6` | ``maxmar6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark6` | ``gainmark6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar7` | ``maxmar7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark7` | ``gainmark7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar8` | ``maxmar8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark8` | ``gainmark8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar9` | ``maxmar9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark9` | ``gainmark9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar10` | ``maxmar10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark10` | ``gainmark10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar11` | ``maxmar11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark11` | ``gainmark11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmar12` | ``maxmar12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmark12` | ``gainmark12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TotalText` | ``TotalText` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `gainmartot` | ``gainmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `maxmartot` | ``maxmartot` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `grade` | ``grade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `percentage` | ``percentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `result` | ``result` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `marksinwords` | ``marksinwords` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan` | ``jan` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb` | ``feb` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar` | ``mar` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr` | ``apr` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may` | ``may` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun` | ``jun` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul` | ``jul` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug` | ``aug` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep` | ``sep` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct` | ``oct` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov` | ``nov` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec` | ``dec` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalworkingdays` | ``totalworkingdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jan1` | ``jan1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `feb1` | ``feb1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `mar1` | ``mar1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `apr1` | ``apr1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `may1` | ``may1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jun1` | ``jun1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `jul1` | ``jul1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `aug1` | ``aug1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `sep1` | ``sep1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `oct1` | ``oct1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `nov1` | ``nov1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `dec1` | ``dec1` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalpresentdays` | ``totalpresentdays` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancepercentage` | ``attendancepercentage` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `attendancegrade` | ``attendancegrade` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `totalfee` | ``totalfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `paidfee` | ``paidfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `remainingfee` | ``remainingfee` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef1` | ``ef1` longblob NULL DEFAULT NULL` |
| `ef2` | ``ef2` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef3` | ``ef3` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef4` | ``ef4` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef5` | ``ef5` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef6` | ``ef6` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef7` | ``ef7` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef8` | ``ef8` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef9` | ``ef9` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef10` | ``ef10` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef11` | ``ef11` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `ef12` | ``ef12` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `chr1` | ``chr1` double NULL DEFAULT NULL` |
| `chr2` | ``chr2` double NULL DEFAULT NULL` |
| `chr3` | ``chr3` double NULL DEFAULT NULL` |
| `chr4` | ``chr4` double NULL DEFAULT NULL` |
| `chr5` | ``chr5` double NULL DEFAULT NULL` |
| `chr6` | ``chr6` double NULL DEFAULT NULL` |
| `chr7` | ``chr7` double NULL DEFAULT NULL` |
| `chr8` | ``chr8` double NULL DEFAULT NULL` |
| `chr9` | ``chr9` double NULL DEFAULT NULL` |
| `chr10` | ``chr10` double NULL DEFAULT NULL` |
| `chr11` | ``chr11` double NULL DEFAULT NULL` |
| `chr12` | ``chr12` double NULL DEFAULT NULL` |
| `schoolname` | ``schoolname` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr1` | ``schooladdr1` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `schooladdr2` | ``schooladdr2` varchar(500) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## temptable1

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col1` | ``Col1` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col2` | ``Col2` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col3` | ``Col3` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col4` | ``Col4` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col5` | ``Col5` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col6` | ``Col6` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col7` | ``Col7` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col8` | ``Col8` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col9` | ``Col9` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col10` | ``Col10` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col11` | ``Col11` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col12` | ``Col12` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col13` | ``Col13` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col14` | ``Col14` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col15` | ``Col15` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col16` | ``Col16` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col17` | ``Col17` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col18` | ``Col18` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col19` | ``Col19` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col20` | ``Col20` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col21` | ``Col21` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col22` | ``Col22` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col23` | ``Col23` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col24` | ``Col24` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col25` | ``Col25` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col26` | ``Col26` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col27` | ``Col27` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col28` | ``Col28` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col29` | ``Col29` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col30` | ``Col30` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col31` | ``Col31` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Col32` | ``Col32` varchar(100) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## totalperiods

**Create Table**
```sql
CREATE TABLE `totalperiods` (
  `id` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |

## transport_routeno

**Create Table**
```sql
CREATE TABLE `transport_routeno` (
  `Route` varchar(45) NOT NULL,
  PRIMARY KEY (`Route`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Route` | ``Route` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## transport_stoppings

**Create Table**
```sql
CREATE TABLE `transport_stoppings` (
  `ID` int NOT NULL,
  `RouteNo` varchar(45) DEFAULT NULL,
  `Stop` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `RouteNo` | ``RouteNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Stop` | ``Stop` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## transport_transport

**Create Table**
```sql
CREATE TABLE `transport_transport` (
  `Stud_ID` varchar(45) NOT NULL,
  `InRouteNo` varchar(45) DEFAULT NULL,
  `InStop` varchar(45) DEFAULT NULL,
  `OutRouteNo` varchar(45) DEFAULT NULL,
  `OutStop` varchar(45) DEFAULT NULL,
  PRIMARY KEY (`Stud_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `Stud_ID` | ``Stud_ID` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `InRouteNo` | ``InRouteNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `InStop` | ``InStop` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutRouteNo` | ``OutRouteNo` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `OutStop` | ``OutStop` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## transport_vehicledetails

**Create Table**
```sql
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
  PRIMARY KEY (`VIN`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `VIN` | ``VIN` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Model` | ``Model` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Model_Year` | ``Model_Year` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Make` | ``Make` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Odometer` | ``Odometer` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Color` | ``Color` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Type` | ``Type` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Plate_tag` | ``Plate_tag` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Renewal` | ``Renewal` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Company` | ``Company` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Account` | ``Account` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Premium` | ``Premium` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Due` | ``Due` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Engine` | ``Engine` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Transmission` | ``Transmission` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `TeirSize` | ``TeirSize` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Current_Driver` | ``Current_Driver` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Notes` | ``Notes` varchar(105) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## transportdrivers

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `First_Name` | ``First_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Last_Name` | ``Last_Name` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Home_phone` | ``Home_phone` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Mobile` | ``Mobile` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Address` | ``Address` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `City_State` | ``City_State` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Zip` | ``Zip` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Hire_Date` | ``Hire_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Emergency_contacts` | ``Emergency_contacts` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Licence_Number` | ``Licence_Number` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Licencse_Expires` | ``Licencse_Expires` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Certifications` | ``Certifications` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Remarks` | ``Remarks` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## transportfuellogs

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `id` | ``id` int NOT NULL` |
| `VIN` | ``VIN` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Fill_up_Date` | ``Fill_up_Date` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Gallons` | ``Gallons` double NULL DEFAULT NULL` |
| `Total_Cost` | ``Total_Cost` double NULL DEFAULT NULL` |
| `Starting_odometer` | ``Starting_odometer` double NULL DEFAULT NULL` |
| `Ending_Odometer` | ``Ending_Odometer` double NULL DEFAULT NULL` |
| `Notes` | ``Notes` varchar(145) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## userlogs

**Create Table**
```sql
CREATE TABLE `userlogs` (
  `idUserLogs` int NOT NULL,
  `UserID` varchar(45) DEFAULT NULL,
  `Logintime` varchar(45) DEFAULT NULL,
  `Ipaddress` varchar(75) DEFAULT NULL,
  PRIMARY KEY (`idUserLogs`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `idUserLogs` | ``idUserLogs` int NOT NULL` |
| `UserID` | ``UserID` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Logintime` | ``Logintime` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Ipaddress` | ``Ipaddress` varchar(75) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |

## userroles

**Create Table**
```sql
CREATE TABLE `userroles` (
  `ID` int NOT NULL,
  `UserName` varchar(45) DEFAULT NULL,
  `Role` varchar(45) DEFAULT NULL,
  `Allow` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `UserName` | ``UserName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Role` | ``Role` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Allow` | ``Allow` tinyint(1) NULL DEFAULT NULL` |

## userroleslist

**Create Table**
```sql
CREATE TABLE `userroleslist` (
  `UserRolesList` varchar(45) NOT NULL,
  PRIMARY KEY (`UserRolesList`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `UserRolesList` | ``UserRolesList` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## users

**Create Table**
```sql
CREATE TABLE `users` (
  `UserName` varchar(45) NOT NULL,
  `Password` varchar(45) NOT NULL,
  PRIMARY KEY (`UserName`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `UserName` | ``UserName` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |
| `Password` | ``Password` varchar(45) COLLATE latin1_swedish_ci NOT NULL` |

## usersattendance

**Create Table**
```sql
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1
```

**Columns**

| Column | Definition |
|---|---|
| `ID` | ``ID` int NOT NULL` |
| `UserName` | ``UserName` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Course` | ``Course` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `Section` | ``Section` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `I` | ``I` tinyint(1) NULL DEFAULT NULL` |
| `II` | ``II` tinyint(1) NULL DEFAULT NULL` |
| `III` | ``III` tinyint(1) NULL DEFAULT NULL` |
| `IV` | ``IV` tinyint(1) NULL DEFAULT NULL` |
| `V` | ``V` tinyint(1) NULL DEFAULT NULL` |
| `VI` | ``VI` tinyint(1) NULL DEFAULT NULL` |
| `VII` | ``VII` tinyint(1) NULL DEFAULT NULL` |
| `VIII` | ``VIII` tinyint(1) NULL DEFAULT NULL` |
| `IX` | ``IX` tinyint(1) NULL DEFAULT NULL` |
| `X` | ``X` tinyint(1) NULL DEFAULT NULL` |
| `XI` | ``XI` tinyint(1) NULL DEFAULT NULL` |
| `XII` | ``XII` tinyint(1) NULL DEFAULT NULL` |
| `Semester` | ``Semester` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
| `AcademicYear` | ``AcademicYear` varchar(45) COLLATE latin1_swedish_ci NULL DEFAULT NULL` |
