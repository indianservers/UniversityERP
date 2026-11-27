using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class AdministrationData
{
    public static Task<(DataTable Classes, DataTable Sections, DataTable Years, string Current, DataTable Semesters, DataTable Batches, DataTable AttendedExams, DataTable Nationalities, DataTable Religions, DataTable MotherTongue, DataTable FirstLanguage, DataTable SecondLanguage, DataTable Medium, DataTable Categories, DataTable Subcategories, DataTable SeatTypes, DataTable Shifts)> LoadAsync() =>
        LocalQuery.RunAsync(async db =>
        {
            var classes = await LocalQuery.ReadAsync(db, "SELECT ID, Course AS Class FROM primarydata_courses ORDER BY Course").ConfigureAwait(false);
            var sections = await LocalQuery.ReadAsync(db, "SELECT ID, Course AS Class, Section FROM primarydata_sections ORDER BY Section").ConfigureAwait(false);
            var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYears AS Year FROM academicyears ORDER BY AcademicYears").ConfigureAwait(false);
            using var command = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
            string current = Convert.ToString(await command.ExecuteScalarAsync().ConfigureAwait(false))?.Trim() ?? "";
            var semesters = await LocalQuery.ReadAsync(db, "SELECT id AS ID, Course AS Class, Semester FROM semesters ORDER BY id").ConfigureAwait(false);
            var batches = await LocalQuery.ReadAsync(db, "SELECT Batch FROM batcheslist ORDER BY Batch").ConfigureAwait(false);
            var attendedExams = await LocalQuery.ReadAsync(db,
                "SELECT Attended_Exam AS Exam FROM primarydata_attended_exams ORDER BY Attended_Exam").ConfigureAwait(false);
            var nationalities = await LocalQuery.ReadAsync(db,
                "SELECT ID, Nation AS Nationality FROM primarydata_nationality ORDER BY ID").ConfigureAwait(false);
            var religions = await LocalQuery.ReadAsync(db,
                "SELECT ID, Religion FROM primarydata_religion ORDER BY ID").ConfigureAwait(false);
            const string readMedium = "SELECT ID, Medium FROM primarydata_medium ORDER BY ID";
            var medium = await LocalQuery.ReadAsync(db, readMedium).ConfigureAwait(false);
            if (medium.Rows.Count == 0)
            {
                using var seedMedium = LocalQuery.Command(db, """
                    INSERT IGNORE INTO primarydata_medium (ID, Medium)
                    SELECT 1, 'English' WHERE NOT EXISTS (SELECT 1 FROM primarydata_medium)
                    """);
                await seedMedium.ExecuteNonQueryAsync().ConfigureAwait(false);
                medium = await LocalQuery.ReadAsync(db, readMedium).ConfigureAwait(false);
            }
            var motherTongue = await LocalQuery.ReadAsync(db,
                "SELECT ID, MT AS MotherTongue FROM primarydata_mothertongue ORDER BY ID").ConfigureAwait(false);
            var firstLanguage = await LocalQuery.ReadAsync(db,
                "SELECT ID, FL AS FirstLanguage FROM primarydata_firstlanguage ORDER BY ID").ConfigureAwait(false);
            var secondLanguage = await LocalQuery.ReadAsync(db,
                "SELECT ID, SL AS SecondLanguage FROM primarydata_secondlanguage ORDER BY ID").ConfigureAwait(false);
            var categories = await LocalQuery.ReadAsync(db,
                "SELECT ID, Catogery AS Category FROM primarydata_category ORDER BY Catogery").ConfigureAwait(false);
            var subcategories = await LocalQuery.ReadAsync(db,
                "SELECT ID, Category, SubCategery AS Subcategory FROM primarydata_subcat ORDER BY Category, SubCategery").ConfigureAwait(false);
            var seatTypes = await LocalQuery.ReadAsync(db,
                "SELECT Seattype AS SeatType FROM primarydata_seattype ORDER BY Seattype").ConfigureAwait(false);
            var shifts = await LocalQuery.ReadAsync(db,
                "SELECT Seattype AS Shift FROM primarydata_shifts ORDER BY Seattype").ConfigureAwait(false);
            return (classes, sections, years, current, semesters, batches, attendedExams, nationalities, religions,
                motherTongue, firstLanguage, secondLanguage, medium, categories, subcategories, seatTypes, shifts);
        });

    public static Task AddClassAsync(string course) => WriteAsync(async (db, transaction) =>
    {
        await ExecuteAsync(db, transaction, """
            INSERT INTO exams_pd_total_papers (ID, Course, Total_Papers)
            SELECT COALESCE(MAX(ID), 0) + 1, @course, 0 FROM exams_pd_total_papers
            """, ("course", course)).ConfigureAwait(false);
        await ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_courses (ID, Course, `Show`)
            SELECT COALESCE(MAX(ID), 0) + 1, @course, 1 FROM primarydata_courses
            """, ("course", course)).ConfigureAwait(false);
    });

    public static Task AddSectionAsync(string course, string section) => WriteAsync(async (db, transaction) =>
    {
        using var check = LocalQuery.Command(db, "SELECT Course FROM primarydata_courses WHERE Course = @course LIMIT 1", ("course", course));
        check.Transaction = transaction;
        if (await check.ExecuteScalarAsync().ConfigureAwait(false) is not string storedCourse)
            throw new InvalidOperationException("Select an existing class or course.");
        await ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_sections (ID, Course, Section)
            SELECT COALESCE(MAX(ID), 0) + 1, @course, @section FROM primarydata_sections
            """, ("course", storedCourse), ("section", section)).ConfigureAwait(false);
    });

    public static Task AddYearAsync(string year) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO academicyears (AcademicYears) VALUES (@year)", ("year", year)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This academic year already exists.", error);
        }
    });

    public static Task SetYearAsync(string year) => WriteAsync(async (db, transaction) =>
    {
        if (year.Length == 0)
            throw new InvalidOperationException("Academic year is required.");
        using var check = LocalQuery.Command(db, "SELECT 1 FROM academicyears WHERE AcademicYears = @year LIMIT 1", ("year", year));
        check.Transaction = transaction;
        if (await check.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Add this academic year to the Academic Years list first.");
        await ExecuteAsync(db, transaction, "DELETE FROM academicyear").ConfigureAwait(false);
        await ExecuteAsync(db, transaction, "INSERT INTO academicyear (AcademicYear) VALUES (@year)", ("year", year)).ConfigureAwait(false);
    });

    public static Task AddSemesterAsync(string course, string semester) => WriteAsync(async (db, transaction) =>
    {
        using var check = LocalQuery.Command(db, "SELECT Course FROM primarydata_courses WHERE Course = @course LIMIT 1", ("course", course));
        check.Transaction = transaction;
        if (await check.ExecuteScalarAsync().ConfigureAwait(false) is not string storedCourse)
            throw new InvalidOperationException("Select an existing class or course.");
        await ExecuteAsync(db, transaction, """
            INSERT INTO semesters (id, Course, Semester)
            SELECT COALESCE(MAX(id), 0) + 1, @course, @semester FROM semesters
            """, ("course", storedCourse), ("semester", semester)).ConfigureAwait(false);
    });

    public static Task AddBatchAsync(string batch) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO batcheslist (Batch) VALUES (@batch)", ("batch", batch)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This batch already exists.", error);
        }
    });

    public static Task AddAttendedExamAsync(string exam) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO primarydata_attended_exams (Attended_Exam) VALUES (@exam)",
                ("exam", exam)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This attended exam already exists.", error);
        }
    });

    public static Task DeleteAttendedExamAsync(string exam) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_attended_exams WHERE Attended_Exam = @exam", ("exam", exam)));

    public static Task AddNationalityAsync(string nation) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_nationality (ID, Nation)
            SELECT COALESCE(MAX(ID), 0) + 1, @nation FROM primarydata_nationality
            """, ("nation", nation)));

    public static Task AddReligionAsync(string religion) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_religion (ID, Religion)
            SELECT COALESCE(MAX(ID), 0) + 1, @religion FROM primarydata_religion
            """, ("religion", religion)));

    public static Task DeleteNationalityAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_nationality WHERE ID = @id", ("id", id)));

    public static Task DeleteReligionAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_religion WHERE ID = @id", ("id", id)));

    public static Task AddMotherTongueAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_mothertongue (ID, MT)
            SELECT COALESCE(MAX(ID), 0) + 1, @value FROM primarydata_mothertongue
            """, ("value", value)));

    public static Task DeleteMotherTongueAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_mothertongue WHERE ID = @id", ("id", id)));

    public static Task AddFirstLanguageAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_firstlanguage (ID, FL)
            SELECT COALESCE(MAX(ID), 0) + 1, @value FROM primarydata_firstlanguage
            """, ("value", value)));

    public static Task DeleteFirstLanguageAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_firstlanguage WHERE ID = @id", ("id", id)));

    public static Task AddSecondLanguageAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_secondlanguage (ID, SL)
            SELECT COALESCE(MAX(ID), 0) + 1, @value FROM primarydata_secondlanguage
            """, ("value", value)));

    public static Task DeleteSecondLanguageAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_secondlanguage WHERE ID = @id", ("id", id)));

    public static Task AddMediumAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_medium (ID, Medium)
            SELECT COALESCE(MAX(ID), 0) + 1, @value FROM primarydata_medium
            """, ("value", value)));

    public static Task DeleteMediumAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_medium WHERE ID = @id", ("id", id)));


    public static Task AddCategoryAsync(string category) => WriteAsync(async (db, transaction) =>
    {
        await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM primarydata_category WHERE Catogery = @category LIMIT 1",
            $"Category '{category}' already exists.", ("category", category)).ConfigureAwait(false);
        await ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_category (ID, Catogery)
            SELECT COALESCE(MAX(ID), 0) + 1, @category FROM primarydata_category
            """, ("category", category)).ConfigureAwait(false);
    });

    public static Task AddSubcategoryAsync(string category, string subcategory) => WriteAsync(async (db, transaction) =>
    {
        using var parent = LocalQuery.Command(db, "SELECT Catogery FROM primarydata_category WHERE Catogery = @category LIMIT 1", ("category", category));
        parent.Transaction = transaction;
        if (await parent.ExecuteScalarAsync().ConfigureAwait(false) is not string storedCategory)
            throw new InvalidOperationException($"Category '{category}' does not exist.");
        await RequireNoRowsAsync(db, transaction,
            "SELECT 1 FROM primarydata_subcat WHERE Category = @category AND SubCategery = @subcategory LIMIT 1",
            $"Sub Category '{subcategory}' already exists under '{storedCategory}'.",
            ("category", storedCategory), ("subcategory", subcategory)).ConfigureAwait(false);
        await ExecuteAsync(db, transaction, """
            INSERT INTO primarydata_subcat (ID, Category, SubCategery)
            SELECT COALESCE(MAX(ID), 0) + 1, @category, @subcategory FROM primarydata_subcat
            """, ("category", storedCategory), ("subcategory", subcategory)).ConfigureAwait(false);
    });

    public static Task DeleteCategoryAsync(int id) => WriteAsync(async (db, transaction) =>
    {
        using var command = LocalQuery.Command(db, "SELECT Catogery FROM primarydata_category WHERE ID = @id", ("id", id));
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) is string category)
        {
            await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM primarydata_subcat WHERE Category = @category LIMIT 1",
                $"Cannot delete category '{category}' because it has sub categories. Delete sub categories first.",
                ("category", category)).ConfigureAwait(false);
            await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM studfulldetails WHERE Category = @category LIMIT 1",
                $"Cannot delete category '{category}' because students are assigned to it.", ("category", category)).ConfigureAwait(false);
        }
        await ExecuteAsync(db, transaction, "DELETE FROM primarydata_category WHERE ID = @id", ("id", id)).ConfigureAwait(false);
    });

    public static Task DeleteSubcategoryAsync(int id) => WriteAsync(async (db, transaction) =>
    {
        using var command = LocalQuery.Command(db, """
            SELECT s.SubCategery FROM primarydata_subcat s
            WHERE s.ID = @id AND EXISTS (
                SELECT 1 FROM studfulldetails p WHERE p.Category = s.Category AND p.SubCategory = s.SubCategery
            )
            """, ("id", id));
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) is string subcategory)
            throw new InvalidOperationException($"Cannot delete sub category '{subcategory}' because students are assigned to it.");
        await ExecuteAsync(db, transaction, "DELETE FROM primarydata_subcat WHERE ID = @id", ("id", id)).ConfigureAwait(false);
    });

    public static Task AddSeatTypeAsync(string value) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO primarydata_seattype (Seattype) VALUES (@value)",
                ("value", value)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This seat type already exists.", error);
        }
    });

    public static Task DeleteSeatTypeAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_seattype WHERE Seattype = @value", ("value", value)));

    public static Task AddShiftAsync(string value) => WriteAsync(async (db, transaction) =>
    {
        try
        {
            await ExecuteAsync(db, transaction, "INSERT INTO primarydata_shifts (Seattype) VALUES (@value)",
                ("value", value)).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("This shift already exists.", error);
        }
    });

    public static Task DeleteShiftAsync(string value) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM primarydata_shifts WHERE Seattype = @value", ("value", value)));

    public static Task DeleteClassAsync(int id) => WriteAsync(async (db, transaction) =>
    {
        using var command = LocalQuery.Command(db, "SELECT Course FROM primarydata_courses WHERE ID = @id", ("id", id));
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) is string course)
        {
            await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM primarydata_sections WHERE Course = @course LIMIT 1",
                $"Cannot delete course '{course}' because it has associated sections. Delete sections first.", ("course", course)).ConfigureAwait(false);
            await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM studfulldetails WHERE Course = @course LIMIT 1",
                $"Cannot delete course '{course}' because it has enrolled students. Move or delete students first.", ("course", course)).ConfigureAwait(false);
            await RequireNoRowsAsync(db, transaction, "SELECT 1 FROM exams_pd_exams_list WHERE Course = @course LIMIT 1",
                $"Cannot delete course '{course}' because it has associated exams.", ("course", course)).ConfigureAwait(false);
        }
        await ExecuteAsync(db, transaction, "DELETE FROM primarydata_courses WHERE ID = @id", ("id", id)).ConfigureAwait(false);
    });

    public static Task DeleteSectionAsync(int id) => WriteAsync(async (db, transaction) =>
    {
        using var command = LocalQuery.Command(db, """
            SELECT s.Section FROM primarydata_sections s
            WHERE s.ID = @id AND EXISTS (
                SELECT 1 FROM studfulldetails p WHERE p.Course = s.Course AND p.Section = s.Section
            )
            """, ("id", id));
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) is string section)
            throw new InvalidOperationException($"Cannot delete section '{section}' because it has enrolled students.");
        await ExecuteAsync(db, transaction, "DELETE FROM primarydata_sections WHERE ID = @id", ("id", id)).ConfigureAwait(false);
    });

    public static Task DeleteYearAsync(string year) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM academicyears WHERE AcademicYears = @year", ("year", year)));

    public static Task DeleteSemesterAsync(int id) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM semesters WHERE id = @id", ("id", id)));

    public static Task DeleteBatchAsync(string batch) => WriteAsync((db, transaction) =>
        ExecuteAsync(db, transaction, "DELETE FROM batcheslist WHERE Batch = @batch", ("batch", batch)));

    private static async Task RequireNoRowsAsync(MySqlConnection db, MySqlTransaction transaction, string sql,
        string message, params (string Name, object Value)[] parameters)
    {
        using var command = LocalQuery.Command(db, sql, parameters);
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) != null)
            throw new InvalidOperationException(message);
    }

    private static Task WriteAsync(Func<MySqlConnection, MySqlTransaction, Task> write) =>
        LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction(IsolationLevel.Serializable);
            await write(db, transaction).ConfigureAwait(false);
            transaction.Commit();
            return true;
        });

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction transaction, string sql,
        params (string Name, object Value)[] parameters)
    {
        using var command = LocalQuery.Command(db, sql, parameters);
        command.Transaction = transaction;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
