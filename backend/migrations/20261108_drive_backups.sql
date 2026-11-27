-- Additive, per-school backup job history. No existing data is modified.
CREATE TABLE IF NOT EXISTS drive_school_backups (
 id CHAR(32) PRIMARY KEY, scope CHAR(64) NOT NULL, actor VARCHAR(120) NOT NULL,
 status VARCHAR(20) NOT NULL, message VARCHAR(240) NOT NULL DEFAULT '',
 drive_file_id VARCHAR(128) NOT NULL DEFAULT '', sha256 CHAR(64) NOT NULL DEFAULT '',
 size_bytes BIGINT NOT NULL DEFAULT 0, table_count INT NOT NULL DEFAULT 0, row_count BIGINT NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 KEY school_jobs(scope,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
