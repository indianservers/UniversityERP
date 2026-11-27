-- Additive COE object-storage metadata for encrypted answer-sheet blobs.
-- Run per tenant during the normal schema provisioning/repair window.
-- The existing pdf columns remain the encrypted database recovery copy.

ALTER TABLE coe_scripts
    ADD COLUMN IF NOT EXISTS storage_backend VARCHAR(16) NULL,
    ADD COLUMN IF NOT EXISTS storage_key VARCHAR(512) NULL,
    ADD COLUMN IF NOT EXISTS storage_etag VARCHAR(255) NULL;

ALTER TABLE coe_script_versions
    ADD COLUMN IF NOT EXISTS storage_backend VARCHAR(16) NULL,
    ADD COLUMN IF NOT EXISTS storage_key VARCHAR(512) NULL,
    ADD COLUMN IF NOT EXISTS storage_etag VARCHAR(255) NULL;

