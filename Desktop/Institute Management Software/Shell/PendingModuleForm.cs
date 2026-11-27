namespace Institute_Management_Software;

public class PendingModuleForm : Form
{
    protected PendingModuleForm() : this("Module")
    {
    }

    protected PendingModuleForm(string title)
    {
        Text = title;
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(720, 420);
        Controls.Add(new Label
        {
            Text = "This workflow is pending desktop implementation.",
            AutoSize = true,
            Location = new Point(24, 24)
        });
    }
}
