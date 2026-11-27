-- Face attendance multi-device sync schema
-- Apply this alongside the existing face attendance tables.

CREATE TABLE IF NOT EXISTS face_attendance_users (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    student_id          VARCHAR(45) NOT NULL,
    student_name        VARCHAR(150) NOT NULL DEFAULT '',
    face_embeddings      LONGTEXT NOT NULL,
    embedding_length     INT NOT NULL DEFAULT 0,
    face_hash            VARCHAR(128) NOT NULL DEFAULT '',
    source_device_id     VARCHAR(100) NOT NULL DEFAULT '',
    source_device_name   VARCHAR(150) NOT NULL DEFAULT '',
    sync_token           VARCHAR(120) NOT NULL DEFAULT '',
    payload_json         LONGTEXT,
    first_synced_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_synced_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_face_attendance_user_student (student_id),
    KEY idx_face_attendance_user_name (student_name),
    KEY idx_face_attendance_user_hash (face_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Existing face_attendance_records uses event_key as the dedupe key.
-- When the mobile app sends event_id, the API stores it directly as event_key.
