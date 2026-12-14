@echo off
cd /d "%~dp0"
if not exist node_modules goto needsetup
if not exist backend\.venv goto needsetup
call npm run start
if errorlevel 1 pause
exit /b 0
:needsetup
echo Run setup.bat first.
pause
