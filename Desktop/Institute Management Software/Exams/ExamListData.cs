using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class ExamListData
{
    internal static Task<DataTable> ReadAsync(MySqlConnection db, string course, string year, bool distinct = false)
    {
        string projection = distinct ? "DISTINCT Exam" : "Exam";
        return LocalQuery.ReadAsync(db, $"""
            SELECT {projection} FROM exams_pd_exams_list WHERE Course=@course AND AcademicYear=@year ORDER BY Exam
            """, ("course", course), ("year", year));
    }
}
