using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class TransferCertificateSchema
{
    internal static async Task EnsureAsync(MySqlConnection db)
    {
        const string name = "SHA2(CONCAT(DATABASE(), '/transfer-certificate-schema'), 256)";
        using var acquire = LocalQuery.Command(db, $"SELECT GET_LOCK({name}, 5)");
        if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
            throw new InvalidOperationException("Transfer Certificate setup is busy. Try again.");
        try
        {
            foreach (string statement in Tables)
                await ExecuteAsync(statement).ConfigureAwait(false);

            var columns = await LocalQuery.ReadAsync(db, "SHOW COLUMNS FROM transfer_certificate_records").ConfigureAwait(false);
            var existing = columns.Rows.Cast<System.Data.DataRow>().Select(row => LocalQuery.Text(row, "Field"))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var (column, definition) in RecordExtensions)
                if (!existing.Contains(column))
                    await ExecuteAsync($"ALTER TABLE transfer_certificate_records ADD COLUMN {definition}").ConfigureAwait(false);
            if (!await LocalQuery.HasColumnAsync(db, "transfer_certificate_settings", "defaults_json").ConfigureAwait(false))
                await ExecuteAsync("ALTER TABLE transfer_certificate_settings ADD COLUMN defaults_json LONGTEXT").ConfigureAwait(false);
            if (!await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false))
                await ExecuteAsync("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0").ConfigureAwait(false);
            await ExecuteAsync("""
                INSERT IGNORE INTO transfer_certificate_settings (id, id_format, block_fee_dues, auto_deactivate_student)
                VALUES (1, 'TC-{year}-{seq:05d}', 0, 0)
                """).ConfigureAwait(false);
        }
        finally
        {
            await ExecuteAsync($"DO RELEASE_LOCK({name})").ConfigureAwait(false);
        }

        async Task ExecuteAsync(string sql)
        {
            using var command = LocalQuery.Command(db, sql);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    private static readonly string[] Tables =
    [
        """
        CREATE TABLE IF NOT EXISTS transfer_certificate_records (
            certificate_id VARCHAR(80) NOT NULL,
            stud_id VARCHAR(45) NOT NULL,
            stud_name VARCHAR(180) DEFAULT NULL,
            admn_no VARCHAR(60) DEFAULT NULL,
            course VARCHAR(60) DEFAULT NULL,
            section VARCHAR(30) DEFAULT NULL,
            gender VARCHAR(30) DEFAULT NULL,
            father_name VARCHAR(180) DEFAULT NULL,
            mother_name VARCHAR(180) DEFAULT NULL,
            nationality VARCHAR(80) DEFAULT NULL,
            religion VARCHAR(80) DEFAULT NULL,
            caste_category VARCHAR(120) DEFAULT NULL,
            dob VARCHAR(45) DEFAULT NULL,
            doj VARCHAR(45) DEFAULT NULL,
            academic_year VARCHAR(45) DEFAULT NULL,
            class_joined VARCHAR(80) DEFAULT NULL,
            class_left VARCHAR(80) DEFAULT NULL,
            date_of_leaving VARCHAR(45) DEFAULT NULL,
            tc_application_date VARCHAR(45) DEFAULT NULL,
            issue_date VARCHAR(45) DEFAULT NULL,
            reason_for_leaving VARCHAR(255) DEFAULT NULL,
            qualified_for_promotion VARCHAR(80) DEFAULT 'YES',
            fees_paid VARCHAR(80) DEFAULT 'YES',
            conduct VARCHAR(120) DEFAULT 'Satisfactory',
            subjects VARCHAR(255) DEFAULT NULL,
            attendance VARCHAR(120) DEFAULT NULL,
            abilities VARCHAR(255) DEFAULT NULL,
            is_duplicate TINYINT(1) DEFAULT 0,
            original_certificate_id VARCHAR(80) DEFAULT NULL,
            college_name_place VARCHAR(255) DEFAULT NULL,
            parent_guardian_mother_name VARCHAR(255) DEFAULT NULL,
            mother_tongue VARCHAR(120) DEFAULT NULL,
            medium_instruction VARCHAR(120) DEFAULT NULL,
            languages_part1 VARCHAR(255) DEFAULT NULL,
            languages_part2 VARCHAR(255) DEFAULT NULL,
            optional_part3 VARCHAR(255) DEFAULT NULL,
            first_admitted_class_year VARCHAR(255) DEFAULT NULL,
            qualified_study_next_class VARCHAR(255) DEFAULT NULL,
            eligible_university_course VARCHAR(255) DEFAULT NULL,
            scholarship VARCHAR(80) DEFAULT NULL,
            scholarship_details VARCHAR(255) DEFAULT NULL,
            concession VARCHAR(80) DEFAULT NULL,
            concession_details VARCHAR(255) DEFAULT NULL,
            identification_mark_1 VARCHAR(255) DEFAULT NULL,
            identification_mark_2 VARCHAR(255) DEFAULT NULL,
            checked_by VARCHAR(120) DEFAULT NULL,
            principal_label VARCHAR(180) DEFAULT NULL,
            note_text TEXT,
            print_options_json LONGTEXT,
            remarks TEXT,
            status VARCHAR(30) DEFAULT 'issued',
            duplicate_reason VARCHAR(255) DEFAULT NULL,
            correction_note TEXT,
            collected_by VARCHAR(180) DEFAULT NULL,
            collected_mobile VARCHAR(45) DEFAULT NULL,
            collected_relation VARCHAR(80) DEFAULT NULL,
            attachment_name VARCHAR(255) DEFAULT NULL,
            attachment_note TEXT,
            cancelled_by VARCHAR(120) DEFAULT NULL,
            cancelled_at DATETIME DEFAULT NULL,
            cancel_reason VARCHAR(255) DEFAULT NULL,
            print_count INT DEFAULT 0,
            last_printed_at DATETIME DEFAULT NULL,
            issued_by VARCHAR(120) DEFAULT NULL,
            issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (certificate_id),
            KEY idx_tc_student (stud_id),
            KEY idx_tc_status (status),
            KEY idx_tc_issue_date (issue_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """,
        """
        CREATE TABLE IF NOT EXISTS transfer_certificate_print_log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            certificate_id VARCHAR(80) NOT NULL,
            stud_id VARCHAR(45) DEFAULT NULL,
            copy_type VARCHAR(40) DEFAULT NULL,
            reason VARCHAR(255) DEFAULT NULL,
            printed_by VARCHAR(120) DEFAULT NULL,
            printed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_tc_print_cert (certificate_id),
            KEY idx_tc_print_student (stud_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """,
        """
        CREATE TABLE IF NOT EXISTS transfer_certificate_settings (
            id INT PRIMARY KEY DEFAULT 1,
            id_format VARCHAR(120) NOT NULL DEFAULT 'TC-{year}-{seq:05d}',
            block_fee_dues TINYINT(1) DEFAULT 0,
            auto_deactivate_student TINYINT(1) DEFAULT 0,
            updated_by VARCHAR(120) DEFAULT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """,
        """
        CREATE TABLE IF NOT EXISTS transfer_certificate_history (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY, certificate_id VARCHAR(80) NOT NULL,
                    action VARCHAR(30) NOT NULL, reason TEXT, changed_by VARCHAR(120),
                    changes_json LONGTEXT, snapshot_json LONGTEXT,
                    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    KEY idx_tc_history (certificate_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """,
        """
        CREATE TABLE IF NOT EXISTS transfer_certificate_batches (
                    batch_id VARCHAR(80) PRIMARY KEY, payload_hash VARCHAR(64) NOT NULL,
                    result_json LONGTEXT, created_by VARCHAR(120),
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """,
        """
        CREATE TABLE IF NOT EXISTS student_certificate_log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            certificate_id VARCHAR(80) NOT NULL UNIQUE,
            stud_id VARCHAR(45) NOT NULL,
            stud_name VARCHAR(180) DEFAULT NULL,
            course VARCHAR(60) DEFAULT NULL,
            section VARCHAR(30) DEFAULT NULL,
            admn_no VARCHAR(60) DEFAULT NULL,
            father_name VARCHAR(180) DEFAULT NULL,
            certificate_type VARCHAR(40) NOT NULL,
            academic_year VARCHAR(45) DEFAULT NULL,
            reason VARCHAR(255) DEFAULT NULL,
            conduct VARCHAR(80) DEFAULT NULL,
            remarks TEXT,
            issued_to VARCHAR(180) DEFAULT NULL,
            issued_by VARCHAR(120) DEFAULT NULL,
            issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(30) NOT NULL DEFAULT 'issued',
            KEY idx_student_certificate_log_student (stud_id, certificate_type),
            KEY idx_student_certificate_log_cert (certificate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """
    ];

    private static readonly (string Column, string Definition)[] RecordExtensions =
    [
        ("gender", "gender VARCHAR(30) DEFAULT NULL"),
        ("father_name", "father_name VARCHAR(180) DEFAULT NULL"),
        ("mother_name", "mother_name VARCHAR(180) DEFAULT NULL"),
        ("nationality", "nationality VARCHAR(80) DEFAULT NULL"),
        ("religion", "religion VARCHAR(80) DEFAULT NULL"),
        ("caste_category", "caste_category VARCHAR(120) DEFAULT NULL"),
        ("dob", "dob VARCHAR(45) DEFAULT NULL"),
        ("doj", "doj VARCHAR(45) DEFAULT NULL"),
        ("academic_year", "academic_year VARCHAR(45) DEFAULT NULL"),
        ("class_joined", "class_joined VARCHAR(80) DEFAULT NULL"),
        ("class_left", "class_left VARCHAR(80) DEFAULT NULL"),
        ("date_of_leaving", "date_of_leaving VARCHAR(45) DEFAULT NULL"),
        ("tc_application_date", "tc_application_date VARCHAR(45) DEFAULT NULL"),
        ("reason_for_leaving", "reason_for_leaving VARCHAR(255) DEFAULT NULL"),
        ("qualified_for_promotion", "qualified_for_promotion VARCHAR(80) DEFAULT 'YES'"),
        ("fees_paid", "fees_paid VARCHAR(80) DEFAULT 'YES'"),
        ("conduct", "conduct VARCHAR(120) DEFAULT 'Satisfactory'"),
        ("subjects", "subjects VARCHAR(255) DEFAULT NULL"),
        ("attendance", "attendance VARCHAR(120) DEFAULT NULL"),
        ("abilities", "abilities VARCHAR(255) DEFAULT NULL"),
        ("remarks", "remarks TEXT"),
        ("issued_by", "issued_by VARCHAR(120) DEFAULT NULL"),
        ("updated_at", "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"),
        ("batch_id", "batch_id VARCHAR(80) DEFAULT NULL"),
        ("guardian_name", "guardian_name VARCHAR(180) DEFAULT NULL"),
        ("dob_words", "dob_words VARCHAR(255) DEFAULT NULL"),
        ("nationality_religion", "nationality_religion VARCHAR(255) DEFAULT NULL"),
        ("original_certificate_id", "original_certificate_id VARCHAR(80) DEFAULT NULL"),
        ("college_name_place", "college_name_place VARCHAR(255) DEFAULT NULL"),
        ("parent_guardian_mother_name", "parent_guardian_mother_name VARCHAR(255) DEFAULT NULL"),
        ("mother_tongue", "mother_tongue VARCHAR(120) DEFAULT NULL"),
        ("medium_instruction", "medium_instruction VARCHAR(120) DEFAULT NULL"),
        ("languages_part1", "languages_part1 VARCHAR(255) DEFAULT NULL"),
        ("languages_part2", "languages_part2 VARCHAR(255) DEFAULT NULL"),
        ("optional_part3", "optional_part3 VARCHAR(255) DEFAULT NULL"),
        ("first_admitted_class_year", "first_admitted_class_year VARCHAR(255) DEFAULT NULL"),
        ("qualified_study_next_class", "qualified_study_next_class VARCHAR(255) DEFAULT NULL"),
        ("eligible_university_course", "eligible_university_course VARCHAR(255) DEFAULT NULL"),
        ("scholarship", "scholarship VARCHAR(80) DEFAULT NULL"),
        ("scholarship_details", "scholarship_details VARCHAR(255) DEFAULT NULL"),
        ("concession", "concession VARCHAR(80) DEFAULT NULL"),
        ("concession_details", "concession_details VARCHAR(255) DEFAULT NULL"),
        ("identification_mark_1", "identification_mark_1 VARCHAR(255) DEFAULT NULL"),
        ("identification_mark_2", "identification_mark_2 VARCHAR(255) DEFAULT NULL"),
        ("checked_by", "checked_by VARCHAR(120) DEFAULT NULL"),
        ("principal_label", "principal_label VARCHAR(180) DEFAULT NULL"),
        ("note_text", "note_text TEXT"),
        ("print_options_json", "print_options_json LONGTEXT"),
        ("duplicate_reason", "duplicate_reason VARCHAR(255) DEFAULT NULL"),
        ("correction_note", "correction_note TEXT"),
        ("collected_by", "collected_by VARCHAR(180) DEFAULT NULL"),
        ("collected_mobile", "collected_mobile VARCHAR(45) DEFAULT NULL"),
        ("collected_relation", "collected_relation VARCHAR(80) DEFAULT NULL"),
        ("attachment_name", "attachment_name VARCHAR(255) DEFAULT NULL"),
        ("attachment_note", "attachment_note TEXT"),
        ("cancelled_by", "cancelled_by VARCHAR(120) DEFAULT NULL"),
        ("cancelled_at", "cancelled_at DATETIME DEFAULT NULL"),
        ("cancel_reason", "cancel_reason VARCHAR(255) DEFAULT NULL"),
        ("print_count", "print_count INT DEFAULT 0"),
        ("last_printed_at", "last_printed_at DATETIME DEFAULT NULL")
    ];
}
