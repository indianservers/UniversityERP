using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeSignIn
{
    private RadLabel databaseLabel = null!;
    private RadLabel usernameLabel = null!;
    private RadTextBox username = null!;
    private RadLabel passwordLabel = null!;
    private RadTextBox password = null!;
    private RadButton connect = null!;
    private RadButton cancel = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        SuspendLayout();
        databaseLabel = new RadLabel();
        usernameLabel = new RadLabel();
        username = new RadTextBox();
        passwordLabel = new RadLabel();
        password = new RadTextBox();
        connect = new RadButton();
        cancel = new RadButton();
        status = new RadLabel();

        databaseLabel.Name = "databaseLabel";
        databaseLabel.Location = new Point(18, 14);
        databaseLabel.Size = new Size(410, 22);
        databaseLabel.Text = "Checking MySQL database…";
        usernameLabel.Name = "usernameLabel";
        usernameLabel.Location = new Point(18, 48);
        usernameLabel.Size = new Size(410, 22);
        usernameLabel.Text = "Username";
        username.Name = "username";
        username.Location = new Point(18, 70);
        username.Size = new Size(410, 30);
        username.AccessibleName = "Username";
        passwordLabel.Name = "passwordLabel";
        passwordLabel.Location = new Point(18, 103);
        passwordLabel.Size = new Size(410, 22);
        passwordLabel.Text = "Password";
        password.Name = "password";
        password.Location = new Point(18, 125);
        password.Size = new Size(410, 30);
        password.AccessibleName = "Password";
        password.UseSystemPasswordChar = true;
        connect.Name = "connect";
        connect.Location = new Point(179, 162);
        connect.Size = new Size(135, 32);
        connect.Text = "Sign in";
        connect.BackColor = Color.FromArgb(201, 225, 255);
        connect.Click += ConnectClick;
        cancel.Name = "cancel";
        cancel.Location = new Point(326, 162);
        cancel.Size = new Size(102, 32);
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        status.Name = "status";
        status.Location = new Point(18, 203);
        status.AutoSize = false;
        status.TextWrap = true;
        status.Size = new Size(410, 43);
        status.Text = "";
        Text = "Fee Sign In";
        ClientSize = new Size(448, 252);
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        AcceptButton = connect;
        CancelButton = cancel;
        FormClosing += SignInClosing;
        Shown += SignInShown;
        Controls.Add(databaseLabel);
        Controls.Add(usernameLabel);
        Controls.Add(username);
        Controls.Add(passwordLabel);
        Controls.Add(password);
        Controls.Add(connect);
        Controls.Add(cancel);
        Controls.Add(status);
        ResumeLayout(false);
    }
}
