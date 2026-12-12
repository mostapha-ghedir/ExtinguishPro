@echo off
chcp 65001 >nul
echo Starting FireForce installed version...
start "" "%LOCALAPPDATA%\extinguisher\app-1.0.0\extinguisher.exe"
timeout /t 10 /nobreak >nul
echo Checking processes...
tasklist | findstr /I "extinguisher" > "%TEMP%\fireforce_processes.txt"
tasklist | findstr /I "fireforce" >> "%TEMP%\fireforce_processes.txt"
echo Checking port 8000...
netstat -ano | findstr "8000" | findstr "LISTENING" > "%TEMP%\fireforce_port.txt"
echo Checking backend API...
curl -s http://127.0.0.1:8000/ping-logs > "%TEMP%\fireforce_ping.txt" 2>&1
echo.
echo === Processes ===
type "%TEMP%\fireforce_processes.txt"
echo.
echo === Port 8000 ===
type "%TEMP%\fireforce_port.txt"
echo.
echo === Backend Ping ===
type "%TEMP%\fireforce_ping.txt"
echo.
echo Done.
pause
