namespace Institute_Management_Software;

public sealed class InventoryPayments : InventoryPostingRegister
{
    public InventoryPayments() : base(true, "Supplier Payments", outstandingOnly: true) { }
}
