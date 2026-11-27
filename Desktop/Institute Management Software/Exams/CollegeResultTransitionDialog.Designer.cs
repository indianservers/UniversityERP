using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class CollegeResultTransitionDialog
{
    private RadLabel contextLabel = null!;
    private RadTextBoxControl reason = null!;
    private RadLabel message = null!;
    private RadButton submit = null!;
    private RadButton cancel = null!;

    private void InitializeComponent()
    {
        contextLabel = new RadLabel();
        var reasonLabel = new RadLabel();
        reason = new RadTextBoxControl();
        message = new RadLabel();
        submit = new RadButton();
        cancel = new RadButton();
        SuspendLayout();
        contextLabel.SetBounds(16, 14, 430, 24);
        reasonLabel.Text = "Reason";
        reasonLabel.SetBounds(16, 46, 430, 22);
        reason.SetBounds(16, 72, 430, 80);
        reason.Multiline = true;
        reason.MaxLength = 255;
        reason.TabIndex = 0;
        message.AutoSize = false;
        message.ForeColor = Color.Firebrick;
        message.SetBounds(16, 160, 430, 34);
        submit.Text = "Continue";
        submit.SetBounds(300, 208, 146, 30);
        submit.TabIndex = 1;
        submit.Click += SubmitClick;
        cancel.Text = "Cancel";
        cancel.SetBounds(198, 208, 94, 30);
        cancel.TabIndex = 2;
        cancel.DialogResult = DialogResult.Cancel;
        Controls.Add(contextLabel);
        Controls.Add(reasonLabel);
        Controls.Add(reason);
        Controls.Add(message);
        Controls.Add(submit);
        Controls.Add(cancel);
        CancelButton = cancel;
        ClientSize = new Size(462, 254);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MinimizeBox = false;
        MaximizeBox = false;
        Text = "Update result";
        FormClosing += DialogClosing;
        ResumeLayout(false);
        PerformLayout();
    }
}
