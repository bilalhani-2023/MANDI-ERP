@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run.ps1" -Mode Development -Action Benchmark
set "rc=%ERRORLEVEL%"
pause
exit /b %rc%
