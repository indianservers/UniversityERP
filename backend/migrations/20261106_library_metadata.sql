-- Run after 20261106_hostel_library.sql for each tenant. Rerunnable MySQL migration.
SET @lib_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='library_v2_titles' AND column_name='publication_year'), 'SELECT 1', 'ALTER TABLE library_v2_titles ADD COLUMN publication_year INT NULL');
PREPARE lib_stmt FROM @lib_sql;
EXECUTE lib_stmt;
DEALLOCATE PREPARE lib_stmt;
SET @lib_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='library_v2_titles' AND column_name='volume'), 'SELECT 1', 'ALTER TABLE library_v2_titles ADD COLUMN volume VARCHAR(80) NOT NULL DEFAULT ''''');
PREPARE lib_stmt FROM @lib_sql;
EXECUTE lib_stmt;
DEALLOCATE PREPARE lib_stmt;
SET @lib_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='library_v2_titles' AND column_name='language'), 'SELECT 1', 'ALTER TABLE library_v2_titles ADD COLUMN language VARCHAR(80) NOT NULL DEFAULT ''''');
PREPARE lib_stmt FROM @lib_sql;
EXECUTE lib_stmt;
DEALLOCATE PREPARE lib_stmt;
SET @lib_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='library_v2_titles' AND column_name='pages'), 'SELECT 1', 'ALTER TABLE library_v2_titles ADD COLUMN pages INT NULL');
PREPARE lib_stmt FROM @lib_sql;
EXECUTE lib_stmt;
DEALLOCATE PREPARE lib_stmt;
