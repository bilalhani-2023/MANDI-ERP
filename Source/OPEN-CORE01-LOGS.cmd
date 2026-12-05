@echo off
setlocal
if exist "%LOCALAPPDATA%\MandiCore01B\Sessions" (
    explorer.exe "%LOCALAPPDATA%\MandiCore01B\Sessions"
) else (
    echo No verification sessions yet. Run VERIFY-CORE01.cmd first.
    pause
)
