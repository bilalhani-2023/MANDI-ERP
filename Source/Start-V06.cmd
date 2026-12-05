@echo off
cd /d "%~dp0"
if not exist "build-v06-win-x64\ManagerServer.exe" (echo Build V0.6 first. & pause & exit /b 1)
if not exist "Test-Data-V06" mkdir "Test-Data-V06"
start "" http://127.0.0.1:15986
"%~dp0build-v06-win-x64\ManagerServer.exe" --path "%~dp0Test-Data-V06" --urls http://127.0.0.1:15986
pause
