@echo off
setlocal

cd /d "%~dp0"

start "ERP Backend" cmd /k "%~dp0start_backend.bat"
timeout /t 3 /nobreak >nul
start "ERP Frontend" cmd /k "%~dp0start_frontend.bat"

echo ERP is starting.
echo Backend:  backend\main.py at http://127.0.0.1:8000/docs
echo Frontend: frontend\index.html at http://localhost:5173/index.html
pause
