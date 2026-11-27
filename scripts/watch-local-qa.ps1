$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$mutex = New-Object System.Threading.Mutex($false, 'Local\SchoolERP-QA-5218')
if (-not $mutex.WaitOne(0)) { exit 0 }
$logDir = Join-Path $root 'artifacts/local-qa-service'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$env:VITE_API_TARGET = 'http://127.0.0.1:8013'
$node = (Get-Command node.exe).Source
$vite = Join-Path $root 'frontend/node_modules/vite/bin/vite.js'
$python = Join-Path $root '.venv/Scripts/python.exe'
$backend = Join-Path $root 'scripts/serve-hostel-library-qa.py'
$backendChild = $null
$child = $null
try {
    while ($true) {
        try {
            # The frontend proxy cannot authenticate while its QA backend is down.
            # Check both services every cycle; never block on the frontend process.
            $ports = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
            if (8013 -notin $ports -and (-not $backendChild -or $backendChild.HasExited)) {
                Add-Content (Join-Path $logDir 'supervisor.log') "$(Get-Date -Format o) Starting local QA backend"
                $backendChild = Start-Process -FilePath $python -ArgumentList @('-u', ('"{0}"' -f $backend)) -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDir 'backend.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log')
            }
            if (5218 -notin $ports -and (-not $child -or $child.HasExited)) {
                Add-Content (Join-Path $logDir 'supervisor.log') "$(Get-Date -Format o) Starting local QA frontend"
                $child = Start-Process -FilePath $node -ArgumentList @(('"{0}"' -f $vite), '--host', '127.0.0.1', '--port', '5218', '--strictPort') -WorkingDirectory (Join-Path $root 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDir 'frontend.log') -RedirectStandardError (Join-Path $logDir 'frontend-error.log')
            }
        } catch {
            Add-Content (Join-Path $logDir 'supervisor.log') "$(Get-Date -Format o) $($_.Exception.Message)"
        }
        Start-Sleep -Seconds 5
    }
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
