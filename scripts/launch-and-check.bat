@echo off
chcp 65001 >nul
echo Starting FireForce...
start "" "%LOCALAPPDATA%\extinguisher\app-1.0.0\extinguisher.exe"
timeout /t 5 /nobreak >nul
echo Checking processes...
tasklist | findstr /I "extinguisher"
tasklist | findstr /I "fireforce"
echo Checking port 8000...
netstat -ano | findstr "8000" | findstr "LISTENING"
echo Done.
pause
