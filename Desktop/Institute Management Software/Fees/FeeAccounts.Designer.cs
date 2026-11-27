using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeAccounts
{
    private RadLabel usernameLabel = null!;
    private RadTextBox username = null!;
    private RadLabel passwordLabel = null!;
    private RadTextBox password = null!;
    private RadButton save = null!;
    private RadButton cancel = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        SuspendLayout();
        usernameLabel = new RadLabel();
        username = new RadTextBox();
        passwordLabel = new RadLabel();
        password = new RadTextBox();
        save = new RadButton();
        cancel = new RadButton();
        status = new RadLabel();

        usernameLabel.Name = "usernameLabel";
        usernameLabel.Location = new Point(18, 16);
        usernameLabel.Size = new Size(410, 22);
        usernameLabel.Text = "New cashier username";
        username.Name = "username";
        username.Location = new Point(18, 38);
        username.Size = new Size(410, 30);
        username.AccessibleName = "New cashier username";
        username.MaxLength = 50;
        passwordLabel.Name = "passwordLabel";
        passwordLabel.Location = new Point(18, 70);
        passwordLabel.Size = new Size(410, 22);
        passwordLabel.Text = "Cashier password (at least 12 characters)";
        password.Name = "password";
        password.Location = new Point(18, 92);
        password.Size = new Size(410, 30);
        password.AccessibleName = "Cashier password (at least 12 characters)";
        password.UseSystemPasswordChar = true;
        save.Name = "save";
        save.Location = new Point(174, 132);
        save.Size = new Size(139, 32);
        save.Text = "Create Cashier";
        save.BackColor = Color.FromArgb(201, 225, 255);
        save.Click += CreateClick;
        cancel.Name = "cancel";
        cancel.Location = new Point(327, 132);
        cancel.Size = new Size(101, 32);
        cancel.Text = "Close";
        cancel.DialogResult = DialogResult.Cancel;
        status.Name = "status";
        status.Location = new Point(18, 173);
        status.Size = new Size(410, 41);
        status.AutoSize = false;
        status.TextWrap = true;
        Text = "Fee Accounts";
        ClientSize = new Size(446, 226);
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        AcceptButton = save;
        CancelButton = cancel;
        Controls.Add(usernameLabel);
        Controls.Add(username);
        Controls.Add(passwordLabel);
        Controls.Add(password);
        Controls.Add(save);
        Controls.Add(cancel);
        Controls.Add(status);
        ResumeLayout(false);
    }
}
