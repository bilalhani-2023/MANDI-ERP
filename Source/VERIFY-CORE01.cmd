@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Development\Verify-Core01.ps1" -Mode Verify
set "rc=%ERRORLEVEL%"
echo.
if not "%rc%"=="0" echo Verification failed or blocked. No operational update applied.
echo Logs: %LOCALAPPDATA%\MandiCore01B\Sessions
pause
exit /b %rc%
