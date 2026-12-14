@echo off
setlocal
cd /d "%~dp0"
echo.
echo  SHANQUANTX TERMINAL - setup
echo  ---------------------------

where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)"
if errorlevel 1 goto oldnode

set "PY=py -3"
%PY% --version >nul 2>nul
if errorlevel 1 set "PY=python"
%PY% -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" >nul 2>nul
if errorlevel 1 goto nopython

if not exist backend\.venv (
  echo Creating Python environment...
  %PY% -m venv backend\.venv
  if errorlevel 1 goto fail
)
echo Installing Python packages...
backend\.venv\Scripts\python.exe -m pip install --upgrade pip >nul
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
if errorlevel 1 goto fail

echo Installing app packages (this downloads Electron, about 100 MB)...
call npm install --no-audit --no-fund
if errorlevel 1 goto fail

echo.
echo  Setup finished. Double-click start.bat to open the terminal.
pause
exit /b 0

:nonode
echo [ERROR] Node.js was not found. Install Node.js 20 or newer from https://nodejs.org and run setup.bat again.
pause
exit /b 1
:oldnode
echo [ERROR] Node.js is too old. Install Node.js 20 or newer from https://nodejs.org and run setup.bat again.
pause
exit /b 1
:nopython
echo [ERROR] Python 3.10 or newer was not found. Install it from https://www.python.org/downloads/ (tick "Add python.exe to PATH") and run setup.bat again.
pause
exit /b 1
:fail
echo [ERROR] Setup failed. Scroll up to see the message above.
pause
exit /b 1
