@echo off
setlocal
title MANDI ERP - Testing
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run.ps1" -Mode Testing
set "rc=%ERRORLEVEL%"
pause
exit /b %rc%
