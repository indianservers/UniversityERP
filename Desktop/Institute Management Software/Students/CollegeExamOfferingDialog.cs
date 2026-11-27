using System.Data;
using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

internal sealed partial class CollegeExamOfferingDialog : RadForm
{
    internal long OfferingId { get; private set; }
    private readonly string academicYear;
    private bool saving;

    internal CollegeExamOfferingDialog(DataTable subjects, string year) : this()
    {
        academicYear = year;
        subject.DisplayMember = "caption";
        subject.ValueMember = "id";
        subject.DataSource = subjects;
        subject.SelectedIndex = -1;
        SetOptions(attempt, ["Regular", "Supplementary", "Improvement"]);
        attempt.SelectedIndex = 0;
    }

    public CollegeExamOfferingDialog()
    {
        academicYear = "";
        InitializeComponent();
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving) return;
        string examName = name.Text.Trim(), feeHead = feeType.Text.Trim();
        DateTime? opening = opens.NullableValue?.Date, closing = closes.NullableValue?.Date, scheduled = examDate.NullableValue?.Date;
        if (subject.SelectedValue == null || examName.Length == 0 || opening == null || closing == null)
        {
            status.Text = "Select a subject and enter the examination name and registration dates.";
            return;
        }
        if (closing < opening || scheduled < closing || feeAmount.Value > 0 && feeHead.Length == 0)
        {
            status.Text = closing < opening ? "Registration must close on or after its opening date."
                : scheduled < closing ? "Examination date cannot precede registration close."
                : "Enter the existing fee head for exam payment reconciliation.";
            return;
        }
        string attemptType = attempt.Text.ToLowerInvariant();
        long subjectId = Convert.ToInt64(subject.SelectedValue);
        string location = venue.Text.Trim();
        decimal amount = feeAmount.Value;
        bool checkAttendance = attemptType == "regular" || attendance.Checked;
        saving = true;
        formFields.Enabled = false;
        try
        {
            OfferingId = await LocalQuery.RunAsync(async db =>
            {
                using var transaction = db.BeginTransaction();
                using var profile = LocalQuery.Command(db, "SELECT institution_profile FROM school_profile WHERE id=1");
                profile.Transaction = transaction;
                string institution = Convert.ToString(await profile.ExecuteScalarAsync()) ?? "";
                string authority = institution switch
                {
                    "autonomous_degree" or "autonomous_engineering" => "autonomous",
                    "affiliated_degree" or "affiliated_engineering" => "affiliated",
                    _ => throw new InvalidOperationException("Choose a college institution profile before adding an exam.")
                };
                using var insert = LocalQuery.Command(db, """
                    INSERT INTO college_exam_offerings
                        (subject_id,academic_year,name,attempt_type,registration_opens,registration_closes,
                         attendance_required,fee_type,fee_amount,exam_date,venue,exam_authority)
                    SELECT s.id,@year,@name,@attempt,@opens,@closes,@attendance,@feeType,@fee,@examDate,@venue,@authority
                    FROM college_subjects s WHERE s.id=@subject
                      AND EXISTS (SELECT 1 FROM academicyears WHERE AcademicYears=@year)
                    """, ("year", academicYear), ("name", examName), ("attempt", attemptType), ("opens", opening.Value),
                    ("closes", closing.Value), ("attendance", checkAttendance), ("feeType", feeHead), ("fee", amount),
                    ("examDate", (object?)scheduled ?? DBNull.Value), ("venue", location), ("authority", authority), ("subject", subjectId));
                insert.Transaction = transaction;
                if (await insert.ExecuteNonQueryAsync() != 1)
                    throw new InvalidOperationException("Select an existing subject and academic year.");
                transaction.Commit();
                return insert.LastInsertedId;
            });
            saving = false;
            DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { status.Text = error.Message; }
        finally { saving = false; if (!IsDisposed) formFields.Enabled = true; }
    }

    private void DialogClosing(object? sender, FormClosingEventArgs e) => e.Cancel = saving;
}
