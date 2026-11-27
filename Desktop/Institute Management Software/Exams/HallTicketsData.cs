using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class HallTicketsData
{
    internal sealed record Setup(string CurrentYear,string[] Years,string[] Courses);
    internal sealed record Criteria(string Course,string Section,string Year,string Exam);
    internal sealed record Choices(string[] Sections,string[] Exams);
    internal sealed record Subject(int Index,string Name,string Date,string From,string To,string Timing = "");
    internal sealed record Student(string Id,string Name,string Father,string Admission,string Section,string Dob,string Gender,string ExistingTicket,byte[]? Photo);
    internal sealed record School(string Name,string Subline,string Address,string Contact,string Left,string Centre,string Right,byte[]? Logo);
    internal sealed record Ticket(string Number,string Seat,Student Student,string Course,string Year,string Exam,
        string Date,string Time,string Centre,string[] Instructions,Subject[] Subjects);
    internal sealed record Batch(int Id,string Code,string Course,string Section,string Year,string Exam,string PrintedDate,int Count);
    internal sealed record Issue(Criteria Scope,string Prefix,int SeatStart,string Date,string Time,string Centre,
        string[] Instructions,Subject[] Subjects,string[]? Ids,bool Regenerate);
    internal sealed record BatchView(Batch Batch,Ticket[] Tickets,int Skipped = 0);

    internal static Task<Setup> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        string current = Convert.ToString(await ScalarAsync(db,null,"SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false)) ?? "";
        var years = await ReadAsync(db,null,"SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false);
        var courses = await ReadAsync(db,null,"SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course").ConfigureAwait(false);
        return new Setup(current,new[] { current }.Concat(Strings(years,"AcademicYears")).Where(text=>text.Length>0).Distinct().ToArray(),
            Strings(courses,"Course"));
    });

    internal static Task<Choices> ChoicesAsync(string course,string year) => LocalQuery.RunAsync(async db =>
    {
        var sections = await ReadAsync(db,null,"SELECT DISTINCT Section FROM primarydata_sections WHERE Course=@course ORDER BY Section",("course",course)).ConfigureAwait(false);
        var exams = await ExamListData.ReadAsync(db, course, year, distinct: true).ConfigureAwait(false);
        return new Choices(Strings(sections,"Section"),Strings(exams,"Exam"));
    });

    internal static Task<Subject[]> SubjectsAsync(Criteria scope) => LocalQuery.RunAsync(async db =>
    {
        var rows = await ReadAsync(db,null,"""
            SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year AND Exam=@exam ORDER BY ID LIMIT 1
            """, ScopeArgs(scope)).ConfigureAwait(false);
        if (rows.Rows.Count == 0) return [];
        var row = rows.Rows[0];
        return Enumerable.Range(1,12).Select(i =>
        {
            string name = Text(row,$"Paper{i}").Trim();
            return name.Length > 0 && name != "0" ? new Subject(i,name,"","","") :
                (Text(row,$"MaxMark{i}") is not ("" or "0") || Text(row,$"PassMark{i}") is not ("" or "0")) ?
                    new Subject(i,$"Paper {i}","","","") : null;
        }).OfType<Subject>().ToArray();
    });

    internal static Task<School> SchoolAsync() => LocalQuery.RunAsync(async db =>
    {
        var rows = await ReadAsync(db,null,"SELECT * FROM school_profile WHERE id=1").ConfigureAwait(false);
        var row = rows.Rows.Cast<DataRow>().FirstOrDefault();
        string Value(string key,string fallback="") => row == null || string.IsNullOrWhiteSpace(Text(row,key)) ? fallback : Text(row,key);
        return new School(Value("school_name","Institute ERP"),Value("sub_line"),
            string.Join(" · ",new[]{"address_line1","address_line2","address_line3"}.Select(key=>Value(key)).Where(value=>value.Length>0)),
            Value("contact_info"),Value("signature_left","Class Teacher"),Value("signature_center","Principal"),
            Value("signature_right","Parent / Guardian"),row != null && row.Table.Columns.Contains("logo") ? row["logo"] as byte[] : null);
    });

    internal static Task<Student[]> StudentsAsync(Criteria scope,string[]? ids = null) => LocalQuery.RunAsync(async db =>
    {
        await EnsureAsync(db).ConfigureAwait(false);
        var students = await ReadStudentsAsync(db,null,scope,ids).ConfigureAwait(false);
        if (scope.Exam.Length == 0 || scope.Year.Length == 0) return students;
        var issued = await ReadAsync(db,null,"""
            SELECT stud_id,hall_ticket_no FROM hall_ticket_records WHERE course=@course AND exam_name=@exam AND academic_year=@year ORDER BY id
            """,ScopeArgs(scope)).ConfigureAwait(false);
        var byStudent = issued.Rows.Cast<DataRow>().GroupBy(row=>Text(row,"stud_id"))
            .ToDictionary(group=>group.Key,group=>Text(group.Last(),"hall_ticket_no"));
        return students.Select(student=>student with { ExistingTicket=byStudent.TryGetValue(student.Id,out var ticket) ? ticket : "" }).ToArray();
    });

    internal static Task<BatchView> GenerateAsync(Issue issue) => LocalQuery.RunAsync(async db =>
    {
        var scope = issue.Scope;
        if (scope.Course.Length == 0 || scope.Year.Length == 0 || scope.Exam.Length == 0)
            throw new InvalidOperationException("Course, exam and academic year are required.");
        if (issue.Prefix.Trim().Length > 20 || issue.SeatStart is < 1 or > 9999)
            throw new InvalidOperationException("Use a prefix of up to 20 characters and seat start between 1 and 9999.");
        if (issue.Ids is { Length: 0 }) throw new InvalidOperationException("Select at least one eligible student.");
        ValidateSubjects(issue.Subjects);
        await EnsureAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        if (await ScalarAsync(db,tx,"""
            SELECT ID FROM exams_pd_exams_list WHERE Course=@course AND AcademicYear=@year AND Exam=@exam LIMIT 1 FOR UPDATE
            """,ScopeArgs(scope)).ConfigureAwait(false)==null)
            throw new InvalidOperationException("Exam not found for this course and academic year.");
        var students = await ReadStudentsAsync(db,tx,scope,issue.Ids).ConfigureAwait(false);
        var unmatched = issue.Ids?.Except(students.Select(student=>student.Id)).ToArray() ?? [];
        if (unmatched.Length>0) throw new InvalidOperationException("Unknown or ineligible student IDs: " + string.Join(", ",unmatched));
        if (students.Length == 0) throw new InvalidOperationException("No students found for the selected course and section.");
        var existing = await ReadAsync(db,tx,"""
            SELECT stud_id,seat_no FROM hall_ticket_records WHERE course=@course AND exam_name=@exam AND academic_year=@year FOR UPDATE
            """,ScopeArgs(scope)).ConfigureAwait(false);
        var ids = new HashSet<string>(Strings(existing,"stud_id"));
        var pending = issue.Regenerate ? students : students.Where(student=>!ids.Contains(student.Id)).ToArray();
        if(pending.Length==0) throw new InvalidOperationException("All selected students already have tickets. Load a saved batch or enable regeneration.");
        int seat = Math.Max(issue.SeatStart,existing.Rows.Cast<DataRow>().Select(row=>int.TryParse(Text(row,"seat_no"),out int parsed)?parsed:0).DefaultIfEmpty().Max()+1);
        var json = new JavaScriptSerializer();
        string subjects = json.Serialize(issue.Subjects.Select(item=>new
            { index=item.Index, subject=item.Name, date=item.Date, timing=item.Timing, time_from=item.From, time_to=item.To }));
        string instructions = json.Serialize(issue.Instructions);
        string prefix = issue.Prefix.Trim().ToUpperInvariant();
        if (prefix.Length == 0) prefix = "HT";
        string code = $"HTB-{Slug(scope.Course,22)}-{Slug(scope.Exam,22)}-{DateTime.UtcNow:yyyyMMddHHmmssffffff}";
        using var batch = LocalQuery.Command(db,"""
            INSERT INTO hall_ticket_batches
                (batch_code,exam_name,academic_year,course,section,exam_date,exam_time,exam_center,hall_ticket_prefix,instructions_json,subjects_json,generated_by,status)
            VALUES (@code,@exam,@year,@course,NULLIF(@section,''),@date,@time,@centre,@prefix,@instructions,@subjects,'Desktop operator','generated')
            """,[ .. ScopeArgs(scope),("code",code),("section",scope.Section),("date",issue.Date),("time",issue.Time),
                   ("centre",issue.Centre),("prefix",prefix),("instructions",instructions),("subjects",subjects)]);
        batch.Transaction = tx;
        await batch.ExecuteNonQueryAsync().ConfigureAwait(false);
        int batchId = checked((int)batch.LastInsertedId);
        var tickets = new List<Ticket>();
        foreach (var student in pending)
        {
            string seatNo = (seat++).ToString("D3",CultureInfo.InvariantCulture);
            string tail = Regex.Replace(student.Id.ToUpperInvariant(),"[^A-Z0-9]","");
            if(tail.Length>6) tail=tail.Substring(tail.Length-6);
            string yearCode = Slug(scope.Year,45).Replace("-","");
            if(yearCode.Length>12) yearCode=yearCode.Substring(0,12);
            string number = string.Join("-",new[]{prefix,Slug(scope.Exam,18),yearCode,$"B{batchId}",seatNo,tail}.Where(part=>part.Length>0));
            using var record = LocalQuery.Command(db,"""
                INSERT INTO hall_ticket_records
                    (batch_id,stud_id,stud_name,course,section,hall_ticket_no,seat_no,roll_no,father_name,dob,gender,
                     exam_name,academic_year,exam_date,exam_time,exam_center,instructions_json,subjects_json,photo_blob)
                VALUES (@batch,@id,@name,@course,@section,@number,@seat,@id,@father,@dob,@gender,@exam,@year,@date,@time,
                    @centre,@instructions,@subjects,@photo)
                """,[ .. ScopeArgs(scope),("batch",batchId),("id",student.Id),("name",student.Name),("section",student.Section),
                       ("number",number),("seat",seatNo),("father",student.Father),("dob",student.Dob),("gender",student.Gender),
                       ("date",issue.Date),("time",issue.Time),("centre",issue.Centre),("instructions",instructions),("subjects",subjects),
                       ("photo",(object?)student.Photo ?? DBNull.Value)]);
            record.Transaction=tx;
            await record.ExecuteNonQueryAsync().ConfigureAwait(false);
            tickets.Add(new Ticket(number,seatNo,student,scope.Course,scope.Year,scope.Exam,issue.Date,issue.Time,issue.Centre,issue.Instructions,issue.Subjects));
        }
        tx.Commit();
        return new BatchView(new Batch(batchId,code,scope.Course,scope.Section,scope.Year,scope.Exam,issue.Date,tickets.Count),
            tickets.ToArray(),students.Length-pending.Length);
    });

    internal static Task<Batch[]> HistoryAsync(Criteria scope) => LocalQuery.RunAsync(async db =>
    {
        await EnsureAsync(db).ConfigureAwait(false);
        var rows = await ReadAsync(db,null,"""
            SELECT b.*,(SELECT COUNT(*) FROM hall_ticket_records r WHERE r.batch_id=b.id) AS ticket_count
            FROM hall_ticket_batches b WHERE (@course='' OR b.course=@course) AND (@year='' OR b.academic_year=@year)
              AND (@exam='' OR b.exam_name=@exam) AND (@section='' OR b.section=@section OR b.section IS NULL)
            ORDER BY b.generated_at DESC,b.id DESC
            """,[ .. ScopeArgs(scope),("section",scope.Section)]).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(BatchRow).ToArray();
    });

    internal static Task<BatchView> BatchAsync(int id) => LocalQuery.RunAsync(async db =>
    {
        await EnsureAsync(db).ConfigureAwait(false);
        var rows = await ReadAsync(db,null,"""
            SELECT b.*,(SELECT COUNT(*) FROM hall_ticket_records r WHERE r.batch_id=b.id) AS ticket_count
            FROM hall_ticket_batches b WHERE b.id=@id
            """,("id",id)).ConfigureAwait(false);
        var batch = rows.Rows.Cast<DataRow>().FirstOrDefault() ?? throw new InvalidOperationException("Batch not found.");
        var tickets = await ReadAsync(db,null,"""
            SELECT * FROM hall_ticket_records WHERE batch_id=@id ORDER BY CAST(seat_no AS UNSIGNED),stud_name
            """,("id",id)).ConfigureAwait(false);
        return new BatchView(BatchRow(batch),tickets.Rows.Cast<DataRow>().Select(TicketRow).ToArray());
    });

    private static Batch BatchRow(DataRow row) => new(Convert.ToInt32(row["id"]),Text(row,"batch_code"),Text(row,"course"),Text(row,"section"),
        Text(row,"academic_year"),Text(row,"exam_name"),Text(row,"exam_date"),Convert.ToInt32(row["ticket_count"]));

    private static Ticket TicketRow(DataRow row)
    {
        var json = new JavaScriptSerializer();
        string subjects = Text(row,"subjects_json"), instructions = Text(row,"instructions_json");
        var plans = subjects.Length == 0 ? [] : (json.Deserialize<Dictionary<string,object>[]>(subjects) ?? []).Select(item =>
        {
            string Get(string key) => item.TryGetValue(key,out object value)?Convert.ToString(value) ?? "":"";
            return new Subject(int.TryParse(Get("index"),out int i)?i:0,Get("subject"),Get("date"),Get("time_from"),Get("time_to"),Get("timing"));
        }).ToArray();
        var student = new Student(Text(row,"stud_id"),Text(row,"stud_name"),Text(row,"father_name"),"",Text(row,"section"),
            Text(row,"dob"),Text(row,"gender"),Text(row,"hall_ticket_no"),row["photo_blob"] as byte[]);
        return new Ticket(Text(row,"hall_ticket_no"),Text(row,"seat_no"),student,Text(row,"course"),Text(row,"academic_year"),
            Text(row,"exam_name"),Text(row,"exam_date"),Text(row,"exam_time"),Text(row,"exam_center"),
            instructions.Length==0 ? [] : json.Deserialize<string[]>(instructions) ?? [],plans);
    }

    private static async Task<Student[]> ReadStudentsAsync(MySqlConnection db,MySqlTransaction? tx,Criteria scope,string[]? ids)
    {
        var args = new List<(string,object)> { ("course",scope.Course),("section",scope.Section) };
        var idsFilter = new List<string>();
        if(ids!=null)
            foreach(string id in ids.Distinct())
            {
                string parameter="stud"+idsFilter.Count;
                idsFilter.Add("@"+parameter);
                args.Add((parameter,id));
            }
        if (ids is { Length:0 }) return [];
        string onlyIds=idsFilter.Count==0 ? "" : $" AND s.Stud_ID IN ({string.Join(",",idsFilter)})";
        bool active=await HasAsync(db,tx,"studfulldetails","Deactive").ConfigureAwait(false);
        string photo = await StudentPhotoProjectionAsync(db, tx).ConfigureAwait(false);
        var students=await ReadAsync(db,tx,$"""
            SELECT s.*,{photo} AS HallTicketPhoto FROM studfulldetails s
            WHERE s.Course=@course AND (@section='' OR s.Section=@section)
            {(active ? "AND COALESCE(s.Deactive,0)=0" : "")} {onlyIds}
            ORDER BY s.Stud_Name,s.Stud_ID
            """,args.ToArray()).ConfigureAwait(false);
        return students.Rows.Cast<DataRow>().Select(row=>new Student(Text(row,"Stud_ID"),Text(row,"Stud_Name"),
            Text(row,"Father_Name"),Text(row,"AdmnNo"),Text(row,"Section"),Text(row,"DOB"),
            Text(row,"Sex") is {Length:>0} sex ? sex : Text(row,"Gender"),"",row["HallTicketPhoto"] as byte[])).ToArray();
    }

    private static async Task<string> StudentPhotoProjectionAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        var columns = await ReadAsync(db, tx, """
            SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.columns
            WHERE table_schema=DATABASE() AND LOWER(table_name)='studentimages'
            """).ConfigureAwait(false);
        var tables = columns.Rows.Cast<DataRow>().GroupBy(row => Text(row, "TABLE_NAME"), StringComparer.Ordinal)
            .OrderBy(group => group.Key == "studentimages" ? 0 : 1).ThenBy(group => group.Key, StringComparer.Ordinal);
        var projections = new List<string>();
        foreach (var table in tables)
        {
            var fields = table.Select(row => Text(row, "COLUMN_NAME")).ToHashSet(StringComparer.OrdinalIgnoreCase);
            if (!fields.Contains("Stud_ID") || !fields.Contains("Photo")) continue;
            string source = table.Key.Replace("`", "``");
            string relation = fields.Contains("Relation") ? "AND (i.Relation IS NULL OR i.Relation IN ('Self','Student',''))" : "";
            string newest = fields.Contains("id") ? "ORDER BY i.id DESC" : "";
            projections.Add($"(SELECT i.Photo FROM `{source}` i WHERE i.Stud_ID=s.Stud_ID AND i.Photo IS NOT NULL {relation} {newest} LIMIT 1)");
        }
        return projections.Count switch
        {
            0 => "NULL",
            1 => projections[0],
            _ => $"COALESCE({string.Join(",", projections)})"
        };
    }

    internal static void ValidateSubjects(Subject[] subjects)
    {
        if(subjects.Length==0) throw new InvalidOperationException("No examination subjects configured.");
        var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var item in subjects)
        {
            if(!names.Add(item.Name)) throw new InvalidOperationException("Duplicate subject: "+item.Name);
            if(!DateTime.TryParseExact(item.Date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out _) ||
                !(TimeSpan.TryParseExact(item.From,@"hh\:mm",CultureInfo.InvariantCulture,out var start) &&
                  TimeSpan.TryParseExact(item.To,@"hh\:mm",CultureInfo.InvariantCulture,out var end) && end>start))
                throw new InvalidOperationException("Complete a valid date and start/end time for "+item.Name+".");
        }
    }

    private static string Slug(string input,int limit)
    {
        string clean=Regex.Replace(input.Trim().ToUpperInvariant(),"[^A-Z0-9]+","-").Trim('-');
        return clean.Length==0 ? "HT" : clean.Substring(0,Math.Min(limit,clean.Length));
    }

    private static async Task EnsureAsync(MySqlConnection db)
    {
        await ExecuteAsync(db,null,"""
            CREATE TABLE IF NOT EXISTS hall_ticket_batches(
                id INT AUTO_INCREMENT PRIMARY KEY,batch_code VARCHAR(80) NOT NULL UNIQUE,exam_name VARCHAR(120) NOT NULL,
                academic_year VARCHAR(45) NOT NULL,course VARCHAR(45) NOT NULL,section VARCHAR(45),exam_date VARCHAR(45),
                exam_time VARCHAR(45),exam_center VARCHAR(255),hall_ticket_prefix VARCHAR(45) DEFAULT 'HT',
                instructions_json MEDIUMTEXT,subjects_json MEDIUMTEXT,generated_by VARCHAR(50),
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                status VARCHAR(20) DEFAULT 'generated',KEY idx_hall_ticket_batch_exam(exam_name,academic_year),KEY idx_hall_ticket_batch_course(course,section))
            """).ConfigureAwait(false);
        await ExecuteAsync(db,null,"""
            CREATE TABLE IF NOT EXISTS hall_ticket_records(
                id INT AUTO_INCREMENT PRIMARY KEY,batch_id INT NOT NULL,stud_id VARCHAR(50) NOT NULL,stud_name VARCHAR(255),
                course VARCHAR(45) NOT NULL,section VARCHAR(45),hall_ticket_no VARCHAR(80) NOT NULL UNIQUE,seat_no VARCHAR(45),roll_no VARCHAR(45),
                father_name VARCHAR(255),dob VARCHAR(45),gender VARCHAR(45),exam_name VARCHAR(120) NOT NULL,academic_year VARCHAR(45) NOT NULL,
                exam_date VARCHAR(45),exam_time VARCHAR(45),exam_center VARCHAR(255),instructions_json MEDIUMTEXT,subjects_json MEDIUMTEXT,
                photo_blob LONGBLOB,generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_batch_student(batch_id,stud_id),KEY idx_ticket_student(stud_id),KEY idx_ticket_exam(exam_name,academic_year),
                CONSTRAINT fk_ticket_batch FOREIGN KEY(batch_id) REFERENCES hall_ticket_batches(id) ON DELETE CASCADE)
            """).ConfigureAwait(false);
        foreach(string table in new[]{"hall_ticket_batches","hall_ticket_records"})
        {
            if(await HasAsync(db,null,table,"subjects_json").ConfigureAwait(false)) continue;
            try { await ExecuteAsync(db,null,$"ALTER TABLE {table} ADD COLUMN subjects_json MEDIUMTEXT AFTER instructions_json").ConfigureAwait(false); }
            catch(MySqlException error) when(error.Number==1060) { }
        }
    }

    private static async Task<bool> HasAsync(MySqlConnection db,MySqlTransaction? tx,string table,string column) =>
        Convert.ToInt32(await ScalarAsync(db,tx,"""
            SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=@table AND column_name=@column
            """,("table",table),("column",column)).ConfigureAwait(false))>0;
    private static (string,object)[] ScopeArgs(Criteria scope) => [("course",scope.Course),("year",scope.Year),("exam",scope.Exam)];
    private static string Text(DataRow row,string field) => row.Table.Columns.Contains(field)?LocalQuery.Text(row,field):"";
    private static string[] Strings(DataTable table,string field) => table.Rows.Cast<DataRow>().Select(row=>Text(row,field)).Where(value=>value.Length>0).ToArray();

    private static async Task<DataTable> ReadAsync(MySqlConnection db,MySqlTransaction? tx,string sql,params (string,object)[] parameters)
    {
        using var command=LocalQuery.Command(db,sql,parameters);
        command.Transaction=tx;
        using var reader=await command.ExecuteReaderAsync().ConfigureAwait(false);
        var rows=new DataTable();
        rows.Load(reader);
        return rows;
    }
    private static async Task<object?> ScalarAsync(MySqlConnection db,MySqlTransaction? tx,string sql,params (string,object)[] parameters)
    {
        using var command=LocalQuery.Command(db,sql,parameters);
        command.Transaction=tx;
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }
    private static async Task ExecuteAsync(MySqlConnection db,MySqlTransaction? tx,string sql,params (string,object)[] parameters)
    {
        using var command=LocalQuery.Command(db,sql,parameters);
        command.Transaction=tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
