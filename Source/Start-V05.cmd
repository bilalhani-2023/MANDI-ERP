@echo off
cd /d "%~dp0"
if not exist "build-v05-win-x64\ManagerServer.exe" (echo Build V0.5 first. & pause & exit /b 1)
if not exist "Test-Data-V05" mkdir "Test-Data-V05"
start "" http://127.0.0.1:15985
"%~dp0build-v05-win-x64\ManagerServer.exe" --path "%~dp0Test-Data-V05" --urls http://127.0.0.1:15985
pause
