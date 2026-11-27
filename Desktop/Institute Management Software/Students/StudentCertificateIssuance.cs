using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentCertificateIssuance
{
    internal sealed record Request(string StudentId, string Type, string Year, string Recipient, string Conduct, string Reason, string Remarks)
    {
        public bool SkipExisting { get; init; }
        public int? TemplateId { get; init; }
        public Dictionary<string, object>? Design { get; init; }
        public DateTime? IssueDate { get; init; }
        public string Signatory { get; init; } = "Principal";
        public string Purpose { get; init; } = "";
        public string Place { get; init; } = "";
    }

    internal static async Task<string> IssueAsync(Request request, string requestId) =>
        (await IssueWithSnapshotAsync(request, requestId).ConfigureAwait(false)).Id;

    internal sealed class AlreadyIssued(string certificateId) : InvalidOperationException($"Already issued as {certificateId}.");

    internal sealed record Issued(string Id, Dictionary<string, string> Snapshot);

    internal static Task<Issued> IssueWithSnapshotAsync(Request request, string requestId) => LocalQuery.RunAsync<Issued>(async db =>
    {
        if (request.StudentId.Length == 0) throw new InvalidOperationException("Enter a saved Student ID.");
        string prefix = request.Type switch
        {
            "study_certificate" => "SC",
            "transfer_certificate" => "TC",
            _ when request.Design != null && request.Type.Length is > 0 and <= 40 => "CERT",
            _ => throw new InvalidOperationException("Select a certificate type.")
        };
        const string lockName = "SHA2(CONCAT(DATABASE(), '/student-certificate'), 256)";
        using var acquire = LocalQuery.Command(db, $"SELECT GET_LOCK({lockName},5)");
        if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
            throw new InvalidOperationException("Certificate issuance is busy. Try again.");
        try
        {
            using var schema = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS student_certificate_log (
                    id INT AUTO_INCREMENT PRIMARY KEY, certificate_id VARCHAR(80) NOT NULL UNIQUE,
                    stud_id VARCHAR(45) NOT NULL, stud_name VARCHAR(180), course VARCHAR(60), section VARCHAR(30),
                    admn_no VARCHAR(60), father_name VARCHAR(180), certificate_type VARCHAR(40) NOT NULL,
                    academic_year VARCHAR(45), reason VARCHAR(255), conduct VARCHAR(80), remarks TEXT,
                    issued_to VARCHAR(180), issued_by VARCHAR(120), issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    status VARCHAR(30) NOT NULL DEFAULT 'issued', request_id VARCHAR(80),
                    template_id INT, design_snapshot MEDIUMTEXT, merged_snapshot TEXT,
                    UNIQUE KEY uq_certificate_request (request_id), KEY idx_student_certificate_log_student (stud_id, certificate_type)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            if (!await LocalQuery.HasColumnAsync(db, "student_certificate_log", "certificate_id").ConfigureAwait(false))
                await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
            foreach (var (column, definition) in new[] { ("request_id", "VARCHAR(80) NULL"), ("template_id", "INT NULL"),
                ("design_snapshot", "MEDIUMTEXT NULL"), ("merged_snapshot", "TEXT NULL") })
            {
                if (await LocalQuery.HasColumnAsync(db, "student_certificate_log", column).ConfigureAwait(false)) continue;
                using var upgrade = LocalQuery.Command(db, $"ALTER TABLE student_certificate_log ADD COLUMN {column} {definition}");
                await upgrade.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            using var index = LocalQuery.Command(db, """
                SELECT COUNT(*) FROM information_schema.statistics
                WHERE table_schema=DATABASE() AND table_name='student_certificate_log' AND index_name='uq_certificate_request'
                """);
            if (Convert.ToInt32(await index.ExecuteScalarAsync().ConfigureAwait(false)) == 0)
            {
                using var unique = LocalQuery.Command(db, "ALTER TABLE student_certificate_log ADD UNIQUE KEY uq_certificate_request (request_id)");
                await unique.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            using var tx = db.BeginTransaction();
            using var existing = LocalQuery.Command(db, """
                SELECT certificate_id, stud_id, issued_by, merged_snapshot FROM student_certificate_log WHERE request_id=@request LIMIT 1
                """, ("@request", requestId));
            existing.Transaction = tx;
            using (var reader = await existing.ExecuteReaderAsync().ConfigureAwait(false))
            {
                if (await reader.ReadAsync().ConfigureAwait(false))
                {
                    if (reader.GetString(1) != request.StudentId || reader.GetString(2) != "Desktop operator")
                        throw new InvalidOperationException("Issuance request belongs to another record.");
                    return new(reader.GetString(0), reader.IsDBNull(3) ? new() :
                        new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(reader.GetString(3)) ?? new());
                }
            }
            if (request.SkipExisting)
            {
                using var duplicate = LocalQuery.Command(db, """
                    SELECT certificate_id FROM student_certificate_log
                    WHERE stud_id=@student AND certificate_type=@type AND academic_year=@year
                      AND status='issued' AND template_id <=> @template
                    ORDER BY id DESC LIMIT 1
                    """, ("student", request.StudentId), ("type", request.Type), ("year", request.Year),
                    ("template", (object?)request.TemplateId ?? DBNull.Value));
                duplicate.Transaction = tx;
                if (await duplicate.ExecuteScalarAsync().ConfigureAwait(false) is string issuedId)
                    throw new AlreadyIssued(issuedId);
            }
            if (request.TemplateId is int templateId)
            {
                using var template = LocalQuery.Command(db, "SELECT id FROM certificate_templates WHERE id=@id FOR UPDATE", ("id", templateId));
                template.Transaction = tx;
                if (await template.ExecuteScalarAsync().ConfigureAwait(false) is null)
                    throw new InvalidOperationException("Certificate template not found.");
            }
            using var lookup = LocalQuery.Command(db, "SELECT * FROM studfulldetails WHERE Stud_ID=@id LIMIT 1", ("@id", request.StudentId));
            lookup.Transaction = tx;
            var students = new DataTable();
            using (var reader = await lookup.ExecuteReaderAsync().ConfigureAwait(false)) students.Load(reader);
            if (students.Rows.Count == 0) throw new InvalidOperationException("Student not found. Save the student before issuing.");
            var student = students.Rows[0];
            using var schoolLookup = LocalQuery.Command(db, "SELECT * FROM school_profile WHERE id=1 LIMIT 1");
            schoolLookup.Transaction = tx;
            var schools = new DataTable();
            using (var reader = await schoolLookup.ExecuteReaderAsync().ConfigureAwait(false)) schools.Load(reader);
            var school = schools.Rows.Count == 0 ? null : schools.Rows[0];
            string S(params string[] fields) => fields.Select(field => Text(student, field))
                .FirstOrDefault(value => value.Length != 0) ?? "";
            string StudentDate(params string[] fields)
            {
                string value = S(fields);
                return DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
                    ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                    : value;
            }
            string P(string field) => Text(school, field);
            DateTime issuedDate = DateTime.Today;
            string id = prefix + "-" + issuedDate.ToString("yyyyMMdd", CultureInfo.InvariantCulture) + "-" +
                Guid.NewGuid().ToString("N").Substring(0, 16).ToUpperInvariant();
            var snapshot = new
            {
                name = S("Stud_Name"), student_id = S("Stud_ID"), father_name = S("Father_Name"), mother_name = S("Mother_Name"),
                admission_no = S("AdmnNo"), course = S("Course"), section = S("Section"), academic_year = request.Year,
                issue_date = (request.IssueDate ?? issuedDate).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), certificate_number = id, certificate_no = id,
                signatory = request.Signatory, conduct = request.Conduct, purpose = request.Purpose, place_of_issue = request.Place,
                reason_for_leaving = request.Reason, last_class_studied = S("Course"),
                date_of_birth = StudentDate("DOB", "Date_Of_Birth"),
                date_of_joining = StudentDate("Doj", "DOJ", "Date_Of_Joining"),
                date_of_leaving = StudentDate("DOL", "Date_Of_Leaving"),
                roll_no = S("RollNo", "Roll_No"), mobile = S("MobileNumber", "Mobile"), school_name = P("school_name"),
                school_address = string.Join(", ", new[] { P("address_line1"), P("address_line2"), P("address_line3") }.Where(value => value.Length != 0)),
                school_phone = P("contact_info"), school_contact = P("contact_info"), school_email = P("email"), school_website = P("website"),
                affiliation_no = P("affiliation_no"), principal_name = P("principal_name"),
                principal_designation = new[] { P("principal_designation"), P("signature_center"), request.Signatory }
                    .FirstOrDefault(value => value.Length != 0) ?? ""
            };
            var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
            string snapshotJson = serializer.Serialize(snapshot);
            var snapshotFields = serializer.Deserialize<Dictionary<string, string>>(snapshotJson);
            if (request.Design != null) ValidatePlaceholders(request.Design, snapshotFields);
            using var insert = LocalQuery.Command(db, """
                INSERT INTO student_certificate_log (certificate_id,stud_id,stud_name,course,section,admn_no,father_name,
                    certificate_type,academic_year,reason,conduct,remarks,issued_to,issued_by,request_id,merged_snapshot,template_id,design_snapshot)
                VALUES (@id,@student,@name,@course,@section,@admission,@father,@type,@year,@reason,@conduct,@remarks,@recipient,
                    'Desktop operator',@request,@snapshot,@template,@design)
                """, ("@id", id), ("@student", S("Stud_ID")), ("@name", snapshot.name), ("@course", snapshot.course),
                ("@section", snapshot.section), ("@admission", snapshot.admission_no), ("@father", snapshot.father_name),
                ("@type", request.Type), ("@year", request.Year), ("@reason", request.Reason), ("@conduct", request.Conduct),
                ("@remarks", request.Remarks), ("@recipient", request.Recipient), ("@request", requestId),
                ("@snapshot", snapshotJson), ("@template", (object?)request.TemplateId ?? DBNull.Value),
                ("@design", request.Design == null ? DBNull.Value : (object)serializer.Serialize(request.Design)));
            insert.Transaction = tx;
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            tx.Commit();
            return new(id, snapshotFields);
        }
        finally
        {
            if (db.State == ConnectionState.Open)
            {
                using var release = LocalQuery.Command(db, $"SELECT RELEASE_LOCK({lockName})");
                try { await release.ExecuteScalarAsync().ConfigureAwait(false); }
                catch (MySqlException) { MySqlConnection.ClearPool(db); }
            }
        }
    });

    internal static void ValidatePlaceholders(Dictionary<string, object> design, Dictionary<string, string> data)
    {
        if (design.TryGetValue("linkedBranding", out object? linked) && linked is true && data["school_name"].Length == 0)
            throw new InvalidOperationException("Complete the school name in school settings before issuing.");
        var rules = design.TryGetValue("fieldRules", out object? raw) ? raw as Dictionary<string, object> : null;
        foreach (var page in Elements(design, "pages")) Visit(page);

        void Visit(Dictionary<string, object> owner)
        {
            foreach (var item in Elements(owner, "objects"))
            {
                if (item.TryGetValue("visible", out object? visible) && visible is false) continue;
                if (item.TryGetValue("optionalField", out object? optional) && optional is string keys &&
                    keys.Split(',').Any(key => !data.TryGetValue(key, out string? value) || string.IsNullOrWhiteSpace(value))) continue;
                if (item.TryGetValue("text", out object? text) && text is string content)
                    foreach (System.Text.RegularExpressions.Match match in System.Text.RegularExpressions.Regex.Matches(content, @"\{\{\s*([^{}]+?)\s*\}\}"))
                    {
                        string key = match.Groups[1].Value;
                        if (!data.TryGetValue(key, out string? value))
                            throw new InvalidOperationException($"Unknown placeholder: {key}");
                        if (string.IsNullOrWhiteSpace(value) && !(rules != null && rules.TryGetValue(key, out object? rule) &&
                            rule is Dictionary<string, object> settings && settings.TryGetValue("required", out object? required) && required is false))
                            throw new InvalidOperationException($"Missing required field: {key}");
                    }
                Visit(item);
            }
        }

        static IEnumerable<Dictionary<string, object>> Elements(Dictionary<string, object> owner, string key) =>
            owner.TryGetValue(key, out object? value) && value is System.Collections.IEnumerable entries
                ? entries.Cast<object>().OfType<Dictionary<string, object>>() : Enumerable.Empty<Dictionary<string, object>>();
    }

    private static string Text(DataRow? row, string field) => row != null && row.Table.Columns.Contains(field) ? LocalQuery.Text(row, field) : "";
}
