-- Apply per approved signup tenant. This creates the tracking ledger, not sample records.
CREATE TABLE IF NOT EXISTS school_sample_data (
 id INT PRIMARY KEY, state VARCHAR(20) NOT NULL DEFAULT 'offered',
 batch VARCHAR(40) NOT NULL DEFAULT '', version VARCHAR(40) NOT NULL DEFAULT '',
 manifest LONGTEXT, actor VARCHAR(180) NOT NULL DEFAULT '',
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO school_sample_data(id) VALUES(1);
