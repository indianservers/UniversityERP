using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement
{
    private int rackOffset;
    private string rackQuery = "";

    private void FindRacksClick(object? sender, EventArgs e)
    {
        rackQuery = rackSearch.Text.Trim();
        rackOffset = 0;
        RenderRackPage();
    }

    private void RackSearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        FindRacksClick(sender, e);
    }

    private void PreviousRacksClick(object? sender, EventArgs e)
    {
        rackOffset = Math.Max(0, rackOffset - PageSize);
        RenderRackPage();
    }

    private void NextRacksClick(object? sender, EventArgs e)
    {
        rackOffset += PageSize;
        RenderRackPage();
    }

    private void RenderRackPage()
    {
        if (catalog == null) return;
        var matching = catalog.Racks.Rows.Cast<DataRow>().Where(row => new[] { "code", "name", "location" }
            .Any(key => Matches(row, key, rackQuery))).ToArray();
        if (rackOffset >= matching.Length)
            rackOffset = Math.Max(0, (matching.Length - 1) / PageSize * PageSize);

        var page = catalog.Racks.Clone();
        foreach (var row in matching.Skip(rackOffset).Take(PageSize)) page.ImportRow(row);
        racksGrid.DataSource = page;
        previousRacks.Enabled = rackOffset > 0;
        nextRacks.Enabled = rackOffset + page.Rows.Count < matching.Length;
        rackPageCaption.Text = page.Rows.Count == 0 ? "No racks found." :
            $"Racks {rackOffset + 1}–{rackOffset + page.Rows.Count} of {matching.Length}";

        int? selected = rackTree.SelectedNode?.Tag is DataRow selectedRack ? Convert.ToInt32(selectedRack["id"]) : null;
        rackTree.BeginUpdate();
        try
        {
            rackTree.Nodes.Clear();
            var root = new RadTreeNode("Main Library");
            rackTree.Nodes.Add(root);
            foreach (DataRow row in page.Rows)
            {
                var node = new RadTreeNode($"{LocalQuery.Text(row, "code")} ({LocalQuery.Text(row, "copies")})")
                {
                    Tag = row
                };
                root.Nodes.Add(node);
            }

            root.Expand();
            rackTree.SelectedNode = root.Nodes.Cast<RadTreeNode>()
                .FirstOrDefault(node => Convert.ToInt32(((DataRow)node.Tag)["id"]) == selected)
                ?? (root.Nodes.Count > 0 ? root.Nodes[0] : root);
        }
        finally { rackTree.EndUpdate(); }
        RefreshRackDetail();
    }

    private void RackSelectionChanged(object? sender, RadTreeViewEventArgs e) => RefreshRackDetail();

    private void RefreshRackDetail()
    {
        if (catalog == null || rackTree.SelectedNode?.Tag is not DataRow row)
        {
            rackDetail.Text = "Add a rack to begin, or select one from Main Library.";
            editExploredRack.Enabled = false;
            return;
        }

        int rackId = Convert.ToInt32(row["id"]);
        var copies = catalog.Copies.Rows.Cast<DataRow>().Where(copy => !copy.IsNull("rack_id") &&
            Convert.ToInt32(copy["rack_id"]) == rackId && LocalQuery.Text(copy, "availability") != "Archived").ToArray();
        int onLoan = copies.Count(copy => LocalQuery.Text(copy, "availability") == "On loan");
        int available = copies.Count(copy => LocalQuery.Text(copy, "availability") == "Available");
        string location = LocalQuery.Text(row, "location");
        rackDetail.Text = $"Code: {LocalQuery.Text(row, "code")}\nName: {LocalQuery.Text(row, "name")}\n" +
            $"Location: {(location.Length == 0 ? "Not specified" : location)}\nRegistered copies: {LocalQuery.Text(row, "copies")}\n\n" +
            $"Current copies: {copies.Length}     On loan: {onLoan}     Available: {available}";
        editExploredRack.Enabled = true;
    }

    private async void EditExploredRackClick(object? sender, EventArgs e)
    {
        if (rackTree.SelectedNode?.Tag is DataRow rack)
            await EditMasterAsync(LibraryMaster.Rack, rack);
    }
}
