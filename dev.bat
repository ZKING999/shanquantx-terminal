@echo off
rem Development mode: hot-reload UI. Press F12 inside the app for DevTools.
cd /d "%~dp0"
if not exist node_modules goto needsetup
if not exist backend\.venv goto needsetup
call npm run dev
if errorlevel 1 pause
exit /b 0
:needsetup
echo Run setup.bat first.
pause
