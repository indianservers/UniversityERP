param([int]$BackendPort = 8001, [int]$FrontendPort = 5173, [switch]$Restart)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $projectRoot 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null

function Test-LocalPort([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

$mysqlRoot = Join-Path $env:LOCALAPPDATA 'SchoolERP\mysql\mysql-8.4.13-winx64'
if (-not (Test-LocalPort 3306)) {
    if (-not (Test-Path "$mysqlRoot\bin\mysqld.exe")) { throw "Local MySQL installation missing: $mysqlRoot" }
    Start-Process -FilePath "$mysqlRoot\bin\mysqld.exe" -ArgumentList "--defaults-file=`"$mysqlRoot\my.ini`"" -WindowStyle Hidden
}
function Assert-ProjectListener([int]$Port, [string]$Kind) {
    $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if (-not $listener) { return }
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($owner.ParentProcessId)"
    $owned = if ($Kind -eq 'backend') {
        $owner.CommandLine -like '*uvicorn main:app*' -and
            ($owner.CommandLine -like "*$projectRoot*" -or
             ($parent.CommandLine -like '*uvicorn main:app*' -and $parent.CommandLine -like "*$projectRoot*"))
    } else {
        $owner.CommandLine -like "*$projectRoot\frontend*" -and $owner.CommandLine -like '*vite*'
    }
    if (-not $owned) { throw "Port $Port belongs to another application. Choose a free -${Kind}Port; no process was stopped." }
    if ($Restart) { Stop-Process -Id $owner.ProcessId; for ($attempt=0; $attempt -lt 40 -and (Test-LocalPort $Port); $attempt++) { Start-Sleep -Milliseconds 100 } }
}
Assert-ProjectListener $BackendPort 'backend'
Assert-ProjectListener $FrontendPort 'frontend'
if (-not (Test-LocalPort $BackendPort)) {
    $env:ERP_AUTH_SECRET = (Get-Content "$projectRoot\backend\.erp_auth_secret" -Raw).Trim()
    $env:ERP_CORS_ORIGINS = "http://127.0.0.1:$FrontendPort,http://localhost:$FrontendPort"
    $env:MULTI_TENANT_MODE = 'false'
    $env:PRODUCTION_SAFE_MODE = 'true'
    # Opening the local app does not dispatch reminder messages.
    $env:ERP_HOMEWORK_REMINDERS_DISABLED = 'true'
    $env:ERP_FACULTY_LEAVE_REMINDERS_DISABLED = 'true'
    Start-Process -FilePath "$projectRoot\.venv\Scripts\python.exe" -ArgumentList "-m uvicorn main:app --host 127.0.0.1 --port $BackendPort" -WorkingDirectory "$projectRoot\backend" -WindowStyle Hidden -RedirectStandardOutput "$logDir\backend-local.out.log" -RedirectStandardError "$logDir\backend-local.err.log"
}
if (-not (Test-LocalPort $FrontendPort)) {
    $env:VITE_API_TARGET = "http://127.0.0.1:$BackendPort"
    $viteCommand = "`"$projectRoot\frontend\node_modules\vite\bin\vite.js`" --host 127.0.0.1 --port $FrontendPort --strictPort"
    Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList $viteCommand -WorkingDirectory "$projectRoot\frontend" -WindowStyle Hidden -RedirectStandardOutput "$logDir\frontend-local.out.log" -RedirectStandardError "$logDir\frontend-local.err.log"
}
for ($attempt=0; $attempt -lt 40; $attempt++) {
    if ((Test-LocalPort $BackendPort) -and (Test-LocalPort $FrontendPort)) { break }
    Start-Sleep -Milliseconds 250
}
if (-not (Test-LocalPort $BackendPort) -or -not (Test-LocalPort $FrontendPort)) {
    throw "The local app did not become ready. Check the backend-local and frontend-local logs in $logDir."
}
$definition = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/openapi.json" -TimeoutSec 10
if ($definition.paths.PSObject.Properties.Name -notcontains '/api/marks/student-analysis') {
    throw "The service on port $BackendPort is not the school ERP backend."
}
Write-Host "School ERP: http://127.0.0.1:$FrontendPort/Login.html (backend $BackendPort)"
