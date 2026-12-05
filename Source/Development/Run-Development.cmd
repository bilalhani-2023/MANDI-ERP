@echo off
setlocal
title MANDI ERP - Development
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run.ps1" -Mode Development
set "rc=%ERRORLEVEL%"
pause
exit /b %rc%
