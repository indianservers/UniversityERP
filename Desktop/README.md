# Institute Management Software for Windows

A native C# and .NET Framework 4.8 WinForms project that connects directly to MySQL through Connector/NET.

Fee Mastering and Fee Payment connect directly to MySQL, using the saved Database Settings. The Windows installation requires no web server or Python runtime.

For a new installation, import the [school schema](../backend/management_software_schema.sql) or restore the school's MySQL backup and configure Database Settings. Both fee forms open directly with the saved MySQL connection. The first open adds missing fee columns and tables without rewriting existing fee rows. The configured MySQL account needs schema privileges for this upgrade. Application sign-in and role management are deferred.

Fee plans split the net charge into 1–24 installments. Payment suggests the next unpaid installment and accepts a different amount within the outstanding balance. A percentage concession uses the student's assigned fee when saved or approved. Windows uses MySQL's current date to apply the inclusive validity range. During local operation, the forms record the desktop operator as the audit actor, including for concession approvals.

The standalone app saves and prints receipts locally. SMS, WhatsApp, and parent-app delivery are disabled because those channels require a separate service.

The Database Settings form reads `%LOCALAPPDATA%\Institute Management Software\.env` at startup. It defaults to `127.0.0.1:3306` and the `management_software` database. Test Connection checks the entered details. Save verifies them and stores them in the same local file. The file holds the password as plaintext and stays outside the repository.

Build from the repository root with a .NET SDK that supports C# 12 and the .NET Framework 4.8 Developer Pack installed. Deploy the entire Release output folder to the client so it includes the Telerik and MySQL assemblies. The client needs the .NET Framework 4.8 runtime and access to MySQL.

```powershell
dotnet build "Desktop/Institute Management Software" -c Release
```
