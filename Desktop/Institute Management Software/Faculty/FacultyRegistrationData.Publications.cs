using System.Globalization;
using System.Text.RegularExpressions;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static partial class FacultyRegistrationData
{
    internal sealed record Publication(string Title, string Type, string Authors, string Book, string Editors,
        string Publisher, string Date, string Year, string Doi, string Isbn, string Volume, string Indexing,
        string Url, string Keywords, string Abstract, string Remarks);

    private static Dictionary<string, object> PublicationMetadata(Publication[] rows)
    {
        var metadata = new Dictionary<string, object>();
        foreach (var row in rows)
        {
            metadata[$"{row.Title}|{row.Type}|{row.Year}"] = new
            {
                title = row.Title, publication_type = row.Type, authors = row.Authors, book_title = row.Book,
                editors = row.Editors, publisher_or_journal = row.Publisher, publication_date = row.Date,
                publication_year = row.Year, doi = row.Doi, isbn_issn = row.Isbn, volume_pages = row.Volume,
                indexed_in = row.Indexing, url = row.Url, keywords = row.Keywords, @abstract = row.Abstract,
                remarks = row.Remarks
            };
        }
        return metadata;
    }

    internal static string? PublicationError(Publication row)
    {
        if (row.Title.Length == 0) return "Publication Title is required.";
        if (row.Type.Length == 0) return "Publication Type is required.";
        if (row.Year.Length > 0 && (!int.TryParse(row.Year, NumberStyles.None, CultureInfo.InvariantCulture, out int year) || year < 0))
            return "Enter a whole Publication Year.";
        if (row.Doi.Length > 0 && !Regex.IsMatch(row.Doi, @"\A10\.[0-9]{4,9}/\S+\z", RegexOptions.IgnoreCase))
            return "Enter a DOI such as 10.1000/example.";
        if (row.Url.Length > 0 && !IsWebAddress(row.Url))
            return "Use an http:// or https:// Publication Link.";
        return null;
    }

    private static async Task EnsurePublicationTableAsync(MySqlConnection db)
    {
        if (await HasColumnAsync(db, "faculty_publications", "id").ConfigureAwait(false))
            return;
        using var migration = Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_publications (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, FacultyID VARCHAR(45) NOT NULL,
                PublicationType VARCHAR(45) NOT NULL, Title VARCHAR(200) NOT NULL,
                PublisherOrJournal VARCHAR(120), PublicationYear VARCHAR(20), ISBN_ISSN VARCHAR(45),
                IndexedIn VARCHAR(80), Remarks VARCHAR(200), KEY idx_faculty_publications_faculty (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """);
        await migration.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task InsertPublicationsAsync(MySqlConnection db, MySqlTransaction tx, string id, Publication[] rows)
    {
        foreach (var row in rows)
        {
            await ExecuteAsync(db, tx, """
                INSERT INTO faculty_publications (FacultyID, PublicationType, Title, PublisherOrJournal, PublicationYear, ISBN_ISSN, IndexedIn, Remarks)
                VALUES (@faculty, @type, @title, @publisher, @year, @isbn, @indexing, @remarks)
                """, ("@faculty", id), ("@type", row.Type), ("@title", row.Title),
                ("@publisher", Blank(row.Publisher)), ("@year", Blank(row.Year)), ("@isbn", Blank(row.Isbn)),
                ("@indexing", Blank(row.Indexing)), ("@remarks", Blank(row.Remarks))).ConfigureAwait(false);
        }
    }
}
