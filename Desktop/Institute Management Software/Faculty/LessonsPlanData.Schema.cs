using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class LessonsPlanData
{
    private static async Task EnsureAsync(MySqlConnection db)
    {
        foreach (var (table, sql) in new[]
        {
            ("lesson_plan_master", """
                CREATE TABLE IF NOT EXISTS lesson_plan_master (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                FacultyName VARCHAR(140) NULL,
                AcademicYear VARCHAR(45) NULL,
                LessonDate VARCHAR(20) NOT NULL,
                Course VARCHAR(45) NOT NULL,
                Section VARCHAR(45) NOT NULL,
                SubjectName VARCHAR(100) NOT NULL,
                ChapterName VARCHAR(160) NULL,
                Topic VARCHAR(200) NOT NULL,
                PeriodNo INT NULL,
                PlannedStartTime VARCHAR(15) NULL,
                PlannedEndTime VARCHAR(15) NULL,
                ActualStartTime DATETIME NULL,
                ActualEndTime DATETIME NULL,
                PlanStatus VARCHAR(30) NOT NULL DEFAULT 'planned',
                ExecutionStatus VARCHAR(30) NOT NULL DEFAULT 'pending',
                TeachingMethod VARCHAR(80) NULL,
                DeliveryMode VARCHAR(45) NULL,
                LearningObjective TEXT NULL,
                PlannedActivity TEXT NULL,
                TeachingAids VARCHAR(500) NULL,
                AssessmentMode VARCHAR(250) NULL,
                Homework TEXT NULL,
                CoveragePercent DOUBLE NOT NULL DEFAULT 0,
                Remarks TEXT NULL,
                NextAction VARCHAR(500) NULL,
                LastExecutionNote TEXT NULL,
                CreatedBy VARCHAR(60) NULL,
                UpdatedBy VARCHAR(60) NULL,
                CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_faculty_date (FacultyID, LessonDate),
                KEY idx_lesson_plan_class_date (Course, Section, LessonDate),
                KEY idx_lesson_plan_exec (ExecutionStatus),
                KEY idx_lesson_plan_subject (SubjectName)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """),
            ("lesson_plan_execution_log", """
                CREATE TABLE IF NOT EXISTS lesson_plan_execution_log (
                id INT NOT NULL AUTO_INCREMENT,
                LessonPlanID INT NOT NULL,
                ExecutionStatus VARCHAR(30) NOT NULL,
                CoveragePercent DOUBLE NULL,
                ProgressNote TEXT NULL,
                HomeworkSnapshot TEXT NULL,
                RemarksSnapshot TEXT NULL,
                NextActionSnapshot VARCHAR(500) NULL,
                UpdatedBy VARCHAR(60) NULL,
                LoggedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_execution_log_plan (LessonPlanID),
                KEY idx_lesson_plan_execution_log_status (ExecutionStatus),
                CONSTRAINT fk_lesson_plan_execution_log_plan
                    FOREIGN KEY (LessonPlanID) REFERENCES lesson_plan_master(id)
                    ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """)
        })
        {
            if (await LocalQuery.HasColumnAsync(db, table, "id").ConfigureAwait(false)) continue;
            using var create = LocalQuery.Command(db, sql);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        var additions = new (string Table, string Column, string Type)[]
        {
            ("lesson_plan_master", "ChapterName", "VARCHAR(160) NULL"),
            ("lesson_plan_master", "TeachingMethod", "VARCHAR(80) NULL"),
            ("lesson_plan_master", "DeliveryMode", "VARCHAR(45) NULL"),
            ("lesson_plan_master", "TeachingAids", "VARCHAR(500) NULL"),
            ("lesson_plan_master", "AssessmentMode", "VARCHAR(250) NULL"),
            ("lesson_plan_master", "CoveragePercent", "DOUBLE NOT NULL DEFAULT 0"),
            ("lesson_plan_master", "NextAction", "VARCHAR(500) NULL"),
            ("lesson_plan_master", "LastExecutionNote", "TEXT NULL"),
            ("lesson_plan_master", "ActualStartTime", "DATETIME NULL"),
            ("lesson_plan_master", "ActualEndTime", "DATETIME NULL"),
            ("lesson_plan_execution_log", "HomeworkSnapshot", "TEXT NULL"),
            ("lesson_plan_execution_log", "RemarksSnapshot", "TEXT NULL"),
            ("lesson_plan_execution_log", "NextActionSnapshot", "VARCHAR(500) NULL")
        };
        foreach (var (table, column, type) in additions)
        {
            if (await LocalQuery.HasColumnAsync(db, table, column).ConfigureAwait(false)) continue;
            using var add = LocalQuery.Command(db, $"ALTER TABLE {table} ADD COLUMN {column} {type}");
            try { await add.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySqlException error) when (error.Number == 1060) { }
        }
    }
}
