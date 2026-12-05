@echo off
cd /d "%~dp0ManagerServer"
dotnet --version || exit /b 1
dotnet publish ManagerServer.csproj --configuration Release --runtime win-x64 --self-contained true /p:PublishSingleFile=true -o "%~dp0build-v06-win-x64"
if errorlevel 1 (pause & exit /b 1)
echo Build complete. Experimental only.
pause
