@echo off
setlocal

cd /d "%~dp0frontend"

if not exist "node_modules" (
    echo frontend\node_modules not found.
    echo Installing frontend dependencies with npm ci ...
    npm ci
    if errorlevel 1 (
        echo Failed to install frontend dependencies.
        echo For offline install, copy frontend\node_modules from an online prepared machine or configure an offline npm cache.
        pause
        exit /b 1
    )
)

echo Starting ERP frontend from frontend\index.html on http://localhost:5173
npm run dev -- --host 0.0.0.0 --port 5173

pause
