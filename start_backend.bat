@echo off
setlocal

cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo Python virtual environment not found.
    echo Creating .venv ...
    python -m venv .venv
    if errorlevel 1 (
        echo Failed to create .venv. Install Python 3.12 x64 and add it to PATH.
        pause
        exit /b 1
    )
)

if not exist ".venv\Lib\site-packages\fastapi" (
    echo Installing backend dependencies ...
    if exist "offline_packages\python" (
        ".venv\Scripts\python.exe" -m pip install --no-index --find-links "offline_packages\python" -r "backend\requirements.txt"
    ) else (
        ".venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
    )
    if errorlevel 1 (
        echo Failed to install backend dependencies.
        pause
        exit /b 1
    )
)

if "%ERP_AUTH_SECRET%"=="" (
    if exist "backend\.erp_auth_secret" (
        set /p ERP_AUTH_SECRET=<"backend\.erp_auth_secret"
    ) else (
        echo Creating local ERP auth secret ...
        ".venv\Scripts\python.exe" -c "import secrets; print(secrets.token_hex(32))" > "backend\.erp_auth_secret"
        if errorlevel 1 (
            echo Failed to create ERP auth secret.
            pause
            exit /b 1
        )
        set /p ERP_AUTH_SECRET=<"backend\.erp_auth_secret"
    )
)

echo Starting ERP backend from backend\main.py on http://127.0.0.1:8000
cd /d "%~dp0backend"
"%~dp0.venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000

pause
