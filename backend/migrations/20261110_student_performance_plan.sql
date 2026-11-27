-- Additive extension of the existing workflow service, not a separate task system.
-- Apply once using company schema maintenance/provisioning credentials.
-- Runtime bootstrap also checks for this column through database._ensure_columns.
ALTER TABLE faculty_hrm_tasks
    ADD COLUMN PerformancePlanJSON MEDIUMTEXT CHARACTER SET utf8mb4 NULL;
