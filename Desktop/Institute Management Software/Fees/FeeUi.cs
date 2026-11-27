using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using MySql.Data.MySqlClient;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static class FeeUi
{
    internal static bool IsExpectedError(Exception error) =>
        error is MySqlException or InvalidOperationException or OperationCanceledException
            or IOException or UnauthorizedAccessException or FormatException or InvalidPrinterException
            or System.ComponentModel.Win32Exception;

    internal static string Selected(RadDropDownList options) => options.SelectedValue as string ?? "";
    internal static string Selected(RadMultiColumnComboBox options) => options.SelectedValue as string ?? "";

    internal static void SetOptions(RadDropDownList options, IEnumerable<string> values, string? placeholder = null,
        string? selected = null)
    {
        options.Items.Clear();
        if (placeholder != null)
            options.Items.Add(new RadListDataItem(placeholder) { Value = "" });

        foreach (string value in values.Where(value => value.Length != 0).Distinct())
            options.Items.Add(new RadListDataItem(value) { Value = value });

        var match = options.Items.FirstOrDefault(item => Equals(item.Value, selected));
        options.SelectedItem = match;
        if (match == null && options.Items.Count > 0)
            options.SelectedIndex = 0;
    }

    internal static void SetStudents(RadMultiColumnComboBox options, IEnumerable<FeeRow> students, string search)
    {
        string[] fields = ["Stud_ID", "Stud_Name", "Father_Name", "AdmnNo"];
        var roster = new DataTable();
        foreach (string field in fields)
            roster.Columns.Add(field, typeof(string));
        string query = search.Trim();
        foreach (var student in students.Where(row => fields.Any(field =>
                     Value(row, field).IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0)))
            roster.Rows.Add(fields.Select(field => (object)Value(student, field)).ToArray());
        options.DataSource = roster;
        options.SelectedIndex = roster.Rows.Count == 1 && query.Length > 0 ? 0 : -1;
    }

    internal static FeeRow RequireRow(RadGridView grid) => grid.CurrentRow?.Tag as FeeRow
        ?? throw new InvalidOperationException("Select a record first.");

    internal static int Id(FeeRow row, string key)
    {
        if (!int.TryParse(Value(row, key), out int id) || id <= 0)
            throw new InvalidOperationException("The selected record has no valid identifier.");
        return id;
    }

    internal static void ShowRows(RadGridView grid, IEnumerable<FeeRow> rows)
    {
        grid.BeginUpdate();
        try
        {
            grid.Rows.Clear();
            foreach (var row in rows)
            {
                var gridRow = new GridViewDataRowInfo(grid.MasterView) { Tag = row };
                foreach (var column in grid.Columns)
                {
                    string key = column.FieldName;
                    gridRow.Cells[column.Name].Value = column switch
                    {
                        GridViewDecimalColumn => Amount(row, key),
                        GridViewCheckBoxColumn => (row.TryGetValue(key, out var value) && Equals(value, true)) || Amount(row, key) != 0,
                        _ => Value(row, key)
                    };
                }
                grid.Rows.Add(gridRow);
            }
        }
        finally
        {
            grid.EndUpdate();
        }
    }

    internal static void ExportGrid(IWin32Window owner, RadGridView grid, string name)
    {
        using var dialog = new SaveFileDialog { Filter = "CSV file|*.csv", FileName = name + ".csv" };
        if (dialog.ShowDialog(owner) != DialogResult.OK)
            return;

        string Escape(string value)
        {
            // Prevent spreadsheet programs from interpreting fee notes and student names as formulas.
            if (value.TrimStart().FirstOrDefault() is '=' or '+' or '-' or '@')
                value = "'" + value;
            return "\"" + value.Replace("\"", "\"\"") + "\"";
        }

        using var file = new StreamWriter(dialog.FileName, false, new UTF8Encoding(true));
        var columns = grid.Columns.Where(column => column.IsVisible).ToArray();
        file.WriteLine(string.Join(",", columns.Select(column => Escape(column.HeaderText))));
        foreach (var row in grid.ChildRows.OfType<GridViewDataRowInfo>())
            file.WriteLine(string.Join(",", columns.Select(column =>
                Escape(Convert.ToString(row.Cells[column.Name].Value, CultureInfo.InvariantCulture) ?? ""))));
    }

    internal static void PrintText(IWin32Window owner, string name, string text, bool halfPage = false)
    {
        using var document = new PrintDocument { DocumentName = name };
        using var dialog = new PrintDialog { Document = document, UseEXDialog = true };
        if (dialog.ShowDialog(owner) != DialogResult.OK)
            return;

        using var font = new Font("Consolas", halfPage ? 8F : 10F);
        int offset = 0;
        document.PrintPage += (sender, e) =>
        {
            var printable = e.MarginBounds;
            if (halfPage)
                printable.Height /= 2;
            string remaining = text.Substring(offset);
            e.Graphics.MeasureString(remaining, font, printable.Size, StringFormat.GenericTypographic,
                out int characters, out _);
            if (characters == 0)
                throw new InvalidOperationException("The printer's margins leave no room for the receipt.");
            e.Graphics.DrawString(remaining.Substring(0, characters), font, Brushes.Black, printable,
                StringFormat.GenericTypographic);
            offset += characters;
            e.HasMorePages = offset < text.Length;
        };
        document.Print();
    }
}
