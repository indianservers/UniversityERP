namespace Institute_Management_Software;

public sealed partial class FacultyRegistration
{
    private readonly List<FacultyRegistrationData.Publication> publicationRecords = [];
    private int publicationEditIndex = -1;
    private static readonly FacultyRegistrationData.Publication EmptyPublication =
        new("", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "");

    private FacultyRegistrationData.Publication ReadPublication() => new(
        Value(publicationTitle), publicationType.SelectedIndex <= 0 ? "" : Value(publicationType),
        Value(publicationAuthors), Value(publicationBook), Value(publicationEditors), Value(publicationPublisher),
        DateText(publicationDate), Value(publicationYear), Value(publicationDoi), Value(publicationIsbn),
        Value(publicationVolume), Value(publicationIndexing), Value(publicationUrl), Value(publicationKeywords),
        Value(publicationAbstract), Value(publicationRemarks));

    private void AddPublication(object? sender, EventArgs e)
    {
        var row = ReadPublication();
        if (FacultyRegistrationData.PublicationError(row) is { } error)
        {
            status.Text = error;
            return;
        }
        if (publicationEditIndex >= 0)
            publicationRecords[publicationEditIndex] = row;
        else
            publicationRecords.Add(row);
        BindPublications();
        ResetPublication();
        dirty = true;
        status.Text = "Publication ready to save.";
    }

    private void EditPublication(object? sender, EventArgs e)
    {
        if (publicationGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Publication row)
        {
            status.Text = "Select a publication to edit.";
            return;
        }
        publicationEditIndex = publicationRecords.FindIndex(item => ReferenceEquals(item, row));
        publicationTitle.Text = row.Title;
        publicationType.SelectedIndex = Math.Max(0, publicationType.FindStringExact(row.Type));
        publicationAuthors.Text = row.Authors;
        publicationBook.Text = row.Book;
        publicationEditors.Text = row.Editors;
        publicationPublisher.Text = row.Publisher;
        publicationDate.NullableValue = ParseExperienceDate(row.Date);
        publicationYear.Text = row.Year;
        publicationDoi.Text = row.Doi;
        publicationIsbn.Text = row.Isbn;
        publicationVolume.Text = row.Volume;
        publicationIndexing.Text = row.Indexing;
        publicationUrl.Text = row.Url;
        publicationKeywords.Text = row.Keywords;
        publicationAbstract.Text = row.Abstract;
        publicationRemarks.Text = row.Remarks;
        publicationAdd.Text = "Apply Changes";
    }

    private void RemovePublication(object? sender, EventArgs e)
    {
        if (publicationGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Publication row)
        {
            status.Text = "Select a publication to remove.";
            return;
        }
        int index = publicationRecords.FindIndex(item => ReferenceEquals(item, row));
        if (index < 0)
            return;
        publicationRecords.RemoveAt(index);
        BindPublications();
        ResetPublication();
        dirty = true;
        status.Text = "Publication removed from this registration.";
    }

    private void ClearPublication(object? sender, EventArgs e) => ResetPublication();

    private void BindPublications() => publicationGrid.DataSource = publicationRecords.ToArray();

    private void ResetPublication()
    {
        publicationEditIndex = -1;
        foreach (var input in new[] { publicationTitle, publicationAuthors, publicationBook, publicationEditors,
            publicationPublisher, publicationYear, publicationDoi, publicationIsbn, publicationVolume,
            publicationIndexing, publicationUrl, publicationKeywords, publicationAbstract, publicationRemarks })
            input.Clear();
        publicationDate.NullableValue = null;
        publicationType.SelectedIndex = 0;
        publicationAdd.Text = "Add Publication";
    }
}
