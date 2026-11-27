CREATE TABLE IF NOT EXISTS `assignment_tracker_master` (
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1;

CREATE TABLE IF NOT EXISTS `assignment_tracker_students` (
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
) ENGINE=InnoDB DEFAULT CHARSET=latin1;
