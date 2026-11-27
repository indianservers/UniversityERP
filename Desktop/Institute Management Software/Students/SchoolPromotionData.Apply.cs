using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed record PromotionDecision(string StudentId, string Decision, string TargetCourse,
    string TargetSection, string Reason, DateTime? LeavingDate);

internal static partial class SchoolPromotionData
{
    internal static Task<int> ApplyAsync(PromotionCohort cohort, PromotionDecision[] decisions) =>
        LocalQuery.RunAsync(async db =>
        {
            if (cohort.SourceYear == cohort.TargetYear)
                throw new InvalidOperationException("Choose two different academic years.");
            if (TryStartYear(cohort.SourceYear, out int source) && TryStartYear(cohort.TargetYear, out int target)
                && source >= target)
                throw new InvalidOperationException("The target academic year must follow the source year.");
            if (decisions.Length is < 1 or > 500)
                throw new InvalidOperationException("Select between 1 and 500 student decisions.");
            if (decisions.Select(row => row.StudentId).Distinct(StringComparer.Ordinal).Count() != decisions.Length)
                throw new InvalidOperationException("Each student can only have one decision in this batch.");

            await PrepareAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();

            MySqlCommand Command(string sql, params (string Name, object Value)[] values)
            {
                var command = LocalQuery.Command(db, sql, values);
                command.Transaction = transaction;
                return command;
            }

            async Task<object?> ScalarAsync(string sql, params (string Name, object Value)[] values)
            {
                using var command = Command(sql, values);
                return await command.ExecuteScalarAsync().ConfigureAwait(false);
            }

            async Task ExecuteAsync(string sql, params (string Name, object Value)[] values)
            {
                using var command = Command(sql, values);
                await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            var current = await ScalarAsync("SELECT AcademicYear FROM academicyear LIMIT 1 FOR UPDATE").ConfigureAwait(false);
            if (!Equals(current, cohort.TargetYear))
                throw new InvalidOperationException("Set the target academic year as current before applying promotion.");
            if (await ScalarAsync("SELECT 1 FROM academicyears WHERE AcademicYears=@source LIMIT 1",
                    ("source", cohort.SourceYear)).ConfigureAwait(false) == null)
                throw new InvalidOperationException("Select an existing source academic year.");

            foreach (var row in decisions.OrderBy(row => row.StudentId, StringComparer.Ordinal))
            {
                var eligible = await ScalarAsync("""
                    SELECT 1 FROM studfulldetails WHERE CAST(Stud_ID AS BINARY)=CAST(@id AS BINARY)
                    AND Course=@course AND Section=@section AND COALESCE(Deactive,0)=0 LIMIT 1 FOR UPDATE
                    """, ("id", row.StudentId), ("course", cohort.Course), ("section", cohort.Section)).ConfigureAwait(false);
                var processed = await ScalarAsync("""
                    SELECT 1 FROM school_student_promotions WHERE CAST(student_id AS BINARY)=CAST(@id AS BINARY)
                    AND (source_year=@source OR target_year=@target) LIMIT 1
                    """, ("id", row.StudentId), ("source", cohort.SourceYear), ("target", cohort.TargetYear)).ConfigureAwait(false);
                if (eligible == null || processed != null)
                    throw new InvalidOperationException($"{row.StudentId} is no longer eligible in this roster. Reload before applying.");

                if (row.Decision is not ("promote" or "retain" or "dropout" or "dismissed"))
                    throw new InvalidOperationException($"{row.StudentId}: choose a valid decision.");
                if (row.Decision == "promote")
                {
                    if (row.TargetCourse == cohort.Course || await ScalarAsync("""
                        SELECT 1 FROM primarydata_sections WHERE Course=@course AND Section=@section LIMIT 1
                        """, ("course", row.TargetCourse), ("section", row.TargetSection)).ConfigureAwait(false) == null)
                        throw new InvalidOperationException($"{row.StudentId}: select a different class and a valid section.");
                }
                else if (string.IsNullOrWhiteSpace(row.Reason) || row.Reason.Length > 255)
                    throw new InvalidOperationException($"{row.StudentId}: enter a reason of up to 255 characters.");
                if (row.Decision is "dropout" or "dismissed" &&
                    (row.LeavingDate == null || row.LeavingDate.Value.Date > DateTime.Today))
                    throw new InvalidOperationException($"{row.StudentId}: enter a leaving date on or before today.");
            }

            foreach (var row in decisions)
            {
                bool exiting = row.Decision is "dropout" or "dismissed";
                object course = exiting ? DBNull.Value : row.Decision == "retain" ? cohort.Course : row.TargetCourse;
                object section = exiting ? DBNull.Value : row.Decision == "retain" ? cohort.Section : row.TargetSection;
                object leaving = exiting ? row.LeavingDate!.Value.Date : DBNull.Value;
                await ExecuteAsync("""
                    INSERT INTO school_student_promotions (student_id,source_year,target_year,source_course,source_section,
                        target_course,target_section,decision,reason,leaving_date,decided_by)
                    VALUES (@id,@source,@target,@oldCourse,@oldSection,@course,@section,@decision,@reason,@leaving,@actor)
                    """, ("id", row.StudentId), ("source", cohort.SourceYear), ("target", cohort.TargetYear),
                    ("oldCourse", cohort.Course), ("oldSection", cohort.Section), ("course", course), ("section", section),
                    ("decision", row.Decision), ("reason", row.Reason.Trim()), ("leaving", leaving),
                    ("actor", Environment.UserName)).ConfigureAwait(false);
                if (exiting)
                    await ExecuteAsync("""
                        UPDATE studfulldetails SET Deactive=1,Date_Of_Leaving=@leaving
                        WHERE CAST(Stud_ID AS BINARY)=CAST(@id AS BINARY)
                        """, ("leaving", leaving), ("id", row.StudentId)).ConfigureAwait(false);
                else if (row.Decision == "promote")
                    await ExecuteAsync("""
                        UPDATE studfulldetails SET Course=@course,Section=@section
                        WHERE CAST(Stud_ID AS BINARY)=CAST(@id AS BINARY)
                        """, ("course", course), ("section", section), ("id", row.StudentId)).ConfigureAwait(false);
            }
            transaction.Commit();
            return decisions.Length;
        });

    private static bool TryStartYear(string year, out int start)
    {
        string prefix = year.Substring(0, Math.Min(4, year.Length));
        return int.TryParse(prefix, System.Globalization.NumberStyles.None,
            System.Globalization.CultureInfo.InvariantCulture, out start);
    }
}
