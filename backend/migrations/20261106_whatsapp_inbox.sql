CREATE TABLE IF NOT EXISTS wa_conversations (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 phone VARCHAR(20) NOT NULL UNIQUE,
 display_name VARCHAR(255) NOT NULL DEFAULT '',
 last_message_at DATETIME NULL,
 last_inbound_at DATETIME NULL,
 is_local_test TINYINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS wa_conversation_students (
 conversation_id BIGINT NOT NULL,
 stud_id VARCHAR(50) NOT NULL,
 PRIMARY KEY(conversation_id,stud_id), INDEX(stud_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS wa_inbox_messages (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 conversation_id BIGINT NOT NULL,
 provider_message_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
 client_request_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
 direction VARCHAR(12) NOT NULL,
 body TEXT NOT NULL,
 message_type VARCHAR(30) NOT NULL DEFAULT 'text',
 media_id VARCHAR(128) NOT NULL DEFAULT '',
 media_mime VARCHAR(120) NOT NULL DEFAULT '',
 media_filename VARCHAR(255) NOT NULL DEFAULT '',
 media_sha256 VARCHAR(128) NOT NULL DEFAULT '',
 media_content MEDIUMBLOB NULL,
 reply_to_id VARCHAR(255) NOT NULL DEFAULT '',
 status VARCHAR(30) NOT NULL DEFAULT 'received',
 actor_username VARCHAR(100) NOT NULL DEFAULT '',
 error_message VARCHAR(500) NOT NULL DEFAULT '',
 created_at DATETIME NOT NULL,
 INDEX wa_inbox_thread(conversation_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS wa_conversation_reads (
 conversation_id BIGINT NOT NULL,
 username VARCHAR(100) NOT NULL,
 last_read_id BIGINT NOT NULL DEFAULT 0,
 PRIMARY KEY(conversation_id,username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
