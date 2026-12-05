@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Development\Verify-Core01.ps1" -Mode Launch
set "rc=%ERRORLEVEL%"
echo.
pause
exit /b %rc%
