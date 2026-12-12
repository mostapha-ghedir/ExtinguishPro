@echo off
chcp 65001 >nul
title FireForce - Setup

echo ==========================================
echo   FireForce Setup
echo ==========================================
echo.

set "INSTALL_DIR=%LOCALAPPDATA%\FireForce"
echo سيتم تثبيت FireForce في:
echo %INSTALL_DIR%
echo.

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

echo جاري نسخ الملفات...
xcopy /E /Y /I "%~dp0FireForce\*" "%INSTALL_DIR%\"
if errorlevel 1 (
  echo فشل نسخ الملفات
  pause
  exit /b 1
)

echo.
echo جاري إنشاء اختصار على سطح المكتب...
powershell -Command "$wsh = New-Object -ComObject WScript.Shell; $s = $wsh.CreateShortcut('%USERPROFILE%\Desktop\FireForce.lnk'); $s.TargetPath = '%INSTALL_DIR%\FireForce.exe'; $s.WorkingDirectory = '%INSTALL_DIR%'; $s.Save()"

echo.
echo جاري إنشاء اختصار في قائمة ابدأ...
powershell -Command "$startMenu = [Environment]::GetFolderPath('Programs'); if (-not (Test-Path $startMenu)) { New-Item -ItemType Directory -Path $startMenu -Force }; $wsh = New-Object -ComObject WScript.Shell; $s = $wsh.CreateShortcut(Join-Path $startMenu 'FireForce.lnk')); $s.TargetPath = '%INSTALL_DIR%\FireForce.exe'; $s.WorkingDirectory = '%INSTALL_DIR%'; $s.Save()"

echo.
echo ==========================================
echo   تم التثبيت بنجاح
echo ==========================================
echo.
echo يمكنك الآن تشغيل FireForce من:
echo - سطح المكتب
echo - قائمة ابدأ
echo - المسار: %INSTALL_DIR%
echo.
pause
