-- Run once per school DB through the existing maintenance process.
CREATE TABLE IF NOT EXISTS whatsapp_onboarding (
    state_hash CHAR(64) PRIMARY KEY,
    scope_hash CHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    consumed TINYINT NOT NULL DEFAULT 0,
    INDEX whatsapp_signup_scope (scope_hash, expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS whatsapp_delivery_events (
    event_hash CHAR(64) PRIMARY KEY,
    message_id VARCHAR(255) NOT NULL,
    status VARCHAR(30) NOT NULL,
    received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX whatsapp_delivery_message (message_id)
) ENGINE=InnoDB;
