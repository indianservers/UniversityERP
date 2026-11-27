-- Additive migration. Run once per tenant/branch database using migrate_drive_documents.py.
CREATE TABLE IF NOT EXISTS drive_document_connections (
 scope CHAR(64) PRIMARY KEY, account_id VARCHAR(255) NOT NULL DEFAULT '', account_email VARCHAR(255) NOT NULL DEFAULT '',
 refresh_token TEXT NULL, root_id VARCHAR(128) NOT NULL DEFAULT '', enabled BOOLEAN NOT NULL DEFAULT FALSE,
 max_bytes INT NOT NULL DEFAULT 26214400, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_oauth (
 state_hash CHAR(64) PRIMARY KEY, scope CHAR(64) NOT NULL, username VARCHAR(120) NOT NULL, session_hash CHAR(64) NOT NULL,
 verifier TEXT NOT NULL, expires_at BIGINT NOT NULL, used BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_identities (
 scope CHAR(64) NOT NULL, username VARCHAR(120) NOT NULL, student_id VARCHAR(120) NULL, staff_id VARCHAR(120) NULL,
 PRIMARY KEY(scope,username), UNIQUE KEY student_login(scope,student_id), UNIQUE KEY staff_login(scope,staff_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_assignments (
 scope CHAR(64) NOT NULL, username VARCHAR(120) NOT NULL, academic_year VARCHAR(120) NOT NULL,
 course VARCHAR(120) NOT NULL, section VARCHAR(120) NOT NULL, subject VARCHAR(120) NOT NULL,
 PRIMARY KEY(scope,username,academic_year,course,section,subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_records (
 id CHAR(32) PRIMARY KEY, scope CHAR(64) NOT NULL, logical_key CHAR(64) NOT NULL,
 category VARCHAR(40) NOT NULL, classification VARCHAR(20) NOT NULL, record_type VARCHAR(20) NOT NULL, record_id VARCHAR(120) NOT NULL,
 academic_year VARCHAR(120) NOT NULL DEFAULT '', admission_year VARCHAR(120) NOT NULL DEFAULT '',
 course VARCHAR(120) NOT NULL DEFAULT '', section VARCHAR(120) NOT NULL DEFAULT '', subject VARCHAR(120) NOT NULL DEFAULT '',
 circular_category VARCHAR(120) NOT NULL DEFAULT '', source_ref VARCHAR(180) NOT NULL DEFAULT '',
 current_version INT NOT NULL DEFAULT 0, state VARCHAR(20) NOT NULL DEFAULT 'draft',
 created_by VARCHAR(120) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, deleted_at TIMESTAMP NULL,
 UNIQUE KEY logical_document(scope,logical_key), KEY record_documents(scope,record_type,record_id), KEY category_documents(scope,category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_versions (
 document_id CHAR(32) NOT NULL, version INT NOT NULL, drive_file_id VARCHAR(128) NOT NULL,
 filename VARCHAR(220) NOT NULL, mime_type VARCHAR(150) NOT NULL, size_bytes BIGINT NOT NULL,
 sha256 CHAR(64) NOT NULL, md5 CHAR(32) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending',
 uploaded_bytes BIGINT NOT NULL DEFAULT 0, upload_session TEXT NULL, uploaded_by VARCHAR(120) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, published_at TIMESTAMP NULL, published_by VARCHAR(120) NULL,
 PRIMARY KEY(document_id,version), UNIQUE KEY drive_id(drive_file_id), FOREIGN KEY(document_id) REFERENCES drive_document_records(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_operations (
 scope CHAR(64) NOT NULL, operation_key CHAR(64) NOT NULL, request_hash CHAR(64) NOT NULL,
 document_id CHAR(32) NOT NULL, version INT NOT NULL, completed BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(scope,operation_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_folders (
 scope CHAR(64) NOT NULL, path_hash CHAR(64) NOT NULL, drive_id VARCHAR(128) NOT NULL, parent_id VARCHAR(128) NOT NULL,
 folder_name VARCHAR(220) NOT NULL, PRIMARY KEY(scope,path_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_releases (
 scope CHAR(64) NOT NULL, document_id CHAR(32) NOT NULL, version INT NOT NULL, student_id VARCHAR(120) NOT NULL,
 PRIMARY KEY(scope,document_id,version,student_id), KEY student_releases(scope,student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_grants (
 scope CHAR(64) NOT NULL, document_id CHAR(32) NOT NULL, username VARCHAR(120) NOT NULL, permission VARCHAR(20) NOT NULL,
 PRIMARY KEY(scope,document_id,username,permission)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS drive_document_audit (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, scope CHAR(64) NOT NULL, document_id CHAR(32) NOT NULL DEFAULT '', version INT NULL,
 actor VARCHAR(120) NOT NULL, action VARCHAR(40) NOT NULL, details TEXT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY audit_school(scope,created_at), KEY audit_document(scope,document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
