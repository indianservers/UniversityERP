namespace Institute_Management_Software;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, args) =>
        {
            UiErrorLog.Write("Windows Forms UI thread", args.Exception);
            MessageBox.Show("The action could not be completed. The error was logged and the application can continue.",
                "Institute Management Suite", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        };
        AppDomain.CurrentDomain.UnhandledException += (_, args) =>
        {
            if (args.ExceptionObject is Exception error)
                UiErrorLog.Write("Unhandled application exception", error);
        };
        Application.Run(new MainWindow());
    }
}
