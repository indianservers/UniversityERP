namespace Institute_Management_Software;

public sealed class InventoryIssues : InventoryMovementRegister
{
    public InventoryIssues() : base("Issues & Returns", "issue", "return") { }
}
