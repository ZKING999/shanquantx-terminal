@echo off
rem Runs every automated check: TypeScript, chart-math unit tests, Python API tests.
cd /d "%~dp0"
call npm run typecheck || goto fail
call npm test || goto fail
call npm run test:backend || goto fail
echo.
echo All checks passed.
pause
exit /b 0
:fail
echo.
echo A check failed. See the output above.
pause
exit /b 1
