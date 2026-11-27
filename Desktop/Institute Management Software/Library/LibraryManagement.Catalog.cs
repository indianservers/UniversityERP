using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement
{
    private int catalogOffset;
    private string catalogQuery = "";
    private bool showingCatalogCopies;
    private bool loadingCatalogCategories;

    private void BookTitlesClick(object? sender, EventArgs e) => SetCatalogView(false);
    private void PhysicalCopiesClick(object? sender, EventArgs e) => SetCatalogView(true);

    private void SetCatalogView(bool copies)
    {
        if (showingCatalogCopies == copies)
        {
            RenderCatalogPage();
            return;
        }
        showingCatalogCopies = copies;
        SearchCatalogClick(this, EventArgs.Empty);
    }

    private void SearchCatalogClick(object? sender, EventArgs e)
    {
        catalogQuery = catalogSearch.Text.Trim();
        catalogOffset = 0;
        RenderCatalogPage();
    }

    private void CatalogSearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        SearchCatalogClick(sender, e);
    }

    private void CopyStatusChanged(object? sender, EventArgs e)
    {
        if (showingCatalogCopies) SearchCatalogClick(sender, e);
    }

    private void CatalogCategoryChanged(object? sender, EventArgs e)
    {
        if (!loadingCatalogCategories) SearchCatalogClick(sender, e);
    }

    private void LoadCatalogCategories(IEnumerable<LibraryCategoryCount> categories)
    {
        string selected = catalogCategory.SelectedValue as string ?? "";
        loadingCatalogCategories = true;
        catalogCategory.BeginUpdate();
        try
        {
            catalogCategory.Items.Clear();
            catalogCategory.Items.Add(new RadListDataItem("All categories", ""));
            foreach (var category in categories.Where(category => category.Label != "Uncategorized"))
                catalogCategory.Items.Add(new RadListDataItem(category.Label, category.Label));
            catalogCategory.SelectedItem = catalogCategory.Items.FirstOrDefault(item => Equals(item.Value, selected))
                ?? catalogCategory.Items[0];
        }
        finally
        {
            catalogCategory.EndUpdate();
            loadingCatalogCategories = false;
        }

        if (!Equals(catalogCategory.SelectedValue, selected))
            SearchCatalogClick(this, EventArgs.Empty);
    }

    private void PreviousCatalogClick(object? sender, EventArgs e)
    {
        catalogOffset = Math.Max(0, catalogOffset - PageSize);
        RenderCatalogPage();
    }

    private void NextCatalogClick(object? sender, EventArgs e)
    {
        catalogOffset += PageSize;
        RenderCatalogPage();
    }

    private void RenderCatalogPage()
    {
        booksGrid.Visible = !showingCatalogCopies;
        copiesGrid.Visible = copyStatus.Visible = showingCatalogCopies;
        bookTitles.ToggleState = showingCatalogCopies ? Telerik.WinControls.Enumerations.ToggleState.Off :
            Telerik.WinControls.Enumerations.ToggleState.On;
        physicalCopies.ToggleState = showingCatalogCopies ? Telerik.WinControls.Enumerations.ToggleState.On :
            Telerik.WinControls.Enumerations.ToggleState.Off;
        if (catalog == null) return;

        var source = showingCatalogCopies ? catalog.Copies : catalog.Titles;
        string category = catalogCategory.SelectedValue as string ?? "";
        var rows = FilterCatalog(source, catalogQuery, showingCatalogCopies ? copyStatus.SelectedValue as string ?? "" : null,
            category).ToArray();
        if (catalogOffset >= rows.Length) catalogOffset = Math.Max(0, (rows.Length - 1) / PageSize * PageSize);
        var page = source.Clone();
        foreach (var row in rows.Skip(catalogOffset).Take(PageSize)) page.ImportRow(row);

        if (showingCatalogCopies) copiesGrid.DataSource = page;
        else booksGrid.DataSource = page;
        previousCatalog.Enabled = catalogOffset > 0;
        nextCatalog.Enabled = catalogOffset + page.Rows.Count < rows.Length;
        catalogPageCaption.Text = page.Rows.Count == 0
            ? (showingCatalogCopies ? "No copies found for this search." : "No titles found. Add a book title to begin.")
            : $"{catalogOffset + 1}–{catalogOffset + page.Rows.Count} of {rows.Length}";
    }
}
