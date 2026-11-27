using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using System.Globalization;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeService
{
    internal sealed record Registration(string Id, string Admission, string First, string Middle, string Surname, string Sex,
        string Course, string Section, string Year, string SeatType, bool Hosteller, Identity Details, Contact Contact, Family Family,
        Academic Academic, StudentEditData.Qualification[] Qualifications, byte[]? Photo, StudentEditData.Insurance Insurance);

    internal sealed record Identity(string Pen, string Apaar, string StudentAadhar, string FatherAadhar, string MotherAadhar,
        DateTime? Birth, DateTime? Joining, string BloodGroup, string MarkOne, string MarkTwo);

    internal sealed record Contact(string HomeDoor, string HomeStreet, string HomeCity, string HomeDistrict, string HomePhone,
        string OfficeDoor, string OfficeStreet, string OfficeCity, string OfficeDistrict, string OfficePhone,
        string Mobile, string Email, string EmergencyName, string EmergencyNumber, string Physician, string PhysicianNumber);

    internal sealed record Family(string Father, string FatherQualification, string FatherOccupation, string Mother,
        string MotherQualification, string MotherOccupation, string AnnualIncome, string Nationality,
        string Religion, string Caste, string Category, string Subcategory, string MotherTongue);

    internal sealed record Academic(string Medium, string FirstLanguage, string SecondLanguage, bool PrivateShift, string AttendedExam,
        string ExamRank, string Batch, string PriorInstitute, string PriorClass, string Remarks, int Rating = 0, string Leaving = "");

    internal static Task<int> RegisterStudentAsync(DatabaseSettings settings, Registration draft, int? leadId = null) => RegisterStudentsAsync(settings, [draft], leadId);

    internal static async Task<int> RegisterStudentsAsync(DatabaseSettings settings, Registration[] drafts, int? leadId = null)
    {
        if (drafts.Length == 0) throw new InvalidOperationException("There are no student rows to import.");
        await OpenLocalAsync(settings).ConfigureAwait(false);
        var registration = new FeeService(settings, "system", "admission") { localAccess = true };
        if (drafts.Any(draft => draft.Insurance.Life != null || draft.Insurance.Health != null))
            await registration.ReadAsync(db =>
            {
                StudentEditData.EnsureInsuranceAsync(db).GetAwaiter().GetResult();
                return true;
            }).ConfigureAwait(false);
        return await registration.WriteAsync((db, tx) => leadId is int id
            ? registration.ConvertAdmissionLead(db, tx, id, drafts.Single())
            : drafts.Sum(draft => registration.SaveRegistration(db, tx, draft)),
            qualificationWrite: drafts.Any(draft => draft.Qualifications.Length != 0)).ConfigureAwait(false);
    }

    private int ConvertAdmissionLead(MySqlConnection db, MySqlTransaction tx, int leadId, Registration draft)
    {
        var lead = Read(db, tx, """
            SELECT status, archived, converted_student_id, admission_number, class_interest, academic_year
            FROM admissions_pipeline_leads WHERE id=@lead FOR UPDATE
            """, ("lead", leadId)).SingleOrDefault();
        if (lead == null || Value(lead, "status") != "won" || Convert.ToBoolean(lead["archived"] ?? false))
            throw new InvalidOperationException("Close the active lead as won before converting.");

        string id = Required(draft.Id, "Student ID");
        if (id.Length > 45) throw new InvalidOperationException("Student ID must be at most 45 characters.");
        string linked = Value(lead, "converted_student_id");
        if (linked.Length != 0)
        {
            if (linked == id) return 0;
            throw new InvalidOperationException("This lead is already linked to another student.");
        }
        if (draft.Admission.Trim() != Value(lead, "admission_number"))
            throw new InvalidOperationException("Admission number must match the won lead.");
        if (draft.Course != Value(lead, "class_interest"))
            throw new InvalidOperationException("Admission class must match the won lead.");
        string year = Value(lead, "academic_year");
        if (year.Length != 0 && year != draft.Year)
            throw new InvalidOperationException("Lead academic year must match the current academic year for student admission.");

        int fees = SaveRegistration(db, tx, draft, converting: true);
        Execute(db, tx, "UPDATE admissions_pipeline_leads SET converted_student_id=@student WHERE id=@lead",
            ("student", id), ("lead", leadId));
        return fees;
    }

    private int SaveRegistration(MySqlConnection db, MySqlTransaction tx, Registration draft, bool converting = false)
    {
        string id = Required(draft.Id, "Student ID");
        string admission = Required(draft.Admission, "Admission No");
        string first = Required(draft.First, "First Name");
        if (draft.Sex is not ("Male" or "Female") && !(converting && draft.Sex == "Other")) throw new InvalidOperationException("Select a gender.");
        if (draft.Contact.Email.Length != 0)
        {
            try
            {
                if (new System.Net.Mail.MailAddress(draft.Contact.Email).Address != draft.Contact.Email)
                    throw new FormatException();
            }
            catch (FormatException)
            {
                throw new InvalidOperationException("Enter a valid email address.");
            }
        }
        double income = StudentEditData.ParseIncome(draft.Family.AnnualIncome);
        var args = new (string, object?)[] { ("id", id), ("admission", admission), ("first", first), ("middle", draft.Middle.Trim()),
            ("surname", draft.Surname.Trim()), ("sex", draft.Sex), ("course", draft.Course), ("section", draft.Section),
            ("year", draft.Year), ("seat", draft.SeatType), ("hostel", draft.Hosteller ? 1 : 0) };
        if (Scalar(db, tx, """
            SELECT 1 FROM academicyear y JOIN academicyears a ON a.AcademicYears=y.AcademicYear
            JOIN primarydata_courses c ON c.Course=@course AND COALESCE(c.`Show`,1)=1
            JOIN primarydata_sections s ON s.Course=c.Course AND s.Section=@section
            WHERE y.AcademicYear=@year AND NOT EXISTS (
                SELECT 1 FROM primarydata_courses x
                WHERE COALESCE(x.`Show`,1)=1 AND TRIM(COALESCE(x.Course,''))<>''
                  AND NOT EXISTS (SELECT 1 FROM primarydata_sections z WHERE z.Course=x.Course AND TRIM(COALESCE(z.Section,''))<>'')
            ) LIMIT 1
            """, args) == null)
            throw new InvalidOperationException("Registration setup changed. Refresh Setup and select a valid class and section.");
        if (Scalar(db, tx, "SELECT 1 FROM studfulldetails WHERE Stud_ID=@id LIMIT 1", args) != null)
            throw new InvalidOperationException("This Student ID is already assigned to a student.");
        if (Scalar(db, tx, "SELECT 1 FROM faculty WHERE Facultyid=@id LIMIT 1", args) != null)
            throw new InvalidOperationException("This Student ID is already used as a Faculty ID.");
        if (Scalar(db, tx, "SELECT 1 FROM studfulldetails WHERE AdmnNo=@admission LIMIT 1", args) != null)
            throw new InvalidOperationException("This Admission No is already assigned to a student.");
        Execute(db, tx, """
            INSERT INTO studfulldetails (Stud_ID,AdmnNo,Stud_Name,SecondName,SurName,Sex,Course,Section,Seattype,Hostler,Deactive,
                PEN, APAAR_Number, Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number,
                DOB, Doj, BloodGroup, Identification_Marks_1, Identification_Marks_2,
                Res_Door_no, Res_Street, Res_City, Res_Dist, Res_Phone_Number, Office_Door_no,
                Office_Street, Office_City, Office_Dist, OfficePhone_Number, MobileNumber, EmailId,
                EmegencyName, EmegencyNameNumber, EmegencyPhysician, EmegencyPhysicianNum,
                Father_Name, Father_Qualification, Father_Occupation, Mother_Name, Mother_Qualification, Mother_Occupation, Annual_Income,
                Nationality, Religion, Caste, Category, SubCategory, Mother_Tongue,
                    Medium, First_Language, Second_Language, Pvt, Attended_Exam, Secured_Rank, Batch, Prev_Institute_Name, Prev_Institute_classStudied, Remarks, Rating, Date_Of_Leaving)
            VALUES (@id,@admission,@first,@middle,@surname,@sex,@course,@section,@seat,@hostel,0,
                @pen,@apaar,@studentAadhar,@fatherAadhar,@motherAadhar,@birth,@joining,@blood,@markOne,@markTwo,
                @homeDoor,@homeStreet,@homeCity,@homeDistrict,@homePhone,@officeDoor,@officeStreet,@officeCity,
                @officeDistrict,@officePhone,@mobile,@email,@emergencyName,@emergencyNumber,@physician,@physicianNumber,
                @father,@fatherQualification,@fatherOccupation,@mother,@motherQualification,@motherOccupation,@annualIncome,
                @nationality,@religion,@caste,@category,@subcategory,@motherTongue,
                    @medium,@firstLanguage,@secondLanguage,@privateShift,@attendedExam,@examRank,@batch,@priorInstitute,@priorClass,@remarks,@rating,@leaving)
            """, [.. args, ("pen", draft.Details.Pen), ("apaar", draft.Details.Apaar), ("studentAadhar", draft.Details.StudentAadhar),
                ("fatherAadhar", draft.Details.FatherAadhar), ("motherAadhar", draft.Details.MotherAadhar),
                ("birth", draft.Details.Birth?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? ""),
                ("joining", draft.Details.Joining?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? ""),
                ("blood", draft.Details.BloodGroup), ("markOne", draft.Details.MarkOne), ("markTwo", draft.Details.MarkTwo),
                ("homeDoor", draft.Contact.HomeDoor), ("homeStreet", draft.Contact.HomeStreet), ("homeCity", draft.Contact.HomeCity), ("homeDistrict", draft.Contact.HomeDistrict),
                ("homePhone", draft.Contact.HomePhone), ("officeDoor", draft.Contact.OfficeDoor), ("officeStreet", draft.Contact.OfficeStreet), ("officeCity", draft.Contact.OfficeCity),
                ("officeDistrict", draft.Contact.OfficeDistrict), ("officePhone", draft.Contact.OfficePhone), ("mobile", draft.Contact.Mobile), ("email", draft.Contact.Email),
                ("emergencyName", draft.Contact.EmergencyName), ("emergencyNumber", draft.Contact.EmergencyNumber), ("physician", draft.Contact.Physician), ("physicianNumber", draft.Contact.PhysicianNumber),
                ("father", draft.Family.Father), ("fatherQualification", draft.Family.FatherQualification), ("fatherOccupation", draft.Family.FatherOccupation), ("mother", draft.Family.Mother),
                ("motherQualification", draft.Family.MotherQualification), ("motherOccupation", draft.Family.MotherOccupation), ("annualIncome", income), ("nationality", draft.Family.Nationality),
                ("religion", draft.Family.Religion), ("caste", draft.Family.Caste), ("category", draft.Family.Category), ("subcategory", draft.Family.Subcategory),
                ("motherTongue", draft.Family.MotherTongue),
                ("medium", draft.Academic.Medium), ("firstLanguage", draft.Academic.FirstLanguage), ("secondLanguage", draft.Academic.SecondLanguage),
                ("privateShift", draft.Academic.PrivateShift ? "1" : "0"), ("attendedExam", draft.Academic.AttendedExam), ("examRank", draft.Academic.ExamRank),
                ("batch", draft.Academic.Batch), ("priorInstitute", draft.Academic.PriorInstitute), ("priorClass", draft.Academic.PriorClass),
                    ("remarks", draft.Academic.Remarks), ("rating", draft.Academic.Rating), ("leaving", draft.Academic.Leaving)]);
        var fees = Read(db, tx, """
            SELECT ID,Type,Amount FROM fees_feestructure WHERE Course=@course AND AcademicYear=@year
            AND (StudSeatType='ALL' OR StudSeatType=@seat OR (@hostel=1 AND StudSeatType='Hostel'))
            ORDER BY ID
            """, args);
        int next = NextId(db, tx, "fees_studentfeesstructure");
        foreach (var fee in fees)
        {
            int feeId = next++;
            var type = Value(fee, "Type");
            decimal amount = Amount(fee, "Amount");
            Execute(db, tx, """
                INSERT INTO fees_studentfeesstructure (ID,Course,Section,Stud_ID,STName,Type,Amount,AcademicYear)
                VALUES (@fee,@course,@section,@id,@first,@type,@amount,@year)
                """, [.. args, ("fee", feeId), ("type", type), ("amount", amount)]);
            Audit(db, tx, "ASSIGN_STUDENT_FEE", "student_fee", feeId, new FeeRow
            {
                ["Stud_ID"] = id, ["Course"] = draft.Course, ["Section"] = draft.Section, ["AcademicYear"] = draft.Year,
                ["Type"] = type, ["Amount"] = amount
            }, after: new { student_id = id, student_name = first, seat_type = draft.SeatType, hostler = draft.Hosteller, fee_structure_row = fee },
                remarks: "Fee due assigned during student add/import.");
        }
        StudentEditData.InsertQualificationsAsync(db, tx, id, draft.Qualifications).GetAwaiter().GetResult();
        if (draft.Photo != null)
            Execute(db, tx, "INSERT INTO studentimages (Stud_ID,Photo,Relation) VALUES (@id,@photo,'Self')", ("id", id), ("photo", draft.Photo));
        StudentEditData.SavePolicyAsync(db, tx, id, "life", null, null, draft.Insurance.Life).GetAwaiter().GetResult();
        StudentEditData.SavePolicyAsync(db, tx, id, "health", null, null, draft.Insurance.Health).GetAwaiter().GetResult();
        return fees.Length;
    }
}
