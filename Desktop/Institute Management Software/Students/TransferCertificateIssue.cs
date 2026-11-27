using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class TransferCertificateIssue
{
    internal sealed record Request(string Student, string Year, string ClassLeft, string Reason, string Conduct,
        DateTime? Leaving, DateTime? Application, DateTime? Issued, bool AllowFeeDue, bool Draft, string RecordId,
        bool Correction, string CorrectionReason)
    {
        public string BatchDuplicateReason { get; init; } = "";
        public string BatchClassJoined { get; init; } = "";
        public string BatchPromotion { get; init; } = "YES";
        public string BatchFeesPaid { get; init; } = "YES";
        public string BatchSubjects { get; init; } = "";
        public string BatchNote { get; init; } = "";
        public string[] BatchExcludedStudents { get; init; } = [];
        public string[] HiddenPrintFields { get; init; } = [];
        public Dictionary<string, string>? IndividualFields { get; init; }
        public DateTime? AdmissionDate { get; init; }
        public string CasteCategory { get; init; } = "";
    }

    internal static Task<string> IssueAsync(Request request) => LocalQuery.RunAsync(async db =>
    {
        await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
        bool hasLeavingDate = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Date_Of_Leaving").ConfigureAwait(false);
        bool hasFeeData = await LocalQuery.HasColumnAsync(db, "fees_studentfeesstructure", "Amount").ConfigureAwait(false) &&
            await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Amount_Paid").ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        string id = await IssueCoreAsync(db, tx, request, hasLeavingDate, hasFeeData, "").ConfigureAwait(false);
        tx.Commit();
        return id;
    });

    private sealed class ValidationException(string message) : InvalidOperationException(message);

    internal sealed record BatchRow(string Student, string Name, string Certificate, string Outcome, string Reason);

    internal sealed record BatchResult(string Id, int Issued, int Skipped, BatchRow[] Rows);

    internal static Task<BatchResult> IssueBatchAsync(string batchId, string course, string section, string[] students, Request template) =>
        LocalQuery.RunAsync<BatchResult>(async db =>
    {
        if (students.Length == 0) throw new InvalidOperationException("Select students to issue certificates.");
        await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
        bool hasLeavingDate = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Date_Of_Leaving").ConfigureAwait(false);
        bool hasFeeData = await LocalQuery.HasColumnAsync(db, "fees_studentfeesstructure", "Amount").ConfigureAwait(false) &&
            await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Amount_Paid").ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        var excluded = new HashSet<string>(template.BatchExcludedStudents, StringComparer.Ordinal);
        var reviewed = new HashSet<string>(students.Concat(excluded), StringComparer.Ordinal);
        string[] ids = reviewed.OrderBy(id => id, StringComparer.Ordinal).ToArray();
        template = template with { BatchExcludedStudents = excluded.OrderBy(id => id, StringComparer.Ordinal).ToArray() };
        string input = serializer.Serialize(new { course, section, ids, template });
        using var sha = System.Security.Cryptography.SHA256.Create();
        string digest = BitConverter.ToString(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(input))).Replace("-", "").ToLowerInvariant();
        using var settings = TransactionCommand(db, tx, "SELECT id FROM transfer_certificate_settings WHERE id=1 FOR UPDATE");
        await settings.ExecuteScalarAsync().ConfigureAwait(false);
        using (var prior = TransactionCommand(db, tx,
            "SELECT payload_hash,result_json FROM transfer_certificate_batches WHERE batch_id=@id FOR UPDATE", ("id", batchId)))
        using (var reader = await prior.ExecuteReaderAsync().ConfigureAwait(false))
        {
            if (await reader.ReadAsync().ConfigureAwait(false))
            {
                if (reader.GetString(0) != digest) throw new InvalidOperationException("Batch request was changed. Review students again.");
                return ReadBatchResult(batchId, serializer, reader.GetString(1));
            }
        }
        using var scope = TransactionCommand(db, tx, """
            SELECT Stud_ID,Stud_Name FROM studfulldetails
            WHERE Course=@course AND (@section='' OR Section=@section) AND COALESCE(Deactive,0)=0
            ORDER BY Section,Stud_Name,Stud_ID FOR UPDATE
            """, ("course", course), ("section", section));
        var roster = new DataTable();
        using (var reader = await scope.ExecuteReaderAsync().ConfigureAwait(false)) roster.Load(reader);
        if (roster.Rows.Count == 0) throw new InvalidOperationException("No students found for selected class or section.");
        var created = new List<Dictionary<string, object?>>();
        var skipped = new List<object>();
        foreach (DataRow student in roster.Rows)
        {
            string studentId = Text(student, "Stud_ID");
            string studentName = Text(student, "Stud_Name");
            if (!reviewed.Contains(studentId) || excluded.Contains(studentId))
            {
                skipped.Add(new { stud_id = studentId, stud_name = studentName,
                    reason = excluded.Contains(studentId) ? "Excluded" : "Not reviewed" });
                continue;
            }
            try
            {
                string certificate = await IssueCoreAsync(db, tx, template with { Student = studentId }, hasLeavingDate, hasFeeData, batchId)
                    .ConfigureAwait(false);
                using var snapshot = TransactionCommand(db, tx, "SELECT * FROM transfer_certificate_records WHERE certificate_id=@id",
                    ("id", certificate));
                using var record = await snapshot.ExecuteReaderAsync().ConfigureAwait(false);
                var data = new DataTable();
                data.Load(record);
                created.Add(data.Columns.Cast<DataColumn>().ToDictionary(column => column.ColumnName,
                    column => data.Rows[0].IsNull(column) ? null : data.Rows[0][column]));
            }
            catch (ValidationException error)
            {
                skipped.Add(new { stud_id = studentId, stud_name = studentName, reason = error.Message });
            }
        }
        string json = serializer.Serialize(new
        {
            status = "success", batch_id = batchId, message = $"Generated {created.Count} transfer certificate(s).",
            created, skipped, total_students = roster.Rows.Count
        });
        using var save = TransactionCommand(db, tx, """
            INSERT INTO transfer_certificate_batches(batch_id,payload_hash,result_json,created_by)
            VALUES(@id,@hash,@result,'Desktop operator')
            """, ("id", batchId), ("hash", digest), ("result", json));
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        var batch = ReadBatchResult(batchId, serializer, json);
        tx.Commit();
        return batch;
    });

    private static BatchResult ReadBatchResult(string batchId, JavaScriptSerializer serializer, string json)
    {
        var result = serializer.DeserializeObject(json) as Dictionary<string, object>
            ?? throw new InvalidOperationException("Saved batch result is unavailable.");
        var created = (object[])result["created"];
        var skipped = (object[])result["skipped"];
        var rows = created.Cast<Dictionary<string, object>>().Select(row =>
            new BatchRow(Value(row, "stud_id"), Value(row, "stud_name"), Value(row, "certificate_id"), "Generated", ""))
            .Concat(skipped.Cast<Dictionary<string, object>>().Select(row =>
                new BatchRow(Value(row, "stud_id"), Value(row, "stud_name"), Value(row, "certificate_id"), "Skipped", Value(row, "reason"))));
        return new(batchId, created.Length, skipped.Length, rows.ToArray());

        static string Value(Dictionary<string, object> row, string key) =>
            row.TryGetValue(key, out object? value) ? Convert.ToString(value) ?? "" : "";
    }

    private static async Task<string> IssueCoreAsync(MySqlConnection db, MySqlTransaction tx, Request request,
        bool hasLeavingDate, bool hasFeeData, string batchId)
    {
        if (string.IsNullOrWhiteSpace(request.Student)) throw new ValidationException("Select a student.");
        if (!request.Draft && (new[] { request.Year, request.ClassLeft, request.Reason }.Any(string.IsNullOrWhiteSpace) ||
            request.Leaving == null || request.Application == null || request.Issued == null))
            throw new ValidationException("Select a student and enter the academic year, class left, reason and conduct.");
        if (request.Issued < request.Leaving || request.Issued < request.Application)
            throw new ValidationException("Issue date cannot be before the leaving or application date.");
        if (request.Correction && (request.Draft || request.CorrectionReason.Length == 0))
            throw new ValidationException("Issued certificates require a correction reason and must stay issued.");

        const string actor = "Desktop operator";
        var settings = (await Read("SELECT block_fee_dues,defaults_json FROM transfer_certificate_settings WHERE id=1 FOR UPDATE")
            .ConfigureAwait(false)).Rows[0];
        bool blockFees = LocalQuery.Amount(settings, "block_fee_dues") != 0;
        var defaults = TransferCertificateDefaults.Parse(Text(settings, "defaults_json"));
        string conduct = request.Conduct;
        if (conduct.Length == 0)
            conduct = defaults.TryGetValue("conduct", out string? savedConduct) && !string.IsNullOrWhiteSpace(savedConduct)
                ? savedConduct : "Satisfactory";
        DataRow? previous = null;
        bool duplicate = false;
        if (request.RecordId.Length > 0)
        {
            var drafts = await Read("""
                SELECT * FROM transfer_certificate_records WHERE certificate_id=@id FOR UPDATE
                """, ("id", request.RecordId)).ConfigureAwait(false);
            previous = drafts.Rows.Cast<DataRow>().FirstOrDefault();
            if (previous == null || Text(previous, "status") != (request.Correction ? "issued" : "draft") ||
                Text(previous, "stud_id") != request.Student)
                throw new ValidationException("This certificate is no longer available for editing.");
            duplicate = LocalQuery.Amount(previous, "is_duplicate") != 0;
        }
        var student = (await Read("""
            SELECT * FROM studfulldetails WHERE Stud_ID=@student FOR UPDATE
            """, ("student", request.Student)).ConfigureAwait(false)).Rows.Cast<DataRow>().FirstOrDefault()
            ?? throw new ValidationException("Student record no longer exists.");
        using var existing = Command("""
            SELECT certificate_id FROM transfer_certificate_records
            WHERE stud_id=@student AND status='issued' AND COALESCE(is_duplicate,0)=0
            ORDER BY issued_at LIMIT 1 FOR UPDATE
            """, ("student", request.Student));
        string? original = await existing.ExecuteScalarAsync().ConfigureAwait(false) as string;
        if (duplicate && (original == null || original != Text(previous!, "original_certificate_id")))
            throw new ValidationException("The referenced original is no longer issued.");
        bool bulkDuplicate = batchId.Length > 0 && original != null && request.BatchDuplicateReason.Length > 0;
        if (!duplicate && !bulkDuplicate && original != null && original != request.RecordId)
            throw new ValidationException($"TC already issued for this student: {original}.");
        if (!request.Correction && Text(student, "Deactive") == "1")
            throw new ValidationException("Select an active student.");
        if (!request.Draft && new[] { Identity("Stud_Name", "stud_name"), Identity("AdmnNo", "admn_no"),
            Identity("Course", "course"), Identity("DOB", "dob"), Identity("Doj", "doj") }.Any(string.IsNullOrWhiteSpace))
            throw new ValidationException("The student record needs a name, admission number, class, date of birth and admission date.");
        DateTime? birth = ReadDate(Identity("DOB", "dob"));
        DateTime? joined = request.AdmissionDate ?? ReadDate(Identity("Doj", "doj"));
        string caste = request.CasteCategory;
        if (caste.Length == 0)
            caste = request.Correction ? Text(previous!, "caste_category") :
                string.Join(" / ", new[] { "Caste", "Category", "SubCategory" }.Select(field => Text(student, field)).Where(value => value.Length > 0));
        if (birth > joined || joined > request.Leaving)
            throw new ValidationException("Review the order of the birth, admission and leaving dates.");
        DateTime issueDate = request.Issued ?? DateTime.Today;

        using var fee = Command("""
            SELECT COALESCE((SELECT SUM(Amount) FROM fees_studentfeesstructure WHERE Stud_ID=@student AND AcademicYear=@year),0)
                - COALESCE((SELECT SUM(Amount_Paid) FROM fees_feestransactions WHERE Stud_ID=@student AND AcademicYear=@year),0)
            """, ("student", request.Student), ("year", request.Year));
        decimal pending = hasFeeData ? Math.Max(0, Convert.ToDecimal(await fee.ExecuteScalarAsync().ConfigureAwait(false))) : 0;
        if (pending > 0 && blockFees && !request.AllowFeeDue)
            throw new ValidationException($"Pending fee due exists: {pending:N2}.");

        string id = request.RecordId;
        if (previous == null)
            id = bulkDuplicate
                ? await NextDuplicateIdAsync(db, tx, original!).ConfigureAwait(false)
                : await TransferCertificateNumbering.NextOriginalAsync(db, tx, request.Year).ConfigureAwait(false);
        var fields = new Dictionary<string, object>
        {
            ["certificate_id"] = id, ["stud_id"] = request.Student, ["stud_name"] = Text(student, "Stud_Name"),
            ["admn_no"] = Text(student, "AdmnNo"), ["course"] = Text(student, "Course"), ["section"] = Text(student, "Section"),
            ["gender"] = Text(student, "Sex"), ["father_name"] = Text(student, "Father_Name"), ["mother_name"] = Text(student, "Mother_Name"),
            ["nationality"] = Text(student, "Nationality"), ["religion"] = Text(student, "Religion"),
            ["caste_category"] = caste.Substring(0, Math.Min(120, caste.Length)),
            ["dob"] = Iso(birth), ["doj"] = Iso(joined), ["academic_year"] = request.Year, ["class_left"] = request.ClassLeft,
            ["date_of_leaving"] = request.Leaving is { } leaving ? Iso(leaving) : Text(student, "Date_Of_Leaving"),
            ["tc_application_date"] = Iso(request.Application ?? issueDate), ["issue_date"] = Iso(issueDate),
            ["reason_for_leaving"] = request.Reason, ["conduct"] = conduct, ["fees_paid"] = pending > 0 ? "NO" : "YES",
            ["is_duplicate"] = 0, ["status"] = request.Draft ? "draft" : "issued", ["issued_by"] = actor
        };
        string oldOptions = previous == null ? "" : Text(previous, "print_options_json");
        if (request.HiddenPrintFields.Length > 0 || oldOptions.Length > 0)
        {
            var printOptions = TransferCertificatePrint.ReadPrintOptions(oldOptions);
            foreach (var (key, _) in TransferCertificatePrint.OptionalFields) printOptions.Remove(key);
            foreach (string key in request.HiddenPrintFields) printOptions[key] = false;
            fields["print_options_json"] = new JavaScriptSerializer().Serialize(printOptions);
        }
        if (previous == null)
        {
            if (batchId.Length > 0) fields.Add("batch_id", batchId);
            if (bulkDuplicate)
            {
                fields["is_duplicate"] = 1;
                fields.Add("original_certificate_id", original!);
                fields.Add("duplicate_reason", request.BatchDuplicateReason);
            }
            foreach (var (key, _, limit) in TransferCertificateDefaults.Fields)
                if (key != "conduct" && defaults.TryGetValue(key, out string? value) && !string.IsNullOrEmpty(value))
                    fields[key] = value.Substring(0, Math.Min(limit, value.Length));
            if (batchId.Length > 0)
            {
                fields["class_joined"] = request.BatchClassJoined;
                fields["qualified_for_promotion"] = request.BatchPromotion;
                fields["fees_paid"] = request.BatchFeesPaid;
                fields["subjects"] = request.BatchSubjects;
                fields["note_text"] = request.BatchNote;
            }
            ApplyIndividualFields();
            await Write($"INSERT INTO transfer_certificate_records ({string.Join(", ", fields.Keys)}) VALUES ({string.Join(", ", fields.Keys.Select(key => "@" + key))})",
                fields.Select(pair => (pair.Key, pair.Value)).ToArray()).ConfigureAwait(false);
        }
        else
        {
            string[] editable = ["academic_year", "class_left",
                "date_of_leaving", "tc_application_date", "issue_date", "reason_for_leaving", "conduct", "fees_paid", "status"];
            if (fields.ContainsKey("print_options_json")) editable = [.. editable, "print_options_json"];
            editable = [.. editable, .. ApplyIndividualFields()];
            if (request.Correction)
            {
                fields["correction_note"] = request.CorrectionReason;
                editable = [.. editable, "correction_note", "caste_category", "doj"];
            }
            else
                editable = [.. editable, "stud_name", "admn_no", "course", "section", "gender", "father_name", "mother_name",
                    "nationality", "religion", "caste_category", "dob", "doj"];
            await Write($"UPDATE transfer_certificate_records SET {string.Join(", ", editable.Select(key => $"{key}=@{key}"))} WHERE certificate_id=@id",
                editable.Select(key => (key, fields[key])).Append(("id", (object)id)).ToArray()).ConfigureAwait(false);
        }
        await WriteLogsAsync(db, tx, id, actor, previous, request.CorrectionReason).ConfigureAwait(false);
        if (!request.Draft && !duplicate && !bulkDuplicate)
        {
            if (hasLeavingDate)
                await Write("UPDATE studfulldetails SET Deactive=1,Date_Of_Leaving=@leaving WHERE Stud_ID=@student",
                    ("leaving", Iso(request.Leaving)), ("student", request.Student)).ConfigureAwait(false);
            else
                await Write("UPDATE studfulldetails SET Deactive=1 WHERE Stud_ID=@student",
                    ("student", request.Student)).ConfigureAwait(false);
        }
        return id;

        string[] ApplyIndividualFields()
        {
            if (request.IndividualFields is not { } values) return [];
            var applied = new List<string>();
            string[] editableFields =
            [
                "class_joined", "qualified_for_promotion", "fees_paid", "subjects", "attendance", "abilities", "note_text", "remarks",
                "guardian_name", "parent_guardian_mother_name", "nationality_religion", "dob_words",
                "college_name_place", "mother_tongue", "medium_instruction", "languages_part1",
                "languages_part2", "optional_part3", "first_admitted_class_year", "qualified_study_next_class",
                "eligible_university_course", "scholarship", "scholarship_details", "concession",
                "concession_details", "identification_mark_1", "identification_mark_2", "checked_by",
                "principal_label", "collected_by", "collected_mobile", "collected_relation", "attachment_name", "attachment_note",
            ];
            foreach (string key in editableFields)
            {
                if (!values.TryGetValue(key, out string? value)) continue;
                if (value.Length == 0 && key == "fees_paid") continue;
                if (previous == null && value.Length == 0 && fields.ContainsKey(key)) continue;
                fields[key] = value.Length == 0 && key == "qualified_for_promotion" ? "YES" : value;
                if (key != "fees_paid") applied.Add(key);
            }
            return applied.ToArray();
        }

        string Identity(string live, string saved) => request.Correction ? Text(previous!, saved) : Text(student, live);

        DateTime? ReadDate(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            if (DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) return date.Date;
            throw new ValidationException("Review the student's birth and admission dates.");
        }

        MySql.Data.MySqlClient.MySqlCommand Command(string sql, params (string Name, object Value)[] args)
        {
            var command = LocalQuery.Command(db, sql, args);
            command.Transaction = tx;
            return command;
        }

        async Task<DataTable> Read(string sql, params (string Name, object Value)[] args)
        {
            using var command = Command(sql, args);
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var table = new DataTable();
            table.Load(reader);
            return table;
        }

        async Task Write(string sql, params (string Name, object Value)[] args)
        {
            using var command = Command(sql, args);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    internal static Task<string> IssueDuplicateAsync(string originalId, string reason, DateTime issueDate, bool allowFeeDue) => LocalQuery.RunAsync(async db =>
    {
        reason = reason.Trim();
        if (reason.Length is 0 or > 255) throw new InvalidOperationException("Enter a reason for the duplicate certificate.");
        await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
        bool hasFeeData = await LocalQuery.HasColumnAsync(db, "fees_studentfeesstructure", "Amount").ConfigureAwait(false) &&
            await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Amount_Paid").ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        const string actor = "Desktop operator";
        using var policy = TransactionCommand(db, tx, "SELECT block_fee_dues FROM transfer_certificate_settings WHERE id=1 FOR UPDATE");
        bool blockFees = Convert.ToInt32(await policy.ExecuteScalarAsync().ConfigureAwait(false) ?? 0) != 0;
        using var original = TransactionCommand(db, tx, """
            SELECT stud_id,academic_year,date_of_leaving,tc_application_date FROM transfer_certificate_records
            WHERE certificate_id=@original AND status='issued' AND COALESCE(is_duplicate,0)=0 FOR UPDATE
            """, ("original", originalId));
        var source = new DataTable();
        using (var reader = await original.ExecuteReaderAsync().ConfigureAwait(false)) source.Load(reader);
        if (source.Rows.Count == 0) throw new InvalidOperationException("An issued original TC is required.");
        foreach (string field in new[] { "date_of_leaving", "tc_application_date" })
            if (DateTime.TryParse(Text(source.Rows[0], field), CultureInfo.InvariantCulture, DateTimeStyles.None, out var earlier) &&
                issueDate.Date < earlier.Date)
                throw new InvalidOperationException("Issue date cannot be before the leaving or application date.");
        string student = Text(source.Rows[0], "stud_id");
        using var studentCheck = TransactionCommand(db, tx, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@student FOR UPDATE",
            ("student", student));
        if (await studentCheck.ExecuteScalarAsync().ConfigureAwait(false) is null)
            throw new InvalidOperationException("Student record no longer exists.");
        if (blockFees && !allowFeeDue && hasFeeData)
        {
            using var fee = TransactionCommand(db, tx, """
                SELECT COALESCE((SELECT SUM(Amount) FROM fees_studentfeesstructure WHERE Stud_ID=@student AND AcademicYear=@year),0)
                    - COALESCE((SELECT SUM(Amount_Paid) FROM fees_feestransactions WHERE Stud_ID=@student AND AcademicYear=@year),0)
                """, ("student", student), ("year", Text(source.Rows[0], "academic_year")));
            decimal pending = Convert.ToDecimal(await fee.ExecuteScalarAsync().ConfigureAwait(false));
            if (pending > 0) throw new InvalidOperationException($"Pending fee due exists: {pending:N2}.");
        }
        string id = await NextDuplicateIdAsync(db, tx, originalId).ConfigureAwait(false);
        using var save = TransactionCommand(db, tx, """
            INSERT INTO transfer_certificate_records(certificate_id,stud_id,stud_name,admn_no,course,section,gender,father_name,
                mother_name,nationality,religion,caste_category,dob,doj,academic_year,class_joined,class_left,date_of_leaving,
                tc_application_date,issue_date,reason_for_leaving,qualified_for_promotion,fees_paid,conduct,subjects,attendance,abilities,
                college_name_place,parent_guardian_mother_name,mother_tongue,medium_instruction,languages_part1,languages_part2,
                optional_part3,first_admitted_class_year,qualified_study_next_class,eligible_university_course,scholarship,
                scholarship_details,concession,concession_details,identification_mark_1,identification_mark_2,checked_by,principal_label,
                note_text,print_options_json,remarks,guardian_name,dob_words,nationality_religion,
                is_duplicate,original_certificate_id,duplicate_reason,status,issued_by)
            SELECT @id,stud_id,stud_name,admn_no,course,section,gender,father_name,mother_name,nationality,religion,caste_category,
                dob,doj,academic_year,class_joined,class_left,date_of_leaving,tc_application_date,@issueDate,reason_for_leaving,
                qualified_for_promotion,fees_paid,conduct,subjects,attendance,abilities,college_name_place,parent_guardian_mother_name,
                mother_tongue,medium_instruction,languages_part1,languages_part2,optional_part3,first_admitted_class_year,
                qualified_study_next_class,eligible_university_course,scholarship,scholarship_details,concession,concession_details,
                identification_mark_1,identification_mark_2,checked_by,principal_label,note_text,print_options_json,remarks,
                guardian_name,dob_words,nationality_religion,
                1,certificate_id,@reason,'issued',@actor
            FROM transfer_certificate_records WHERE certificate_id=@original
            """, ("id", id), ("issueDate", Iso(issueDate)), ("reason", reason), ("actor", actor), ("original", originalId));
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        await WriteLogsAsync(db, tx, id, actor).ConfigureAwait(false);
        tx.Commit();
        return id;
    });

    private static async Task<string> NextDuplicateIdAsync(MySqlConnection db, MySqlTransaction tx, string originalId)
    {
        using var count = TransactionCommand(db, tx, """
            SELECT COUNT(*) FROM transfer_certificate_records WHERE original_certificate_id=@original AND is_duplicate=1
            """, ("original", originalId));
        int sequence = Convert.ToInt32(await count.ExecuteScalarAsync().ConfigureAwait(false)) + 1;
        using var exists = TransactionCommand(db, tx, "SELECT certificate_id FROM transfer_certificate_records WHERE certificate_id=@id",
            ("id", ""));
        string id;
        do
        {
            id = $"{originalId}-DUP-{sequence++}";
            if (id.Length > 80) throw new ValidationException("The original certificate ID is too long for a duplicate.");
            exists.Parameters["@id"].Value = id;
        } while (await exists.ExecuteScalarAsync().ConfigureAwait(false) is not null);
        return id;
    }

    private static async Task WriteLogsAsync(MySqlConnection db, MySqlTransaction tx, string id, string actor, DataRow? previous = null,
        string correction = "")
    {
        using var log = TransactionCommand(db, tx, """
            INSERT INTO student_certificate_log(certificate_id,stud_id,stud_name,course,section,admn_no,father_name,certificate_type,
                academic_year,reason,conduct,remarks,issued_to,issued_by,status)
            SELECT certificate_id,stud_id,stud_name,course,section,admn_no,father_name,'transfer_certificate',
                academic_year,reason_for_leaving,conduct,remarks,stud_name,issued_by,status
            FROM transfer_certificate_records WHERE certificate_id=@id
            ON DUPLICATE KEY UPDATE stud_name=VALUES(stud_name),course=VALUES(course),section=VALUES(section),
                admn_no=VALUES(admn_no),father_name=VALUES(father_name),issued_to=VALUES(issued_to),
                academic_year=VALUES(academic_year),reason=VALUES(reason),conduct=VALUES(conduct),
                remarks=VALUES(remarks),status=VALUES(status)
            """, ("id", id));
        await log.ExecuteNonQueryAsync().ConfigureAwait(false);
        var table = new DataTable();
        using (var read = TransactionCommand(db, tx, "SELECT * FROM transfer_certificate_records WHERE certificate_id=@id", ("id", id)))
        using (var reader = await read.ExecuteReaderAsync().ConfigureAwait(false))
            table.Load(reader);
        var snapshot = table.Columns.Cast<DataColumn>().ToDictionary(column => column.ColumnName,
            column => table.Rows[0].IsNull(column) ? null : Convert.ToString(table.Rows[0][column], CultureInfo.InvariantCulture));
        var ignored = new HashSet<string> { "updated_at", "verification_token", "print_count", "last_printed_at", "issued_at" };
        var changes = snapshot.Where(pair => !ignored.Contains(pair.Key))
            .Select(pair => (pair.Key, Before: previous == null || previous.IsNull(pair.Key) ? null : Text(previous, pair.Key), After: pair.Value))
            .Where(change => change.Before != change.After)
            .ToDictionary(change => change.Key, change => new { before = change.Before, after = change.After });
        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        using var audit = TransactionCommand(db, tx, """
            INSERT INTO transfer_certificate_history(certificate_id,action,reason,changed_by,changes_json,snapshot_json)
            VALUES(@id,@action,@reason,@actor,@changes,@snapshot)
            """, ("id", id), ("action", previous == null ? "created" : correction.Length > 0 ? "corrected" : "updated"),
            ("reason", correction), ("actor", actor), ("changes", serializer.Serialize(changes)),
            ("snapshot", serializer.Serialize(snapshot)));
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static MySqlCommand TransactionCommand(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }

    private static string Text(DataRow row, string field) => row.Table.Columns.Contains(field) ? LocalQuery.Text(row, field) : "";
    private static string Iso(DateTime? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
}
