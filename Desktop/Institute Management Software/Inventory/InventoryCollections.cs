namespace Institute_Management_Software;

public sealed class InventoryCollections : InventoryPostingRegister
{
    public InventoryCollections() : base(false, "Collections", outstandingOnly: true) { }
}
