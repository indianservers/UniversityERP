$ErrorActionPreference = 'Stop'
$watcher = Join-Path $PSScriptRoot 'watch-local-qa.ps1'
$action = New-ScheduledTaskAction -Execute (Get-Command powershell.exe).Source -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $watcher)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'SchoolERP Local QA Frontend' -Action $action -Trigger $trigger -Settings $settings -Description 'Keeps the local QA portal on port 5218 running independently of the coding session.' -Force | Out-Null
Start-ScheduledTask -TaskName 'SchoolERP Local QA Frontend'
Get-ScheduledTask -TaskName 'SchoolERP Local QA Frontend' | Select-Object TaskName, State
