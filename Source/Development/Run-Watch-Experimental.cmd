@echo off
setlocal
title MANDI ERP - Watch
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run.ps1" -Mode Watch
set "rc=%ERRORLEVEL%"
pause
exit /b %rc%
